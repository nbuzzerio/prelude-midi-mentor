import assert from "node:assert/strict";

import { randomUUID, createHash } from "node:crypto";
import { migrationFixture, setLegacyFixture, databaseRows, interruptMigration, holdTransactions,
  piecesKey as libraryKey, presetsKey as presetKey, primaryKey, copiesKey } from "./library-migration.mjs";

export async function verifyLibraryWriters({ tab, until, baseline, legacyStorage, historical, presetRounds, restartOffline }) {
  const reader = await tab();
  await reader.atOrigin();
  const fixture = legacyStorage ? {} : await migrationFixture(historical);
  await setLegacyFixture(reader, fixture);
  if (!legacyStorage) await interruptMigration(tab, reader, fixture);
  const read = async (key, page = reader) => legacyStorage
    ? page.evaluate(k => JSON.parse(localStorage.getItem(k)), key)
    : JSON.parse((await page.evaluate(databaseRows))[key]);
  const drafts = async page => {
    const rows = await page.evaluate(databaseRows);
    return [JSON.parse(rows[primaryKey]), ...Object.values(JSON.parse(rows[copiesKey] ?? '{"entries":{}}').entries).map(raw => JSON.parse(raw))].filter(Boolean);
  };
  const open = async (area, existing) => {
    const page = existing ?? await tab();
    await page.navigate();
    await page.evaluate(() => { window.confirm = () => true; });
    await page.click(area);
    await until(() => page.evaluate(section => section === "Practice Sessions"
      ? !!document.getElementById("practice-sessions-title") : document.getElementById("score-workspace-title")?.textContent === section, area), "mounted " + area);
    return page;
  };
  const create = async (page, title) => {
    await page.evaluate(title => {
      const input = document.querySelector(".staff-builder-setup input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, title);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, title);
    const ids = [randomUUID(), randomUUID()];
    const stamp = new Date().toISOString();
    await page.evaluate(({ ids, stamp }) => {
      const uuid = crypto.randomUUID, iso = Date.prototype.toISOString;
      crypto.randomUUID = () => ids.shift() ?? uuid.call(crypto);
      Date.prototype.toISOString = () => stamp;
      try { document.querySelector(".staff-builder-setup button[type=submit]").click(); }
      finally { crypto.randomUUID = uuid; Date.prototype.toISOString = iso; }
    }, { ids, stamp });
    await until(() => page.evaluate(name => document.getElementById("staff-builder-workspace-title")?.textContent === name, title), "created " + title);
    const expected = { schemaVersion: 4, id: ids[0], title, createdAt: stamp, updatedAt: stamp, tempoBpm: 100,
      initialKeySignatureId: "c-major", initialTimeSignature: "4/4", measures: [{ id: ids[1], events: [] }], ties: [], annotations: [] };
    assert.deepEqual((await read(libraryKey)).pieces.find(p => p.id === expected.id), expected);
    return expected;
  };
  const contenders = await Promise.all([tab(), tab()]);
  if (!legacyStorage) {
    await holdTransactions(reader, until);
    await Promise.all(contenders.map(page => page.preload(() => {
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function(...args) {
        const tx = transaction.apply(this, args);
        if (this.name === "prelude-libraries" && args[1] === "readwrite") window.libraryTransactionStarted = true;
        return tx;
      };
    })));
  }
  const opening = Promise.all(contenders.map(page => open("Staff Builder", page)));
  if (!legacyStorage) {
    await Promise.all(contenders.map(page => until(() => page.evaluate(() => window.libraryTransactionStarted === true), "first-launch migration queued")));
    await reader.evaluate(() => { window.releaseLibrary = true; });
  }
  const [a, b] = await opening;
  const leaveEditor = async page => {
    await page.evaluate(() => [...document.querySelectorAll(".staff-builder-editor-layout button")].find(button => button.textContent === "Piece Library").click());
    await until(() => page.evaluate(() => !!document.querySelector(".staff-builder-setup input")), "closed editor");
  };
  if (!legacyStorage) {
    await Promise.all([a, b].map(page => page.waitText("Migration etude")));
    assert.deepEqual(await reader.evaluate(databaseRows), { ...fixture, "migration-v1": { original: fixture } });
    await Promise.all([a, b].map(leaveEditor));
    for (let pair = 1; pair <= 2; pair++) {
      const targets = await Promise.all([create(a, "Independent left " + pair), create(b, "Independent right " + pair)]);
      for (let iteration = 0; iteration < 3; iteration++) {
        const before = (await read(libraryKey)).pieces;
        await Promise.all([a, b].map(page => page.click(`Insert Measure After Measure ${iteration + 1}`)));
        await until(async () => (await read(libraryKey)).pieces.filter(p => targets.some(target => target.id === p.id) && p.measures.length === iteration + 2).length === 2, "both independent score edits");
        const copies = await drafts(reader), after = (await read(libraryKey)).pieces;
        for (const target of targets) {
          const prior = before.find(p => p.id === target.id), saved = after.find(p => p.id === target.id);
          assert.deepEqual(saved.measures.slice(0, -1), prior.measures);
          assert.deepEqual(saved, copies.find(d => d.score.id === prior.id && d.score.measures.length === saved.measures.length)?.score);
        }
      }
      if (pair === 1) {
        const committed = await reader.evaluate(databaseRows);
        await a.evaluate(() => {
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function(value, key) {
            const request = put.call(this, value, key);
            if (this.transaction.db.name === "prelude-libraries" && key.includes("draft-")) {
              IDBObjectStore.prototype.put = put;
              this.transaction.abort();
            }
            return request;
          };
        });
        await a.click("Insert Measure After Measure 4");
        await a.waitText("Your draft could not be saved");
        assert.deepEqual(await reader.evaluate(databaseRows), committed, "late abort rolled back the piece and draft together");
        await a.click("Insert Measure After Measure 5");
        await until(async () => (await read(libraryKey)).pieces.find(p => p.id === targets[0].id).measures.length === 6, "retry used the committed predecessor plus both local edits");
      }
      await Promise.all([a, b].map(leaveEditor));
    }
  }
  if (baseline) { await create(a, "A4 left"); await create(b, "A4 right"); }
  else await Promise.all([create(a, "A4 left"), create(b, "A4 right")]);
  const titles = (await read(libraryKey)).pieces.map(p => p.title).sort();
  assert.deepEqual(titles, baseline ? ["A4 right"] : legacyStorage ? ["A4 left", "A4 right"] :
    ["A4 left", "A4 right", "Independent left 1", "Independent left 2", "Independent right 1", "Independent right 2", "Migration etude"]);
  console.log("Independent reader verified pieces:", titles);
  const openLegacyPanel = page => until(() => page.evaluate(() => {
    const details = [...document.querySelectorAll("details")].find(el => el.querySelector("summary")?.textContent.includes("Legacy Practice Sessions"));
    if (details) details.open = true;
    return Boolean(details);
  }), "legacy presets");
  const [c, d] = await Promise.all([open("Practice Sessions"), open("Practice Sessions")]);
  await Promise.all([c, d].map(openLegacyPanel));
  const seedPresets = fixture[presetKey] ? JSON.parse(fixture[presetKey]).presets : [];
  const expected = new Map(seedPresets.map(p => [p.id, p]));
  let storedOrder = seedPresets.map(p => p.id);
  for (let round = 1; round <= presetRounds; round++) {
    const pair = [c, d].map((page, i) => {
      const serial = String(2 * (round - 1) + i + 1).padStart(12, "0");
      return { page, preset: { schemaVersion: 1, id: "a4000000-0000-4000-8000-" + serial, name: `Round ${round} tab ${i + 1}`, exercises: [] } };
    });
    await Promise.all(pair.map(async ({ page, preset }) => {
      await page.evaluate(id => {
        const uuid = crypto.randomUUID;
        crypto.randomUUID = () => id;
        try { [...document.querySelectorAll("button")].find(b => b.textContent === "New Preset" && b.checkVisibility()).click(); }
        finally { crypto.randomUUID = uuid; }
      }, preset.id);
      await page.evaluate(name => {
        const input = document.querySelector('section[aria-label="Selected preset"] label input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, name);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, preset.name);
      await page.waitText("Unsaved changes");
      assert.equal(await page.visible("Practice Sessions saved."), false, "cleared the previous operation acknowledgment");
    }));
    await Promise.all([c.click("Save"), d.click("Save")]);
    await Promise.all([c.waitText("Practice Sessions saved."), d.waitText("Practice Sessions saved.")]);
    for (const { preset } of pair) expected.set(preset.id, preset);
    const document = await read(presetKey), persisted = document.presets;
    if (!legacyStorage) {
      const original = JSON.parse(fixture[presetKey]);
      assert.deepEqual(document.curricula, original.curricula ?? []);
      assert.equal(document.lastUsedPresetId, original.lastUsedPresetId);
    }
    if (baseline) { assert.equal(persisted.length, 1); return; }
    assert.deepEqual(new Map(persisted.map(p => [p.id, p])), expected, `exact acknowledged presets after pair ${round}`);
    assert.equal(persisted.length, expected.size);
    assert.deepEqual(persisted.slice(0, -2).map(p => p.id), storedOrder);
    storedOrder = persisted.map(p => p.id);
  }
  const presets = (await read(presetKey)).presets;
  console.log(historical ? "Wire schema " + historical : "2.9.33 capture", "verified every ID and complete preset after each of", presetRounds, "pairs. Ordered ID SHA-256:", createHash("sha256").update(JSON.stringify(storedOrder)).digest("hex"));
  if (legacyStorage) return;
  await c.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.transaction.db.name === "prelude-libraries") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Fixture quota exceeded", "QuotaExceededError");
      }
      return put.call(this, value, key);
    };
  });
  await c.click("New Preset"); await c.click("Save");
  await c.waitText("Download local preset library");
  assert.equal(await c.visible("Practice Sessions saved."), false);
  const backup = await c.evaluate(() => JSON.parse(document.querySelector('textarea[aria-label="Local practice library JSON"]').value).presets);
  assert.equal(backup.filter(p => !expected.has(p.id)).length, 1);
  assert.ok(backup.some(p => p.name === `Round ${presetRounds} tab 1`));
  assert.deepEqual((await read(presetKey)).presets, presets);
  const seed = await open("Piece Library");
  const second = await open("Piece Library");
  const staleDelete = await open("Piece Library");
  const importing = await open("Piece Library");
  await importing.evaluate(piece => {
    const native = File.prototype.text;
    File.prototype.text = function() {
      if (this.name !== "slow.prelude.json") return native.call(this);
      return new Promise(resolve => { window.finishFileRead = () => resolve(JSON.stringify(piece)); });
    };
    const transfer = new DataTransfer();
    transfer.items.add(new File(["fixture"], "slow.prelude.json"));
    const input = document.querySelector('input[aria-label="Choose Prelude piece file"]');
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { ...(await read(libraryKey)).pieces[0], id: "slow-file", title: "Delayed import" });
  await until(() => importing.evaluate(() => Boolean(window.finishFileRead)), "pending file read");
  const rename = async (page, from, to) => {
    await page.evaluate(title => { window.prompt = () => title; document.querySelectorAll("details").forEach(d => { d.open = true; }); }, to);
    await page.click("Rename " + from);
  };
  await rename(seed, "A4 left", "Saved winner");
  await until(async () => (await read(libraryKey)).pieces.some(p => p.title === "Saved winner"), "rename commit");
  await importing.evaluate(() => window.finishFileRead());
  await importing.waitText('Imported "Delayed import".');
  assert.ok((await read(libraryKey)).pieces.some(p => p.title === "Saved winner"));
  assert.ok((await read(libraryKey)).pieces.some(p => p.id === "slow-file"));
  await rename(second, "A4 left", "Stale rename");
  await second.waitText("changed elsewhere");
  await staleDelete.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
  await staleDelete.click("Delete A4 left");
  await staleDelete.waitText("changed elsewhere");
  assert.equal((await read(libraryKey)).pieces.some(p => p.title === "Saved winner"), true);
  const holdLock = () => holdTransactions(reader, until);
  const releaseLock = () => reader.evaluate(() => { window.releaseLibrary = true; });
  const canceledFile = { ...(await read(libraryKey)).pieces[0], id: "cancel-file", title: "Canceled import" };
  await holdLock();
  await importing.evaluate(piece => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(piece)], "cancel.prelude.json"));
    const input = document.querySelector('input[aria-label="Choose Prelude piece file"]');
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, canceledFile);
  await importing.waitText("Saving library changes");
  await importing.click("Cancel import");
  await until(async () => !await importing.visible("Saving library changes"), "canceled transaction released navigation");
  await importing.click("Flashcards");
  await until(() => importing.evaluate(() => !document.getElementById("score-workspace-title")), "left after cancel");
  await releaseLock();
  assert.ok(!(await read(libraryKey)).pieces.some(piece => piece.id === "cancel-file"));
  console.log("Canceled import allowed navigation while the conflicting IDB transaction remained open.");
  const editor = async () => {
    const page = await open("Piece Library");
    await page.click("Edit A4 right in Staff Builder");
    await until(() => page.evaluate(() => document.getElementById("staff-builder-workspace-title")?.textContent.includes("A4 right")), "right-hand score editor");
    return page;
  };
  const firstEditor = await editor(), secondEditor = await editor();
  const before = (await read(libraryKey)).pieces.find(piece => piece.title === "A4 right");
  await holdLock();
  await firstEditor.click("Insert Measure After Measure 1");
  await firstEditor.click("Insert Measure After Measure 2");
  await firstEditor.waitText("Saving library changes");
  await firstEditor.waitText("Saving draft…");
  assert.equal(await firstEditor.visible("Draft saved automatically."), false);
  await firstEditor.click("Flashcards");
  assert.equal(await firstEditor.visible("Saving library changes"), true);
  await releaseLock();
  await until(async () => (await read(libraryKey)).pieces.find(p => p.id === before.id).measures.length === 3, "both queued measures saved");
  const winner = (await read(libraryKey)).pieces.find(p => p.id === before.id);
  assert.equal(await firstEditor.evaluate(() => document.getElementById("staff-builder-score-view-title")?.textContent), "Measure 3 of 3");
  await holdLock();
  await secondEditor.click("Insert Measure Before Measure 1");
  await secondEditor.click("Insert Measure Before Measure 1");
  await releaseLock();
  await secondEditor.waitText("changed elsewhere");
  const allDrafts = () => drafts(reader);
  const isLoser = d => d.score.id === before.id && d.score.measures.length === 3 && d.score.measures[0].id !== before.measures[0].id;
  await until(async () => (await allDrafts()).some(isLoser), "latest losing edit saved as a draft");
  const losingDraft = (await allDrafts()).find(isLoser);
  assert.ok(losingDraft, "stale musical edit kept as a recoverable draft");
  assert.deepEqual(losingDraft.savedPredecessor, before);
  assert.equal(await secondEditor.evaluate(() => document.getElementById("staff-builder-score-view-title")?.textContent), "Measure 1 of 3");
  assert.deepEqual((await read(libraryKey)).pieces.find(p => p.id === before.id), winner);
  await secondEditor.evaluate(() => [...document.querySelectorAll(".staff-builder-editor-layout button")].find(b => b.textContent === "Piece Library").click());
  await secondEditor.waitText("Local version · Unsaved");
  await secondEditor.click("Edit Saved winner in Staff Builder");
  await until(() => secondEditor.evaluate(() => document.getElementById("staff-builder-workspace-title")?.textContent === "Saved winner"), "opened another piece");
  await secondEditor.click("Reopen saved library");
  await until(async () => !await secondEditor.visible("Reopen saved library"), "reopened the authoritative library");
  await secondEditor.click("Piece Library");
  await secondEditor.waitText("Edit in Staff Builder");
  assert.deepEqual((await allDrafts()).find(isLoser), losingDraft);
  console.log("Queued edits retained their predecessor. Editor exit, another piece and reopening saved work preserved the losing draft.");
  const beforeRestart = await reader.evaluate(databaseRows);
  const originalPieces = JSON.parse(fixture[libraryKey]), finalPieces = JSON.parse(beforeRestart[libraryKey]);
  assert.deepEqual(finalPieces.pieces.find(row => row.id === originalPieces.pieces[0].id), originalPieces.pieces[0]);
  assert.deepEqual(finalPieces.practiceMetadataByPieceId, originalPieces.practiceMetadataByPieceId ?? {});
  assert.equal(JSON.parse(beforeRestart[copiesKey]).entries["reviewed-draft"], JSON.parse(fixture[copiesKey]).entries["reviewed-draft"]);
  await a.evaluate(async () => { await navigator.serviceWorker.ready; });
  await restartOffline();
  const recovered = await open("Staff Builder");
  assert.equal(await recovered.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
  const restartedPresets = (await read(presetKey, recovered)).presets;
  assert.deepEqual(await recovered.evaluate(databaseRows), beforeRestart, "all acknowledged libraries and draft bytes survived offline restart");
  const legacyBytes = await recovered.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), Object.keys(fixture));
  assert.deepEqual(legacyBytes, fixture, "the updated clients kept all legacy source bytes unchanged");
  assert.deepEqual(restartedPresets, presets, "both independently saved presets survived browser termination");
  await recovered.waitText("Recoverable drafts");
  const restored = await recovered.evaluate(stamp => {
    const row = [...document.querySelectorAll("time")].find(el => el.dateTime === stamp)?.closest("div");
    const open = row && [...row.querySelectorAll("button")].find(el => el.textContent === "Open draft");
    open?.click();
    return Boolean(open);
  }, losingDraft.updatedAt);
  assert.ok(restored, "restored the specific losing draft offline");
  await until(() => recovered.evaluate(() => document.getElementById("staff-builder-workspace-title")?.textContent.includes("A4 right")), "restored editor");
  assert.deepEqual((await read(libraryKey, recovered)).pieces.find(p => p.id === before.id), winner);
  await recovered.evaluate(() => document.querySelector('button[aria-label^="Insert Measure After Measure"]').click());
  await recovered.waitText("changed elsewhere");
  const offlineDraft = (await drafts(recovered)).find(draft => draft.score.id === before.id && draft.score.measures.length === 4);
  assert.ok(offlineDraft.score.measures.some(m => m.id === losingDraft.score.measures[0].id));
  assert.deepEqual((await read(libraryKey, recovered)).pieces.find(p => p.id === before.id), winner);
  console.log("Offline restart restored all acknowledged presets and the competing draft while retaining the independently verified score.");

  await recovered.evaluate(key => localStorage.setItem(key, "{changed in older client"), presetKey);
  const fresh = await open("Practice Sessions");
  await fresh.waitText("Older library data changed after migration");
  assert.deepEqual((await read(presetKey, fresh)).presets, presets);
  assert.equal((await fresh.evaluate(databaseRows))["migration-v1"].original[presetKey], fixture[presetKey]);
  console.log("Legacy divergence detected; offline remount did not reimport the changed snapshot.");
}
