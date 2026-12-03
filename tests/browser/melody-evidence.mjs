import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";

// Substitute only the physical port and audio clock. Delivery goes through the application's
// Web MIDI listeners, ownership, recorder, assessment, report UI and deferred feature entry.
function installInputs() {
  const port = Object.assign(new EventTarget(), { id: "e10-piano", name: "Evidence piano", state: "connected" });
  const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) });
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
  window.setMelodyPortConnected = connected => {
    port.state = connected ? "connected" : "disconnected";
    access.dispatchEvent(new Event("statechange"));
  };
  window.melodyTime = 100;
  window.playMelodyNote = (time, pitch) => {
    window.melodyTime = time;
    for (const [status, velocity] of [[0x90, 80], [0x80, 0]]) {
      port.dispatchEvent(Object.assign(new Event("midimessage"), { data: Uint8Array.of(status, pitch, velocity) }));
    }
  };
  const noop = () => {};
  const param = { setValueAtTime: noop, exponentialRampToValueAtTime: noop };
  window.AudioContext = class extends EventTarget {
    get currentTime() { return window.melodyTime; }
    state = "running"; destination = {};
    resume = async () => {}; close = async () => {};
    createGain() { return { gain: param, connect: noop, disconnect: noop }; }
    createOscillator() { return { frequency: param, connect: noop, disconnect: noop, start: noop, stop: noop }; }
  };
  const tasks = [];
  new PerformanceObserver(list => tasks.push(...list.getEntries())).observe({ type: "longtask" });
  window.melodyBlocking = (start, end) => tasks.filter(t => t.startTime >= start && t.startTime < end)
    .reduce((n, task) => n + Math.max(0, task.duration - 50), 0);
  window.melodyBurst = (first, count, total) => {
    const start = performance.now();
    for (let i = first; i < first + count; i++) {
      window.melodyTime = 103.11 + 3.9 * Math.floor(i / 4) * 4 / total;
      const pitch = 60 + i % 7;
      for (const [status, velocity] of [[0x90, 1 + i % 127], [0x80, 0]]) {
        port.dispatchEvent(Object.assign(new Event("midimessage"), { data: Uint8Array.of(status, pitch, velocity) }));
      }
    }
    return performance.now() - start;
  };
}

