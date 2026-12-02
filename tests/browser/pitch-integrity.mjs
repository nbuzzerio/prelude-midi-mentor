import assert from "node:assert/strict";

import { databaseRows, piecesKey, primaryKey, copiesKey } from "./library-migration.mjs";

async function readMusic(page, id) {
  const rows = await page.evaluate(databaseRows);
  const saved = JSON.parse(rows[piecesKey]).pieces.find(piece => piece.id === id);
  const copies = Object.values(JSON.parse(rows[copiesKey] ?? '{"entries":{}}').entries);
  const drafts = [rows[primaryKey], ...copies].filter(Boolean).map(raw => JSON.parse(raw).score).filter(score => score.id === id);
  return { saved, drafts };
}
function hasPitch(score, letter, midi) {
  const pitch = score.measures[0].events[0].pitches[0];
  return pitch.letter === letter && pitch.midiNumber === midi;
}

export async function verifyPitchIntegrity({ tab, until, score, baseline, goOffline }) {
  const page = await tab();
  const titles = ["Reference E", "Reference C", "Keep written", "Keep MIDI"];
  if (!baseline) titles.push("Outside MIDI");
  const pieces = titles.map((title, index) => {
    const piece = structuredClone(score);
    piece.id = "pitch-" + index;
    piece.title = title;
    const pitch = piece.measures[0].events[0].pitches[0];
    pitch.letter = index === 1 ? "C" : "E";
    if (index === 4) pitch.octave = 1000;
    pitch.midiNumber = index === 0 ? 64 : 60;
    return piece;
  });
  await page.atOrigin();
  await page.evaluate(pieces => {
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
    localStorage.setItem("prelude-staff-builder-library-v1", JSON.stringify({ schemaVersion: 4, pieces, practiceMetadataByPieceId: {} }));
  }, baseline ? pieces : pieces.slice(0, 2));
  await page.navigate();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.navigate();
  await until(() => page.evaluate(() => !!navigator.serviceWorker.controller), "controlled page");
  goOffline();
  const positions = [];
  for (const [index, piece] of pieces.entries()) {
    await page.navigate();
    await page.click("Piece Library");
    if (index >= 2 && !baseline) {
      await page.waitText("Import Piece");
      await page.evaluate(score => {
        const input = document.querySelector('input[aria-label="Choose Prelude piece file"]');
        const transfer = new DataTransfer();
        transfer.items.add(new File([JSON.stringify(score)], "repair.prelude.json", { type: "application/json" }));
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, piece);
      await page.waitText(`Imported "${piece.title}".`);
    }
    await page.waitText(piece.title);
    if (index >= 2 && !baseline) {
      assert.equal(await page.evaluate(id => document.getElementById("practice-piece-" + id).disabled, piece.id), true);
      const original = (await readMusic(page, piece.id)).saved;
      const written = "Keep written note and change MIDI", sounding = "Keep MIDI and change written note";
      const diagnostic = index === 4 ? "written E1000 does not match MIDI 60 (C4)" : "written E4 does not match MIDI 60 (C4)";
      const open = async document => {
        await document.click("Edit " + piece.title + " in Staff Builder");
        await document.click("Save");
        await document.waitText(diagnostic);
      };
      if (index === 4) {
        await page.click("Study View " + piece.title);
        await page.waitText("contains a written pitch outside the MIDI range");
        assert.equal(await page.evaluate(() => document.querySelectorAll(".staff-builder-study-view .vf-notehead").length), 0);
        await page.click("Exit Study View");
        await page.evaluate(id => {
          const item = document.getElementById("practice-piece-" + id).closest("li");
          [...item.querySelectorAll("summary")].find(summary => summary.textContent === "Manage piece").click();
        }, piece.id);
        await page.click("Print / PDF " + piece.title);
        await page.click("Print / Save PDF");
        await page.waitText("contains a written pitch outside the MIDI range");
        assert.equal(await page.evaluate(() => !!document.querySelector("dialog[open] [role=alert]")), true);
        await page.click("Cancel");
        await page.click("Download " + piece.title);
        const exported = await page.evaluate(async () => {
          const dialog = document.querySelector("dialog[open]");
          const download = [...dialog.querySelectorAll("button")].find(button => button.textContent === "Download");
          // Read the actual download blob from the dispatched link without writing to the Downloads folder.
          const exported = new Promise(resolve => {
            const read = event => {
              const link = event.target.closest("a[download]");
              if (!link) return;
              event.preventDefault();
              document.removeEventListener("click", read, true);
              resolve(fetch(link.href).then(response => response.json()));
            };
            document.addEventListener("click", read, true);
          });
          download.click();
          return exported;
        });
        assert.deepEqual(exported, original);

      }
      const other = index === 3 ? await tab() : null;
      if (other) {
        await other.navigate();
        await other.click("Piece Library");
        await open(other);
      }
      await open(page);
      await page.click("Close Correction Mode");
      assert.deepEqual((await readMusic(page, piece.id)).saved, original);
      await page.click("Save");
      await page.waitText(diagnostic);
      if (index === 4) assert.equal(await page.visible(written), false);
      const keepWritten = index === 2;
      const corrected = draft => hasPitch(draft, keepWritten ? "E" : "C", keepWritten ? 64 : 60);
      await page.click(keepWritten ? written : sounding);
      const checkDraft = async () => {
        const { drafts, saved } = await readMusic(page, piece.id);
        assert.deepEqual(saved, original);
        return drafts.some(corrected);
      };
      await until(checkDraft, "corrected draft with original saved predecessor");
      await page.click("Undo last score edit");
      await until(() => page.evaluate(() => !!document.querySelector('button[aria-label="Redo last score edit"]:enabled')), "redo available");
      await until(async () => {
        const { drafts, saved } = await readMusic(page, piece.id);
        assert.deepEqual(saved, original);
        return drafts.some(draft => JSON.stringify(draft.measures) === JSON.stringify(original.measures)) && !drafts.some(corrected);
      }, "undo restored the original music");
      await page.click("Redo last score edit");
      await until(checkDraft, "redo restored the correction");
      if (index === 2) {
        await page.click("Free Play");
        await until(() => page.evaluate(() => !!document.querySelector(".music-staff-freeplay svg")), "departed editor for Free Play");
        await page.navigate();
        await page.click("Staff Builder");
        await page.click("Restore Draft");
        await page.waitText(piece.title);
        await until(checkDraft, "recovered correction after departure and offline reload");
      }
      if (other) {
        await other.click(written);
        await until(async () => {
          const { drafts, saved } = await readMusic(page, piece.id);
          assert.deepEqual(saved, original);
          return drafts.some(corrected) && drafts.some(draft => hasPitch(draft, "E", 64));
        }, "independent unsaved repairs in both tabs");
      }
      await page.click("Save");
      await until(async () => corrected((await readMusic(page, piece.id)).saved), "explicit saved correction");
      if (other) {
        await other.click("Save");
        await other.waitText("The saved library changed elsewhere");
        const { saved, drafts } = await readMusic(page, piece.id);
        assert.ok(corrected(saved));
        assert.ok(drafts.some(draft => hasPitch(draft, "E", 64)), "conflicting draft preserved");
        await other.evaluate(() => { window.confirm = message => message.includes("Reopen the saved library"); });
        await other.click("Reopen saved library");
        await until(() => other.evaluate(title => [...document.querySelectorAll('[aria-label="Recoverable draft copies"] div')]
          .some(row => row.textContent.includes(title) && row.querySelector("button")?.textContent === "Open draft"), piece.title), "recoverable losing repair in the reopened library");
        await other.close();
      }
      await page.click("Practice Piece");
    } else await page.click("Practice " + piece.title);
    await page.click("Start Practice");
    await page.waitText("End Practice Early");
    await until(() => page.evaluate(() => !!document.querySelector(".vf-notehead")), "VexFlow notehead");
    const y = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.querySelector(".vf-notehead").getBBox().y;
    });
    positions.push(y);
    const expected = index === 0 || (!baseline && index === 2) ? 64 : 60;
    await page.click(expected === 64 ? "E, MIDI 64" : "C, MIDI 60");
    await page.waitText("Completed practice saved.");
    const row = (await page.rows()).find(row => row.sourceScoreId === piece.id);
    assert.equal(row.status, "completed");
    assert.equal(row.sourceScore.measures[0].events[0].pitches[0].midiNumber, expected);
    console.log(piece.title, "engraved y", y, "graded MIDI", expected);
  }
  assert.notEqual(positions[0], positions[1]);
  assert.equal(positions[2], positions[0]);
  assert.equal(positions[3], positions[baseline ? 0 : 1]);
  if (!baseline) assert.equal(positions[4], positions[1]);
}
