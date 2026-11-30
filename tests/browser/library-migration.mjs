import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export const piecesKey = "prelude-staff-builder-library-v1", primaryKey = "prelude-staff-builder-draft-v1";
export const presetsKey = "prelude-practice-session-library-v1", copiesKey = "prelude-staff-builder-draft-copies-v1";

// Runs in an independent Chromium document. No application cache or feature storage helper is involved.
export async function databaseRows() {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("prelude-libraries", 1);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction("documents");
    const store = tx.objectStore("documents"), keys = store.getAllKeys(), values = store.getAll();
    tx.oncomplete = () => { db.close(); resolve(Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]]))); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function migrationFixture(historical) {
  const fixture = JSON.parse(await readFile(new URL("./fixtures/library-2.9.33.json", import.meta.url), "utf8"));
  const library = JSON.parse(fixture[piecesKey]), draft = JSON.parse(fixture[primaryKey]);
  const presets = JSON.parse(fixture[presetsKey]);
  if (historical) {
    assert.ok([1, 2, 3, 4].includes(historical));
    const score = { ...library.pieces[0], schemaVersion: historical };
    const note = n => ({ id: "event-" + n, kind: "notes", staff: "treble", startTick: 0,
      rhythm: { status: "final", duration: "whole" }, pitches: [{ id: "pitch-" + n, midiNumber: 60, letter: "C", accidental: "natural", octave: 4 }] });
    score.measures = score.measures.map((measure, i) => ({ ...measure, events: [note(i)] }));
    score.ties = [{ id: "tie", fromEventId: "event-0", fromPitchId: "pitch-0", toEventId: "event-1", toPitchId: "pitch-1" }];
    if (historical === 1) delete score.annotations;
    else score.annotations = [{ id: "lyric", kind: "lyric-cue", anchor: { kind: "event", eventId: "event-0" }, text: "Sing" },
      { id: "pencil", kind: "study-note", anchor: { kind: "measure", measureId: score.measures[1].id }, text: "Breathe" }];
    const metadata = historical === 4 ? { practiceMetadataByPieceId: { [score.id]: { lastPracticedAt: score.updatedAt } } } : {};
    fixture[piecesKey] = JSON.stringify({ schemaVersion: historical, pieces: [score], ...metadata });
    fixture[primaryKey] = JSON.stringify({ ...draft, schemaVersion: Math.min(historical, 3), score });
    const id = presets.presets[0].id;
    const curricula = historical === 1 ? {} : { curricula: [{ id: "week", title: "Migration week", instructions: null,
      days: [{ day: "monday", kind: "practice", presetId: id, notes: "Read ahead.", estimatedDurationMinutes: 12 }] }] };
    fixture[presetsKey] = JSON.stringify({ schemaVersion: historical === 1 ? 1 : 2, presets: presets.presets, lastUsedPresetId: id, ...curricula });
  }
  fixture[copiesKey] = JSON.stringify({ schemaVersion: 1, entries: {
    "reviewed-draft": JSON.stringify({ ...draft, score: { ...draft.score, title: "Recovered alternative" }, savedPredecessor: draft.score }),
  } });
  return fixture;
}

export async function setLegacyFixture(page, fixture) {
  await page.evaluate(values => {
    for (const [key, raw] of Object.entries(values)) localStorage.setItem(key, raw);
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
  }, fixture);
}

export async function interruptMigration(tab, reader, fixture) {
  const interrupted = await tab();
  await interrupted.preload(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(value, key) {
      const request = add.call(this, value, key);
      if (this.transaction.db.name === "prelude-libraries" && key === "migration-v1") this.transaction.abort();
      return request;
    };
  });
  await interrupted.navigate();
  await interrupted.click("Staff Builder");
  await interrupted.waitText("Library storage is unavailable");
  assert.deepEqual(await reader.evaluate(databaseRows), {}, "aborted migration rolled back every document and its receipt");
  for (const [key, raw] of Object.entries(fixture)) assert.equal(await reader.evaluate(k => localStorage.getItem(k), key), raw);
  await interrupted.close();
}