export async function verifyMelodyEvidence({ tab, until, profile, baseline }) {
  const page = await tab();
  await page.atOrigin();
  await page.evaluate(() => localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 })));
  await page.preload(installInputs);
  await page.navigate();
  await page.protocol("Page.bringToFront", {});
  await page.click("Connect MIDI"); await page.waitText("Evidence piano");
  await page.protocol("Emulation.setCPUThrottlingRate", { rate: 4 });
  const heap = async () => {
    await page.protocol("HeapProfiler.collectGarbage", {});
    return (await page.protocol("Runtime.getHeapUsage", {})).usedSize;
  };
  const startAttempt = async () => {
    await page.evaluate(() => { window.melodyTime = 100; });
    await page.click("Ready — Begin Count-in"); await page.waitText("Count-in");
  };
  const overflow = async () => {
    for (let i = 0; i < 20001; i += 1000) await page.evaluate((i, n) => window.melodyBurst(i, n, 20001), i, Math.min(1000, 20001 - i));
    await page.waitText("20,000");
    assert.equal(await page.evaluate(() => !!document.querySelector(".melody-results")), false);
    assert.ok(await page.evaluate(() => {
      const report = document.querySelector('[aria-label="Interrupted Melody capture"]');
      const heading = report.querySelector("h3");
      return document.activeElement === heading && document.getElementById(heading.getAttribute("aria-describedby")).textContent.includes("received no score")
        && report.querySelectorAll("input").length === 1 && report.textContent.match(/MIDI note \d+/g)?.length === 1;
    }), "focus and the score explanation belong to the bounded interruption inspector");
  };
  const output = { samples: [], retained: [] };
  for (let round = 0; round < 3; round++) {
    await page.click("Melody");
    for (const count of [100, 1000, 5000, 10000, 20000]) {
      await startAttempt();
      const before = await heap(), start = await page.evaluate(() => performance.now());
      let capture = 0;
      for (let first = 0; first < count; first += 1000) {
        capture += await page.evaluate((first, length, total) => window.melodyBurst(first, length, total), first, Math.min(1000, count - first), count);
      }
      const end = await page.evaluate(() => performance.now());
      const growth = await heap() - before;
      const usable = await page.evaluate(() => new Promise(resolve => {
        const start = performance.now();
        const observe = new MutationObserver(() => {
          if (!document.querySelector(".melody-results button")) return;
          observe.disconnect(); requestAnimationFrame(() => resolve(performance.now() - start));
        });
        observe.observe(document.body, { subtree: true, childList: true });
        window.melodyTime = 120;
      }));
      const accepted = await page.evaluate(countAssessedAttacks);
      assert.equal(accepted, count);
      output.samples.push({ count, capture, growth, usable, blocking: await page.evaluate((s, e) => window.melodyBlocking(s, e), start, end) });
      await page.click("Retry Same");
    }
    await startAttempt();
    await page.evaluate(() => window.melodyBurst(0, 1000, 1000));
    await page.click("Free Play"); await page.waitText("Free Play");
    output.retained.push(await heap());
  }
  if (!baseline) {
    await page.click("Melody"); await startAttempt(); await overflow();
    await rememberCapturedPrefix(page);
    await page.protocol("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await page.protocol("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Inspect captured notes");
    await page.evaluate(() => document.querySelector('[aria-label="Interrupted Melody capture"] summary').click());
    await page.waitText("MIDI note 60");
    await page.evaluate(() => {
      const input = document.querySelector('[aria-label="Interrupted Melody capture"] input');
      input.stepUp(19999);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitText("Velocity 61");
    await page.click("Return to settings"); await startAttempt();
    await overflow();
    await rememberCapturedPrefix(page);
    await page.click("Return to settings"); await startAttempt();
    await page.evaluate(() => { window.melodyBurst(0, 200, 200); window.setMelodyPortConnected(false); });
    await page.waitText("Ready — Begin Count-in");
    await page.evaluate(() => window.setMelodyPortConnected(true));
    await startAttempt();
    await page.evaluate(() => { window.melodyBurst(0, 3, 3); window.melodyTime = 120; });
    await page.waitText("Retry Same");
    assert.equal(await page.evaluate(countAssessedAttacks), 3, "fresh attempt after disconnect/reconnect");
    await page.protocol("HeapProfiler.collectGarbage", {});
    assert.deepEqual(await page.evaluate(() => window.melodyPrefixRefs.map(ref => !!ref.deref())), [false, false],
      "both earlier frozen 20,000-attack arrays were released while Melody stayed mounted");
    await verifyTimedInterruptions(page, startAttempt, overflow);
    output.weeklyAfterDeparture = await verifyHostedPrefixes(page, until, startAttempt, overflow);
  }
  const file = path.join(profile, "melody-evidence.json");
  await writeFile(file, JSON.stringify(output, null, 2));
  console.log("Melody MIDI delivery and results verified:", file);
  await page.close();
}

function countAssessedAttacks() {
  const text = document.querySelector(".melody-results").textContent;
  const [, missed, extras] = /Missed: (\d+) · Extra: (\d+)/.exec(text);
  return document.querySelectorAll('[aria-label="Pitch result details"] li').length - Number(missed) + Number(extras);
}

async function verifyTimedInterruptions(page, startAttempt, overflow) {
  await page.evaluate(() => document.querySelector(".melody-result-settings").click());
  await page.evaluate(() => [...document.querySelectorAll("label")].find(label => label.textContent.includes("Continuous Practice")).control.click());
  const completeTrial = async () => {
    await startAttempt();
    await page.evaluate(() => { window.melodyBurst(0, 3, 3); window.melodyTime = 120; });
    await page.waitText("Try Another");
  };
  const nextDiagnostic = async () => {
    await page.evaluate(() => { window.melodyTime = 100; });
    await page.click("Try Another"); await page.waitText("Count-in");
  };
  await completeTrial(); await nextDiagnostic(); await overflow();
  await page.waitText("Diagnostic trial 1 of 1");
  await page.click("New Timed Session"); await completeTrial(); await nextDiagnostic();
  await page.click("Stop Playing"); await page.click("Retry This Melody"); await startAttempt();
  await page.evaluate(() => { window.melodyBurst(0, 3, 3); window.melodyTime = 120; });
  await page.waitText("Original + 1 retry");
  await page.click("Retry This Melody"); await startAttempt(); await overflow();
  await page.waitText("Original + 1 retry"); await page.waitText("Diagnostic trial 1 of 1");
  await page.click("Original"); await page.click("Latest");
}

export async function verifyMelodyPitchReview({ tab }) {
  const page = await tab();
  await page.atOrigin();
  await page.evaluate(() => localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 })));
  await page.preload(installInputs);
  await page.navigate();
  await page.protocol("Page.bringToFront", {});
  await page.click("Connect MIDI"); await page.waitText("Evidence piano");
  // Select a repeatable two-half-note phrase through the normal runtime seed factory.
  await page.evaluate(() => { window.realDateNow = Date.now; Date.now = () => 1796256000275; });
  await page.click("Melody");
  await page.waitText("Continuous Practice");
  await page.evaluate(() => { Date.now = window.realDateNow; });
  await page.evaluate(() => [...document.querySelectorAll("label")].find(label => label.textContent.includes("Continuous Practice")).control.click());
  const startAttempt = async () => {
    await page.evaluate(() => { window.melodyTime = 100; });
    await page.click("Ready — Begin Count-in"); await page.waitText("Count-in");
  };
  await startAttempt();
  await page.evaluate(() => { window.melodyTime = 120; });
  await page.waitText("Try Another");
  await page.evaluate(() => { window.melodyTime = 100; });
  await page.click("Try Another"); await page.waitText("Count-in");
  await page.click("Stop Playing"); await page.waitText("Needs pitch review");
  await page.protocol("Emulation.setDeviceMetricsOverride", { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
  const actionNames = ["Review pitch mistakes", "Needs pitch review", "Next trial needing pitch review"];
  const { nodes: actionsTree } = await page.protocol("Accessibility.getFullAXTree", {});
  for (const name of actionNames) {
    assert.ok(actionsTree.some(node => !node.ignored && node.role.value === "button" && node.name.value === name), name);
    assert.ok(await page.evaluate(name => {
      const button = [...document.querySelectorAll(".melody-timed-session-review button")].find(el => el.textContent === name);
      button.scrollIntoView({ block: "center" });
      const box = button.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(button);
      const lines = [...text.getClientRects()];
      if (!button.disabled) button.focus();
      return (button.disabled || document.activeElement === button) && box.width > 0 && box.left >= 0 && box.right <= 320
        && lines.length > 0 && lines.every(line => line.left >= box.left && line.right <= box.right && line.top >= box.top && line.bottom <= box.bottom);
    }, name), "Readable action at 320 px: " + name);
  }
  const phrase = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Pitch result details"] li')].map(item => {
    const [, beat, half, letter, octave] = /Measure 1, beat (\d)( &)?: missed ([A-G])(\d)/.exec(item.textContent);
    return { beat: Number(beat) - 1 + (half ? 0.5 : 0), pitch: (Number(octave) + 1) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] };
  }));
  assert.deepEqual(phrase.map(note => note.beat), [0, 2]);
  await page.click("Retry This Melody"); await startAttempt();
  await page.evaluate(notes => {
    for (const note of notes) window.playMelodyNote(103.1 + note.beat + 0.6, note.pitch);
    window.melodyTime = 120;
  }, phrase);
  await page.waitText("Original + 1 retry");
  await page.waitText("Pitch mastered on a retry");
  for (const width of [1280, 360, 320]) {
    await page.protocol("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: width < 400 });
    const { nodes } = await page.protocol("Accessibility.getFullAXTree", {});
    const buttons = nodes.filter(node => !node.ignored && node.role.value === "button").map(node => node.name.value);
    assert.ok(buttons.includes("Needs pitch review"));
    assert.ok(buttons.includes("Next trial needing pitch review"));
    const evidence = await page.evaluate(() => {
      const review = document.querySelector(".melody-review-trial");
      const status = review.querySelector("header p.font-semibold");
      const rect = status.getBoundingClientRect();
      const scores = [...review.querySelectorAll(".melody-results-grid")].map(grid =>
        Object.fromEntries([...grid.querySelectorAll("article")].map(el => [el.querySelector("h5").textContent, el.querySelector("strong").textContent])));
      return { status: status.innerText, fits: rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth, scores };
    });
    assert.equal(evidence.status, "Pitch mastered on a retry", JSON.stringify({ phrase, evidence }));
    assert.ok(evidence.fits);
    assert.equal(evidence.scores[0].Pitch, "0%");
    assert.equal(evidence.scores[1].Pitch, "100%");
    assert.equal(evidence.scores[1].Timing, "0%");
    console.log(width, "px Melody repair:", JSON.stringify(evidence.scores));
  }
  await page.click("Retry This Melody"); await startAttempt();
  await page.evaluate(() => { window.melodyTime = 120; });
  await page.waitText("Latest retry scores (earlier pitch mastery retained)");
  assert.equal(await page.evaluate(() => document.querySelector(".melody-review-trial header p.font-semibold").innerText), "Pitch mastered on a retry");
  assert.equal(await page.evaluate(() => document.querySelector("#melody-review-latest-metrics").parentElement.querySelector("article strong").textContent), "0%");
  await page.close();
}

