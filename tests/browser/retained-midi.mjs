import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";

// Only the hardware boundary is substituted. The app attaches its normal
// midimessage listener, decodes bytes and grades its own current target.
export function installKeyboard() {
  const port = Object.assign(new EventTarget(), { id: "legacy-keys", name: "Legacy QA keys", state: "connected" });
  const listeners = new Set();
  const counts = { access: 0, attached: 0, detached: 0, attacks: 0, releases: 0 };
  const add = port.addEventListener.bind(port), remove = port.removeEventListener.bind(port);
  port.addEventListener = (type, listener, options) => {
    if (type === "midimessage") { listeners.add(listener); counts.attached++; }
    add(type, listener, options);
  };
  port.removeEventListener = (type, listener, options) => {
    if (type === "midimessage") { listeners.delete(listener); counts.detached++; }
    remove(type, listener, options);
  };
  const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) });
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => { counts.access++; return access; } });
  window.keyboard = { counts, setConnected(connected) {
    port.state = connected ? "connected" : "disconnected";
    access.dispatchEvent(new Event("statechange"));
  }, note(pitch, down) {
    if (listeners.size !== 1) throw Error("Physical listener count " + listeners.size);
    if (down) counts.attacks++; else counts.releases++;
    port.dispatchEvent(Object.assign(new Event("midimessage"), { data: Uint8Array.of(down ? 0x90 : 0x80, pitch, down ? 86 : 45) }));
  } };
  window.exercise = () => document.querySelector('[aria-label="Active Practice Session"]');
  window.staff = () => window.exercise().querySelector(".music-staff svg");
  window.completed = () => Number(/Completed: (\d+)/.exec(window.exercise().textContent)[1]);
  window.targetPitch = () => {
    const target = [...window.exercise().querySelectorAll(".flashcard-practice-stage p")].map(el => el.textContent.trim()).find(s => /^[A-G]\d$/.test(s));
    if (!target) throw Error("Expected a named natural-note target");
    return (1 + Number(target[1])) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[target[0]];
  };
}

