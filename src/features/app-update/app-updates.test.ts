import { describe, expect, it } from "vitest";
import { version } from "../../../package.json";
import { acknowledgeAppUpdates, readAppUpdateAcknowledgment } from "./app-update-storage";
import { APP_UPDATES, assertAppUpdateCatalog, parseAppUpdateAcknowledgment, unseenAppUpdates, type AppUpdate } from "./app-updates";

const updates: readonly AppUpdate[] = [1, 2, 3, 4].map((sequence) => ({ id: `update-${sequence}`, sequence, title: `Update ${sequence}`, date: "2026-10-05", changes: ["A product change"] }));

describe("curated product updates", () => {
  it("validates the published catalog and limits the first record to the new update feature", () => {
    expect(() => assertAppUpdateCatalog(APP_UPDATES)).not.toThrow();
    expect(APP_UPDATES).toHaveLength(47);
    expect(APP_UPDATES[0]).toMatchObject({ sequence: 1, version: "2.8.8" });
    expect(APP_UPDATES[0]?.changes.join(" ")).not.toMatch(/tuner|tie|since your last update/i);
    expect(APP_UPDATES[1]).toMatchObject({ sequence: 2, version: "2.9.0", date: "2026-10-06", title: "Practice with violin and ocarina" });
    expect(APP_UPDATES[1].changes.join(" ")).toContain("Provisional");
    expect(APP_UPDATES[2]).toMatchObject({ sequence: 3, version: "2.9.1", date: "2026-10-07" });
    expect(APP_UPDATES[2].changes.join(" ")).toContain("No audio is recorded or uploaded");
    expect(APP_UPDATES[3]).toMatchObject({ sequence: 4, version: "2.9.4", date: "2026-10-09" });
    expect(APP_UPDATES[3].changes.join(" ")).toContain("never automatically uploaded");
    expect(APP_UPDATES[4]).toMatchObject({ sequence: 5, version: "2.9.5", date: "2026-10-09" });
    expect(APP_UPDATES[4].changes.join(" ")).toContain("MIDI continues to handle note grading");
    expect(APP_UPDATES[5]).toMatchObject({ sequence: 6, version: "2.9.6", date: "2026-10-09" });
    expect(APP_UPDATES[5].changes.join(" ")).toContain("cannot identify your actual string or finger");
    expect(APP_UPDATES[6]).toMatchObject({ sequence: 7, version: "2.9.7" });
    expect(APP_UPDATES[6].changes.join(" ")).toContain("saved evidence are unchanged");
    expect(APP_UPDATES[7]).toMatchObject({ sequence: 8, version: "2.9.8" });
    expect(APP_UPDATES[7].changes.join(" ")).toContain("provisional Standard 12-hole Alto C");
    expect(APP_UPDATES[7].changes.join(" ")).toContain("cannot identify your actual covered holes");
    expect(APP_UPDATES[8]).toMatchObject({ sequence: 9, version: "2.9.13" });
    expect(APP_UPDATES[8].changes.join(" ")).toContain("Room audio is still deferred");
    expect(APP_UPDATES[9]).toMatchObject({ sequence: 10, version: "2.9.14" });
    expect(APP_UPDATES[10]).toMatchObject({ sequence: 11, version: "2.9.15", date: "2026-10-11" });
    expect(APP_UPDATES[11]).toMatchObject({ sequence: 12, version: "2.9.16", date: "2026-10-11" });
    expect(APP_UPDATES[12]).toMatchObject({ sequence: 13, version: "2.9.17", date: "2026-10-11" });
    expect(APP_UPDATES[13]).toMatchObject({ sequence: 14, version: "2.9.19", date: "2026-10-11" });
    expect(APP_UPDATES[14]).toMatchObject({ sequence: 15, version: "2.9.20", date: "2026-10-12" });
    expect(APP_UPDATES[15]).toMatchObject({ sequence: 16, version: "2.9.21", date: "2026-10-13" });
    expect(APP_UPDATES[15].changes.join(" ")).toContain("sequences stop at 999");
    expect(APP_UPDATES[15].changes.join(" ")).toContain("PDF suggestions always use 001");
    expect(APP_UPDATES[15].changes.join(" ")).toContain("existing ±10-cent default");
    expect(APP_UPDATES[15].changes.join(" ")).toContain("Piece Practice grading and ocarina behavior are unchanged");
    expect(APP_UPDATES[15].changes.join(" ")).toContain("moving replay playhead");
    expect(APP_UPDATES.filter(update => update.version === version)).toHaveLength(1);
    expect(APP_UPDATES[14].changes.join(" ")).toContain("may erase its contents before Prelude writes");
    expect(APP_UPDATES[14].changes.join(" ")).toContain("no automatic destination or suffix counter");
    expect(APP_UPDATES[13].changes.join(" ")).toContain("000 is reserved");
    expect(APP_UPDATES[13].changes.join(" ")).toContain("Print / Save as PDF");
    expect(APP_UPDATES[12].changes.join(" ")).toMatch(/Pause.*Resume.*same take/);
    expect(APP_UPDATES[12].changes.join(" ")).toContain("independent microphone failure");
    expect(APP_UPDATES[11].changes.join(" ")).toContain("not automatically transcribed or rhythmically validated sheet music");
    expect(APP_UPDATES[10].changes.join(" ")).toMatch(/Study View.*Lock Editing/);
    expect(APP_UPDATES[9].changes.join(" ")).toContain("not permanently stored or included in MIDI/JSON backups");
  });
  it("announces the five 2.9.22 improvements with the physical acceptance boundary", () => {
    const release = APP_UPDATES[16]!;
    expect(release).toMatchObject({ id: "2026-10-20-repertoire-practice-loop", sequence: 17,
      version: "2.9.22", title: "What's New in Prelude v2.9.22", date: "2026-10-20" });
    expect(release.changes).toHaveLength(5);
    expect(release.changes[0]).toMatch(/Continuous-Tempo.*physical MIDI piano.*pitch and onset timing separately/);
    expect(release.changes[1]).toMatch(/Practice Rolodex.*exact saved music, measure range and practice tempo/);
    expect(release.changes[2]).toMatch(/Today's Piano Lesson.*after your regular fundamentals.*unchanged when repertoire is disabled/);
    expect(release.changes[3]).toMatch(/three clean pitch-and-onset performances.*later day/);
    expect(release.changes[3]).toContain("Automatic qualification is off by default");
    expect(release.changes[3]).toContain("explicit owner acceptance with a real MIDI piano");
    expect(release.changes[3]).toContain("Earlier provisional results never qualify retroactively");
    expect(release.changes[3]).toContain("physical timing acceptance remains pending");
    expect(release.changes[4]).toMatch(/MIDI connected.*keyboard hides by default.*Optional performance-audio recording.*exports still available/);
    expect(release.changes.join(" ")).not.toMatch(/calibrated|certified|fingering|hand independence|general musical mastery|acoustic violin|acoustic ocarina/i);
  });
  it("offers 2.9.22 after dismissed 2.9.21 and persists acknowledgement for later visits", () => {
    const previous = APP_UPDATES[15]!;
    let saved = JSON.stringify({ id: previous.id, sequence: previous.sequence });
    const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } };
    const displayed = unseenAppUpdates(APP_UPDATES.slice(0, 17), readAppUpdateAcknowledgment(storage));
    expect(displayed).toEqual([APP_UPDATES[16]]);
    expect(acknowledgeAppUpdates(storage, displayed)).toBe(true);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 17), readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 16), readAppUpdateAcknowledgment(storage))).toEqual([]);
  });
  it("announces the owner-approved 2.9.23 reading, continuation, session and report improvements", () => {
    const release = APP_UPDATES[17]!;
    expect(release).toMatchObject({ id: "2026-10-22-melody-reading-continuation", sequence: 18,
      version: "2.9.23", title: "What's New in Prelude v2.9.23", date: "2026-10-22" });
    expect(release.changes).toHaveLength(4);
    expect(release.changes[0]).toMatch(/both measures before you start.*cursor aligned with the engraved music/);
    expect(release.changes[1]).toMatch(/Continuous Practice.*sustain pedal or Try Another.*without another Ready click.*synchronized visual 3–2–1/);
    expect(release.changes[2]).toMatch(/optional Piano Rolodex.*manually assembled V2.*select or clear the entire exercise pool.*stable layouts.*focus/);
    expect(release.changes[3]).toContain("distinguish reaching a target from closing the attempt");
    expect(release.changes.join(" ")).not.toMatch(/gapless|uninterrupted|certified/i);
  });
  it("offers only 2.9.23 after acknowledged 2.9.22 and protects its marker from an older cached build", () => {
    const previous = APP_UPDATES[16]!;
    let saved = JSON.stringify({ id: previous.id, sequence: previous.sequence });
    const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } };
    const displayed = unseenAppUpdates(APP_UPDATES.slice(0, 18), readAppUpdateAcknowledgment(storage));
    expect(displayed).toEqual([APP_UPDATES[17]]);
    expect(acknowledgeAppUpdates(storage, displayed)).toBe(true);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 18), readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 17), readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(acknowledgeAppUpdates(storage, [previous])).toBe(true);
    expect(readAppUpdateAcknowledgment(storage)).toEqual({ id: APP_UPDATES[17]!.id, sequence: 18 });
  });
  it("preserves the three reviewed MIDI reliability improvements for 2.9.24", () => {
    const release = APP_UPDATES[18]!;
    expect(release).toMatchObject({ id: "2026-10-24-continuous-midi-input", sequence: 19, version: "2.9.24",
      title: "What's New in Prelude v2.9.24", date: "2026-10-24" });
    expect(release.changes).toHaveLength(3);
    expect(release.changes[0]).toMatch(/Choose your MIDI piano.*select the input.*Continuous-Tempo.*Piano Rolodex.*remembers your choice in this browser/);
    expect(release.changes[1]).toMatch(/play a note.*before starting the count-in.*Replay keeps the same verified input/);
    expect(release.changes[2]).toMatch(/no notes were captured.*warning.*check the selected piano.*original results stay intact/);
    expect(release.changes.join(" ")).not.toMatch(/certified|calibrated|hardware failure|automatically chooses/i);
  });
  it("offers only 2.9.24 after acknowledged 2.9.23 and protects its marker from a cached 2.9.23 build", () => {
    const previous = APP_UPDATES[17]!, newest = APP_UPDATES[18]!;
    let saved = JSON.stringify({ id: previous.id, sequence: previous.sequence });
    const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } };
    const displayed = unseenAppUpdates(APP_UPDATES.slice(0, 19), readAppUpdateAcknowledgment(storage));
    expect(displayed).toEqual([newest]);
    expect(acknowledgeAppUpdates(storage, displayed)).toBe(true);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 19), readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 18), readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(acknowledgeAppUpdates(storage, [previous])).toBe(true);
    expect(readAppUpdateAcknowledgment(storage)).toEqual({ id: newest.id, sequence: 19 });
  });
  it("preserves the Piece Library search announcement for 2.9.25", () => {
    const release = APP_UPDATES[19]!;
    expect(release).toMatchObject({ id: "2026-11-06-piece-library-search", sequence: 20, version: "2.9.25",
      title: "What's New in Prelude v2.9.25", date: "2026-11-06" });
    expect(release.changes).toEqual([
      "Find saved music faster with Piece Library title search, matching counts, and a clear action that keeps your selected sorting.",
    ]);
  });
  it("offers only the search update after acknowledged 2.9.24 and protects its marker from that cached build", () => {
    const previous = APP_UPDATES[18]!, newest = APP_UPDATES[19]!;
    const catalog = APP_UPDATES.slice(0, 20);
    let saved = JSON.stringify({ id: previous.id, sequence: previous.sequence });
    const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } };
    const displayed = unseenAppUpdates(catalog, readAppUpdateAcknowledgment(storage));
    expect(displayed).toEqual([newest]);
    expect(acknowledgeAppUpdates(storage, displayed)).toBe(true);
    expect(unseenAppUpdates(catalog, readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 19), readAppUpdateAcknowledgment(storage))).toEqual([]);
    expect(acknowledgeAppUpdates(storage, [previous])).toBe(true);
    expect(readAppUpdateAcknowledgment(storage)).toEqual({ id: newest.id, sequence: 20 });
  });
  it("preserves the 2.9.26 Piece Practice save recovery announcement", () => {
    const previous = APP_UPDATES[19]!, release = APP_UPDATES[20]!;
    expect(release).toMatchObject({ id: "2026-11-24-piece-practice-save-recovery", sequence: 21, version: "2.9.26",
      title: "What's New in Prelude v2.9.26", date: "2026-11-24" });
    expect(release.changes[0]).toMatch(/keeps your saved history when a save fails.*resume from the previous saved checkpoint/);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 21), previous)).toEqual([release]);
  });
  it("preserves the 2.9.27 early-stop report announcement", () => {
    const release = APP_UPDATES[21]!;
    expect(release).toMatchObject({ sequence: 22, version: "2.9.27", title: "What's New in Prelude v2.9.27" });
    expect(release.changes.join(" ")).toContain("End pitch-first Piece Practice");
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 22), APP_UPDATES[20]!)).toEqual([release]);
  });
  it("offers the Sequence update after 2.9.27 and keeps an acknowledged update hidden", () => {
    const catalog = APP_UPDATES.slice(0, 23), release = catalog[22]!;
    expect(release).toMatchObject({
      id: "2026-11-29-sequence-root-eligibility", sequence: 23, date: "2026-11-29",
      version: "2.9.28", title: "What's New in Prelude v2.9.28",
    });
    expect(release.changes.join(" ")).toMatch(/fits the clef.*spelled correctly.*B augmented.*when no roots fit/i);
    expect(unseenAppUpdates(catalog, APP_UPDATES[21]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 22), release)).toEqual([]);
  });
  it("offers only the Improv review announcement after 2.9.28", () => {
    const catalog = APP_UPDATES.slice(0, 24), release = catalog[23]!;
    expect(release).toMatchObject({ id: "2026-11-29-improv-review-performance", sequence: 24, date: "2026-11-29",
      version: "2.9.29", title: "What's New in Prelude v2.9.29" });
    expect(release.changes).toEqual(["Long Improv recordings open faster for review, especially when a keyboard sends repeated notes without releases. You can switch takes while the staff and performance summary are loading."]);
    expect(unseenAppUpdates(catalog, APP_UPDATES[22]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 23), release)).toEqual([]);
  });
  it("offers only the Improv library announcement after 2.9.29", () => {
    const catalog = APP_UPDATES.slice(0, 25), release = catalog[24]!;
    expect(release).toMatchObject({ id: "2026-11-29-improv-library-history", sequence: 25, date: "2026-11-29",
      version: "2.9.30", title: "What's New in Prelude v2.9.30" });
    expect(release.changes.join(" ")).toMatch(/switch collections.*take counts.*first-take.*verified/i);
    expect(unseenAppUpdates(catalog, APP_UPDATES[23]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 24), release)).toEqual([]);
  });
  it("offers the direct navigation announcement after 2.9.30 and preserves acknowledgments across versions", () => {
    const catalog = APP_UPDATES.slice(0, 26), release = catalog[25]!;
    expect(release).toMatchObject({ sequence: 26, id: "2026-11-29-direct-piece-library-rolodex", date: "2026-11-29",
      version: "2.9.31", title: "What's New in Prelude v2.9.31" });
    expect(release.changes).toEqual(["Open Piece Library and Piano Rolodex from the main navigation. Study saved scores, revisit practice reports, and return to your saved passages. Choose Edit in Staff Builder when you want to change the music."]);
    expect(unseenAppUpdates(catalog, catalog[24]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 25), release)).toEqual([]);
  });
  it("offers the remembered settings announcement after 2.9.31 and respects prior acknowledgments", () => {
    const catalog = APP_UPDATES.slice(0, 27), release = catalog[26]!;
    expect(release).toMatchObject({ id: "2026-11-29-remember-practice-settings", sequence: 27, date: "2026-11-29",
      version: "2.9.32", title: "What's New in Prelude v2.9.32" });
    expect(release.changes).toEqual(["Prelude remembers your standalone practice settings and where you last practiced, even offline. Piece Practice and Continuous Tempo remember passages separately for each piece. You can reset these choices in Settings and keep your saved music, recordings and reports."]);
    expect(unseenAppUpdates(catalog, APP_UPDATES[25]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 26), release)).toEqual([]);
  });
  it("offers entry 28 after 2.9.32 and keeps its acknowledgment on rollback", () => {
    const catalog = APP_UPDATES.slice(0, 28), release = catalog[27]!;
    expect(release).toMatchObject({ id: "2026-11-30-piece-practice-competing-writers", sequence: 28, date: "2026-11-30",
      version: "2.9.33", title: "What's New in Prelude v2.9.33" });
    expect(release.changes).toEqual(["Piece Practice now protects saved results when the same run is open in two tabs. If another tab saves first, you can still copy or print your practice report."]);
    expect(unseenAppUpdates(catalog, APP_UPDATES[26]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 27), release)).toEqual([]);
  });
  it("offers entry 29 after 2.9.33 and respects its acknowledgment on rollback", () => {
    const catalog = APP_UPDATES.slice(0, 29), release = catalog[28]!;
    expect(release).toMatchObject({ id: "2026-11-30-library-draft-protection", sequence: 29, date: "2026-11-30",
      version: "2.9.34", title: "What's New in Prelude v2.9.34" });
    expect(release.changes).toEqual(["You can save different pieces and practice presets from two tabs. If both tabs edit the same score, Prelude keeps the saved version and lets you recover or download your draft."]);
    expect(unseenAppUpdates(catalog, APP_UPDATES[27]!)).toEqual([release]);
    expect(unseenAppUpdates(catalog, release)).toEqual([]);
    expect(unseenAppUpdates(APP_UPDATES.slice(0, 28), release)).toEqual([]);
  });
  it("offers only entry 30 on upgrade and honors its acknowledgment on rollback and return", () => {
    const catalog = APP_UPDATES.slice(0, 30), previous = catalog.slice(0, 29), release = catalog[29]!;
    expect(release).toEqual({ id: "2026-11-30-report-dialog-accessibility", sequence: 30, date: "2026-11-30",
      version: "2.9.35", title: "What's New in Prelude v2.9.35", changes: ["When you print a score, generate a practice report, or download a file, Tab stays within the options. Escape closes the dialog and returns you to your work."] });
    expect(unseenAppUpdates(catalog, previous[28]!)).toEqual([release]);
    const storage = new Map<string, string>();
    const local = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } };
    expect(acknowledgeAppUpdates(local, [release])).toBe(true);
    expect(unseenAppUpdates(previous, readAppUpdateAcknowledgment(local))).toEqual([]);
    expect(acknowledgeAppUpdates(local, [previous[28]!])).toBe(true);
    expect(readAppUpdateAcknowledgment(local)).toEqual({ id: release.id, sequence: 30 });
    expect(unseenAppUpdates(catalog, readAppUpdateAcknowledgment(local))).toEqual([]);
  });
  it.each([
    { sequence: 31, id: "2026-11-30-storage-failure-resilience", date: "2026-11-30", releaseVersion: "2.9.36", announcement: "Prelude tells you when a volume change applies only to this visit. If your browser can’t open your saved presets, you can still create, practice with, and download a local preset." },
    { sequence: 32, id: "2026-11-30-feature-recovery", date: "2026-11-30", releaseVersion: "2.9.37", announcement: "If a practice screen or Study View can’t open, you can retry it or switch modes without reloading Prelude." },
    { sequence: 33, id: "2026-12-01-feature-loading", date: "2026-12-01", releaseVersion: "2.9.38", announcement: "Free Play opens faster. Other practice modes load when you choose them and remain available offline after installation." },
    { sequence: 34, id: "2026-12-01-notation-rendering", date: "2026-12-01", releaseVersion: "2.9.39", announcement: "Sheet music stays in place as you practice. Note feedback and Study View annotations update without redrawing unchanged notes." },
    { sequence: 35, id: "2026-12-01-retained-legacy-midi", date: "2026-12-01", releaseVersion: "2.9.40", announcement: "You can visit Free Play and return to your legacy Practice Session with the same target, progress and MIDI keyboard ready to play." },
    { sequence: 36, id: "2026-12-01-practice-history", date: "2026-12-01", releaseVersion: "2.9.41", announcement: "Weekly Practice history opens faster when you have many saved attempts. Removing a passage from a large Piano Rolodex is quicker, too." },
    { sequence: 37, id: "2026-12-01-melody-capture", date: "2026-12-01", releaseVersion: "2.9.42", announcement: "Melody records dense MIDI passages more efficiently. If too many notes arrive in one phrase, practice stops and you can review the notes it captured." },
    { sequence: 38, id: "2026-12-01-pitch-integrity", date: "2026-12-01", releaseVersion: "2.9.43", announcement: "Staff Builder flags notes that look different from the pitch practice expects. Choose which pitch to keep, then save the correction before practicing." },
    { sequence: 39, id: "2026-12-01-library-keyboard", date: "2026-12-01", releaseVersion: "2.9.44", announcement: "Piano Rolodex keeps your place when a passage leaves the list. You can close a Weekly Program import while it saves and see the result in the library." },
    { sequence: 40, id: "2026-12-02-audio-controls", date: "2026-12-02", releaseVersion: "2.9.45", announcement: "Free Play and Sequences now show only the sound controls they support. Volume labels focus the correct slider when a Practice Session stays open in the background. In Weekly Programs, earlier revisions stay available for preview when you save a newer one." },
    { sequence: 41, id: "2026-12-02-melody-pitch-review", date: "2026-12-02", releaseVersion: "2.9.46", announcement: "Melody review and practice reports now show whether you mastered a trial’s pitches on the first reading or on a retry. Timing and movement scores are shown separately." },
    { sequence: 42, id: "2026-12-02-freeplay-playback", date: "2026-12-02", releaseVersion: "2.9.47", announcement: "Free Play now triggers each virtual note once per activation, including quick repeats and notes played together." },
    { sequence: 43, id: "2026-12-03-repertoire-print", date: "2026-12-03", releaseVersion: "2.9.48", announcement: "Repertoire printing now starts with the title and opening music. Choose Ink saver for lighter practice copies, or keep Standard for high-contrast scores." },
    { sequence: 44, id: "2026-12-10-daily-fundamentals", date: "2026-12-10", releaseVersion: "2.9.49", announcement: "Daily Fundamentals brings four weeks of guided piano practice to Prelude. Press Begin for a scale or arpeggio, a reading exercise, chord changes, and a short original piece. Your progress saves locally, so you can resume an interrupted session and practice offline." },
    { sequence: 45, id: "2026-12-12-practice-readability", date: "2026-12-12", releaseVersion: "2.9.50", announcement: "Practice buttons, selected settings and keyboard focus are easier to see. Free Play keeps held notes and controls in view, and Daily Fundamentals makes upcoming notes and progress clearer on small screens." },
    { sequence: 46, id: "2026-12-12-scales-technique", date: "2026-12-12", releaseVersion: "2.9.51", announcement: "Scales & Technique lets you play scales, arpeggios and a traveling Scale Crawl straight through. Follow the score, shape a crescendo and review your timing, touch and articulation. Calibrate your MIDI piano and revisit performances offline." },
    { sequence: 47, id: "2026-12-13-midi-piano", date: "2026-12-13", releaseVersion: version, announcement: "Prelude remembers your preferred MIDI piano across practice activities. Daily Fundamentals and Scales & Technique use your established piano connection without repeated device selection." },
  ])("offers entry $sequence on upgrade and honors its acknowledgment on rollback and return", ({ sequence, id, date, releaseVersion, announcement }) => {
    const catalog = APP_UPDATES.slice(0, sequence), previous = catalog.slice(0, -1);
    const last = previous.at(-1)!, release = catalog.at(-1)!;
    expect(release).toEqual({ id, sequence, date, version: releaseVersion,
      title: "What's New in Prelude v" + releaseVersion, changes: [announcement] });
    const storage = new Map<string, string>();
    const local = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } };
    expect(acknowledgeAppUpdates(local, [last])).toBe(true);
    expect(unseenAppUpdates(catalog, readAppUpdateAcknowledgment(local))).toEqual([release]);
    expect(acknowledgeAppUpdates(local, [release])).toBe(true);
    expect(unseenAppUpdates(catalog, readAppUpdateAcknowledgment(local))).toEqual([]);
    expect(unseenAppUpdates(previous, readAppUpdateAcknowledgment(local))).toEqual([]);
    expect(acknowledgeAppUpdates(local, [last])).toBe(true);
    expect(readAppUpdateAcknowledgment(local)).toEqual({ id, sequence });
    expect(unseenAppUpdates(catalog, readAppUpdateAcknowledgment(local))).toEqual([]);
  });
  it("collects multiple missed known updates newest first without changing the catalog", () => {
    expect(unseenAppUpdates(updates, { id: "update-2", sequence: 2 }).map((update) => update.id)).toEqual(["update-4", "update-3"]);
    expect(updates.map((update) => update.sequence)).toEqual([1, 2, 3, 4]);
  });
  it("returns nothing when the latest update was acknowledged", () => {
    expect(unseenAppUpdates(updates, { id: "update-4", sequence: 4 })).toEqual([]);
  });
  it.each([null, { id: "pruned", sequence: 2 }, { id: "update-2", sequence: 1 }])("shows only newest for missing/unknown/mismatched state: %s", (seen) => {
    expect(unseenAppUpdates(updates, seen)).toEqual([updates[3]]);
  });
  it("suppresses old notes when a newer build already wrote a valid marker", () => {
    expect(unseenAppUpdates(updates, { id: "future", sequence: 8 })).toEqual([]);
    expect(unseenAppUpdates([], null)).toEqual([]);
  });
  it.each([{}, [], { id: "", sequence: 1 }, { id: "x", sequence: -1 }, { id: "x", sequence: 1.5 }, { id: "x", sequence: "2" }])("rejects malformed acknowledgment %s", (value) => {
    expect(parseAppUpdateAcknowledgment(value)).toBeNull();
  });
  it.each([
    [updates[1]!, updates[0]!],
    [updates[0]!, { ...updates[1]!, id: updates[0]!.id }],
    [updates[0]!, { ...updates[1]!, sequence: 1 }],
    [{ ...updates[0]!, changes: [] }],
  ])("rejects invalid or non-increasing catalogs", (...catalog) => {
    expect(() => assertAppUpdateCatalog(catalog)).toThrow();
  });
});
