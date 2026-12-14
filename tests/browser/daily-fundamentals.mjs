// Run from the repository root after pnpm build. CHROME_PATH may point to a local Chromium binary.
import assert from "node:assert/strict";
import { verifyFundamentalsReliability } from "./fundamentals-reliability.mjs";
import { measure, ratio } from "./contrast.mjs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const directory = ".dev/qa-runs";
await mkdir(directory, { recursive: true });
const ownership = process.argv.includes("--daily-ownership");
const piano = ownership || process.argv.includes("--midi-piano") || process.argv.includes("--midi-single");
const single = process.argv.includes("--midi-single");
const reliability = process.argv.includes("--technique-reliability");
const technique = reliability || process.argv.includes("--technique");
const run = await mkdtemp(path.join(directory, piano ? "piano-" : technique ? "technique-" : "fundamentals-"));
console.log("Evidence:", path.resolve(run));
const profile = path.resolve(run, "profile");
const buildRoot = path.resolve(process.env.PRELUDE_QA_DIST ?? "dist");
const buildIndexSha256 = createHash("sha256").update(await readFile(path.join(buildRoot, "index.html"))).digest("hex");
let offline = false;
const server = createServer(async (req, res) => {
  if (offline) { req.socket.destroy(); return; }
  const pathname = new URL(req.url, "http://localhost").pathname;
  const root = buildRoot;
  const file = path.resolve(root, pathname.replace(/^\/prelude\//, "") || "index.html");
  if (!file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".webmanifest": "application/manifest+json", ".png": "image/png", ".wav": "audio/wav" };
    res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/prelude/`;
const paths = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"];
const chrome = spawn(paths.find(p => p && existsSync(p)), ["--headless=new", "--enable-automation", "--enable-devtools-pwa-handler", "--bypass-os-integration-for-testing",
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-first-run", "--disable-extensions", "--no-proxy-server",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"],
  { windowsHide: true, stdio: "ignore" });
const exceptions = [];
const sockets = [];
async function until(action, label, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const value = await action();
      if (value) return value;
    } catch (error) {
      if (!/target navigated|context was destroyed|Cannot find context/i.test(error.message)) throw error;
    }
    await delay(50);
  }
  throw Error("Timed out waiting for " + label);
}
async function protocol(ws) {
  const s = new WebSocket(ws);
  sockets.push(s);
  await new Promise((resolve, reject) => { s.onopen = resolve; s.onerror = reject; });
  let id = 0;
  const pending = new Map();
  let install;
  // Resume a new standalone target only after its Web MIDI double is in place.
  // This exercises the very first app document, before any reload.
  call.onAttach = handler => { install = handler; };
  s.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Target.attachedToTarget" && m.params.waitingForDebugger && install) {
      const invoke = (method, params) => call(method, params, m.params.sessionId);
      void install(invoke).catch(e => exceptions.push(e.message)).finally(() => invoke("Runtime.runIfWaitingForDebugger"));
    }
    if (m.method === "Runtime.exceptionThrown") exceptions.push(m.params.exceptionDetails);
    if (m.method === "Page.javascriptDialogOpening") void call("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    const answer = pending.get(m.id);
    if (answer) { clearTimeout(answer.timer); pending.delete(m.id); m.error ? answer.reject(Error(m.error.message)) : answer.resolve(m.result); }
  };
  function call(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      const timer = setTimeout(() => { pending.delete(request); reject(Error("Chromium timed out on " + method)); }, 15000);
      pending.set(request, { resolve, reject, timer }); s.send(JSON.stringify({ method, params, id: request, sessionId }));
    });
  }
  return call;
}
function keyboard(twoPorts) {
  const port = Object.assign(new EventTarget(), { id: "keys", name: "QA piano", state: "connected" });
  const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) });
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
  if (twoPorts) {
    const other = Object.assign(new EventTarget(), { id: "other", name: "QA organ", state: "connected" });
    access.inputs.set(other.id, other);
    window.midi = (id, ...data) => access.inputs.get(id).dispatchEvent(
      Object.assign(new Event("midimessage"), { data: Uint8Array.from(data) }));
    window.plug = (id, connected) => {
      access.inputs.get(id).state = connected ? "connected" : "disconnected";
      access.dispatchEvent(new Event("statechange"));
    };
  }
  window.keys = {
    play(notes, down = true, stamp, velocity = 80) {
      for (const n of notes) {
        const e = Object.assign(new Event("midimessage"), { data: Uint8Array.of(down ? 144 : 128, n, down ? velocity : 0) });
        if (stamp !== undefined) Object.defineProperty(e, "timeStamp", { value: stamp });
        port.dispatchEvent(e);
      }
    },
    connect(connected) { port.state = connected ? "connected" : "disconnected"; access.dispatchEvent(new Event("statechange")); },
  };
  // Observe the real audio schedule so deterministic attacks exercise the native clock, metronome and timing windows.
  const Native = window.AudioContext;
  window.AudioContext = class extends Native {
    constructor(...args) { super(...args); window.readingAudio = this; this.starts = []; }
    createOscillator() {
      const node = super.createOscillator(), start = node.start.bind(node);
      node.start = t => { this.starts.push(t); return start(t); };
      return node;
    }
  };
  localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
}
let cdp, browser, port, pageUrl;
const evaluate = async (fn, ...args) => {
  const expression = typeof fn === "string" ? fn : `(${fn})(${args.map(a => JSON.stringify(a)).join(",")})`;
  const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const body = () => evaluate("document.body.innerText");
const visible = (label, wait) => until(async () => (await body()).includes(label), label, wait);
async function click(label) {
  const p = await until(() => evaluate(async name => {
    const b = [...document.querySelectorAll("button")].find(b => !b.disabled && b.checkVisibility() && (b.getAttribute("aria-label") ?? b.textContent.trim()) === name);
    if (!b) return null;
    b.scrollIntoView({ block: "center", inline: "nearest" });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = b.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
    return b.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
  }, label), label);
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...p, button: "left", clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...p, button: "left", clickCount: 1 });
}
async function screenshot(name, width, height) {
  await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
  assert.ok(await evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page fits " + width);
  const shot = await cdp("Page.captureScreenshot", { format: "png" });
  await writeFile(path.join(run, name + ".png"), Buffer.from(shot.data, "base64"));
}
async function usePage(ws) {
  cdp = await protocol(ws);
  await cdp("Page.enable"); await cdp("Runtime.enable"); await cdp("Page.bringToFront");
  const source = piano ? `(${(await import("./midi-piano.mjs")).instrument})(${single});` : `(${keyboard})(${reliability});`;
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source });
}
const notes = pitches => evaluate(ns => { keys.play(ns); keys.play(ns, false); }, pitches);
const endpoints = () => fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const results = [];
function pass(name) { results.push(name); console.log("Passed", name); }
async function verifyOrdinarySession() {
  await cdp("Page.navigate", { url }); await click("Daily Fundamentals");
  await visible("Begin Daily Fundamentals");
  await evaluate(async () => { await navigator.serviceWorker.ready; });
  if (await evaluate(() => [...document.querySelectorAll("button")].some(b => b.textContent === "Later"))) await click("Later");
  await screenshot("landing", 1440, 900);
  await click("Begin Daily Fundamentals"); await visible("Connect your MIDI piano"); await click("Connect MIDI");
  await visible("Play the dark note."); await notes([61]); await visible("Try that target again.");
  await notes([60]); await visible("1 of 15 notes");
  await evaluate(() => keys.connect(false)); await visible("Connect your MIDI piano");
  await evaluate(() => keys.connect(true)); await visible("Play the dark note.");
  await notes([62]); await visible("2 of 15 notes"); pass("single-action start, correction and physical-port hotplug");
  await click("Free Play"); await notes([64]); await click("Daily Fundamentals"); await click("Resume Daily Fundamentals");
  await evaluate(() => keys.play([64], false)); await visible("2 of 15 notes");
  await notes([64]); await visible("3 of 15 notes");
  await cdp("Page.reload"); await click("Resume Daily Fundamentals"); await click("Connect MIDI"); await visible("Play the dark note.");
  await visible("3 of 15 notes"); pass("mode ownership, release fence and reload recovery");
  await screenshot("mechanics", 1366, 768);
  for (const n of [65,67,69,71,72,71,69,67,65,64,62,60]) await notes([n]);
  await click("Next exercise"); await visible("0 of 10 notes");
  await evaluate(() => keys.play([60], true, 1)); await visible("0 of 10 notes");
  await screenshot("recognition-mobile", 390, 844);
  for (const n of [60,64,62,65,64,67,65,62,60,64]) await notes([n]);
  await click("Next exercise"); await visible("0 of 4 chords");
  await notes([60,64,68]); await visible("Try that target again."); await visible("0 of 4 chords");
  const chords = [[60,64,67],[65,69,72],[67,71,74],[60,64,67]];
  for (const [i, chord] of chords.entries()) { await notes(chord); await visible((i+1) + " of 4 chords"); }
  await click("Next exercise"); await visible("Start count-in");
  await screenshot("morning-prelude", 1366, 768);
  await notes([60]); await click("Start count-in");
  async function playReading() {
    await visible("Count in · Beat");
    await evaluate(() => {
      const audio = window.readingAudio, downbeat = audio.starts[0] + 4;
      for (const [beat, n] of [[0,60],[1,64],[2,67],[4,65],[5,62],[6,60]]) {
        function deliver() {
          if (audio.state === "closed") return;
          const remaining = (downbeat + beat + .025 - audio.currentTime) * 1000;
          if (remaining > 0) setTimeout(deliver, Math.min(20, remaining));
          else { keys.play([n]); keys.play([n], false); }
        }
        deliver();
      }
    });
  }
  await playReading(); await visible("1 of 2 readings");
  await click("Play again with count-in"); await playReading(); await visible("2 of 2 readings");
  await click("Review session"); await visible("Session finished");
  await visible("12 pitches matched"); await visible("12 on time"); await screenshot("summary", 1366, 850);
  await click("Finish"); await visible("Session 2 of 7"); pass("four completed categories, two genuinely timed readings and curriculum advancement");
  await click("Begin Daily Fundamentals"); await visible("0 of 15 notes"); await notes([48]); await visible("1 of 15 notes");
  await visible("Recommended practice time reached", 130000);
  const warning = await evaluate(measure, '.df-note[role="status"]', "text");
  assert.ok(ratio(warning.fg, warning.bg) >= warning.required);
  console.log("Soft time warning", warning, ratio(warning.fg, warning.bg));
  await screenshot("soft-warning", 1366, 850);
  await notes([50]); await visible("2 of 15 notes");
  await click("Continue to Next Exercise"); await visible("0 of 10 notes"); await notes([52]); await visible("1 of 10 notes");
  await click("End session early"); await click("End and review");
  for (const outcome of ["Moved on","Interrupted","Not attempted"]) await visible(outcome);
  await click("Finish"); await visible("Begin Daily Fundamentals"); await visible("Session 2 of 7"); await click("Session history"); await visible("Ended early");
  await evaluate(() => document.querySelector('button[aria-label^="View session"]').click()); await visible("2 of 15 notes");
  await click("Back to history"); await click("Back to Daily Fundamentals");
  pass("real two-minute boundary, continuing with MIDI, moving on, early termination and history detail");
  await evaluate(async () => { await navigator.serviceWorker.ready; });
  await browser("PWA.install", { manifestId: url, installUrlOrBundleUrl: url });
  await browser("PWA.changeAppUserSettings", { manifestId: url, displayMode: "standalone" });
  const before = new Set((await endpoints()).map(p => p.id));
  offline = true; await browser("PWA.launch", { manifestId: url });
  const app = await until(async () => (await endpoints()).find(p => p.type === "page" && p.url === url && !before.has(p.id)), "installed offline window");
  await usePage(app.webSocketDebuggerUrl);
  assert.ok(await evaluate(() => matchMedia("(display-mode: standalone)").matches && !!navigator.serviceWorker.controller));
  await cdp("Network.enable"); await cdp("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await cdp("Page.reload"); await click("Begin Daily Fundamentals"); await click("Connect MIDI"); await visible("Play the dark note.");
  await notes([48]); await visible("1 of 15 notes"); await click("End session early"); await click("End and review"); await visible("1 of 15 notes");
  pass("installed standalone launch with origin unavailable, offline MIDI practice and save");
  await click("Finish");
  await evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.failJournalWrites = true;
    window.abortedJournalWrites = 0;
    IDBObjectStore.prototype.put = function(value, ...args) {
      if (this.name === "journal" && window.failJournalWrites) {
        this.transaction.addEventListener("abort", () => window.abortedJournalWrites++);
        this.transaction.abort(); return;
      }
      return put.call(this, value, ...args);
    };
  });
  await click("Begin Daily Fundamentals"); await visible("Progress is only in this tab.");
  await notes([48]); await visible("1 of 15 notes"); await click("Retry save");
  await until(() => evaluate(() => window.abortedJournalWrites >= 2), "second aborted transaction");
  await evaluate(() => { window.failJournalWrites = false; }); await click("Retry save");
  await until(async () => !(await body()).includes("Progress is only in this tab."), "durable retry");
  await click("End session early"); await click("End and review"); await click("Finish");
  pass("aborted IndexedDB transactions, repeated retry and preservation of the newest evidence");
  // Directly select two late-curriculum score fixtures after all end-to-end and history checks.
  // Their prerequisite outcomes are fixture data and are excluded from performance assertions.
  for (const [position, title, file] of [[20,"Two rocking beats","compound-meter"],[27,"Lamplight Reprise","grand-staff"]]) {
    await evaluate(async pos => {
      await new Promise((resolve, reject) => {
        const open = indexedDB.open("prelude-daily-fundamentals-v1", 1); open.onerror = reject;
        open.onsuccess = () => {
          const db = open.result, tx = db.transaction("journal","readwrite"), store = tx.objectStore("journal"), read = store.get("sessions");
          read.onsuccess = () => {
            const j = read.result, week = Math.floor(pos/7)+1, day = pos%7+1;
            j.position = pos; j.revision++;
            j.active = { id: "notation-fixture-" + pos, curriculum: "fundamentals-v1", position: pos, cycle: 1,
              started: new Date().toISOString(), ended: null, advanced: false, index: 3,
              results: [0,1,2,3].map(i => ({ assignmentId: `fundamentals-v1-w${week}-s${day}-${i+1}`, outcome: i === 3 ? "Active" : "Moved on", earned: 0, errors: 0, elapsedMs: i === 3 ? 0 : 120000, readings: [] })) };
            store.put(j,"sessions");
          };
          tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = reject;
        };
      });
    }, position);
    await cdp("Page.reload"); await click("Resume Daily Fundamentals"); await click("Connect MIDI"); await visible("Start count-in");
    await visible(title); assert.equal(await evaluate(() => document.querySelectorAll(".df-score svg").length), 4);
    await screenshot(file, file === "grand-staff" ? 1024 : 390, file === "grand-staff" ? 768 : 844);
    await click("End session early"); await click("End and review"); await click("Finish");
  }
  pass("compound-meter and coordinated grand-staff notation in the installed app");
}
try {
  port = await until(async () => { try { return Number((await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); } catch { return null; } }, "Chromium debugging port");
  const version = await fetch(`http://127.0.0.1:${port}/json/version`).then(r => r.json());
  browser = await protocol(version.webSocketDebuggerUrl);
  const downloads = path.resolve(run, "downloads");
  await mkdir(downloads);
  await browser("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  pageUrl = (await endpoints()).find(p => p.type === "page").webSocketDebuggerUrl;
  await usePage(pageUrl);
  const main = cdp;
  if (piano) {
    const { verifyPiano } = await import("./midi-piano.mjs");
    await verifyPiano({ single, ownership, baseline: process.argv.includes("--baseline"), url, evaluate, click, visible, until, screenshot, pass,
      browser, endpoints, usePage, offline: () => { offline = true; }, cdp: (...args) => cdp(...args) });
  } else if (technique) {
    const { verifyTechnique } = await import("./technique.mjs");
    await verifyTechnique({ reliability, url, evaluate, click, visible, until, screenshot, pass, browser, endpoints, usePage,
      offline: () => { offline = true; }, cdp: (...args) => cdp(...args) });
  } else if (!process.argv.includes("--reliability-only")) await verifyOrdinarySession();
  offline = false;
  cdp = main;
  await cdp("Page.bringToFront");
  const newTab = async () => {
    const { targetId } = await browser("Target.createTarget", { url: "about:blank" });
    const target = await until(async () => (await endpoints()).find(p => p.id === targetId), "second tab");
    await usePage(target.webSocketDebuggerUrl);
    return cdp;
  };
  const select = async connection => { cdp = connection; await cdp("Page.bringToFront"); };
  const readRecoveryDownload = () => until(async () => {
    const file = path.join(downloads, "daily-fundamentals-recovery.json");
    return existsSync(file) && await readFile(file, "utf8");
  }, "downloaded recovery JSON");
  if (!technique && !piano) await verifyFundamentalsReliability({ url, main, newTab, select, evaluate, visible, until, notes, click, screenshot, pass, readRecoveryDownload,
    navigate: next => cdp("Page.navigate", { url: next }), reload: () => cdp("Page.reload") },
    process.argv.includes("--departures-only"));
  assert.deepEqual(exceptions, []);
  await writeFile(path.join(run, "results.json"), JSON.stringify({ browser: version.Browser, buildIndexSha256, results, exceptions }, null, 2));
} catch (error) {
  if (cdp) console.error(await body().catch(() => ""), exceptions);
  throw error;
} finally {
  sockets.forEach(s => s.close()); chrome.kill(); server.closeAllConnections(); server.close();
}