export async function verifyRetainedMidi({ tab, until, events, baseline }) {
  const page = await tab();
  const { click, evaluate } = page;
  await page.protocol("Page.bringToFront", {});
  const fixture = JSON.parse(await readFile(new URL("./fixtures/library-2.9.33.json", import.meta.url), "utf8"));
  const previous = JSON.parse(fixture["prelude-practice-session-library-v1"]);
  const namedPreset = (id, name, count) => {
    const preset = structuredClone(previous.presets[0]);
    Object.assign(preset, { id, name });
    preset.exercises[0].config.showTargetName = true;
    preset.exercises[0].target.count = count;
    return preset;
  };
  const pair = namedPreset("successive", "Consecutive notes", 1);
  const successor = structuredClone(pair.exercises[0]);
  successor.id = "successor";
  successor.target.count = 2;
  pair.exercises.push(successor);
  await page.atOrigin();
  await evaluate(presets => {
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-practice-session-library-v1", JSON.stringify({ schemaVersion: 2, presets, curricula: [], lastUsedPresetId: "daily" }));
  }, [namedPreset("daily", "Daily notes", 2), namedPreset("rounds", "Twenty returns", 23), pair]);
  await page.preload(installKeyboard);
  await page.navigate();
  await click("Connect MIDI"); await page.waitText("Legacy QA keys");
  const freeKey = async (pitch, down) => {
    await evaluate((n, held) => window.keyboard.note(n, held), pitch, down);
    await until(() => evaluate((n, held) => [...document.querySelectorAll('button[aria-pressed]')].some(el =>
      el.checkVisibility() && el.ariaLabel?.endsWith(", MIDI " + n) && el.getAttribute("aria-pressed") === String(held)), pitch, down), "Free Play key state");
  };
  await freeKey(60, true); await freeKey(60, false);
  await click("Practice Sessions"); await page.waitText("Legacy Practice Sessions (V1)");
  const openEditor = () => evaluate(() => { document.querySelector('[aria-label="Selected preset"]').closest("details").open = true; });
  await openEditor();
  await evaluate(() => {
    const field = document.querySelector('[aria-label="Selected preset"] input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "Local daily notes");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitText("Unsaved changes");
  const remember = () => evaluate(() => {
    window.originalExercise = window.exercise();
    window.originalStaff = window.staff();
    return window.targetPitch();
  });
  const sameTarget = async pitch => assert.ok(await evaluate(n => window.originalExercise === window.exercise()
    && window.originalStaff === window.staff() && window.targetPitch() === n, pitch));
  const attackTarget = async () => evaluate(async () => {
    const pitch = window.targetPitch();
    window.keyboard.note(pitch, true); window.keyboard.note(pitch, false);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return window.completed();
  });
  await click("Start Practice");
  const first = await remember();
  await click("Free Play"); await click("Practice Sessions");
  await sameTarget(first);
  assert.equal(await attackTarget(), baseline ? 0 : 1, "first attack after the exact round trip");
  await click("End Session"); await click("Back to Practice Sessions"); await openEditor();
  assert.equal(await evaluate(() => document.querySelector('[aria-label="Selected preset"] input').value), "Local daily notes");
  await click("Free Play"); await freeKey(60, true); await freeKey(60, false);
  await click("Practice Sessions"); await openEditor(); await click("Twenty returns"); await click("Start Practice");
  await evaluate(() => { window.runHost = window.exercise(); });
  const control = await remember();
  await click("Chromatic Tuner"); await page.waitText("End the active Practice Session before listening.");
  await click("Practice Sessions"); await sameTarget(control);
  assert.equal(await attackTarget(), 1, "positive control through Tuner");
  if (baseline) {
    console.log("Committed legacy run retained the target and SVG but credited 0 after Free Play. A new run credited 1 through Tuner on the same connection.");
  } else {
    await page.waitText("Play the target shown below.");
    const pendingTarget = await remember();
    await click("Free Play"); await freeKey(pendingTarget, true);
    await page.protocol("Network.setBypassServiceWorker", { bypass: true });
    await page.protocol("Network.setCacheDisabled", { cacheDisabled: true });
    await page.protocol("Fetch.enable", { patterns: [{ urlPattern: "*/assets/staff-builder-session-*.js" }] });
    const [paused] = await Promise.all([
      once(events, "Fetch.requestPaused", { signal: AbortSignal.timeout(10000) }),
      click("Staff Builder"),
    ]);
    await evaluate(n => {
      window.keyboard.note(n, false);
      window.keyboard.note(n, true); window.keyboard.note(n, false);
    }, pendingTarget);
    assert.equal(await evaluate(() => window.completed()), 1, "hidden displaced engine stays idle during import");
    await click("Practice Sessions"); await sameTarget(pendingTarget);
    await page.protocol("Fetch.continueRequest", { requestId: paused[0].requestId });
    await until(() => evaluate(() => performance.getEntriesByType("resource").some(r => r.name.includes("/staff-builder-session-"))), "delayed score chunk");
    await page.protocol("Fetch.disable", {});
    assert.ok(await evaluate(() => !document.querySelector(".staff-builder-setup") && window.exercise().checkVisibility()));
    assert.equal(await attackTarget(), 2, "late module resolution left input with the visible engine");
    await page.waitText("Play the target shown below.");
    const standaloneTarget = await remember();
    await click("Improv"); await page.waitText("Finish or end the active Practice Session");
    await click("Melody"); await page.waitText("Ready to start.");
    await evaluate(n => { window.keyboard.note(n, true); window.keyboard.note(n, false); }, standaloneTarget);
    assert.equal(await evaluate(() => window.completed()), 2, "standalone Melody displaced the hidden exercise");
    await click("Practice Sessions"); await sameTarget(standaloneTarget);
    assert.equal(await attackTarget(), 3, "first returned attack after standalone Melody");
    for (let round = 0; round < 20; round++) {
      const before = round + 3;
      await page.waitText("Play the target shown below.");
      const pitch = await remember();
      await click("Free Play");
      await freeKey(pitch, true);
      assert.equal(await evaluate(() => window.completed()), before);
      await click("Practice Sessions"); await sameTarget(pitch);
      await evaluate(n => window.keyboard.note(n, false), pitch);
      assert.equal(await evaluate(() => window.completed()), before, "held snapshot and release create no credit");
      assert.ok(await evaluate(() => window.exercise() === window.runHost));
      assert.equal(await attackTarget(), before + 1);
    }
    await click("Finish Session");
    await click("Free Play"); await freeKey(60, true); await freeKey(60, false);
    console.log("Tuner, delayed Staff Builder, guarded Improv and standalone Melody passed. Twenty consecutive Free Play returns preserved each target and SVG. Twenty attacks advanced the same exercise from 3 to 23. Held snapshots and releases added zero.");
  }
  const counts = await evaluate(() => window.keyboard.counts);
  assert.equal(counts.attacks, counts.releases);
  assert.deepEqual([counts.access, counts.attached, counts.detached], [1, 1, 0]);
  console.log("Simulated physical transport:", JSON.stringify(counts));
  if (!baseline) {
    await click("Practice Sessions"); await click("Back to Practice Sessions"); await openEditor(); await click("Start Practice");
    const pitch = await remember();
    await evaluate(() => window.keyboard.setConnected(false));
    assert.equal(await evaluate(() => window.keyboard.counts.detached), 1);
    await evaluate(() => window.keyboard.setConnected(true));
    await sameTarget(pitch);
    assert.equal(await attackTarget(), 1, "the first attack after a real port statechange grades the retained target");
    assert.deepEqual(await evaluate(() => window.keyboard.counts), { access: 1, attached: 2, detached: 1,
      attacks: counts.attacks + 1, releases: counts.releases + 1 });
    console.log("Separate hotplug check retained the exercise and target, attached once to the returning port and credited the first attack without another permission request.");
    await click("End Session"); await click("Back to Practice Sessions"); await openEditor();
    await click("Consecutive notes"); await click("Start Practice");
    await evaluate(() => { window.previousEngine = window.exercise().querySelector(".practice-session-engine"); });
    assert.equal(await attackTarget(), 1);
    await click("Next Exercise"); await page.waitText("Exercise 2 of 2");
    assert.ok(await evaluate(() => !window.previousEngine.isConnected && window.completed() === 0));
    const nextPitch = await remember();
    await click("Free Play"); await freeKey(nextPitch, true);
    await click("Practice Sessions"); await sameTarget(nextPitch);
    await evaluate(n => window.keyboard.note(n, false), nextPitch);
    assert.equal(await evaluate(() => window.completed()), 0);
    assert.equal(await attackTarget(), 1, "a single fresh attack grades the second exercise");
    assert.deepEqual(await evaluate(() => window.keyboard.counts), { access: 1, attached: 2, detached: 1,
      attacks: counts.attacks + 4, releases: counts.releases + 4 });
    console.log("Explicit Next replaced the first engine. Free Play held the successor target without grading it, and the returned exercise credited one fresh attack.");
  }
  await page.close();
}
