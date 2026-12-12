// Run from the repository root after pnpm build. Pass the path to a Chromium executable.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { gzipSync } from "node:zlib";

const [chrome, build = "dist", ...flags] = process.argv.slice(2);
assert.ok(chrome, "Pass a local Chromium executable");
const baseline = flags.includes("--baseline");
let root = path.resolve(build);
const upgrade = flags.find(flag => flag.startsWith("--upgrade-to="));
await mkdir(".dev/qa-runs", { recursive: true });
const profile = await mkdtemp(path.resolve(".dev/qa-runs/piece-writers-"));
if (flags.includes("--contrast-zoom")) {
  const directory = path.join(profile, "Default");
  await mkdir(directory);
  await writeFile(path.join(directory, "Preferences"), JSON.stringify({
    partition: { default_zoom_level: { x: Math.log(2) / Math.log(1.2) } },
  }));
}
if (flags.includes("--blocked-site-data")) {
  const directory = path.join(profile, "Default");
  await mkdir(directory);
  await writeFile(path.join(directory, "Preferences"), JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } }));
}
let offline = false;
let improvFault = null;
const entryNetwork = flags.includes("--entry-network");
const performanceRun = flags.includes("--loading-performance") || entryNetwork;
const gzipAssets = new Map();
if (performanceRun) {
  for (const file of await readdir(path.join(root, "assets"))) {
    if (/\.(js|css)$/.test(file)) gzipAssets.set(path.join(root, "assets", file), gzipSync(await readFile(path.join(root, "assets", file))));
  }
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const route = decodeURIComponent(url.pathname);
  const file = path.resolve(root, route.slice("/prelude/".length) || "index.html");
  if (offline || !route.startsWith("/prelude/") || !file.startsWith(root + path.sep)) {
    res.writeHead(503).end();
    return;
  }
  try {
    const improvChunk = /^improv-workspace-.*\.js$/.test(path.basename(file));
    if (improvChunk && improvFault === "missing") { res.writeHead(404, { "Cache-Control": "no-store" }).end(); return; }
    let bytes = gzipAssets.get(file) ?? await readFile(file);
    if (gzipAssets.has(file)) res.setHeader("Content-Encoding", "gzip");
    if (improvChunk && improvFault === "render") {
      // Change only the disposable server response, never the production build.
      const original = bytes.toString();
      const wrapped = original.replace(/export\{(\w+) as default\};?\s*$/, (_, component) =>
        'function FaultFixture(props){if(globalThis.failImprovRender)throw Error("QA render fault");return ' + component + '(props)}export{FaultFixture as default};');
      assert.notEqual(wrapped, original);
      bytes = wrapped;
    }
    const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".wav": "audio/wav", ".webmanifest": "application/manifest+json" };
    res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" }).end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + server.address().port + "/prelude/";
const pending = new Map();
const events = new EventEmitter();
let sequence = 0;
function launch() {
  const child = spawn(chrome, [...(flags.includes("--native-repertoire-preview") ? [] : ["--headless=new"]), "--remote-debugging-pipe", "--user-data-dir=" + profile,
    ...(flags.includes("--loading-lifecycle") ? ["--enable-automation", "--enable-devtools-pwa-handler", "--bypass-os-integration-for-testing"] : []),
    "--no-first-run", "--disable-background-networking", "--disable-extensions", "--disable-sync",
    "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost", "about:blank"],
    { windowsHide: true, stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let messages = "";
  child.stdio[4].setEncoding("utf8").on("data", chunk => {
    messages += chunk;
    let end;
    while ((end = messages.indexOf("\0")) >= 0) {
      const message = JSON.parse(messages.slice(0, end));
      messages = messages.slice(end + 1);
      const finish = pending.get(message.id);
      if (finish) finish(message);
      else if (message.method) events.emit(message.method, message.params);
    }
  });
  return child;
}
let browser = launch();
function send(method, params = {}, sessionId) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error("Timeout: " + method)); }, 12000);
    pending.set(id, message => {
      pending.delete(id);
      clearTimeout(timer);
      if (message.error) reject(Error(message.error.message));
      else resolve(message.result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
async function until(read, label) {
  const deadline = Date.now() + 10000;
  do {
    if (await read()) return;
    await delay(30);
  } while (Date.now() < deadline);
  throw Error("Timed out waiting for " + label);
}
async function tab(existingTarget) {
  const targetId = existingTarget ?? (await send("Target.createTarget", { url: "about:blank", background: true })).targetId;
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const evaluate = async (fn, ...args) => {
    const expression = "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")";
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const click = async label => until(() => evaluate(text => {
    const button = [...document.querySelectorAll("button")].find(el => !el.disabled && el.checkVisibility()
      && (el.getAttribute("aria-label") === text || el.textContent.trim() === text));
    if (button) button.click();
    return Boolean(button);
  }, label), label);
  const visible = text => evaluate(value => document.body.innerText.includes(value), text);
  const waitText = text => until(() => visible(text), text);
  const navigate = async () => {
    await send("Page.navigate", { url }, sessionId);
    await until(() => evaluate(() => Boolean(document.querySelector('button[aria-label="Staff Builder"]'))), "Prelude shell");
  };
  const rows = () => evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("prelude-piece-practice", 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("piece-practice-runs");
    const read = tx.objectStore("piece-practice-runs").getAll();
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => { db.close(); resolve(read.result); };
      tx.onabort = () => reject(tx.error);
    });
  });
  const atOrigin = async () => {
    await send("Page.navigate", { url: url + "manifest.webmanifest" }, sessionId);
    await until(() => evaluate(() => location.pathname.endsWith("manifest.webmanifest") && document.readyState === "complete"), "same-origin fixture document");
  };
  const preload = async fn => {
    await send("Page.enable", {}, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "(" + fn.toString() + ")()" }, sessionId);
  };
  return { atOrigin, preload, navigate, click, rows, visible, waitText, evaluate,
    protocol: (method, params) => send(method, params, sessionId),
    close: () => send("Target.closeTarget", { targetId }) };
}

