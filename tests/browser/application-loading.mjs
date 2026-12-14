import assert from "node:assert/strict";
import { once } from "node:events";
import { journalDb } from "./fundamentals-reliability.mjs";
import { setTimeout as delay } from "node:timers/promises";

const freePlay = '.freeplay-task-actions';
const destinations = [
  ["Practice Sessions", "practice-session", 'section[aria-labelledby="practice-sessions-title"]'],
  ["Piece Library", "piece-library", "#staff-builder-library-title"],
  ["Piano Rolodex", "piano-rolodex", "#rolodex-workspace-title"],
  ["Staff Builder", "staff-builder", ".staff-builder-setup"],
  ["Melody", "melody", ".melody-header"],
  ["Ear Training", "ear-training", ".ear-training-header"],
  ["Chromatic Tuner", "tuner", "#tuner-title"],
  ["MIDI Diagnostic", "midi-diagnostic", "#midi-diagnostic-inputs"],
  ["Flashcards", "flashcards", ".flashcard-header"],
  ["Sequences", "sequence", "[data-sequence-presentation]"],
  ["Improv", "improv", "#improv-title"],
];

function seed() {
  localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
  localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
}

// Collected in the document. Worker requests and CPU are outside this target.
function observeStartup() {
  window.loadingSample = { opens: [], reads: [], longTasks: [] };
  const sample = window.loadingSample;
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function(...args) { sample.opens.push(args[0]); return open.apply(this, args); };
  for (const method of ["get", "getAll"]) {
    const read = IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method] = function(...args) {
      sample.reads.push(this.transaction.db.name + "/" + this.name + "/" + method);
      return read.apply(this, args);
    };
  }
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) sample.longTasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: "longtask", buffered: true });
  const observer = new MutationObserver(() => {
    if (!document.querySelector('.freeplay-task-actions') || !document.querySelector('button[aria-label*=", MIDI "]') || !document.querySelector('.practice-stage svg')) return;
    observer.disconnect();
    requestAnimationFrame(() => requestAnimationFrame(() => { sample.usable = performance.now(); }));
  });
  observer.observe(document, { childList: true, subtree: true });
}

async function enter(page, label, selector) {
  return page.evaluate(async (name, ready) => {
    const button = [...document.querySelectorAll("nav button")].find(b => (b.getAttribute("aria-label") ?? b.textContent.trim()) === name);
    const start = performance.now();
    button.click();
    while (!document.querySelector(ready)?.checkVisibility() || button.getAttribute("aria-pressed") !== "true") {
      if (performance.now() - start > 5000) throw Error("Feature did not open: " + name);
      await new Promise(requestAnimationFrame);
    }
    await new Promise(requestAnimationFrame);
    return performance.now() - start;
  }, label, selector);
}

