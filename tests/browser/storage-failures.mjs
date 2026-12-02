import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { databaseRows, migrationFixture, piecesKey } from "./library-migration.mjs";

async function setInput(page, selector, value) {
  await page.evaluate((selector, value) => {
    const input = document.querySelector(selector);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, selector, value);
}

async function volumeSelector(page, name) {
  return page.evaluate(name => {
    const label = [...document.querySelectorAll("label")].find(el => el.checkVisibility() && el.textContent.trim() === name);
    return "#" + CSS.escape(label.control.id);
  }, name);
}

async function openLegacyPresets(page) {
  await page.waitText("Legacy Practice Sessions (V1)");
  await page.evaluate(() => {
    const summary = [...document.querySelectorAll("summary")].find(s => s.textContent === "Legacy Practice Sessions (V1)");
    if (!summary.parentElement.open) summary.click();
  });
}

async function practiceAndDownloadLocalPreset(page, until, downloads) {
  await page.protocol("Page.bringToFront", {});
  await openLegacyPresets(page);
  await page.click("New Preset");
  const name = "Local note study";
  const editor = '[aria-label="Selected preset"]';
  await setInput(page, editor + " label input", name);
  await page.evaluate(() => {
    const option = [...document.querySelectorAll('[aria-label="Selected preset"] button strong')].find(el => el.textContent === "Note Recognition");
    option.closest("button").click();
  });
  await setInput(page, editor + ' input[type="number"]', 1);
  await page.evaluate(() => {
    const label = [...document.querySelectorAll('[aria-label="Edit Note Recognition"] label')].find(el => el.textContent.includes("Show target name"));
    label.control.click();
  });
  const localLibrary = () => page.evaluate(() => JSON.parse(document.querySelector('[aria-label="Local practice library JSON"]').value));
  const before = await localLibrary();
  assert.equal(before.schemaVersion, 2);
  assert.deepEqual(before.curricula, []);
  assert.equal(before.presets.length, 1);
  const [preset] = before.presets;
  assert.equal(preset.schemaVersion, 1);
  assert.equal(preset.name, name);
  assert.ok(preset.id);
  assert.equal(preset.exercises.length, 1);
  const [exercise] = preset.exercises;
  assert.ok(exercise.id);
  assert.equal(exercise.engine, "flashcards");
  assert.equal(exercise.label, "Note Recognition");
  assert.equal(exercise.config.showTargetName, true);
  assert.deepEqual(exercise.config.enabledExerciseTypes, ["notes"]);
  assert.deepEqual(exercise.target, { kind: "correct-answers", count: 1 });
  assert.equal(before.lastUsedPresetId, null);

  await page.click("Start Practice");
  await until(() => page.evaluate(() => {
    const active = document.querySelector('[aria-label="Active Practice Session"]');
    if (!active) return false;
    const note = [...active.querySelectorAll(".flashcard-practice-stage p")].map(p => p.textContent.trim()).find(text => /^[A-G]\d$/.test(text));
    if (!note) return false;
    const midi = 12 * (Number(note[1]) + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[note[0]];
    const key = active.querySelector(`button[aria-label="${note[0]}, MIDI ${midi}"]`);
    key?.click();
    return Boolean(key);
  }), "answer the displayed target on the virtual piano");
  await page.waitText("Practice Complete");
  await page.click("Finish Session");
  await page.waitText("Practice session complete");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("dt")].find(term => term.textContent === "Targets reached")?.nextElementSibling.textContent), "1");
  await page.click("Back to Practice Sessions");
  await openLegacyPresets(page);
  const expected = { ...before, lastUsedPresetId: preset.id };
  assert.deepEqual(await localLibrary(), expected);
  assert.equal(await page.evaluate(() => document.querySelector('[aria-label="Practice Session presets"] [aria-current="page"]').textContent), name);
  await page.waitText("Unsaved local presets");

  await page.click("Download local preset library");
  const filename = "local_practice_presets_001.json";
  assert.equal(await page.evaluate(() => document.querySelector('dialog [aria-label="Filename preview"]').textContent), filename);
  await page.click("Download");
  await page.waitText("Download requested: " + filename);
  let contents;
  await until(async () => {
    try { contents = await readFile(path.join(downloads, filename), "utf8"); return true; }
    catch (error) { if (error.code !== "ENOENT") throw error; return false; }
  }, "completed Chromium download " + filename);
  assert.deepEqual(JSON.parse(contents), expected);
  assert.deepEqual(await localLibrary(), expected);
  assert.ok(await page.visible("Unsaved local presets"));
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("button")].find(button => button.checkVisibility() && button.textContent === "Save")?.disabled), true);
  console.log("Answered 1/1, finished the session and returned to the unsaved preset. Downloaded library JSON matched the configured preset, IDs and last-used selection.");
}