const score = {
  schemaVersion: 4, id: "writer-qa", title: "Writer study", tempoBpm: 100,
  createdAt: "2026-11-30T12:00:00.000Z", updatedAt: "2026-11-30T12:00:00.000Z",
  initialKeySignatureId: "c-major", initialTimeSignature: "4/4", annotations: [], ties: [],
  measures: [{ id: "bar", events: [
    { id: "note", kind: "notes", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "whole" },
      pitches: [{ id: "pitch", letter: "C", midiNumber: 60, accidental: "natural", octave: 4 }] },
    { id: "rest", kind: "rest", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "whole" } },
  ] }],
};

async function loadTwoWriters() {
  const [a, b] = await Promise.all([tab(), tab()]);
  await a.navigate();
  await a.click("Staff Builder");
  await a.click("Practice Writer study");
  await a.click("Start Practice");
  await a.waitText("End Practice Early");
  await until(async () => (await a.rows()).some(row => row.status === "active" && row.revision === 1), "first checkpoint");
  const initial = (await a.rows()).find(row => row.status === "active" && row.revision === 1);
  await b.navigate();
  await b.click("Staff Builder");
  await b.click("Resume Practice");
  await b.waitText("Restored from the last saved checkpoint");
  return { a, b, initial };
}

async function verifyPiecePracticeWriters() {
  const setup = await tab();
  await setup.atOrigin();
  await setup.evaluate(piece => {
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
    localStorage.setItem("prelude-staff-builder-library-v1", JSON.stringify({ schemaVersion: 4, pieces: [piece], practiceMetadataByPieceId: {} }));
  }, score);
  await setup.navigate();
  await setup.evaluate(async () => { await navigator.serviceWorker.ready; });
  for (const [finish, status] of [["Skip Target", "completed"], ["End Practice Early", "ended-early"]]) {
    const { a, b, initial } = await loadTwoWriters();
    // Both documents hold revision 1. Order the commits so that the stale writer loses deterministically.
    await a.click(finish);
    await a.waitText(status === "completed" ? "Completed practice saved." : "Early-stop result saved.");
    const stored = (await a.rows()).find(row => row.runId === initial.runId);
    assert.equal(stored.status, status);
    assert.equal(stored.revision, 2);
    await b.click("Resume Practice");
    if (!baseline) await b.waitText("This run changed elsewhere");
    const equalRevision = (await b.rows()).find(row => row.runId === initial.runId);
    assert.deepEqual(equalRevision, stored);
    await b.click("Restart Measure");
    if (baseline) {
      await until(async () => (await b.rows()).some(row => row.runId === initial.runId && row.status === "active" && row.revision > 2),
        "baseline stale checkpoint replacing terminal evidence");
    } else {
      await b.click("End Practice Early");
      await b.waitText("Copy or print your report before leaving.");
      assert.equal(await b.visible("Early-stop result saved."), false);
      // Exercise the manual-copy path without writing to the operator's system clipboard.
      await b.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); });
      await b.click("Copy Report");
      await b.waitText("Copy the selected report below manually.");
      const report = await b.evaluate(() => document.querySelector("#piece-practice-report-copy").value);
      assert.match(report, /Practice ended early in measure 1/i);
      assert.match(report, /Restarts: 1/);
      assert.deepEqual((await b.rows()).find(row => row.runId === initial.runId), stored);
    }
    console.log(status, baseline ? "rev 2 silently ignored; stale active rev 3 stored" : "rev 2 conflict shown; later local report preserved; terminal row identical");
    await a.close();
    await b.close();
  }
  if (!baseline) {
    // Let the browser choose the winner when a terminal and an active edit arrive together.
    for (const finish of ["Skip Target", "End Practice Early"]) {
      const { a, b, initial } = await loadTwoWriters();
      await Promise.all([a.click(finish), b.click("Restart Measure")]);
      const conflict = "This run changed elsewhere";
      await until(async () => (await a.visible(conflict)) || (await b.visible(conflict)), "one losing tab");
      const terminalLost = await a.visible(conflict);
      assert.equal(await b.visible(conflict), !terminalLost);
      const saved = (await a.rows()).find(row => row.runId === initial.runId);
      assert.equal(saved.revision, 2);
      assert.equal(saved.status, terminalLost ? "active" : finish === "Skip Target" ? "completed" : "ended-early");
      if (terminalLost) {
        assert.equal(saved.checkpoint.restartEvidence.length, 1);
        // Finalize the active winner so the next race selects only its new seed.
        await b.click("End Practice Early");
        await b.waitText("Early-stop result saved.");
      }
      console.log("Concurrent", finish, "and active checkpoint: one conflict, durable winner", saved.status);
      await a.close();
      await b.close();
    }
    // Restart Chromium with the same profile and the production server offline.
    const owner = await tab();
    await owner.navigate();
    await owner.click("Staff Builder");
    await owner.click("Practice Writer study");
    await owner.click("Start Practice");
    await owner.click("Restart Measure");
    await until(async () => (await owner.rows()).some(row => row.status === "active" && row.checkpoint.restartEvidence.length === 1), "checkpoint");
    const active = (await owner.rows()).find(row => row.status === "active");
    const exited = once(browser, "exit");
    await send("Browser.close");
    await exited;
    offline = true;
    browser = launch();
    const recovered = await tab();
    await recovered.navigate();
    assert.ok(await recovered.evaluate(() => Boolean(navigator.serviceWorker.controller)), "offline page is service-worker controlled");
    await recovered.click("Staff Builder");
    await recovered.waitText("Last completed practice");
    await recovered.waitText("Ended early in measure 1");
    await recovered.click("Resume Practice");
    await recovered.waitText("Restored from the last saved checkpoint");
    await recovered.click("Resume Practice");
    await recovered.click("End Practice Early");
    await recovered.waitText("Early-stop result saved.");
    const terminal = (await recovered.rows()).find(row => row.runId === active.runId);
    assert.equal(terminal.status, "ended-early");
    assert.deepEqual(terminal.checkpoint.restartEvidence, active.checkpoint.restartEvidence);
    assert.deepEqual(terminal.sourceScore, active.sourceScore);
    console.log("Offline browser restart and resume committed the original run ID, snapshot and restart evidence.");
  }
}