export async function measureLoading({ tab, until, url, send, events }) {
  const seedTab = await tab();
  await seedTab.atOrigin();
  await seedTab.evaluate(seed);
  await seedTab.close();
  const result = { startup: {}, entries: {} };
  for (const visit of ["cold", "warm"]) {
    const page = await tab();
    await page.protocol("Page.bringToFront", {});
    await page.protocol("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.protocol("Performance.enable", {});
    await page.preload(observeStartup);
    const trace = [];
    const collect = ({ value }) => { for (const event of value) trace.push(event); };
    events.on("Tracing.dataCollected", collect);
    await send("Tracing.start", { categories: "v8,disabled-by-default-v8.compile,blink.user_timing,devtools.timeline", transferMode: "ReportEvents" });
    await page.protocol("Page.navigate", { url });
    await until(() => page.evaluate(() => Boolean(window.loadingSample?.usable)), "painted Free Play keyboard and staff");
    // Include mount effects, IndexedDB callbacks and Workbox registration.
    await delay(500);
    await page.evaluate(() => performance.mark("prelude-sample-end").startTime);
    const { metrics } = await page.protocol("Performance.getMetrics", {});
    const flushed = once(events, "Tracing.tracingComplete");
    await send("Tracing.end");
    await flushed;
    events.off("Tracing.dataCollected", collect);
    const marker = trace.find(e => e.name === "prelude-sample-end");
    assert.ok(marker);
    const compileEvents = trace.filter(e => e.pid === marker.pid && e.ts <= marker.ts
      && e.dur && /compil|pars.*background/i.test(e.name));
    const times = Object.fromEntries(metrics.map(m => [m.name, m.value]));
    assert.ok(Number.isFinite(times.ScriptDuration));
    result.startup[visit] = await page.evaluate(() => ({
      ...window.loadingSample, controlled: !!navigator.serviceWorker.controller,
      js: performance.getEntriesByType("resource").filter(e => new URL(e.name).pathname.endsWith(".js")).map(e => ({
        file: new URL(e.name).pathname.split("/").at(-1), raw: e.decodedBodySize, encoded: e.encodedBodySize, transfer: e.transferSize,
      })),
    }));
    // Nested V8 slices overlap. Count their union per thread, including
    // background streaming parse. Exclude sibling processes and the worker.
    const threads = new Map();
    for (const event of compileEvents.filter(e => e.tid === marker.tid || e.name === "v8.parseOnBackground")) {
      const intervals = threads.get(event.tid) ?? [];
      intervals.push([event.ts, event.ts + event.dur]);
      threads.set(event.tid, intervals);
    }
    let compileUs = 0;
    for (const intervals of threads.values()) {
      let end = 0;
      for (const [start, stop] of intervals.sort((a, b) => a[0] - b[0])) {
        compileUs += Math.max(0, stop - Math.max(start, end));
        end = Math.max(end, stop);
      }
    }
    Object.assign(result.startup[visit], { compileMs: compileUs / 1000, scriptMs: times.ScriptDuration * 1000,
      compileSlices: [...new Set(compileEvents.map(e => e.name))] });
    assert.ok(compileUs > 0, "V8 trace includes parse/compile slices");
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (visit === "warm") {
      assert.ok(result.startup.warm.controlled);
      // Same order and warm offline cache for both builds. The first entry loads
      // the module in this document; returning to Free Play closes ordinary modes.
      for (const [label, , selector] of destinations) {
        const times = [];
        for (let i = 0; i < 2; i++) {
          times.push(await enter(page, label, selector));
          await enter(page, "Free Play", freePlay);
        }
        result.entries[label] = times;
      }
    }
    await page.close();
  }
  return result;
}

async function coldPage(tab) {
  const page = await tab();
  await page.protocol("Page.bringToFront", {});
  await page.protocol("Network.enable", {});
  await page.protocol("Network.setCacheDisabled", { cacheDisabled: true });
  await page.protocol("Network.setBypassServiceWorker", { bypass: true });
  await page.preload(() => {
    Object.defineProperty(navigator, "serviceWorker", { value: undefined });
    window.captureRequests = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.captureRequests++;
      throw new Error("Unexpected capture on startup");
    };
    window.freePlayMounted = false;
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType === 1 && (node.matches(".freeplay-task-actions") || node.querySelector(".freeplay-task-actions"))) window.freePlayMounted = true;
      }
    }).observe(document, { childList: true, subtree: true });
  });
  return page;
}