export async function verifyBlockedSiteData({ tab, until, downloads }) {
  const page = await tab();
  await page.atOrigin();
  assert.equal(await page.evaluate(() => {
    try { window.localStorage.getItem("storage-probe"); return "allowed"; }
    catch (error) { return error.name; }
  }), "SecurityError", "Chromium itself must deny site storage in this profile");
  await page.navigate();
  await page.click("Got it");
  const middleC = 'button[aria-label$=", MIDI 60"]';
  await page.evaluate(selector => document.querySelector(selector).click(), middleC);
  assert.equal(await page.evaluate(selector => document.querySelector(selector).getAttribute("aria-pressed"), middleC), "true");
  await page.click("Practice Sessions");
  await page.waitText("Library storage is unavailable");
  await practiceAndDownloadLocalPreset(page, until, downloads);
  await page.click("Piece Library");
  await page.waitText("Saved pieces are unavailable.");
  await page.waitText("Saved Piece Practice runs are unavailable");
  assert.equal(await page.visible("No saved pieces yet"), false);
  await page.click("Ear Training");
  await page.waitText("Feedback volume");
  await setInput(page, await volumeSelector(page, "Feedback volume"), 63);
  await page.waitText("63%");
  assert.ok(await page.evaluate(() => document.querySelector('[aria-label="Practice preference storage"]').textContent.includes("feedback volume")));
  await page.click("Flashcards");
  await page.waitText("Feedback volume");
  console.log("Chromium site-data blocking produced native SecurityError. Virtual piano input, navigation, volume adjustment and practice screens remained available.");
}

