import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { piecesKey, setLegacyFixture } from "./library-migration.mjs";

function lessonScore(base) {
  const rhythms = [
    [[0, "whole"]], [[0, "half"], [960, "half"]], [[0, "dotted-quarter"], [720, "eighth"], [960, "half"]],
    [[0, "sixteenth"], [120, "sixteenth"], [240, "eighth"], [480, "quarter"], [960, "half"]],
  ];
  const measures = Array.from({ length: 24 }, (_, i) => {
    const events = rhythms[i % 4].map(([startTick, duration], n) => {
      const id = "m" + (i + 1) + "-" + n;
      const high = i % 4 === 3 && n === 1;
      return { ...base.measures[0].events[0], id, startTick, rhythm: { status: "final", duration },
        pitches: [{ id: id + "-p", letter: high ? "A" : "C", midiNumber: high ? 82 : 60, accidental: high ? "sharp" : "natural", octave: high ? 5 : 4 }] };
    });
    events.push(i % 4 === 1 ? { ...base.measures[0].events[1], id: "bass" + i } :
      { ...events[0], id: "bass" + i, staff: "bass", rhythm: { status: "final", duration: "whole" },
        pitches: [{ id: "bass-p" + i, letter: "C", accidental: "natural", octave: 3, midiNumber: 48 }] });
    return { id: "bar" + i, events };
  });
  return { ...base, title: "Lesson etude", measures,
    ties: [{ id: "tie", fromEventId: "m1-0", fromPitchId: "m1-0-p", toEventId: "m2-0", toPitchId: "m2-0-p" }],
    annotations: [{ id: "lyric", kind: "lyric-cue", anchor: { kind: "event", eventId: "m17-0" }, text: "Sing" }] };
}

