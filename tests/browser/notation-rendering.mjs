import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";

function annotatedScore(base, count) {
  const measures = Array.from({ length: count }, (_, i) => ({
    id: "bar-" + i, events: [
      { ...base.measures[0].events[0], id: "note-" + i, pitches: [
        { id: "c-" + i, letter: "C", octave: 4, accidental: "natural", midiNumber: 60 },
        { id: "fs-" + i, letter: "F", octave: 4, accidental: "sharp", midiNumber: 66 },
      ] },
      { ...base.measures[0].events[1], id: "rest-" + i },
    ],
  }));
  return { ...base, id: "e4-" + count, title: count + " bar study", measures,
    annotations: measures.flatMap((m, i) => [
      { id: "mark-" + i, kind: "study-note", anchor: { kind: "measure", measureId: m.id }, text: "Listen to bar " + (i + 1) },
      { id: "lyric-" + i, kind: "lyric-cue", anchor: { kind: "event", eventId: m.events[0].id }, text: i % 2 ? "ring" : "Sing" },
    ]) };
}

// Runs in the inspected document. Count root SVG insertions independently of renderer timing.
function observe() {
  let seed = 42;
  Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const port = Object.assign(new EventTarget(), { id: "qa-keys", name: "QA keys", state: "connected", type: "input" });
  const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) });
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
  window.note = (midi, velocity) => port.dispatchEvent(Object.assign(new Event("midimessage"), { data: new Uint8Array([0x90, midi, velocity]) }));
  window.confirm = () => true;
  window.frame = () => new Promise(requestAnimationFrame);
  window.paint = async () => { await window.frame(); await window.frame(); };
  window.markerPositions = () => [...document.querySelectorAll(".staff-builder-study-annotation-marker")]
    .map(el => [el.ariaLabel, el.style.left, el.style.top]);
  window.resetSample = () => { window.sample = { calls: {}, engravingMs: 0, svg: 0, blockingMs: 0, start: performance.now() }; };
  window.resetSample();
  window.reportNotationTiming = (name, ms) => {
    const s = window.sample;
    s.calls[name] = (s.calls[name] ?? 0) + 1;
    s.engravingMs += ms;
  };
  new MutationObserver(records => {
    for (const event of records) for (const node of event.addedNodes) {
      if (node.localName === "svg" && node.querySelector(".vf-stave")) window.sample.svg++;
    }
  }).observe(document, { subtree: true, childList: true });
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) if (entry.startTime >= window.sample.start) window.sample.blockingMs += Math.max(0, entry.duration - 50);
  }).observe({ type: "longtask", buffered: true });
}

async function resumeAfterHeadlessPrint(page, until) {
  await until(() => page.evaluate(() => !!window.printedScore), "native print call");
  for (const type of ["rawKeyDown", "keyUp"]) {
    await page.protocol("Input.dispatchKeyEvent", { type, key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 });
  }
  await until(() => page.evaluate(() => !document.querySelector(".staff-builder-print-document")), "released score");
}