export async function verifyStorageFailures({ tab, until, downloads, baseline, goOffline }) {
  const reader = await tab();
  await reader.atOrigin();
  const fixture = await migrationFixture();
  await reader.evaluate(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  }, fixture);
  await reader.evaluate(() => localStorage.setItem("prelude-instrument-volume", "0.42"));
  await reader.evaluate(() => localStorage.setItem("prelude-feedback-volume", "0.25"));
  const slider = async (page, percent) => setInput(page, await volumeSelector(page, "Instrument volume"), percent);
  const page = await tab();
  await page.preload(() => {
    const write = Storage.prototype.setItem;
    window.failWrites = true;
    Storage.prototype.setItem = function(key, value) {
      if (window.failWrites && ["prelude-instrument-volume", "prelude-feedback-volume", "prelude-lesson-repertoire-v1", "prelude-app-updates-last-seen-v1"].includes(key))
        throw new DOMException("Test quota", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await page.navigate();
  await page.click("Got it");
  assert.equal(await page.visible("What’s New was dismissed for this visit"), !baseline, "failed acknowledgment gives tab-only feedback");
  await slider(page, 73);
  assert.equal(await page.evaluate(selector => document.querySelector(selector).value, await volumeSelector(page, "Instrument volume")), "73");
  assert.equal(await reader.evaluate(() => localStorage.getItem("prelude-instrument-volume")), "0.42");
  assert.equal(await page.evaluate(() => document.querySelector('[aria-label="Practice preference storage"]').textContent.includes("instrument volume")), !baseline);
  await page.click("Practice Sessions");
  await page.waitText("Repertoire settings");
  const migrated = await reader.evaluate(databaseRows);
  assert.deepEqual(migrated["migration-v1"].original, fixture);
  await page.evaluate(() => [...document.querySelectorAll("summary")].find(s => s.textContent === "Repertoire settings").click());
  const repertoire = 'section[aria-label="Today\'s Piano Lesson"] fieldset input';
  await page.evaluate(selector => document.querySelector(selector).click(), repertoire);
  await page.waitText("not saved");
  assert.equal(await page.evaluate(selector => document.querySelector(selector).checked, repertoire), !baseline);
  assert.equal(await reader.evaluate(() => localStorage.getItem("prelude-lesson-repertoire-v1")), null);
  await page.click("Free Play");
  await page.navigate();
  await page.click("Got it");
  assert.equal(await page.evaluate(selector => document.querySelector(selector).value, await volumeSelector(page, "Instrument volume")), "42");
  await page.click("Ear Training");
  await page.waitText("Feedback volume");
  const notice = () => page.evaluate(() => document.querySelector('[aria-label="Practice preference storage"]').textContent);
  await slider(page, 70);
  await setInput(page, await volumeSelector(page, "Feedback volume"), 48);
  assert.equal((await notice()).includes("instrument volume"), !baseline);
  assert.equal((await notice()).includes("feedback volume"), !baseline);
  assert.deepEqual(await reader.evaluate(() => [localStorage.getItem("prelude-instrument-volume"), localStorage.getItem("prelude-feedback-volume")]), ["0.42", "0.25"]);
  await page.evaluate(() => { window.failWrites = false; });
  await slider(page, 61);
  assert.equal((await notice()).includes("instrument volume"), false);
  assert.equal((await notice()).includes("feedback volume"), !baseline);
  assert.equal(await reader.evaluate(() => localStorage.getItem("prelude-feedback-volume")), "0.25");
  assert.equal(await page.evaluate(selector => document.querySelector(selector).value, await volumeSelector(page, "Feedback volume")), "48");
  await setInput(page, await volumeSelector(page, "Feedback volume"), 49);
  assert.equal(await notice(), "");
  assert.equal(await reader.evaluate(() => localStorage.getItem("prelude-feedback-volume")), "0.49");
  assert.equal(await reader.evaluate(() => localStorage.getItem("prelude-instrument-volume")), "0.61");
  if (!baseline) console.log("Retried instrument volume in the mounted Ear Training screen. Its warning cleared while feedback volume stayed local until its own successful write.");
  await page.click("Free Play");

  const destination = "prelude-practice-setup-destination";
  const oldDestination = JSON.stringify({ schemaVersion: 1, section: "freeplay" });
  await reader.evaluate((key, raw) => localStorage.setItem(key, raw), destination, oldDestination);
  await page.evaluate(key => {
    const read = Storage.prototype.getItem, remove = Storage.prototype.removeItem;
    Storage.prototype.getItem = function(k) {
      if (k === key) throw new DOMException("Read denied", "SecurityError");
      return read.call(this, k);
    };
    Storage.prototype.removeItem = function(k) {
      if (k === key) throw new DOMException("Remove denied", "SecurityError");
      return remove.call(this, k);
    };
  }, destination);
  await page.click("Ear Training");
  await page.waitText("Browser storage is unavailable for the startup destination");
  await page.click("Settings");
  await page.click("Reset practice preferences");
  await page.waitText("Some preferences could not be reset");
  assert.equal(await reader.evaluate(key => localStorage.getItem(key), destination), oldDestination);
  await page.click("Close Settings");

  const denied = await tab();
  await denied.preload(() => {
    for (const key of ["localStorage", "sessionStorage", "indexedDB"]) Object.defineProperty(window, key, {
      configurable: true, get() { throw new DOMException("Site storage denied", "SecurityError"); },
    });
  });
  await denied.navigate();
  await denied.click("Got it");
  await slider(denied, 82);
  await denied.click("Practice Sessions");
  await denied.waitText("Library storage is unavailable");
  await openLegacyPresets(denied);
  assert.equal(await denied.visible("No presets yet"), baseline);
  if (baseline) await denied.click("New Preset");
  else {
    await practiceAndDownloadLocalPreset(denied, until, downloads);
    assert.deepEqual(await reader.evaluate(databaseRows), migrated);
    for (const [key, value] of Object.entries(fixture)) assert.equal(await reader.evaluate(k => localStorage.getItem(k), key), value);
    console.log("Independent reader verified all four migrated library documents, the migration receipt and all four legacy snapshots after practice and download.");
  }
  await denied.click("Settings");
  await denied.click("Reset practice preferences");
  await denied.waitText("Some preferences could not be reset");
  await denied.click("Close Settings");
  await denied.click("Flashcards");
  await denied.waitText("Feedback volume");
  await denied.click("Free Play");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  goOffline();
  const offline = await tab();
  await offline.preload(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Site storage denied", "SecurityError"); } });
  });
  await offline.navigate();
  await offline.click("Got it");
  assert.ok(await offline.evaluate(() => !!navigator.serviceWorker.controller));
  await slider(offline, 39);
  await offline.click("Ear Training");
  await offline.waitText("Feedback volume");
  await offline.click("Piece Library");
  await offline.waitText(JSON.parse(fixture[piecesKey]).pieces[0].title);
  assert.deepEqual(await reader.evaluate(databaseRows), migrated);
  for (const [key, value] of Object.entries(fixture)) assert.equal(await reader.evaluate(k => localStorage.getItem(k), key), value);
  assert.equal(await reader.evaluate(() => localStorage.getItem("prelude-instrument-volume")), "0.61");
  console.log(baseline
    ? "2.9.35 reproduced silent volume and acknowledgment failures, reverted repertoire and an empty preset list after IndexedDB denial."
    : "Quota, independent storage, recovery, reload, denied getters, local preset export, failed reset and service-worker offline navigation passed.");
}