export async function verifyLoading({ tab, until, send, events, url, root, goOffline }) {
  const { readdir } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const setup = await tab();
  await setup.atOrigin();
  await setup.evaluate(seed);
  const waitView = (page, selector) => until(() => page.evaluate(s => document.querySelector(s)?.checkVisibility(), selector), selector);
  const initial = await coldPage(tab);
  await initial.preload(observeStartup);
  await initial.navigate();
  await waitView(initial, freePlay);
  await initial.evaluate(() => { document.querySelector('button[aria-label$=", MIDI 60"]').click(); });
  assert.equal(await initial.evaluate(() => document.querySelector('button[aria-label$=", MIDI 60"]').getAttribute("aria-pressed")), "true");
  assert.deepEqual(await initial.evaluate(() => window.loadingSample.opens), []);
  assert.equal(await initial.evaluate(() => !!document.querySelector("#practice-sessions-title")), false);
  const startup = await initial.evaluate(() => performance.getEntriesByType("resource")
    .map(e => new URL(e.name).pathname.split("/").at(-1)).filter(file => file.endsWith(".js")));
  assert.ok(startup.some(file => file.startsWith("vexflow-")), "Free Play has its notation renderer");
  assert.ok(startup.every(file => /^(index-|vexflow-|workbox-window\.)/.test(file)), "Unexpected startup modules: " + startup);

  const paused = once(events, "Fetch.requestPaused", { signal: AbortSignal.timeout(10000) });
  await initial.protocol("Fetch.enable", { patterns: [{ urlPattern: "*staff-builder-session-*.js" }] });
  await initial.click("Piece Library");
  const [{ requestId }] = await paused;
  await initial.click("Free Play");
  await initial.protocol("Fetch.continueRequest", { requestId });
  await initial.protocol("Fetch.disable", {});
  await until(() => initial.evaluate(() => performance.getEntriesByType("resource").some(e => /\/staff-builder-session-.*\.js$/.test(e.name))), "late score module");
  await initial.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await initial.evaluate(() => document.querySelector(".freeplay-task-actions")?.checkVisibility()));
  assert.deepEqual(await initial.evaluate(() => window.loadingSample.opens), []);
  await initial.click("Staff Builder");
  await waitView(initial, ".staff-builder-setup");
  assert.equal(await initial.evaluate(() => document.getElementById("score-workspace-title").textContent), "Staff Builder");
  assert.deepEqual(await initial.evaluate(() => JSON.parse(localStorage.getItem("prelude-practice-setup-destination"))),
    { schemaVersion: 1, section: "piece-library" });
  await initial.close();
  console.log("Free Play accepted input without opening IndexedDB. Navigation superseded a pending score import.");

  // U11 remembers Piece Library when the user leaves the editor as their last destination.
  const restoredScores = await coldPage(tab);
  await restoredScores.preload(() => {
    const editor = ".staff-builder-setup, #staff-builder-workspace-title";
    window.staffBuilderMounted = false;
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType === 1 && (node.matches(editor) || node.querySelector(editor))) window.staffBuilderMounted = true;
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await restoredScores.navigate();
  await waitView(restoredScores, "#staff-builder-library-title");
  assert.equal(await restoredScores.evaluate(() => document.querySelector('nav button[aria-pressed="true"]')?.textContent.trim()), "Piece Library");
  assert.equal(await restoredScores.evaluate(() => window.staffBuilderMounted || window.freePlayMounted), false);
  await restoredScores.close();

  for (const [label, key, selector] of destinations.filter(([, key]) => key !== "staff-builder")) {
    await setup.evaluate(section => localStorage.setItem("prelude-practice-setup-destination", JSON.stringify({ schemaVersion: 1, section })), key);
    const page = await coldPage(tab);
    await page.navigate();
    if (key === "flashcards" || key === "sequence") {
      await page.waitText("Start " + label);
      assert.equal(await page.evaluate(s => !!document.querySelector(s), selector), false);
      await page.click("Start " + label);
    }
    await waitView(page, selector);
    assert.equal(await page.evaluate(() => window.freePlayMounted), false, "Direct remembered entry: " + label);
    assert.equal(await page.evaluate(() => window.captureRequests), 0, "Explicit recording start: " + label);
    if (key !== "practice-session") assert.equal(await page.evaluate(() => !!document.querySelector("#practice-sessions-title")), false);
    await page.close();
  }
  console.log("All remembered destinations opened directly from a cold document, including both explicit Start screens.");

  await setup.evaluate(() => localStorage.removeItem("prelude-practice-setup-destination"));
  await verifyWeeklyMidi(tab, until);
  await setup.evaluate(() => localStorage.removeItem("prelude-practice-setup-destination"));
  await setup.navigate();
  await setup.evaluate(async () => { await navigator.serviceWorker.ready; });
  const assets = (await readdir(join(root, "assets"))).filter(file => /\.(?:js|wav)$/.test(file));
  const cached = await setup.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  for (const asset of assets) assert.ok(cached.includes("/prelude/assets/" + asset), "Installed cache missing " + asset);
  await send("PWA.install", { manifestId: url, installUrlOrBundleUrl: url });
  try {
    await send("PWA.changeAppUserSettings", { manifestId: url, displayMode: "standalone" });
    await setup.close();
    goOffline();
    const launch = async () => {
      const targets = async () => (await send("Target.getTargets")).targetInfos;
      const existing = new Set((await targets()).map(target => target.targetId));
      await send("PWA.launch", { manifestId: url });
      // Chromium can return the tab target. Page and Runtime live on its page target.
      let target;
      await until(async () => {
        target = (await targets()).find(t => !existing.has(t.targetId) && t.type === "page" && t.url === url);
        return !!target;
      }, "new installed application page");
      const app = await tab(target.targetId);
      await app.protocol("Page.bringToFront", {});
      await until(() => app.evaluate(() => matchMedia("(display-mode: standalone)").matches && !!navigator.serviceWorker.controller), "installed offline app");
      return app;
    };
    const app = await launch();
    await waitView(app, freePlay);
    // Force subsequent module fetches through the installed worker and cache storage.
    await app.protocol("Network.enable", {});
    await app.protocol("Network.setCacheDisabled", { cacheDisabled: true });
    await app.protocol("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    for (const [label, , selector] of destinations) {
      for (let visit = 0; visit < 2; visit++) {
        await enter(app, label, selector);
        await enter(app, "Free Play", freePlay);
      }
    }
    await enter(app, "Melody", ".melody-header");
    await app.close();
    const restored = await launch();
    await restored.waitText("Ready to start.");
    assert.ok(await restored.evaluate(() => document.querySelector(".melody-header")?.checkVisibility()));
    await restored.close();
    console.log("Installed standalone PWA launched with the origin unavailable, opened every mode twice, and relaunched into remembered Melody. Cached JS and WAV assets:", assets.length);
  } finally {
    await send("PWA.uninstall", { manifestId: url });
  }
}