// Queue application transactions behind a real, live read/write transaction. Release is explicit.
export async function holdTransactions(reader, until) {
  await reader.evaluate(async () => {
    const db = await new Promise(resolve => { const open = indexedDB.open("prelude-libraries"); open.onsuccess = () => resolve(open.result); });
    const tx = db.transaction("documents", "readwrite");
    window.holdingLibrary = false;
    window.releaseLibrary = false;
    const hold = () => {
      window.holdingLibrary = true;
      if (!window.releaseLibrary) tx.objectStore("documents").get("migration-v1").onsuccess = hold;
    };
    tx.objectStore("documents").get("migration-v1").onsuccess = hold;
    tx.oncomplete = () => { db.close(); window.holdingLibrary = false; };
  });
  await until(() => reader.evaluate(() => window.holdingLibrary), "held library transaction");
}

export async function verifyInvalidMigration({ tab, until }) {
  const reader = await tab();
  await reader.atOrigin();
  const fixture = { [piecesKey]: '{"schemaVersion":74}', [primaryKey]: "{corrupt", [copiesKey]: '{"schemaVersion":99}', [presetsKey]: "{broken" };
  await setLegacyFixture(reader, fixture);
  const other = await tab();
  await other.navigate(); await other.click("Staff Builder");
  await other.waitText("Saved Staff Builder drafts could not be read");
  const rows = await reader.evaluate(databaseRows);
  assert.deepEqual(rows, { ...fixture, "migration-v1": { original: fixture } });
  const competing = await tab();
  await competing.navigate();
  for (const page of [other, competing]) {
    await page.evaluate(() => { window.confirm = () => true; });
    await page.click("Practice Sessions");
    await until(() => page.evaluate(() => {
      const panel = [...document.querySelectorAll("details")].find(d => d.querySelector("summary")?.textContent.includes("Legacy Practice Sessions"));
      if (panel) panel.open = true;
      return !!panel;
    }), "legacy recovery");
    await page.click("Start Fresh"); await page.click("New Preset");
    await page.evaluate(name => {
      const input = document.querySelector('section[aria-label="Selected preset"] label input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, name);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, page === other ? "Repaired study" : "Local recovery");
  }
  await other.click("Save"); await other.waitText("Practice Sessions saved.");
  await competing.click("Save"); await competing.waitText("Reopen saved presets"); await competing.click("New Preset");
  assert.deepEqual(await competing.evaluate(() => JSON.parse(document.querySelector('textarea[aria-label="Local practice library JSON"]').value).presets.map(p => p.name)), ["Local recovery", "New Practice Session"]);
  const repaired = JSON.parse((await reader.evaluate(databaseRows))[presetsKey]).presets;
  assert.deepEqual(repaired.map(p => p.name), ["Repaired study"]);
  await other.navigate(); await other.click("Practice Sessions");
  await until(() => other.evaluate(() => document.querySelector('section[aria-label="Selected preset"] label input')?.value === "Repaired study"), "reloaded the authorized replacement");
  assert.equal(await reader.evaluate(k => localStorage.getItem(k), presetsKey), fixture[presetsKey]);
  const denied = await tab();
  await denied.preload(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function(name, ...args) {
      if (name === "prelude-libraries") throw new DOMException("Storage denied", "SecurityError");
      return open.call(this, name, ...args);
    };
    window.confirm = () => true;
  });
  await denied.navigate(); await denied.click("Staff Builder");
  await denied.waitText("Library storage is unavailable");
  await denied.evaluate(() => {
    const input = document.querySelector(".staff-builder-setup input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Memory only");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await denied.click("Create Piece"); await denied.click("Download local piece"); await denied.click("Cancel");
  await denied.click("Flashcards");
  assert.equal((await reader.evaluate(databaseRows))[piecesKey], fixture[piecesKey]);
  assert.equal(await reader.evaluate(k => localStorage.getItem(k), piecesKey), fixture[piecesKey]);
  console.log("Corrupt and unsupported bytes retained, explicit Start Fresh committed, unavailable IndexedDB allowed export and departure.");
}