try {
  const downloads = path.join(profile, "downloads");
  if (flags.includes("--storage-failures") || flags.includes("--blocked-site-data")) {
    await mkdir(downloads);
    await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  }
  if (flags.includes("--contrast") || flags.includes("--contrast-zoom")) {
    const { verifyContrast } = await import("./contrast.mjs");
    await verifyContrast({ tab, until, score, profile, baseline, zoom: flags.includes("--contrast-zoom") });
  } else if (flags.includes("--repertoire-print") || flags.includes("--native-repertoire-preview")) {
    const { verifyRepertoirePrint } = await import("./repertoire-print.mjs");
    await verifyRepertoirePrint({ tab, until, send, score, profile, baseline, native: flags.includes("--native-repertoire-preview"), goOffline: () => { offline = true; } });
  } else if (flags.includes("--freeplay-playback")) {
    const { verifyFreeplayPlayback } = await import("./freeplay-playback.mjs");
    await verifyFreeplayPlayback({ tab, baseline });
  } else if (flags.includes("--audio-controls")) {
    const { verifyAudioControls } = await import("./audio-controls.mjs");
    await verifyAudioControls({ tab, until, baseline });
  } else if (flags.includes("--library-keyboard")) {
    const { verifyLibraryKeyboard } = await import("./library-keyboard.mjs");
    await verifyLibraryKeyboard({ tab, until, score });
  } else if (flags.includes("--pitch-integrity")) {
    const { verifyPitchIntegrity } = await import("./pitch-integrity.mjs");
    await verifyPitchIntegrity({ tab, until, score, baseline, goOffline: () => { offline = true; } });
  } else if (flags.includes("--melody-pitch-review")) {
    const { verifyMelodyPitchReview } = await import("./melody-evidence.mjs");
    await verifyMelodyPitchReview({ tab });
  } else if (flags.includes("--melody-evidence")) {
    const { verifyMelodyEvidence } = await import("./melody-evidence.mjs");
    await verifyMelodyEvidence({ tab, until, profile, baseline });
  } else if (flags.includes("--history-profile")) {
    const { verifyHistory } = await import("./history-retrieval.mjs");
    await verifyHistory({ tab, until, profile, large: flags.includes("--large"), checkWriters: flags.includes("--history-writers"), goOffline: () => { offline = true; } });
  } else if (flags.includes("--retained-midi")) {
    const { verifyRetainedMidi } = await import("./retained-midi.mjs");
    await verifyRetainedMidi({ tab, until, events, baseline });
  } else if (flags.includes("--notation")) {
    const { verifyNotation } = await import("./notation-rendering.mjs");
    await verifyNotation({ tab, until, events, score, profile, baseline });
  } else if (performanceRun) {
    const { measureLoading, measureEntryNetwork } = await import("./application-loading.mjs");
    const measurements = entryNetwork ? await measureEntryNetwork({ tab, until }) : await measureLoading({ tab, until, url, send, events });
    const output = path.join(profile, entryNetwork ? "entries.json" : "loading.json");
    await writeFile(output, JSON.stringify(measurements, null, 2));
    console.log("Performance sample", output);
  } else if (upgrade) {
    const { verifyUpgrade } = await import("./application-loading.mjs");
    const previousRoot = root;
    const candidateRoot = path.resolve(upgrade.slice("--upgrade-to=".length));
    await verifyUpgrade({ tab, until, serveCandidate: candidate => { root = candidate ? candidateRoot : previousRoot; } });
  } else if (flags.includes("--loading-lifecycle")) {
    const { verifyLoading } = await import("./application-loading.mjs");
    await verifyLoading({ tab, until, send, events, url, root, goOffline: () => { offline = true; } });
  } else if (flags.includes("--blocked-site-data")) {
    const { verifyBlockedSiteData } = await import("./storage-failures.mjs");
    await verifyBlockedSiteData({ tab, until, downloads });
  } else if (flags.includes("--storage-failures")) {
    const { verifyStorageFailures } = await import("./storage-failures.mjs");
    await verifyStorageFailures({ tab, until, downloads, baseline, goOffline: () => { offline = true; } });
  } else if (flags.includes("--feature-recovery")) {
    const { verifyFeatureRecovery } = await import("./feature-recovery.mjs");
    await verifyFeatureRecovery({ tab, until, score, baseline, setImprovFault: value => { improvFault = value; }, goOffline: () => { offline = true; } });
  } else if (flags.includes("--dialogs")) {
    const { verifyReportDialogs } = await import("./report-dialogs.mjs");
    await verifyReportDialogs({ tab, until, score, baseline });
  } else if (flags.includes("--migration-errors")) {
    const { verifyInvalidMigration } = await import("./library-migration.mjs");
    await verifyInvalidMigration({ tab, until });
  } else if (flags.includes("--library")) {
    const { verifyLibraryWriters } = await import("./library-writers.mjs");
    await verifyLibraryWriters({ tab, until, baseline, legacyStorage: baseline || flags.includes("--legacy-storage"), historical: Number(flags.find(flag => flag.startsWith("--historical="))?.split("=")[1] ?? Number(flags.includes("--historical"))), presetRounds: baseline ? 1 : 40, restartOffline: async () => {
      const exited = once(browser, "exit");
      await send("Browser.close");
      await exited;
      offline = true;
      browser = launch();
    } });
  } else await verifyPiecePracticeWriters();
} finally {
  browser.kill();
  server.closeAllConnections();
  server.close();
}