export async function verifyRepertoirePrint({ tab, until, send, score, profile, baseline, native, goOffline }) {
  const p = await tab(), piece = lessonScore(score);
  // A short score with a supported rolled chord and an interactive Study Note.
  const short = [4, 8].map(count => {
    const measures = structuredClone(piece.measures.slice(0, count));
    const chord = measures[0].events[0];
    chord.arpeggiation = "up";
    chord.pitches.push({ ...chord.pitches[0], id: "chord-e", letter: "E", midiNumber: 64 });
    return { ...piece, id: "study-" + count, title: "Study in " + count + " bars", measures,
      annotations: [{ id: "cue", kind: "lyric-cue", anchor: { kind: "event", eventId: chord.id }, text: "Sing" },
        { id: "study", kind: "study-note", anchor: { kind: "measure", measureId: measures[0].id }, text: "Listen to the chord" }] };
  });
  console.log("PDF evidence directory", profile, (await send("Browser.getVersion")).product);
  await p.atOrigin();
  await setLegacyFixture(p, { [piecesKey]: JSON.stringify({ schemaVersion: 4, pieces: baseline || native ? [piece] : [piece, ...short], practiceMetadataByPieceId: {} }) });
  await p.navigate();
  await p.protocol("Page.bringToFront", {});
  await p.click("Staff Builder");
  await p.waitText(piece.title);
  const print = "Print / Save PDF", direct = "Print / PDF " + piece.title;
  const original = await p.evaluate(() => document.title);
  // Focus the actual opener so the native dialog can restore it.
  async function open(name) {
    await until(() => p.evaluate(label => [...document.querySelectorAll("button")].some(b => (b.ariaLabel ?? b.textContent) === label), name), name);
    await p.evaluate(label => {
      const el = [...document.querySelectorAll("button")].find(b => (b.ariaLabel ?? b.textContent) === label);
      el.focus(); el.click();
    }, name);
    await until(() => p.evaluate(() => !!document.querySelector("dialog:modal")), "print options");
  }
  async function prepare(name, range, ink) {
    await open(name);
    await p.evaluate((range, ink) => {
      const d = document.querySelector("dialog:modal");
      const label = text => [...d.querySelectorAll("label")].find(el => el.textContent === text);
      if (typeof ink === "boolean") label(ink ? "Ink saver" : "Standard").querySelector("input").click();
      if (range) {
        label("Measure ranges").querySelector("input").click();
        const input = d.querySelector('input[type=text]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, range);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      d.querySelector("button").click();
    }, range, ink);
  }
  if (native) {
    for (const name of [direct, print]) {
      if (name === print) await p.click("Study View " + piece.title);
      await prepare(name);
      let preview;
      await until(async () => (preview = (await send("Target.getTargets")).targetInfos.find(t => t.url.startsWith("chrome://print"))), "native preview");
      const dialog = await tab(preview.targetId);
      await delay(10500);
      const state = await dialog.evaluate(() => {
        const app = document.querySelector("print-preview-app");
        return { title: document.title, pages: app?.shadowRoot?.querySelector("print-preview-sidebar")?.pageCount };
      });
      console.log("Preview after 10.5 seconds", name, state);
      assert.equal(state.title, "lesson_etude_001");
      assert.equal(state.pages, 2);
      assert.ok(await dialog.evaluate(() => {
        function cancel(root) {
          for (const e of root.querySelectorAll("*")) {
            if (e.tagName === "CR-BUTTON" && e.textContent.trim() === "Cancel") { e.click(); return true; }
            if (e.shadowRoot && cancel(e.shadowRoot)) return true;
          }
        }
        return cancel(document);
      }));
      await until(() => p.evaluate(title => !document.querySelector(".staff-builder-print-document") && document.title === title, original), "cancel cleanup");
      assert.equal(await p.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent), name);
    }
    return;
  }
  // CDP supplies the paper settings and writes Chromium's actual PDF. Native UI is tested separately.
  await p.evaluate(() => { window.print = () => { window.pdfReady = true; }; });
  if (!baseline) {
    for (const small of short) {
      await p.evaluate(() => { window.pdfReady = false; });
      await prepare("Print / PDF " + small.title, "", true);
      await until(() => p.evaluate(() => window.pdfReady), "short score");
      const pdf = await p.protocol("Page.printToPDF", { paperWidth: 8.5, paperHeight: 11, displayHeaderFooter: false });
      await writeFile(path.join(profile, "short-" + small.measures.length + ".pdf"), Buffer.from(pdf.data, "base64"));
      await p.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    }
  }
  for (const study of [false, true]) {
    if (study) await p.click("Study View " + piece.title);
    if (study && !baseline) {
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      goOffline();
      await p.navigate(); await p.click("Staff Builder"); await p.click("Study View " + piece.title);
      await p.evaluate(() => { window.print = () => { window.pdfReady = true; }; });
    }
    const cases = baseline || !study ? [["letter", false, "", false]] : [
      ...["letter", "a4"].flatMap(paper => [false, true].flatMap(landscape => [false, true].map(ink => [paper, landscape, "", ink]))),
      ["letter", false, "1-4", true], ["letter", false, "1-8", false], ["a4", false, "3-4, 17-18", true],
    ];
    for (const [paper, landscape, range, ink] of cases) {
      await p.evaluate(() => { window.pdfReady = false; });
      await prepare(study ? print : direct, range, baseline ? undefined : ink);
      await until(() => p.evaluate(() => window.pdfReady), "prepared print");
      const name = [baseline ? "before" : "after", study ? "study" : "builder", paper, landscape ? "landscape" : "portrait", ink ? "ink" : "standard", range].filter(Boolean).join("-").replaceAll(/[, ]+/g, "_");
      const groups = await p.evaluate(() => [...document.querySelectorAll(".staff-builder-print-page")].map(group =>
        [...group.querySelectorAll("[data-measure-number-lane]")].map(label => label.textContent)));
      const pdf = await p.protocol("Page.printToPDF", { paperWidth: paper === "a4" ? 210/25.4 : 8.5, paperHeight: paper === "a4" ? 297/25.4 : 11,
        landscape, displayHeaderFooter: false, printBackground: !baseline });
      await writeFile(path.join(profile, name + ".pdf"), Buffer.from(pdf.data, "base64"));
      console.log(name, groups.map(g => g.length));
      await p.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    }
  }
}
