export type AppUpdate = Readonly<{
  id: string;
  sequence: number;
  title: string;
  date: string;
  version?: string;
  changes: readonly string[];
}>;

export type AppUpdateAcknowledgment = Readonly<{ id: string; sequence: number }>;

// Append in increasing sequence order. IDs/sequences never change after publication.
export const APP_UPDATES: readonly AppUpdate[] = [{
  id: "2026-10-05-update-notices",
  sequence: 1,
  title: "Updates are now easier to manage",
  date: "2026-10-05",
  version: "2.8.8",
  changes: [
    "Prelude lets you know when an update is ready, so you can choose when to reload.",
    "What's New summarizes product updates you haven't acknowledged yet.",
  ],
}, {
  id: "2026-10-06-acoustic-piece-practice",
  sequence: 2,
  title: "Practice with violin and ocarina",
  date: "2026-10-06",
  version: "2.9.0",
  changes: [
    "Provisional microphone input brings supported monophonic violin and ocarina practice to Piece Practice.",
    "Adjustable pitch tolerance lets you practice with instruments that run a little sharp or flat.",
  ],
}, {
  id: "2026-10-07-violin-preflight-analysis",
  sequence: 3,
  title: "Check violin tuning before practice",
  date: "2026-10-07",
  version: "2.9.1",
  changes: [
    "A provisional open-string preflight checks G, D, A and E before violin microphone practice, with Retry, Skip and tuning guidance.",
    "Export bounded local scalar pitch evidence as JSON for your own analysis. No audio is recorded or uploaded; evidence is temporary until exported.",
    "Concert-pitch targets and practice acceptance remain unchanged. Ocarina calibration and instrument diagrams are still future work.",
  ],
}, {
  id: "2026-10-09-local-performance-recording",
  sequence: 4,
  title: "Listen back to your Piece Practice performances",
  date: "2026-10-09",
  version: "2.9.4",
  changes: [
    "Opt in to local violin or ocarina performance recording during Piece Practice. Calibration is excluded.",
    "Play back and download temporary recording segments before leaving or closing the page. Audio is never automatically uploaded.",
    "Recording does not change pitch grading, scalar analysis JSON, reports or saved run evidence.",
  ],
}, {
  id: "2026-10-09-piano-performance-recording",
  sequence: 5,
  title: "Record audible piano performances",
  date: "2026-10-09",
  version: "2.9.5",
  changes: [
    "Piano Piece Practice now offers optional local microphone recording while MIDI continues to handle note grading.",
    "Record the piano sound audible in the room, then play back and download separate temporary segments. Headphones-only piano output may not be captured.",
    "Recording defaults Off, never automatically uploads audio, and can fail or stop without interrupting MIDI practice. Resume recording explicitly after an interruption.",
  ],
}, {
  id: "2026-10-09-violin-fingerboard",
  sequence: 6,
  title: "Find violin notes in first position",
  date: "2026-10-09",
  version: "2.9.6",
  changes: [
    "Violin microphone Piece Practice now shows a beginner first-position fingerboard with suggested strings, alternatives and optional pitch-name stickers.",
    "Expected notes and live pitch-derived possible locations use separate markers. Microphone pitch cannot identify your actual string or finger.",
    "The schematic guide does not change calibration, grading or recording. Ocarina fingering diagrams still require a verified instrument chart.",
  ],
}, {
  id: "2026-10-10-piece-practice-layout",
  sequence: 7,
  title: "Keep the music in view while practicing",
  date: "2026-10-10",
  version: "2.9.7",
  changes: [
    "Piece Practice puts playing feedback, notation and the violin guide ahead of recording controls, practice details and acoustic exports.",
    "The violin guide enlarges proportional first-position spacing and puts string, sticker and alternate-location controls in a disclosure.",
    "Recording notices remain visible near the playing area. Grading, calibration, recording and saved evidence are unchanged.",
  ],
}, {
  id: "2026-10-10-ocarina-fingering",
  sequence: 8,
  title: "See which ocarina holes to cover",
  date: "2026-10-10",
  version: "2.9.8",
  changes: [
    "Ocarina microphone Piece Practice now shows front and back fingering diagrams for thirteen natural pitches in a provisional Standard 12-hole Alto C profile.",
    "Expected fingering and live pitch-derived suggestions stay separate. The microphone cannot identify your actual covered holes; unsupported pitches show no verified fingering.",
    "The manufacturer's chart and subhole layout remain unverified. Grading, calibration, recording and saved evidence are unchanged.",
  ],
}, {
  id: "2026-10-10-improv-workspace",
  sequence: 9,
  title: "Preserve your first piano take",
  date: "2026-10-10",
  version: "2.9.13",
  changes: [
    "Improv records uninterrupted performances from one selected physical MIDI input: sight-read from your own book or explore freely without accuracy grading.",
    "Named browser-local collections preserve the original first take and numbered later attempts, with confirmed saves, descriptive review and approximate piano replay.",
    "Download MIDI projections or full JSON collection backups; restore backups into separate histories. Browser storage can be cleared or evicted. Room audio is still deferred.",
  ],
}, {
  id: "2026-10-10-improv-room-audio",
  sequence: 10,
  title: "Record the sound of your piano in Improv",
  date: "2026-10-10",
  version: "2.9.14",
  changes: [
    "Record microphone sound alongside Improv MIDI, off by default. Preview/download temporary audio in the browser's format; alignment is approximate.",
    "Audio is not permanently stored or included in MIDI/JSON backups. MIDI stays browser-local, subject to eviction. No accuracy grading; physical audio fidelity still needs testing.",
  ],
}, {
  id: "2026-10-11-staff-builder-qol",
  sequence: 11,
  title: "Read and protect your Staff Builder scores",
  date: "2026-10-11",
  version: "2.9.15",
  changes: [
    "Open Study View directly from a saved piece in the library, with full-sheet notation and printing.",
    "Lock Editing keeps the score and pending pitches read-only while your piano remains connected. Unlock to resume; opening another piece starts unlocked.",
  ],
}, {
  id: "2026-10-11-improv-rolling-staff",
  sequence: 12,
  title: "See recent playing in Improv",
  date: "2026-10-11",
  version: "2.9.16",
  changes: [
    "Improv now keeps recent notes on a scrolling grand staff with a blue elapsed-time playhead and key-down duration trails.",
    "Reopen saved takes and explore earlier or later time windows. This is observed MIDI performance, not automatically transcribed or rhythmically validated sheet music.",
    "Optional room audio remains temporary until downloaded and is not included in MIDI or JSON backups.",
  ],
}, {
  id: "2026-10-11-improv-pause-resume",
  sequence: 13,
  title: "Pause and continue an Improv take",
  date: "2026-10-11",
  version: "2.9.17",
  changes: [
    "Pause and Resume keep the same take in sight-reading and free improvisation. Musical time, the rolling staff, replay and MIDI downloads exclude intentional breaks.",
    "Paused MIDI remains original continuity evidence in JSON backups. Resume waits for local control acknowledgment; temporary room audio pauses with the take where supported.",
    "Room audio remains temporary until downloaded. Its browser timing is approximate, and an independent microphone failure leaves healthy MIDI capture available.",
  ],
}, {
  id: "2026-10-11-download-filenames",
  sequence: 14,
  title: "Choose your download filenames",
  date: "2026-10-11",
  version: "2.9.19",
  changes: [
    "Score, MIDI, JSON and microphone downloads now let you edit the name and choose a number from 001 to 999. Every download starts at 001; 000 is reserved and no counter is remembered.",
    "Filename numbers never change Improv take identities. Original file contents and native audio formats remain unchanged; your browser handles the download location and duplicate names.",
    "Print / Save as PDF stays in the browser's print dialog. Temporary audio remains in this page until you explicitly discard it; verify downloaded files first.",
  ],
}, {
  id: "2026-10-12-preferred-export-folder",
  sequence: 15,
  title: "Choose where Save As starts",
  date: "2026-10-12",
  version: "2.9.20",
  changes: [
    "Settings → Exports can remember a preferred starting folder for optional native Save As in supported secure browsers. The preference is local to this browser/device and may need renewed access.",
    "Save As uses your filename preview and reports Saved only after writing closes successfully. Download Normally remains an explicit browser-download request; no automatic destination or suffix counter is added.",
    "Confirming replacement of an existing file may erase its contents before Prelude writes, even if saving later fails. Original exports and temporary recordings remain available for retry; aborting does not guarantee restoration.",
  ],
}, {
  id: "2026-10-13-export-counters-print-names",
  sequence: 16,
  title: "Export, calibrate and follow Improv replay",
  date: "2026-10-13",
  version: "2.9.21",
  changes: [
    "Downloads suggest the next number locally for each sanitized name and format after successful Save As or a normal download request. You can still edit Name and Number; 000 is reserved and sequences stop at 999.",
    "Staff Builder, Piece Practice and Practice Session printing now suggest piece or report names. PDF suggestions always use 001; your browser controls the actual PDF filename and saving.",
    "File contents, take and segment identities, preferred-folder permissions and native replacement behavior remain unchanged. Prelude does not check existing files on disk or guarantee unique numbers across simultaneous tabs.",
    "Violin beginner calibration now remembers a selected acceptance tolerance from ±1 to ±30 cents, with the existing ±10-cent default. Stop listening to adjust it; previous attempts and fixed tuning-quality guidance keep their meaning. Piece Practice grading and ocarina behavior are unchanged.",
    "Saved Improv takes now show a moving replay playhead with a following review window. It uses the replay's musical time, excluding capture pauses, with the existing Play and Stop controls. Notes and saved evidence are unchanged; sampled audio timing remains approximate.",
  ],
}, {
  id: "2026-10-20-repertoire-practice-loop",
  sequence: 17,
  title: "What's New in Prelude v2.9.22",
  date: "2026-10-20",
  version: "2.9.22",
  changes: [
    "Continuous-Tempo Piece Practice: use a physical MIDI piano to practice selected measures of your saved music at a steady tempo. Prelude keeps moving through mistakes and reports pitch and onset timing separately.",
    "Practice Rolodex: save difficult passages, organize them, and revisit the exact saved music, measure range and practice tempo, even if the original piece changes.",
    "Repertoire in Today's Piano Lesson: optionally add one eligible saved Piano passage after your regular fundamentals. Lessons remain unchanged when repertoire is disabled.",
    "Progress and Retention: review comparable attempts, work toward three clean pitch-and-onset performances, and revisit passages on a later day. Automatic qualification is off by default and requires explicit owner acceptance with a real MIDI piano. Earlier provisional results never qualify retroactively; physical timing acceptance remains pending.",
    "Better Piece Practice Controls: with MIDI connected, the virtual keyboard hides by default. Optional performance-audio recording is easier to reach, with recording details and exports still available.",
  ],
}, {
  id: "2026-10-22-melody-reading-continuation",
  sequence: 18,
  title: "What's New in Prelude v2.9.23",
  date: "2026-10-22",
  version: "2.9.23",
  changes: [
    "Better Melody reading: see both measures before you start, and follow a cursor aligned with the engraved music.",
    "Hands-free Melody continuation: in Continuous Practice, use the sustain pedal or Try Another to launch the next phrase's count-in without another Ready click. A synchronized visual 3–2–1 countdown marks the opening beat.",
    "More flexible practice sessions: add an optional Piano Rolodex passage at the end of manually assembled V2 sessions, select or clear the entire exercise pool, and enjoy more stable layouts and improved focus between exercises.",
    "Clearer reports: individual reports distinguish reaching a target from closing the attempt.",
  ],
}, {
  id: "2026-10-24-continuous-midi-input",
  sequence: 19,
  title: "What's New in Prelude v2.9.24",
  date: "2026-10-24",
  version: "2.9.24",
  changes: [
    "Choose your MIDI piano: select the input you play through for Continuous-Tempo Piece Practice and Piano Rolodex. Prelude remembers your choice in this browser.",
    "Check your connection before performing: play a note and see it arrive before starting the count-in. Replay keeps the same verified input while its connection remains valid.",
    "Clearer performance results: when no notes were captured during a performance, Prelude shows a warning and asks you to check the selected piano. Your original results stay intact.",
  ],
}, {
  id: "2026-11-06-piece-library-search",
  sequence: 20,
  title: "What's New in Prelude v2.9.25",
  date: "2026-11-06",
  version: "2.9.25",
  changes: [
    "Find saved music faster with Piece Library title search, matching counts, and a clear action that keeps your selected sorting.",
  ],
}, {
  id: "2026-11-24-piece-practice-save-recovery",
  sequence: 21,
  title: "What's New in Prelude v2.9.26",
  date: "2026-11-24",
  version: "2.9.26",
  changes: [
    "Pitch-first Piece Practice keeps your saved history when a save fails. If Restart Piece cannot save the new run, you can still resume from the previous saved checkpoint.",
  ],
}, {
  id: "2026-11-29-piece-practice-early-stop",
  sequence: 22,
  title: "What's New in Prelude v2.9.27",
  date: "2026-11-29",
  version: "2.9.27",
  changes: [
    "End pitch-first Piece Practice at any note and review what you played. Saved reports include your stopping measure in the PDF filename.",
  ],
}, {
  id: "2026-11-29-sequence-root-eligibility",
  sequence: 23,
  title: "What's New in Prelude v2.9.28",
  date: "2026-11-29",
  version: "2.9.28",
  changes: [
    "Sequence practice checks that every note fits the clef and can be spelled correctly. Arpeggio settings explain why B augmented is omitted, and practice shows how to continue when no roots fit.",
  ],
}, {
  id: "2026-11-29-improv-review-performance",
  sequence: 24,
  title: "What's New in Prelude v2.9.29",
  date: "2026-11-29",
  version: "2.9.29",
  changes: [
    "Long Improv recordings open faster for review, especially when a keyboard sends repeated notes without releases. You can switch takes while the staff and performance summary are loading.",
  ],
}, {
  id: "2026-11-29-improv-library-history",
  sequence: 25,
  title: "What's New in Prelude v2.9.30",
  date: "2026-11-29",
  version: "2.9.30",
  changes: [
    "Large Improv libraries open faster. You can switch collections while take history loads. Take counts and the original First-Take status appear once the selected history is verified.",
  ],
}, {
  id: "2026-11-29-direct-piece-library-rolodex",
  sequence: 26,
  title: "What's New in Prelude v2.9.31",
  date: "2026-11-29",
  version: "2.9.31",
  changes: [
    "Open Piece Library and Piano Rolodex from the main navigation. Study saved scores, revisit practice reports, and return to your saved passages. Choose Edit in Staff Builder when you want to change the music.",
  ],
}, {
  id: "2026-11-29-remember-practice-settings",
  sequence: 27,
  title: "What's New in Prelude v2.9.32",
  date: "2026-11-29",
  version: "2.9.32",
  changes: [
    "Prelude remembers your standalone practice settings and where you last practiced, even offline. Piece Practice and Continuous Tempo remember passages separately for each piece. You can reset these choices in Settings and keep your saved music, recordings and reports.",
  ],
}, {
  id: "2026-11-30-piece-practice-competing-writers",
  sequence: 28,
  title: "What's New in Prelude v2.9.33",
  date: "2026-11-30",
  version: "2.9.33",
  changes: [
    "Piece Practice now protects saved results when the same run is open in two tabs. If another tab saves first, you can still copy or print your practice report.",
  ],
}, {
  id: "2026-11-30-library-draft-protection",
  sequence: 29,
  title: "What's New in Prelude v2.9.34",
  date: "2026-11-30",
  version: "2.9.34",
  changes: [
    "You can save different pieces and practice presets from two tabs. If both tabs edit the same score, Prelude keeps the saved version and lets you recover or download your draft.",
  ],
}, {
  id: "2026-11-30-report-dialog-accessibility",
  sequence: 30,
  title: "What's New in Prelude v2.9.35",
  date: "2026-11-30",
  version: "2.9.35",
  changes: [
    "When you print a score, generate a practice report, or download a file, Tab stays within the options. Escape closes the dialog and returns you to your work.",
  ],
}, {
  id: "2026-11-30-storage-failure-resilience",
  sequence: 31,
  title: "What's New in Prelude v2.9.36",
  date: "2026-11-30",
  version: "2.9.36",
  changes: [
    "Prelude tells you when a volume change applies only to this visit. If your browser can’t open your saved presets, you can still create, practice with, and download a local preset.",
  ],
}, {
  id: "2026-11-30-feature-recovery",
  sequence: 32,
  title: "What's New in Prelude v2.9.37",
  date: "2026-11-30",
  version: "2.9.37",
  changes: [
    "If a practice screen or Study View can’t open, you can retry it or switch modes without reloading Prelude.",
  ],
}, {
  id: "2026-12-01-feature-loading",
  sequence: 33,
  title: "What's New in Prelude v2.9.38",
  date: "2026-12-01",
  version: "2.9.38",
  changes: [
    "Free Play opens faster. Other practice modes load when you choose them and remain available offline after installation.",
  ],
}, {
  id: "2026-12-01-notation-rendering",
  sequence: 34,
  title: "What's New in Prelude v2.9.39",
  date: "2026-12-01",
  version: "2.9.39",
  changes: [
    "Sheet music stays in place as you practice. Note feedback and Study View annotations update without redrawing unchanged notes.",
  ],
}, {
  id: "2026-12-01-retained-legacy-midi",
  sequence: 35,
  title: "What's New in Prelude v2.9.40",
  date: "2026-12-01",
  version: "2.9.40",
  changes: [
    "You can visit Free Play and return to your legacy Practice Session with the same target, progress and MIDI keyboard ready to play.",
  ],
}, {
  id: "2026-12-01-practice-history",
  sequence: 36,
  title: "What's New in Prelude v2.9.41",
  date: "2026-12-01",
  version: "2.9.41",
  changes: [
    "Weekly Practice history opens faster when you have many saved attempts. Removing a passage from a large Piano Rolodex is quicker, too.",
  ],
}, {
  id: "2026-12-01-melody-capture",
  sequence: 37,
  title: "What's New in Prelude v2.9.42",
  date: "2026-12-01",
  version: "2.9.42",
  changes: [
    "Melody records dense MIDI passages more efficiently. If too many notes arrive in one phrase, practice stops and you can review the notes it captured.",
  ],
}, {
  id: "2026-12-01-pitch-integrity",
  sequence: 38,
  title: "What's New in Prelude v2.9.43",
  date: "2026-12-01",
  version: "2.9.43",
  changes: [
    "Staff Builder flags notes that look different from the pitch practice expects. Choose which pitch to keep, then save the correction before practicing.",
  ],
}, {
  id: "2026-12-01-library-keyboard",
  sequence: 39,
  title: "What's New in Prelude v2.9.44",
  date: "2026-12-01",
  version: "2.9.44",
  changes: [
    "Piano Rolodex keeps your place when a passage leaves the list. You can close a Weekly Program import while it saves and see the result in the library.",
  ],
}, {
  id: "2026-12-02-audio-controls",
  sequence: 40,
  title: "What's New in Prelude v2.9.45",
  date: "2026-12-02",
  version: "2.9.45",
  changes: [
    "Free Play and Sequences now show only the sound controls they support. Volume labels focus the correct slider when a Practice Session stays open in the background. In Weekly Programs, earlier revisions stay available for preview when you save a newer one.",
  ],
}, {
  id: "2026-12-02-melody-pitch-review",
  sequence: 41,
  title: "What's New in Prelude v2.9.46",
  date: "2026-12-02",
  version: "2.9.46",
  changes: [
    "Melody review and practice reports now show whether you mastered a trial’s pitches on the first reading or on a retry. Timing and movement scores are shown separately.",
  ],
}, {
  id: "2026-12-02-freeplay-playback",
  sequence: 42,
  title: "What's New in Prelude v2.9.47",
  date: "2026-12-02",
  version: "2.9.47",
  changes: [
    "Free Play now triggers each virtual note once per activation, including quick repeats and notes played together.",
  ],
}, {
  id: "2026-12-03-repertoire-print",
  sequence: 43,
  title: "What's New in Prelude v2.9.48",
  date: "2026-12-03",
  version: "2.9.48",
  changes: [
    "Repertoire printing now starts with the title and opening music. Choose Ink saver for lighter practice copies, or keep Standard for high-contrast scores.",
  ],
}, {
  id: "2026-12-10-daily-fundamentals",
  sequence: 44,
  title: "What's New in Prelude v2.9.49",
  date: "2026-12-10",
  version: "2.9.49",
  changes: [
    "Daily Fundamentals brings four weeks of guided piano practice to Prelude. Press Begin for a scale or arpeggio, a reading exercise, chord changes, and a short original piece. Your progress saves locally, so you can resume an interrupted session and practice offline.",
  ],
}, {
  id: "2026-12-12-practice-readability",
  sequence: 45,
  title: "What's New in Prelude v2.9.50",
  date: "2026-12-12",
  version: "2.9.50",
  changes: [
    "Practice buttons, selected settings and keyboard focus are easier to see. Free Play keeps held notes and controls in view, and Daily Fundamentals makes upcoming notes and progress clearer on small screens.",
  ],
}, {
  id: "2026-12-12-scales-technique",
  sequence: 46,
  title: "What's New in Prelude v2.9.51",
  date: "2026-12-12",
  version: "2.9.51",
  changes: [
    "Scales & Technique lets you play scales, arpeggios and a traveling Scale Crawl straight through. Follow the score, shape a crescendo and review your timing, touch and articulation. Calibrate your MIDI piano and revisit performances offline.",
  ],
}, {
  id: "2026-12-13-midi-piano",
  sequence: 47,
  title: "What's New in Prelude v2.9.52",
  date: "2026-12-13",
  version: "2.9.52",
  changes: [
    "Prelude remembers your preferred MIDI piano across practice activities. Daily Fundamentals and Scales & Technique use your established piano connection without repeated device selection.",
  ],
}];