// Keep only weak references to the sealed arrays. Discard the debugger's strong
// handles before restarting, so the later GC check measures application retention.
async function rememberCapturedPrefix(page) {
  const objectGroup = "melody-prefix";
  try {
    const { result } = await page.protocol("Runtime.evaluate", { expression: "Array.prototype", objectGroup });
    const { objects } = await page.protocol("Runtime.queryObjects", { prototypeObjectId: result.objectId, objectGroup });
    const sampled = await page.protocol("Runtime.callFunctionOn", { objectId: objects.objectId, returnByValue: true,
      functionDeclaration: function () {
        const previous = (window.melodyPrefixRefs ??= []);
        const arrays = this.filter(a => a.length === 20000 && a[0]?.sequenceIndex === 0 && a[19999]?.sequenceIndex === 19999
          && Object.isFrozen(a) && !previous.some(ref => ref.deref() === a));
        if (arrays.length === 1) previous.push(new WeakRef(arrays[0]));
        return arrays.length;
      }.toString() });
    assert.equal(sampled.result.value, 1, "exactly one new frozen prefix is inspectable");
  } finally { await page.protocol("Runtime.releaseObjectGroup", { objectGroup }); }
}

async function verifyHostedPrefixes(page, until, startAttempt, overflow) {
  await page.evaluate(() => {
    const config = { schemaVersion: 1, staff: "treble", keyId: "c-major", tempoBpm: 60, measureCount: 1,
      pitchDifficulty: "easy", rhythmDifficulty: "easy", continuousPractice: true, continuousDurationMinutes: 1 };
    const melody = { id: "melody", label: "Reading Flow", engine: "melody", target: { kind: "configured-timed-practice" }, config };
    const preset = { schemaVersion: 1, id: "legacy", name: "Legacy melody", exercises: [melody] };
    localStorage.setItem("prelude-practice-session-library-v1", JSON.stringify({ schemaVersion: 2, presets: [preset], curricula: [], lastUsedPresetId: preset.id }));
  });
  await page.click("Practice Sessions"); await page.waitText("Legacy Practice Sessions (V1)");
  await page.evaluate(() => { document.querySelector('[aria-label="Selected preset"]').closest("details").open = true; });
  await page.click("Start Practice");
  await startAttempt(); await overflow();
  await page.click("End Session");
  await page.waitText("Detailed diagnostics");
  await page.evaluate(() => [...document.querySelectorAll("summary")].find(el => el.textContent === "Detailed diagnostics").click());
  await page.waitText("20,000 captured attacks");
  await page.waitText("No completed Melody diagnostic trials were recorded.");
  await page.click("Back to Practice Sessions");
  await page.click("Import Weekly Program");
  await page.evaluate(() => {
    const field = document.querySelector("dialog textarea");
    const program = { format: "prelude-weekly-practice", schemaVersion: 2, programId: "evidence", revision: 1, title: "Melody evidence",
      week: { startsOn: "sunday", datePolicy: "local-at-attempt-start" }, instructions: "Read the phrase.",
      exercises: [{ id: "melody", type: "reading-flow", label: "Read phrase", key: "c-major", staff: "treble", tempoBpm: 60, measureCount: 1, durationMinutes: 1 }],
      suggestedRotation: [{ day: "monday", exerciseIds: ["melody"] }] };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, JSON.stringify(program));
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("Validate and preview"); await page.click("Save program");
  await page.click("Melody evidence · Revision 1"); await page.click("Practice current revision");
  await page.evaluate(() => [...document.querySelectorAll("label")].find(el => el.textContent === "Read phrase").control.click());
  await page.click("Prepare selected exercises"); await page.click("Start selected exercise");
  await startAttempt(); await overflow(); await page.click("Free Play");
  const rows = () => page.evaluate(async () => {
    const open = indexedDB.open("prelude-practice-attempts");
    const database = await new Promise((resolve, reject) => { open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
    try {
      const read = database.transaction("records").objectStore("records").getAll();
      return await new Promise((resolve, reject) => { read.onsuccess = () => resolve(read.result); read.onerror = () => reject(read.error); });
    } finally { database.close(); }
  });
  await until(async () => {
    const saved = await rows();
    return saved.length === 1 && saved[0].closed && saved[0].outcome === "interrupted" && saved[0].prescribedUnits === 0
      && saved[0].bonusUnits === 0 && saved[0].metrics?.completedUnits === 0 && saved[0].metrics.pitchPercent === null;
  }, "one interrupted Weekly Melody row with zero earned units");

  await page.click("Practice Sessions");
  await page.click("Return to exercise pool");
  await page.evaluate(() => {
    const field = [...document.querySelectorAll("label")].find(el => el.textContent === "Read phrase").control;
    if (!field.checked) field.click();
  });
  await page.click("Prepare selected exercises"); await page.click("Start selected exercise"); await startAttempt();
  await page.evaluate(() => { window.melodyBurst(0, 5, 5); window.melodyTime = 120; });
  await page.waitText("Try Another");
  const scores = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".melody-results-grid article")].map(article => {
    const value = parseInt(article.querySelector("strong").textContent, 10);
    return [article.querySelector("h3").textContent, Number.isFinite(value) ? value : null];
  })));
  assert.equal(typeof scores.Pitch, "number");
  await page.evaluate(() => { window.melodyTime = 100; }); await page.click("Try Another");
  await page.waitText("Count-in"); await overflow();
  await page.waitText("Diagnostic trial 1 of 1");
  await until(async () => (await rows()).some(row => !row.closed && row.metrics?.completedUnits === 1), "Weekly awaits departure with earned evidence");
  await page.click("Free Play");
  await until(async () => (await rows()).every(row => row.closed), "Weekly departure acknowledged");
  const saved = await rows();
  assert.equal(saved.length, 2);
  const earned = saved.find(row => row.metrics?.completedUnits === 1);
  assert.equal(earned.outcome, "interrupted");
  assert.deepEqual([earned.prescribedUnits, earned.bonusUnits], [0, 0]);
  assert.deepEqual([earned.metrics.pitchPercent, earned.metrics.movementPercent, earned.metrics.timingPercent], [scores.Pitch, scores.Movement, scores.Timing]);
  const serialized = JSON.stringify(earned);
  assert.doesNotMatch(serialized, /limitedCapture|diagnosticTrials|performed-/);
  const bytes = Buffer.byteLength(serialized);
  assert.ok(bytes < 65536);
  return { outcome: earned.outcome, completedTrials: earned.metrics.completedUnits, scores, bytes };
}