// Route only the bundled Bravura face through a paused Chromium request. Its
// actual bytes and the FontFaceSet loading events are still native.
async function verifyDelayedFontPrint({ tab, until, events, piece }) {
  const page = await tab();
  let requestId;
  const pause = event => { requestId = event.requestId; };
  events.once("Fetch.requestPaused", pause);
  try {
    await page.protocol("Page.bringToFront", {});
    await page.protocol("Network.setBypassServiceWorker", { bypass: true });
    await page.protocol("Fetch.enable", { patterns: [{ urlPattern: "*/e4-delayed-bravura.woff2" }] });
    await page.preload(() => {
      window.FontFace = class extends FontFace {
        constructor(family, source, descriptors) {
          if (family === "Bravura") {
            window.bundledFontBody = source.slice(source.indexOf("base64,") + 7, -1);
            source = 'url("/prelude/e4-delayed-bravura.woff2")';
          }
          super(family, source, descriptors);
        }
      };
      const nativePrint = window.print.bind(window);
      window.print = () => {
        const doc = document.querySelector(".staff-builder-print-document");
        window.printedScore = {
          font: [...document.fonts].find(face => face.family === "Bravura").status,
          systems: [...doc.querySelectorAll("[data-staff-builder-system]")].map(el => el.querySelectorAll("svg").length),
          measures: [...doc.querySelectorAll("[data-measure-number-lane]")].map(el => el.textContent),
          staves: doc.querySelectorAll("svg .vf-stave").length,
          lyrics: [...doc.querySelectorAll("svg text")].filter(el => ["Sing", "ring"].includes(el.textContent)).length,
          refreshed: window.pendingPrintRoots.every(svg => !svg.isConnected),
        };
        nativePrint();
      };
    });
    await page.navigate();
    await until(() => requestId, "bundled Bravura request");
    await page.click("Piece Library");
    await page.click("Study View " + piece.title);
    await page.click("Print / Save PDF");
    await page.evaluate(() => [...document.querySelectorAll("dialog:modal button")].find(b => b.textContent === "Print / Save PDF").click());
    await until(() => page.evaluate(() => !!document.querySelector(".staff-builder-print-document svg")), "pending printable engraving");
    const preparing = await page.evaluate(async () => {
      window.pendingPrintRoots = [...document.querySelectorAll(".staff-builder-print-document svg")];
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { font: [...document.fonts].find(face => face.family === "Bravura").status, printed: !!window.printedScore };
    });
    assert.deepEqual(preparing, { font: "loading", printed: false });
    await page.protocol("Fetch.fulfillRequest", { requestId, responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: "font/woff2" }], body: await page.evaluate(() => window.bundledFontBody) });
    await resumeAfterHeadlessPrint(page, until);
    const printed = await page.evaluate(() => window.printedScore);
    assert.equal(printed.font, "loaded");
    assert.equal(printed.refreshed, true);
    assert.ok(printed.systems.length && printed.systems.every(count => count === 1));
    assert.deepEqual(printed.measures, piece.measures.map((_, i) => "Measure " + (i + 1)));
    assert.equal(printed.staves, piece.measures.length * 2);
    assert.equal(printed.lyrics, piece.measures.length);
    return printed;
  } finally {
    events.off("Fetch.requestPaused", pause);
    await page.close();
  }
}