export function assertAppUpdateCatalog(updates: readonly AppUpdate[]): void {
  const ids = new Set<string>();
  let previousSequence = 0;
  for (const update of updates) {
    if (!update.id.trim() || ids.has(update.id) || !Number.isSafeInteger(update.sequence) || update.sequence <= previousSequence
      || !update.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(update.date)
      || !update.changes.length || update.changes.some((change) => !change.trim())) {
      throw new Error("Product updates need unique IDs, increasing positive sequences, dates, titles and changes.");
    }
    ids.add(update.id); previousSequence = update.sequence;
  }
}

export function parseAppUpdateAcknowledgment(value: unknown): AppUpdateAcknowledgment | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === "string" && candidate.id.trim().length > 0
    && typeof candidate.sequence === "number" && Number.isSafeInteger(candidate.sequence) && candidate.sequence > 0
    ? { id: candidate.id, sequence: candidate.sequence } : null;
}

export function unseenAppUpdates(updates: readonly AppUpdate[], acknowledgment: AppUpdateAcknowledgment | null): readonly AppUpdate[] {
  assertAppUpdateCatalog(updates);
  const newest = updates.at(-1);
  if (!newest) return [];
  const seen = parseAppUpdateAcknowledgment(acknowledgment);
  if (seen && seen.sequence > newest.sequence) return [];
  const known = seen && updates.some((update) => update.id === seen.id && update.sequence === seen.sequence);
  return known ? updates.filter((update) => update.sequence > seen.sequence).reverse() : [newest];
}

assertAppUpdateCatalog(APP_UPDATES);
