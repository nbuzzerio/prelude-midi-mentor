// Run via daily-fundamentals.mjs --midi-piano, --midi-single or --daily-ownership on a production dist.
// Only substitute the Web MIDI boundary. Keep Permissions, AudioContext, native
// Event.timeStamp, IndexedDB, the service worker and all application paths real.
import assert from "node:assert/strict";
import { journalDb } from "./fundamentals-reliability.mjs";
import { setTimeout as delay } from "node:timers/promises";

export function instrument(single) {
  if (location.origin === "null" || window.qa) return;
  const access = Object.assign(new EventTarget(), { inputs: new Map() });
  const port = (id, name = "CH345 midi 1") => {
    const input = Object.assign(new EventTarget(), { id, name, state: "connected", listeners: new Set() });
    input.addEventListener = (type, fn) => {
      if (type === "midimessage") input.listeners.add(fn);
      EventTarget.prototype.addEventListener.call(input, type, fn);
    };
    input.removeEventListener = (type, fn) => {
      input.listeners.delete(fn);
      EventTarget.prototype.removeEventListener.call(input, type, fn);
    };
    access.inputs.set(id, input);
    access.dispatchEvent(new Event("statechange"));
  };
  const unplug = id => {
    access.inputs.get(id).state = "disconnected";
    access.inputs.delete(id);
    access.dispatchEvent(new Event("statechange"));
  };
  const send = (id, bytes, stamp) => {
    const e = new Event("midimessage");
    Object.defineProperty(e, "data", { value: Uint8Array.from(bytes) });
    if (stamp !== null) Object.defineProperty(e, "timeStamp", { value: stamp });
    access.inputs.get(id).dispatchEvent(e);
    return e.timeStamp;
  };
  window.qa = { port, unplug, send, calls: 0, listeners: () => Array.from(access.inputs.values(), p => p.listeners.size) };
  if (!single) port("A", "CH345 midi 0");
  port("B");
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => {
    qa.calls++;
    if ((await navigator.permissions.query({ name: "midi", sysex: false })).state !== "granted")
      throw new DOMException("MIDI permission denied", "NotAllowedError");
    return access;
  } });
  if (!localStorage.getItem("prelude-staff-builder-library-v1")) {
    const piece={schemaVersion:4,id:"writer-qa",title:"Writer study",tempoBpm:100,
      createdAt:"2026-11-30T12:00:00.000Z",updatedAt:"2026-11-30T12:00:00.000Z",
      initialKeySignatureId:"c-major",initialTimeSignature:"4/4",annotations:[],ties:[],
      measures:[{id:"bar",events:[
        {id:"note",kind:"notes",staff:"treble",startTick:0,rhythm:{status:"final",duration:"whole"},
        pitches:[{id:"pitch",letter:"C",midiNumber:60,accidental:"natural",octave:4}]},
        {id:"rest",kind:"rest",staff:"bass",startTick:0,rhythm:{status:"final",duration:"whole"}}]}]};
    localStorage.setItem("prelude-staff-builder-introduction-dismissed","true");
    localStorage.setItem("prelude-staff-builder-library-v1",JSON.stringify({schemaVersion:4,pieces:[piece],practiceMetadataByPieceId:{}}));
  }
  localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
}