export async function verifyNotation({ tab, until, events, score, profile, baseline }) {
  const page = await tab();
  const { evaluate, protocol, click } = page;
  await protocol("Page.bringToFront", {});
  await protocol("Emulation.setDeviceMetricsOverride", { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
  await protocol("Emulation.setCPUThrottlingRate", { rate: 4 });
  await protocol("Performance.enable", {});
  const result = { browser: (await protocol("Browser.getVersion", {})).product, workloads: {}, memory: [], captures: {} };
  const short = annotatedScore(score, 4), long = annotatedScore(score, 16);
  await page.atOrigin();
  await evaluate(pieces => {
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
    localStorage.setItem("prelude-staff-builder-library-v1", JSON.stringify({ schemaVersion: 4, pieces, practiceMetadataByPieceId: {} }));
  }, [short, long]);
  await page.preload(observe);
  await page.navigate();
  for (const type of ["rawKeyDown", "keyUp"]) await protocol("Input.dispatchKeyEvent", { type, key: "a", code: "KeyA", windowsVirtualKeyCode: 65 });
  const wait = s => until(() => evaluate(selector => !!document.querySelector(selector), s), s);
  const paint = () => evaluate(() => window.paint());
  const cpu = async () => (await protocol("Performance.getMetrics", {})).metrics.find(m => m.name === "ScriptDuration").value * 1000;
  async function sample(name, action) {
    await paint();
    const before = await cpu();
    await evaluate(() => window.resetSample());
    await action();
    await paint();
    result.workloads[name] = await evaluate(() => ({ ...window.sample, elapsed: performance.now() - window.sample.start }));
    result.workloads[name].scriptMs = await cpu() - before;
    console.log(name, JSON.stringify(result.workloads[name]));
  }
  async function snapshot(name, selector) {
    result.captures[name] = await evaluate(async s => {
      await document.fonts.ready;
      const element = document.querySelector(s);
      element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      await window.paint();
      const r = element.getBoundingClientRect();
      return { left: Math.ceil(Math.max(0, r.left)), top: Math.ceil(Math.max(0, r.top)),
        right: Math.floor(Math.min(innerWidth, r.right)), bottom: Math.floor(Math.min(innerHeight, r.bottom)),
        viewBox: element.querySelector("svg").getAttribute("viewBox"), staves: element.querySelectorAll(".vf-stave").length };
    }, selector);
    // Capturing beyond the viewport can resize responsive Study View during capture.
    const image = await protocol("Page.captureScreenshot", { captureBeyondViewport: false, format: "png" });
    await writeFile(path.join(profile, name + ".png"), Buffer.from(image.data, "base64"));
  }
  async function feedback(name, count) {
    await sample(name, () => evaluate(async (n, piece) => {
      const latency = [];
      const started = performance.now();
      const feedback = new MutationObserver(() => {
        if (document.querySelector('[data-highlight-status="incorrect"]')) {
          window.sample.firstIncorrectMs = performance.now() - started;
          feedback.disconnect();
        }
      });
      if (piece) feedback.observe(document.querySelector(".staff-builder-notation-canvas"), { subtree: true, attributes: true, childList: true });
      for (let i = 0; i < n; i++) {
        const start = performance.now();
        window.note(24, 78); await window.paint();
        latency.push(performance.now() - start);
        window.note(24, 0); await window.paint();
      }
      window.sample.inputToPaintMs = latency;
      feedback.disconnect();
    }, count, name === "pieceFeedback"));
  }
  await wait(".music-staff-freeplay svg");
  result.entry = await evaluate(() => document.querySelector('script[type="module"]').src.split("/").pop());
  await click("Connect MIDI");
  await page.waitText("QA keys");
  await sample("freePlayChord", async () => {
    await evaluate(async () => { for (const pitch of [48, 60, 66]) { window.note(pitch, 80); await window.paint(); } });
  });
  await snapshot("grand-staff", ".music-staff-freeplay");
  result.fonts = await evaluate(() => [...document.fonts].filter(f => ["Bravura", "Academico"].includes(f.family)).map(f => [f.family, f.status]));
  assert.ok(result.fonts.length >= 2 && result.fonts.every(([, state]) => state === "loaded"));
  await sample("freePlaySettings", async () => {
    for (let i = 0; i < 6; i++) { await click("Settings"); await click("Close Settings"); }
  });
  const heldLabel = await evaluate(() => document.querySelector(".music-staff-freeplay").ariaLabel);
  await click("Focus Staff");
  for (const value of ["light", "dark"]) {
    await protocol("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });
    await paint();
    assert.equal(await evaluate(() => document.querySelector(".music-staff-freeplay").ariaLabel), heldLabel);
  }
  await click("Exit Focus Staff");
  await evaluate(() => { for (const pitch of [48, 60, 66]) window.note(pitch, 0); });
  await click("Flashcards"); await wait(".music-staff svg");
  await feedback("flashcardFeedback", 12);
  await click("Sequences"); await wait(".sequence-notation svg");
  await feedback("sequenceFeedback", 12);
  await click("Piece Library");
  const study = "Study View " + long.title;
  await wait('[aria-label="Study View 16 bar study"]');
  async function enterStudy() { await click(study); await wait(".staff-builder-study-annotation-marker"); }
  await sample("initialStudy", enterStudy);
  await sample("studySelection", () => evaluate(async () => {
    for (let i = 0; i < 16; i++) {
      const marker = document.querySelectorAll(".staff-builder-study-annotation-marker")[i % 2];
      if (!marker) throw Error("Missing study annotation marker on selection " + i);
      marker.click(); await window.paint();
      const selected = document.querySelector('.staff-builder-study-annotation-marker[aria-pressed="true"]');
      if (!selected || selected.ariaLabel !== marker.ariaLabel) throw Error("Selection failed for " + marker.ariaLabel + ", selected " + selected?.ariaLabel);
    }
  }));
  await snapshot("study-system", "[data-staff-builder-system]");
  const oldWidth = await evaluate(() => document.querySelector("[data-staff-builder-system] svg").getAttribute("viewBox"));
  await sample("studyResize", async () => {
    await protocol("Emulation.setDeviceMetricsOverride", { width: 660, height: 920, deviceScaleFactor: 1, mobile: false });
    await until(() => evaluate(w => document.querySelector("[data-staff-builder-system] svg").getAttribute("viewBox") !== w, oldWidth), "responsive staff");
  });
  assert.equal(await evaluate(() => document.querySelectorAll(".staff-builder-study-annotation-marker").length), long.measures.length);
  await protocol("Emulation.setDeviceMetricsOverride", { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
  await click("Exit Study View");
  async function memory() {
    await paint();
    await protocol("HeapProfiler.collectGarbage", {});
    result.memory.push({ ...(await protocol("Memory.getDOMCounters", {})), used: (await protocol("Runtime.getHeapUsage", {})).usedSize,
      survivingRoots: await evaluate(() => window.oldRoots?.filter(ref => ref.deref()).length ?? 0) });
  }
  await memory();
  for (let i = 0; i < 8; i++) {
    await enterStudy();
    await evaluate(() => {
      (window.oldRoots ??= []).push(new WeakRef(document.querySelector("[data-staff-builder-system] svg")));
      window.beforeFault = window.markerPositions();
    });
    await click("Exit Study View");
    if (i === 3 || i === 7) await memory();
  }
  assert.equal(result.memory.at(-1).survivingRoots, 0);
  // Fail one actual system engraving in the disposable document and exercise A8.
  await evaluate(() => {
    const create = document.createElementNS.bind(document);
    document.createElementNS = function(ns, name, ...rest) {
      const firstSystem = name === "svg" && document.querySelector("[data-staff-builder-system] svg");
      if (firstSystem) {
        window.partialSystem = firstSystem;
        document.createElementNS = create;
        throw Error("Test SVG allocation failure");
      }
      return create(ns, name, ...rest);
    };
  });
  await click(study); await page.waitText("Study View encountered an error");
  assert.equal(await evaluate(() => window.partialSystem?.isConnected), false);
  await click("Retry"); await wait(".staff-builder-study-annotation-marker");
  assert.ok(await evaluate(() => [...document.querySelectorAll("[data-staff-builder-system]")].every(system =>
    system.querySelectorAll("svg").length === 1 && system.querySelector("svg .vf-stave"))));
  assert.deepEqual(await evaluate(() => window.markerPositions()), await evaluate(() => window.beforeFault));
  await click("Exit Study View");
  await click("Practice " + short.title); await click("Start Practice");
  await wait(".staff-builder-event-highlight");
  await feedback("pieceFeedback", 96);
  await snapshot("piece-feedback", ".staff-builder-notation-presentation");
  assert.ok(await evaluate(() => !!document.querySelector('[data-highlight-status="incorrect"]')));
  await click("End Practice Early");
  await page.waitText("Early-stop result saved.");
  result.mistakes = await evaluate(() => Number([...document.querySelectorAll("dt")].find(el => el.textContent === "Mistakes").nextElementSibling.textContent));
  assert.equal(result.mistakes, 96, "each attack reached the saved practice report");
  await click("Piece Library"); await click("Practice " + short.title);
  await evaluate(() => [...document.querySelectorAll("label")].find(l => l.textContent.trim() === "Continuous tempo").control.click());
  const selectKeys = async () => {
    await evaluate(() => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Connect MIDI" && b.checkVisibility())?.click());
    await wait('option[value="qa-keys"]');
    await evaluate(() => {
      const select = document.querySelector('option[value="qa-keys"]').parentElement;
      select.value = "qa-keys"; select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  await selectKeys();
  await click("Prepare Range"); await page.waitText("Ready — Begin Count-in");
  await evaluate(() => { window.note(60, 80); window.note(60, 0); });
  await click("Ready — Begin Count-in");
  await page.waitText("Playing");
  await sample("continuousCursor", () => evaluate(async () => {
    const cursor = document.querySelector('[data-testid="continuous-playhead"]');
    const original = cursor.style.left;
    for (let i = 0; i < 16; i++) await window.paint();
    if (!cursor.isConnected || cursor.style.left === original) throw Error("Continuous playhead did not advance");
  }));
  await click("Stop Attempt");
  await page.waitText("Result saved locally");
  await click("Improv");
  await wait(".improv-live svg");
  await evaluate(() => {
    const title = [...document.querySelectorAll("label")].find(l => l.textContent.includes("New piece title")).control;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(title, "E4 collection");
    title.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Create collection");
  await selectKeys();
  await click("Start Take"); await click("Pause"); await click("Resume");
  await evaluate(async () => {
    for (let i = 0; i < 24; i++) { window.note(60 + i % 12, 80); await window.paint(); window.note(60 + i % 12, 0); await window.paint(); }
  });
  await click("Stop Take"); await page.waitText("Saved locally");
  await evaluate(() => { [...document.querySelectorAll("summary")].find(el => el.textContent.includes("Take history")).parentElement.open = true; });
  await click("Review Take 1"); await wait('input[aria-label="Review time position"]');
  await sample("savedImprov", () => evaluate(async () => {
    const slider = document.querySelector('input[aria-label="Review time position"]');
    const staff = slider.parentElement.parentElement.querySelector("svg[role=img]");
    if (!staff?.querySelector("[data-pitch]")) throw Error("Missing saved performance");
    if (Number(slider.max) < 100) throw Error("Take too short to scrub");
    for (let i = 0; i < 8; i++) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, i % 2 ? slider.max : slider.min);
      slider.dispatchEvent(new Event("input", { bubbles: true })); await window.paint();
    }
    if (!staff.isConnected || Number(slider.value) === 0) throw Error("Saved performance did not scrub in place");
  }));
  await click("Melody"); await wait(".melody-reading-measure svg");
  await click("Ready — Begin Count-in");
  await wait('.melody-reading-cursor[data-cursor-tick]:not([data-preparing])');
  await sample("melodyCursor", () => evaluate(async () => {
    const cursor = document.querySelector(".melody-reading-cursor");
    const tick = cursor.dataset.cursorTick;
    for (let i = 0; i < 12; i++) await window.paint();
    if (!cursor.isConnected || cursor.dataset.cursorTick === tick) throw Error("Melody cursor did not advance");
  }));
  await wait(".melody-results .staff-builder-notation-foreground svg");
  await sample("melodyResultSettings", async () => {
    for (let i = 0; i < 6; i++) { await click("Settings"); await click("Close Settings"); }
  });
  for (const name of ["freePlaySettings", "flashcardFeedback", "sequenceFeedback", "studySelection", "pieceFeedback", "melodyResultSettings"]) {
    assert.equal(result.workloads[name].svg > 0, baseline, name);
  }
  assert.ok(result.workloads.pieceFeedback.firstIncorrectMs > 0);
  assert.equal(result.workloads.continuousCursor.svg, 0);
  assert.equal(result.workloads.savedImprov.svg, 0);
  assert.equal(result.workloads.melodyCursor.svg, 0);
  assert.equal(result.workloads.freePlayChord.svg, 3);
  assert.ok(result.workloads.initialStudy.svg > 0 && result.workloads.studyResize.svg > 0);
  if (result.workloads.freePlayChord.calls.renderGrandStaffHeldNotes) {
    for (const [name, workload] of Object.entries(result.workloads)) {
      const engravings = Object.values(workload.calls).reduce((total, calls) => total + calls, 0);
      assert.equal(engravings, workload.svg, name + " engraved roots");
    }
  } else {
    await click("Piece Library");
    await enterStudy();
    await click("Print / Save PDF");
    await wait("dialog:modal");
    await evaluate(() => {
      const print = window.print.bind(window);
      window.print = () => {
        const doc = document.querySelector(".staff-builder-print-document");
        window.printedScore = {
          measures: [...doc.querySelectorAll("[data-measure-number-lane]")].map(label => label.textContent),
          staves: doc.querySelectorAll("svg .vf-stave").length,
          lyrics: [...doc.querySelectorAll("svg text")].filter(el => ["Sing", "ring"].includes(el.textContent)).length,
        };
        print();
      };
      [...document.querySelectorAll("dialog:modal button")].find(b => b.textContent === "Print / Save PDF").click();
    });
    await resumeAfterHeadlessPrint(page, until);
    result.printedScore = await evaluate(() => window.printedScore);
    assert.deepEqual(result.printedScore.measures, long.measures.map((_, i) => "Measure " + (i + 1)));
    assert.equal(result.printedScore.staves, long.measures.length * 2);
    assert.equal(result.printedScore.lyrics, long.measures.length);
    if (!baseline) result.delayedPrint = await verifyDelayedFontPrint({ tab, until, events, piece: long });
  }
  const output = path.join(profile, "notation.json");
  await writeFile(output, JSON.stringify(result, null, 2));
  console.log("Notation results and screenshots:", output);
  await page.close();
}