// Cold startup on a limited connection, followed by independent first
// destinations with the same link and an empty document module map.
export async function measureEntryNetwork({ tab, until }) {
  const setup = await tab();
  await setup.atOrigin();
  await setup.evaluate(seed);
  const connection = { offline: false, latency: 40, downloadThroughput: 1250000, uploadThroughput: 1250000 };
  await setup.protocol("Page.bringToFront", {});
  await setup.protocol("Emulation.setCPUThrottlingRate", { rate: 4 });
  await setup.protocol("Network.enable", {});
  await setup.protocol("Network.emulateNetworkConditions", connection);
  await setup.preload(observeStartup);
  await setup.navigate();
  await until(() => setup.evaluate(() => Boolean(window.loadingSample?.usable)), "Free Play on limited connection");
  const startupMs = await setup.evaluate(() => window.loadingSample.usable);
  await setup.evaluate(async () => { await navigator.serviceWorker.ready; });
  const result = {};
  for (const [name, , selector] of destinations) {
    const page = await coldPage(tab);
    await page.protocol("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.navigate();
    await until(() => page.evaluate(() => !!document.querySelector(".music-staff-freeplay svg path")), "engraved Free Play staff");
    await page.protocol("Network.emulateNetworkConditions", connection);
    await page.evaluate(() => performance.clearResourceTimings());
    const first = await enter(page, name, selector);
    const bytes = await page.evaluate(() => performance.getEntriesByType("resource").filter(e => e.name.endsWith(".js"))
      .reduce((total, e) => total + e.encodedBodySize, 0));
    await enter(page, "Free Play", freePlay);
    const repeat = await enter(page, name, selector);
    result[name] = { first, repeat, bytes };
    await setup.evaluate(() => localStorage.removeItem("prelude-practice-setup-destination"));
    await page.close();
  }
  await setup.close();
  return { startupMs, entries: result };
}

// Exercise the real provider and Weekly executor with only the hardware port substituted.
async function verifyWeeklyMidi(tab, until) {
  const page = await coldPage(tab);
  await page.preload(() => {
    const input = Object.assign(new EventTarget(), { id: "e1-keys", name: "E1 keys", state: "connected" });
    const access = Object.assign(new EventTarget(), { inputs: new Map([[input.id, input]]) });
    window.midiRequests = 0;
    Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => { window.midiRequests++; return access; } });
    window.playNote = (note, velocity) => input.dispatchEvent(Object.assign(new Event("midimessage"), { data: new Uint8Array([0x90, note, velocity]) }));
  });
  await page.navigate();
  await page.click("Connect MIDI");
  await page.waitText("E1 keys");
  const middleC = 'button[aria-label$=", MIDI 60"]';
  const playC = async () => {
    await page.evaluate(() => window.playNote(60, 80));
    await until(() => page.evaluate(s => document.querySelector(s)?.getAttribute("aria-pressed") === "true", middleC), "standalone MIDI note-on");
    await page.evaluate(() => window.playNote(60, 0));
    await until(() => page.evaluate(s => document.querySelector(s)?.getAttribute("aria-pressed") === "false", middleC), "standalone MIDI release");
  };
  await playC();
  await page.click("Practice Sessions");
  await page.click("Import Weekly Program");
  await page.evaluate(() => {
    const field = document.querySelector("dialog textarea");
    const program = {
      format: "prelude-weekly-practice", schemaVersion: 2, programId: "entry-qa", revision: 1,
      title: "Entry study", instructions: "Read two notes.", week: { startsOn: "sunday", datePolicy: "local-at-attempt-start" },
      exercises: [{ id: "notes", type: "note-recognition", label: "Read notes", staff: "treble", noteCategories: ["naturals"], showTargetName: true, target: { correctAnswers: 2 } }],
      suggestedRotation: [{ day: "monday", exerciseIds: ["notes"] }],
    };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, JSON.stringify(program));
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("Validate and preview");
  await page.click("Save program");
  await page.click("Entry study · Revision 1");
  await page.click("Practice current revision");
  await page.evaluate(() => [...document.querySelectorAll("label")].find(label => label.textContent === "Read notes").control.click());
  await page.click("Prepare selected exercises");
  await page.click("Start selected exercise");
  await until(() => page.evaluate(() => {
    const target = [...document.querySelectorAll('[aria-label="Active Practice Session"] .flashcard-practice-stage p')]
      .map(p => p.textContent.trim()).find(text => /^[A-G]\d$/.test(text));
    if (!target) return false;
    const midi = (Number(target[1]) + 1) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[target[0]];
    window.weeklyQueue = document.querySelector('[aria-label="Weekly program practice"]');
    window.playNote(midi, 80);
    window.playNote(midi, 0);
    return true;
  }), "play the hosted target");
  await page.waitText("1 / 2 correct");
  for (let trip = 0; trip < 20; trip++) {
    await page.click("Free Play");
    await playC();
    await page.click("Practice Sessions");
    await page.waitText("Saved attempt: interrupted");
    assert.ok(await page.evaluate(() => document.querySelector('[aria-label="Weekly program practice"]') === window.weeklyQueue
      && !document.querySelector('[aria-label="Active Practice Session"]')));
  }
  assert.equal(await page.evaluate(() => window.midiRequests), 1);
  const records = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("prelude-practice-attempts");
      open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const read = db.transaction("records").objectStore("records").getAll();
        read.onsuccess = () => resolve(read.result.map(r => [r.closed, r.outcome, r.prescribedUnits, r.bonusUnits]));
        read.onerror = () => reject(read.error);
      });
    } finally { db.close(); }
  });
  assert.deepEqual(records, [[true, "interrupted", 1, 0]]);
  await page.close();
  console.log("One MIDI connection served Free Play and the weekly exercise. Twenty returns retained the queue and its single interrupted 1/2 attempt.");
}