export async function verifyPiano({ single, ownership, baseline, url, evaluate, click, visible, until, screenshot, pass, browser, endpoints, usePage, offline, cdp }) {
  const permission = async setting => {
    for (const sysex of [true, false]) await browser("Browser.setPermission", {
      permission: { name: "midi", sysex }, setting, origin: new URL(url).origin,
    });
  };
  const ready = () => until(() => evaluate(() => qa.listeners().length && qa.listeners().every(n => n === 1)), "one listener per port");
  const stored = () => evaluate(() => JSON.parse(localStorage.getItem("prelude-continuous-midi-input-v1"))?.input?.id);
  const send = (bytes, stamp = null, port = "B") => evaluate((...args) => qa.send(...args), port, bytes, stamp);
  async function key(n, stamp = null, id = "B", velocity = 83) {
    const source = await send([159, n, velocity], stamp, id);
    await delay(25);
    await send([159, n, 0], stamp, id);
    return source;
  }
  async function free(id = "B", stamp = null) {
    await click("Free Play");
    await until(() => evaluate(() => !!document.querySelector(".freeplay-task-actions")), "Free Play loaded");
    for (const held of [true, false]) {
      await send([159,60,held ? 86 : 0], stamp, id);
      await until(() => evaluate(held => [...document.querySelectorAll("button")].some(el =>
        el.checkVisibility() && el.ariaLabel?.endsWith(", MIDI 60") && el.getAttribute("aria-pressed") === String(held)), held), "Free Play held " + held);
    }
  }
  const selection = () => evaluate(() => {
    const el = document.querySelector("dialog[open] select");
    return el && [el.value, el.disabled];
  });
  async function open(id, locked = false) {
    await click("MIDI piano");
    await visible("Close piano settings");
    assert.deepEqual(await selection(), [id, locked]);
  }
  const close = () => click("Close piano settings");
  async function choose(id) {
    await evaluate(id => {
      const select = document.querySelector("dialog[open] select");
      select.value = id;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, id);
    await until(async () => await stored() === id, "saved piano " + id);
    await close();
  }
  const progress = selector => evaluate(selector => document.querySelector(selector + " progress")?.value, selector);
  const start = async () => {
    await click("Start exercise");
    await until(() => evaluate(() => !!document.querySelector(".tc-current")), "score ready");
  };

  await permission(single ? "denied" : "granted");
  await cdp("Page.navigate", { url });
  await click("Free Play");
  await evaluate(async () => { await navigator.serviceWorker.ready; });
  if (await evaluate(() => [...document.querySelectorAll("button")].some(b => b.textContent === "Later"))) await click("Later");
  await click("Connect MIDI");
  if (single) {
    await visible("MIDI permission denied");
    assert.equal(await stored(), undefined);
    await permission("granted");
    await click("MIDI connection failed");
  }
  await ready();
  await free();
  if (ownership) {
    return verifyDailyOwnership({ url, browser, endpoints, usePage, cdp, evaluate, click, visible, until, pass,
      open, close, choose, ready, key, progress, free });
  }
  if (baseline) {
    await click("Daily Fundamentals"); await click("Begin Daily Fundamentals"); await visible("Play the dark note.");
    await key(60); await delay(250);
    assert.equal(await progress(".df-progress"), 0);
    await free(); await click("Scales & Technique"); await visible("Lower tonic register");
    assert.equal(await evaluate(() => document.querySelector('select[aria-label="MIDI input"]').value), "A");
    await start(); await key(48); await delay(250);
    assert.equal(await progress(".tc-position"), 0);
    await click("Stop"); await visible("Performance review"); await free();
    pass("2.9.51 reproduction, silent first port blocks both exercises, Free Play hears second throughout");
    return;
  }
  if (single) {
    await until(async () => await stored() === "B", "automatic sole input");
    await open("B"); await close();
    await permission("denied");
    await cdp("Page.reload"); await visible("Connect MIDI");
    await delay(350);
    assert.equal(await evaluate(() => qa.calls), 0);
    await permission("granted"); await ready();
    await free();
    assert.equal(await evaluate(() => qa.calls), 1);
    await evaluate(() => qa.unplug("B")); await visible("Connect MIDI");
    await evaluate(() => qa.port("B")); await ready(); await free();
    await click("Daily Fundamentals"); await click("Begin Daily Fundamentals"); await visible("Play the dark note.");
    await key(60); await visible("1 of 15 notes");
    pass("sole input, permission denial, deliberate retry, denied reload, automatic grant recovery and hotplug");
    return;
  }

  await click("Daily Fundamentals"); await visible("Choose MIDI piano");
  assert.equal(await stored(), undefined);
  await open(""); await send([254], null, "A"); await key(60);
  await visible("Last note from CH345 midi 1"); await screenshot("ports", 390, 844);
  await key(61, 0); await visible("timestamp may be too early for grading");
  await choose("B");
  await click("Begin Daily Fundamentals"); await visible("Play the dark note.");
  await open("B", true); await close();
  await key(60, 0); await key(60, 1); await key(60, null, "A"); await delay(150);
  assert.equal(await progress(".df-progress"), 0);
  await key(60); await visible("1 of 15 notes");
  await free("B", 0);
  pass("B identified live, Daily accepts B on channel 16, wrong input and stale timestamps earn nothing");
  await click("Scales & Technique"); await click("Calibrate velocity"); await visible("Play three soft");
  await open("B", true); await close();
  for (const v of [29,30,31,64,65,66,99,100,101]) await key(60, null, "B", v);
  await visible("Calibrated · 30 / 65 / 100");
  await start(); await open("B", true); await close();
  await key(48, 0); await key(48, 1); await key(48, null, "A");
  assert.equal(await progress(".tc-position"), 0);
  const source = await key(48);
  await visible("1 of 29");
  await evaluate(() => qa.unplug("B")); await visible("Input disconnected");
  await key(50, null, "A");
  await visible("Saved in History");
  const record = await evaluate(() => new Promise(resolve => {
    const request = indexedDB.open("prelude-technique-v1");
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction("performances").objectStore("performances").getAll();
      read.onsuccess = () => resolve(read.result[0]);
      db.close();
    };
  }));
  assert.equal(record.reason, "Input disconnected");
  assert.equal(record.input.id, "B");
  assert.deepEqual(record.evidence.map(e => e.bytes), [[159,48,83],[159,48,0]]);
  assert.equal(record.evidence[0].source, source);
  assert.ok(record.evidence[0].received >= source);
  assert.equal(record.attacks.length, 1);
  pass("B calibration and assessment, exact bytes and source clock, stale-source rejection and selected-device interruption");

  await click("Return to setup"); await visible("Choose MIDI piano");
  await open(""); await visible("No other port has been substituted"); await close();
  await free("A");
  await evaluate(() => qa.port("B")); await ready();
  await click("Scales & Technique"); await visible("Calibrated · 30 / 65 / 100");
  await evaluate(() => { qa.unplug("B"); qa.port("C"); qa.port("D"); });
  await visible("Choose MIDI piano"); await open("");
  await key(61, null, "C"); await visible("Last note from CH345 midi 1 · C");
  await choose("C"); await visible("Approximate dynamics");
  await evaluate(() => { qa.unplug("C"); qa.port("C", "Different instrument"); });
  await visible("Choose MIDI piano"); await open(""); await close();
  await evaluate(() => { qa.unplug("C"); qa.unplug("D"); qa.port("B"); });
  await open(""); await choose("B");
  pass("other keyboard remains usable in Free Play, exact return, changed ID, duplicate labels, renamed ID and explicit recovery");

  const destinations = [
    ["Flashcards", ".flashcard-header"], ["Sequences", "[data-sequence-presentation]"], ["Melody", ".melody-header"],
    ["Ear Training", ".ear-training-header"], ["Staff Builder", ".staff-builder-setup"],
    ["Practice Sessions", null], ["Piano Rolodex", "#rolodex-workspace-title"],
    ["Piece Library", "#staff-builder-library-title"], ["Improv", "#improv-title"],
    ["MIDI Diagnostic", "#midi-diagnostic-inputs"], ["Free Play", ".freeplay-task-actions"],
  ];
  for (const [label, selector] of destinations) {
    await click(label);
    if (selector) await until(() => evaluate(selector => document.querySelector(selector)?.checkVisibility(), selector), label);
    else await visible("Legacy Practice Sessions (V1)");
    if (label === "Improv") await visible("Selected input connected");
    if (label === "MIDI Diagnostic") { await visible("Detected inputs"); await key(65); }
    await open("B"); await close(); await ready();
    assert.equal(await stored(), "B");
  }
  await click("Piece Library"); await click("Practice Writer study"); await click("Start Practice");
  await visible("End Practice Early"); await delay(300);
  await key(60); await visible("Completed practice saved.");
  await free(); await click("Piece Library"); await click("Practice Writer study"); await visible("Continuous tempo");
  await evaluate(() => [...document.querySelectorAll("label")].find(l => l.innerText.trim() === "Continuous tempo").querySelector("input").click());
  await click("Save to Practice Rolodex"); await visible("I confirm the source");
  await evaluate(() => [...document.querySelectorAll("label")].find(el => el.textContent.includes("I confirm the source")).querySelector("input").click());
  await click("Save Passage"); await visible("Passage saved to Practice Rolodex.");
  await click("Prepare Range"); await visible("No notes received");
  await key(60, null, "A"); await delay(140); await visible("No notes received");
  await key(60); await visible("MIDI received: C4"); await open("B", true); await close();
  await click("Exit Continuous Practice"); await free();
  await click("Piano Rolodex"); await click("Practice Now"); await click("Prepare Saved Passage"); await visible("No notes received");
  await key(60, null, "A"); await delay(140); await visible("No notes received");
  await key(60); await visible("MIDI received: C4"); await open("B", true); await close();
  await click("Exit Continuous Practice"); await free();
  pass("pitch-first completion plus Continuous and saved Rolodex verification on B without a local selector");
  assert.equal(await evaluate(() => qa.calls), 1);
  pass("one shared grant to Web MIDI, one listener per port and persisted choice across the mode circuit");
  await cdp("Page.reload"); await ready(); await free();
  assert.equal(await evaluate(() => qa.calls), 1);
  await click("Daily Fundamentals"); await click("Resume Daily Fundamentals"); await visible("1 of 15 notes");
  await key(62); await visible("2 of 15 notes");
  await click("Scales & Technique"); await visible("Calibrated · 30 / 65 / 100");
  pass("automatic reconnection after reload, Daily progress and per-port calibration retained");

  await browser("PWA.install", { manifestId: url, installUrlOrBundleUrl: url });
  await browser("PWA.changeAppUserSettings", { manifestId: url, displayMode: "standalone" });
  browser.onAttach(async invoke => {
    await invoke("Page.enable");
    await invoke("Page.addScriptToEvaluateOnNewDocument", { source: `(${instrument})(false);`, runImmediately: true });
  });
  await browser("Target.setAutoAttach", { autoAttach: true, flatten: true, waitForDebuggerOnStart: true, filter: [{ type: "page" }] });
  async function launch() {
    const before = new Set((await endpoints()).map(p => p.id));
    await browser("PWA.launch", { manifestId: url });
    const app = await until(async () => (await endpoints()).find(p => p.type === "page" && p.url === url && !before.has(p.id)), "installed window");
    await usePage(app.webSocketDebuggerUrl);
    await until(() => evaluate(() => matchMedia("(display-mode: standalone)").matches && !!navigator.serviceWorker.controller), "standalone controlled");
    await ready(); await visible("Calibrated · 30 / 65 / 100");
    assert.equal(await evaluate(() => qa.calls), 1);
    await open("B"); await close();
    return app.id;
  }
  const first = await launch();
  await browser("Target.closeTarget", { targetId: first });
  await until(async () => !(await endpoints()).some(p => p.id === first), "installed window closed");
  offline(); await launch();
  await browser("Target.setAutoAttach", { autoAttach: false, waitForDebuggerOnStart: false, flatten: true });
  await cdp("Network.enable"); await cdp("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await cdp("Page.reload"); await ready(); await visible("Calibrated · 30 / 65 / 100");
  await start(); await key(48); await visible("1 of 29"); await click("Finish"); await visible("Performance review");
  assert.equal(await evaluate(() => qa.calls), 1);
  await free();
  pass("installed standalone offline relaunch and cold reload recover B without device selection");
}

// Keep both documents visible. Backgrounding Daily intentionally pauses it and
// would test an ordinary departure instead of a peer change during ownership.
async function verifyDailyOwnership({ url, browser, endpoints, usePage, cdp, evaluate, click, visible, until, pass,
  open, close, choose, ready, key, progress, free }) {
  const target = id => until(async () => (await endpoints()).find(p => p.id === id), "window " + id);
  const main = await target((await cdp("Target.getTargetInfo")).targetInfo.targetId);
  const peer = await target((await browser("Target.createTarget", { url: "about:blank", newWindow: true })).targetId);
  await usePage(peer.webSocketDebuggerUrl);
  await cdp("Page.navigate", { url });
  await click("Free Play"); await click("Connect MIDI"); await ready();
  await usePage(main.webSocketDebuggerUrl);
  await evaluate(() => {
    window.changes = [];
    window.hiddenDuringPractice = false;
    document.addEventListener("visibilitychange", () => { if (document.hidden) window.hiddenDuringPractice = true; });
    window.addEventListener("storage", event => {
      if (event.isTrusted && event.key === "prelude-continuous-midi-input-v1") changes.push(JSON.parse(event.newValue).input.id);
    });
  });
  async function peerChoosesA() {
    const before = await evaluate(() => changes.length);
    await usePage(peer.webSocketDebuggerUrl);
    await open("B"); await choose("A");
    await usePage(main.webSocketDebuggerUrl);
    await until(() => evaluate(n => changes.length > n && changes.at(-1) === "A", before), "native peer preference event");
    assert.equal(await evaluate(() => hiddenDuringPractice || document.hidden), false);
    await open("B", true); await close();
  }
  async function unplugB() {
    await evaluate(() => qa.unplug("B"));
    await ready();
    await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  async function verifyWaiting() {
    await open("", true); await visible("CH345 midi 1"); await close();
    await visible("Pause and change piano");
  }
  const durable = () => evaluate(journalDb);
  const reading = async () => (await durable()).active.results[3];
  const countInDisabled = () => evaluate(() => [...document.querySelectorAll("button")].find(b => b.textContent === "Start count-in")?.disabled);

  await click("Daily Fundamentals"); await click("Begin Daily Fundamentals"); await visible("0 of 15 notes");
  await open(""); await choose("B"); await visible("Play the dark note.");
  await key(60); await visible("1 of 15 notes");
  const started = await until(async () => {
    const active = (await durable())?.active;
    return active?.results[0].earned === 1 && active.id;
  }, "first durable grade");
  await peerChoosesA(); await unplugB();
  await key(62, null, "A"); await delay(150);
  const earned = await progress(".df-progress");
  console.log("Accuracy after B disconnected with pending A and D4 from A", earned, "of 15");
  assert.equal(earned, 1, "an unfinished accuracy exercise cannot switch to A");
  await verifyWaiting();
  await evaluate(() => qa.port("B", "Renamed")); await ready(); await key(62); await verifyWaiting();
  await evaluate(() => qa.port("B")); await ready(); await visible("Play the dark note.");
  await key(62); await visible("2 of 15 notes");
  for (const n of [64,65,67,69,71,72,71,69,67,65,64,62,60]) await key(n);
  await visible("Exercise complete."); await open("A"); await close();
  pass("native peer selection waits across disconnect and changed identity, exact reconnect resumes and completion releases");

  await click("Next exercise"); await visible("0 of 10 notes");
  await key(60, null, "A"); await visible("1 of 10 notes");
  await evaluate(() => qa.unplug("A"));
  await click("Pause and change piano"); await visible("Close piano settings"); await choose("B");
  await click("Resume Daily Fundamentals"); await visible("1 of 10 notes");
  await evaluate(() => qa.port("A", "CH345 midi 0")); await ready();
  for (const n of [64,62,65,64,67,65,62,60,64]) await key(n);
  await click("Next exercise"); await visible("0 of 4 chords");
  const chords = [[60,64,67],[65,69,72],[67,71,74],[60,64,67]];
  for (const [i, chord] of chords.entries()) {
    await evaluate(ns => {
      for (const v of [80,0]) for (const n of ns) qa.send("B", [144,n,v], null);
    }, chord);
    await visible((i + 1) + " of 4 chords");
  }
  await click("Next exercise"); await visible("Start count-in");
  assert.equal((await durable()).active.id, started);
  pass("explicit pause, change and resume preserves the same Daily attempt and earned targets");

  await peerChoosesA();
  await key(60); await click("Start count-in"); await visible("Measure 1");
  await key(60); await unplugB(); await verifyWaiting();
  const prefix = await until(async () => {
    const first = (await reading()).readings[0];
    return first?.played === 1 && first;
  }, "durable interrupted reading");
  assert.equal(prefix.finished, false);
  await key(60, null, "A"); await verifyWaiting();
  await evaluate(() => qa.port("B")); await ready(); await visible("Restart the unfinished reading");
  await key(60, null, "A"); assert.equal(await countInDisabled(), true);
  await key(60); await click("Start count-in"); await visible("Measure 1"); await key(60);
  await visible("1 of 2 readings");
  await open("B", true); await close();
  await free("A"); await open("A"); await close();
  await click("Daily Fundamentals"); await click("Resume Daily Fundamentals"); await visible("1 of 2 readings");
  await key(60); assert.equal(await countInDisabled(), true);
  await key(60, null, "A"); await visible("Piano ready.");
  const journal = await durable();
  assert.equal(journal.active.id, started);
  assert.deepEqual(journal.active.results.map(r => r.earned), [15,10,4,1]);
  const readings = journal.active.results[3].readings;
  assert.deepEqual(readings[0], prefix);
  assert.deepEqual(readings.map(r => [r.finished, r.played]), [[false,1],[true,1]]);
  assert.equal(await evaluate(() => hiddenDuringPractice), false);
  pass("reading interruption preserves its prefix, B requires a fresh check, leaving releases to A and retains credit");
}