export async function verifyUpgrade({ tab, until, serveCandidate }) {
  const acknowledgment = () => JSON.parse(localStorage.getItem("prelude-app-updates-last-seen-v1"));
  const installer = await tab();
  await installer.navigate();
  await installer.waitText("What's New in Prelude v");
  const releases = [
    { version: "2.9.37", id: "2026-11-30-feature-recovery", sequence: 32 },
    { version: "2.9.38", id: "2026-12-01-feature-loading", sequence: 33,
      announcement: "Free Play opens faster. Other practice modes load when you choose them and remain available offline after installation." },
    { version: "2.9.39", id: "2026-12-01-notation-rendering", sequence: 34,
      announcement: "Sheet music stays in place as you practice. Note feedback and Study View annotations update without redrawing unchanged notes." },
    { version: "2.9.40", id: "2026-12-01-retained-legacy-midi", sequence: 35,
      announcement: "You can visit Free Play and return to your legacy Practice Session with the same target, progress and MIDI keyboard ready to play." },
    { version: "2.9.41", id: "2026-12-01-practice-history", sequence: 36,
      announcement: "Weekly Practice history opens faster when you have many saved attempts. Removing a passage from a large Piano Rolodex is quicker, too." },
    { version: "2.9.42", id: "2026-12-01-melody-capture", sequence: 37,
      announcement: "Melody records dense MIDI passages more efficiently. If too many notes arrive in one phrase, practice stops and you can review the notes it captured." },
    { version: "2.9.43", id: "2026-12-01-pitch-integrity", sequence: 38,
      announcement: "Staff Builder flags notes that look different from the pitch practice expects. Choose which pitch to keep, then save the correction before practicing." },
    { version: "2.9.44", id: "2026-12-01-library-keyboard", sequence: 39,
      announcement: "Piano Rolodex keeps your place when a passage leaves the list. You can close a Weekly Program import while it saves and see the result in the library." },
    { version: "2.9.45", id: "2026-12-02-audio-controls", sequence: 40,
      announcement: "Free Play and Sequences now show only the sound controls they support. Volume labels focus the correct slider when a Practice Session stays open in the background. In Weekly Programs, earlier revisions stay available for preview when you save a newer one." },
    { version: "2.9.46", id: "2026-12-02-melody-pitch-review", sequence: 41,
      announcement: "Melody review and practice reports now show whether you mastered a trial’s pitches on the first reading or on a retry. Timing and movement scores are shown separately." },
    { version: "2.9.47", id: "2026-12-02-freeplay-playback", sequence: 42,
      announcement: "Free Play now triggers each virtual note once per activation, including quick repeats and notes played together." },
    { version: "2.9.48", id: "2026-12-03-repertoire-print", sequence: 43,
      announcement: "Repertoire printing now starts with the title and opening music. Choose Ink saver for lighter practice copies, or keep Standard for high-contrast scores." },
    { version: "2.9.49", id: "2026-12-10-daily-fundamentals", sequence: 44,
      announcement: "Daily Fundamentals brings four weeks of guided piano practice to Prelude. Press Begin for a scale or arpeggio, a reading exercise, chord changes, and a short original piece. Your progress saves locally, so you can resume an interrupted session and practice offline." },
    { version: "2.9.50", id: "2026-12-12-practice-readability", sequence: 45,
      announcement: "Practice buttons, selected settings and keyboard focus are easier to see. Free Play keeps held notes and controls in view, and Daily Fundamentals makes upcoming notes and progress clearer on small screens." },
    { version: "2.9.51", id: "2026-12-12-scales-technique", sequence: 46,
      announcement: "Scales & Technique lets you play scales, arpeggios and a traveling Scale Crawl straight through. Follow the score, shape a crescendo and review your timing, touch and articulation. Calibrate your MIDI piano and revisit performances offline." },
    { version: "2.9.52", id: "2026-12-13-midi-piano", sequence: 47,
      announcement: "Prelude remembers your preferred MIDI piano across practice activities. Daily Fundamentals and Scales & Technique use your established piano connection without repeated device selection." },
  ];
  const heading = await installer.evaluate(() => document.querySelector("dialog[open] section h3")?.textContent);
  const previousIndex = releases.findIndex(release => heading === "What's New in Prelude v" + release.version);
  assert.ok(previousIndex >= 0 && previousIndex + 1 < releases.length, "Expected a supported upgrade baseline, saw " + heading);
  const previous = releases[previousIndex], next = releases[previousIndex + 1];
  await installer.waitText("What's New in Prelude v" + previous.version);
  await installer.click("Got it");
  assert.deepEqual(await installer.evaluate(acknowledgment), { id: previous.id, sequence: previous.sequence });
  await installer.evaluate(async () => { await navigator.serviceWorker.ready; });
  await installer.close();
  const page = await tab();
  await page.protocol("Page.bringToFront", {});
  await page.navigate();
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller));
  const oldEntry = await page.evaluate(() => document.querySelector("script[type=module]").src);
  const hasPreviewSession = next.sequence === 44 && await page.evaluate(() =>
    [...document.querySelectorAll("nav button")].some(button => button.textContent.trim() === "Daily Fundamentals"));
  async function playFundamentals(resume, pitch, count) {
    await page.click("Daily Fundamentals");
    await page.click(resume ? "Resume Daily Fundamentals" : "Begin Daily Fundamentals");
    await page.evaluate(() => {
      const input = Object.assign(new EventTarget(), { id: "upgrade-piano", name: "Upgrade piano", state: "connected" });
      const access = Object.assign(new EventTarget(), { inputs: new Map([[input.id, input]]) });
      Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
      window.strikeKey = note => {
        for (const v of [80, 0]) input.dispatchEvent(Object.assign(new Event("midimessage"), { data: new Uint8Array([144, note, v]) }));
      };
    });
    await page.click("Connect MIDI"); await page.waitText("Play the dark note.");
    await page.evaluate(note => window.strikeKey(note), pitch);
    await page.waitText(count + " of 15 notes");
    await until(async () => (await page.evaluate(journalDb))?.active?.results[0].earned === count, "durable MIDI unit");
    return (await page.evaluate(journalDb)).active.id;
  }
  if (next.sequence === 47) {
    // 2.9.51 Continuous saved this schema. Preserve it across activation and rollback.
    await page.evaluate(() => localStorage.setItem("prelude-continuous-midi-input-v1",
      JSON.stringify({ version: 1, input: { id: "B", name: "Shared piano" } })));
    await page.preload(() => {
      const ports = ["A", "B"].map(id => [id, Object.assign(new EventTarget(), { id, name: "Shared piano", state: "connected" })]);
      const access = Object.assign(new EventTarget(), { inputs: new Map(ports) });
      Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
    });
  }
  const previewId = hasPreviewSession ? await playFundamentals(false, 60, 1) : null;
  await page.click("Practice Sessions");
  await page.waitText("Legacy Practice Sessions (V1)");
  await page.evaluate(() => {
    const section = [...document.querySelectorAll("summary")].find(el => el.textContent === "Legacy Practice Sessions (V1)");
    section.parentElement.open = true;
  });
  await page.click("New Preset");
  await page.waitText("Unsaved changes");
  await page.evaluate(() => { window.pendingPreset = document.querySelector('[aria-label="Selected preset"] input'); });
  const waitForUpdate = async candidate => {
    serveCandidate(candidate);
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await until(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), "replacement worker waiting");
  };
  await waitForUpdate(true);
  await page.click("Later");
  await page.click("Update ready");
  await page.evaluate(() => { window.confirm = () => false; });
  await page.click("Reload");
  assert.ok(await page.evaluate(() => window.pendingPreset?.isConnected && window.pendingPreset.value === "New Practice Session"));
  await page.click("Save");
  await until(() => page.evaluate(() => [...document.querySelectorAll("span")].some(el => el.textContent === "Saved" && el.checkVisibility())), "old client committed preset");
  await page.evaluate(() => { window.confirm = () => true; });
  await page.click("Reload");
  await until(() => page.evaluate(previous => {
    const entry = document.querySelector("script[type=module]")?.src;
    return entry && entry !== previous && !!navigator.serviceWorker.controller;
  }, oldEntry), "explicit activation loaded the corrected bundle");
  const newEntry = await page.evaluate(() => document.querySelector("script[type=module]").src);
  await page.waitText("What's New in Prelude v" + next.version);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("dialog[open] section li")].map(el => el.textContent)), [next.announcement]);
  await page.click("Got it");
  const receipt = { id: next.id, sequence: next.sequence };
  assert.deepEqual(await page.evaluate(acknowledgment), receipt);
  await page.waitText("Legacy Practice Sessions (V1)");
  assert.equal(await page.evaluate(() => document.querySelector('[aria-label="Selected preset"] input')?.value), "New Practice Session");
  await page.click("Melody");
  await page.waitText("Ready to start.");
  for (const [candidate, expectedEntry] of [[false, oldEntry], [true, newEntry]]) {
    await waitForUpdate(candidate);
    await page.evaluate(() => { window.confirm = () => true; });
    await page.click("Reload");
    await until(() => page.evaluate(entry => !!navigator.serviceWorker.controller
      && document.querySelector("script[type=module]")?.src === entry, expectedEntry), "expected worker-controlled build");
    await page.waitText("Ready to start.");
    assert.equal(await page.evaluate(() => !!document.querySelector("dialog[open]")), false);
    assert.deepEqual(await page.evaluate(acknowledgment), receipt);
  }
  if (next.sequence === 47) {
    await page.click("MIDI piano"); await page.waitText("Close piano settings");
    await page.evaluate(() => [...document.querySelectorAll("dialog[open] button")].find(b => b.textContent === "Connect MIDI")?.click());
    await until(() => page.evaluate(() => document.querySelector("dialog[open] select")?.value === "B"), "old Continuous preference restored");
    await page.click("Close piano settings");
    console.log("The 2.9.51 Continuous preference selected the second of two equal-name ports after activation, rollback and return.");
  }
  if (next.sequence === 44) {
    const earned = hasPreviewSession ? 2 : 1;
    const attemptId = await playFundamentals(hasPreviewSession, hasPreviewSession ? 62 : 60, earned);
    if (hasPreviewSession) {
      assert.equal(attemptId, previewId);
      console.log("The initial Fundamentals preview’s interrupted attempt survived its upgrade and accepted the next MIDI unit.");
    }
    for (const [candidate, expectedEntry] of [[false, oldEntry], [true, newEntry]]) {
      await waitForUpdate(candidate);
      await page.evaluate(() => { window.confirm = () => true; });
      await page.click("Reload");
      await until(() => page.evaluate(entry => !!navigator.serviceWorker.controller
        && document.querySelector("script[type=module]")?.src === entry, expectedEntry), "worker replaced active practice client");
      const { active, history } = await page.evaluate(journalDb);
      assert.equal(active.id, attemptId); assert.equal(active.index, 0);
      assert.equal(active.results[0].earned, earned); assert.deepEqual(history, []);
      assert.deepEqual(await page.evaluate(acknowledgment), receipt);
    }
    await page.click("Daily Fundamentals"); await page.click("Resume Daily Fundamentals"); await page.waitText(earned + " of 15 notes");
    console.log("Interrupted Daily Fundamentals resumed with its original attempt and earned MIDI units after rollback and return.");
  }
  await page.close();
  console.log(`The waiting worker preserved the ${previous.version} preset through canceled Reload. The confirmed upgrade to ${next.version} restored it and offered only entry ${next.sequence}. Rollback and return kept its acknowledgment and reopened Melody awaiting Start.`);
}
