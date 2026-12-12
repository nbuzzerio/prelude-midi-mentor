# Prelude UX/UI audit — 6 November 2026

Application version: **2.9.24**. Companions: [application correctness, efficiency, and architecture audit](2026-11-06-application-audit.md) and [prioritized implementation backlog](2026-11-06-prioritized-backlog.md). Updated with a second audit pass in the same review session.

This document proposes product improvements; none were implemented. It combines current source review, targeted jsdom component probes, and selected historical QA screenshots. Fresh browser access was unavailable and opening Brave was rejected by automatic approval review. Consequently, executed component behavior and source-backed interaction findings are distinguished from visual hypotheses and proposals that need browser, assistive-technology, or user testing.

## Overall direction

Prelude's strongest asset is its musical depth. Its main UX challenge is helping a learner find and complete one musical task without understanding the application's internal feature map, storage formats, or implementation history.

Keep standard musical terminology, independent practice engines, explicit microphone/MIDI permission, and honest feedback about what was actually assessed. Improve the entry points, hierarchy, interaction consistency, and recovery around those capabilities. A cosmetic redesign alone would leave the most consequential friction intact.

The recommended sequence is:

1. Repair keyboard/modal behavior, inoperative controls, and misleading save states.
2. Make the current task, input requirement, and next action obvious.
3. Surface saved music and today's practice directly.
4. Improve portrait-phone piano input and piano-distance readability.
5. Introduce shared visual/control conventions incrementally.
6. Validate the broader navigation/onboarding proposals with representative users before replacing the current shell.

## Findings with current-source evidence

### Storage compatibility checked before U1/U2

At `55de338`, the four production key literals occur only in `src/lib/storage/library-database.ts`. The storage session reads the retained localStorage documents for first-launch migration and later comparison with its migration receipt. The following paths consume the IndexedDB documents.

| Migrated document | Production readers and writers |
| --- | --- |
| Staff Builder piece library and practice metadata | Staff Builder and Piece Library enter through `StaffBuilderSession` and `useStaffBuilderLibrary`. Study View, printing, export, Piece Practice and Rolodex source checks receive scores through this owner. |
| Primary Staff Builder draft | The library hook reads, restores, saves and discards through the session and draft writer. |
| Competing Staff Builder drafts | The same hook and `staff-builder-draft-copies.ts` provide conflict recovery, download and explicit discard. |
| Legacy presets, curricula and selection | `PracticeSessionBuilder` opens a library session and passes it to the editor. Preset mutations, weekly plan import and last-used updates pass through `savePracticeSessionLibrary`. |

Hosted weekly repertoire reads a frozen Rolodex entry from its own IndexedDB store. Weekly Program V2 and saved performance evidence also use their own stores. The inventory found no production caller using a retained snapshot as its current library.

### U1 — High: Print options do not behave like a modal

**Corrected in the 2.9.35 release candidate.** On commit `55de338`, production Chromium left focus on the Study View Print button when options opened. One Escape exited Study View. The options panel was a positioned div with ARIA attributes. Its parent handled Escape on the window.

Library and Study View printing now open a native modal with initial focus on the Print / Save PDF heading. Shift+Tab reaches Cancel, Tab returns to the selected radio button, and Escape returns to the Print button. A second Escape exits Study View. The panel scrolls its own content at short viewport heights.

### U2 — High: Report dialogs have an initial backwards-focus gap

**Corrected in the 2.9.35 release candidate.** In an early-ended Piece Practice report on `55de338`, Chromium moved focus into the page on the first Shift+Tab from Generate Report. Both Piece Practice and Practice Sessions focused a heading but only wrapped backwards from the first input.

The shared native dialog now contains both report forms, Download, Export Settings, Weekly Practice guides and import review, and the Practice Complete decision. Each workflow chooses its initial control and owns its dismissal rules. The browser makes the background inert. Closing an inner dialog restores the parent control. If that action disappeared after saving, the dialog looks for a surviving control in the same context.

During the dialog inventory, Continuous Tempo results and the lesson print document proved to be inline or printable views. Temporary recording and library recovery downloads use the shared filename dialog. Piece Practice conflict recovery uses the same report and clipboard controls as saved runs. The existing What's New and Improv departure dialogs use the native top layer. Destructive save/discard confirmations and the operating system print and file pickers retain their own dismissal behavior.

**Final candidate check.** Reusable print, report, weekly and completion dialogs now generate their own accessible IDs. Two native modal instances mounted together in Chromium resolved their names and descriptions to four distinct elements. Escape restored the child opener in the parent, then the original page opener. In the production app, Practice Complete required an explicit choice. Export Settings retained its pending folder operation through keyboard Escape and a native close request. Dismissing the picker released the busy state. The catalog comparison with commit `55de338` preserved all 29 earlier entries exactly. An acknowledgment of entry 30 survived rollback and return to 2.9.35.

**Verification and owner acceptance.** The initial U1/U2 review passed 232 focused tests in 21 files. The final 2.9.35 release check passed 209 focused tests in 15 files and all 5,076 tests in 330 files. Full verification also passed lint, type checks and the production PWA build. The existing A3 Chromium check passed for conflicting completed and early-ended reports and offline recovery. The production accessibility check in Chromium 159.0.8154.6 exercises both report forms, Study View, print, download retry and manual clipboard copying. It inspects the accessibility tree and drives real Tab, Shift+Tab and Escape at desktop, tablet and phone sizes. Nested dialogs and removal of their opener also have deterministic component coverage. Screen-reader announcements, system print and file-picker interaction, and physical-device ergonomics await owner acceptance. See [the browser procedure](../TESTING.md#report-and-dialog-accessibility).

<details>
<summary>U1/U2 changed files by responsibility</summary>

| Files | Change |
| --- | --- |
| `src/components/modal-dialog.tsx`, `src/index.css` | Native dialog lifecycle, keyboard containment and focus restoration. Shared print panel bounds, scrolling and backdrop. |
| `download-dialog.tsx`, `export-settings-dialog.tsx` | Use the dialog with filename or Close Settings as initial focus. Existing native picker, retry, delivery and cancellation callbacks still own the operation. |
| `staff-builder-print-options.tsx`, `staff-builder-study-view.tsx` | Focus the print heading and apply Escape to the active layer. |
| `piece-practice-results.tsx`, `practice-session-print-report.tsx` | Put report options in the native top layer. Pitch-first reports also focus and select manual-copy text as it appears. |
| `practice-session-runtime.tsx`, `weekly-practice-dialog.tsx` | Present the required completion decision and weekly import or guide flows with their existing actions and focus targets. |
| `weekly-practice-guide-dialog.tsx`, `staff-builder-guide-dialog.tsx`, `staff-builder-copy-score.tsx` | Focus and select clipboard fallback text during the render that reveals it. |
| `use-focus-mode.ts`, `continuous-workspace.tsx` | Defer global keyboard shortcuts to open dialogs, including when controls lose focus. |
| `modal-dialog.test.tsx`, `use-focus-mode.test.ts`, `setup-jsdom.ts` | Test nested dismissal, lost openers, shortcut isolation and the dialog lifecycle. |
| `staff-builder-study-view.test.tsx`, `practice-session-print-report.test.tsx`, `weekly-practice-guide-dialog.test.tsx` | Cover the first backwards Tab, two-layer Escape, and traversal through the guide disclosure. |
| `tests/browser/report-dialogs.mjs`, `tests/browser/piece-practice-writers.mjs` | Exercise production keyboard, pointer, accessibility-tree and viewport behavior using the existing isolated Chromium harness. |
| `docs/ARCHITECTURE.md`, `docs/TESTING.md` | Document dialog ownership, production replay commands and owner checks. |
| `2026-11-06-ux-ui-audit.md`, `2026-11-06-prioritized-backlog.md` | Record the compatibility inventory, reproduced findings, correction and outstanding owner acceptance. |
| `weekly-practice-import-dialog.tsx` | Connect each import text area to its own dialog description. |
| `export-settings-dialog.test.tsx`, `practice-session-runtime.test.tsx`, `staff-builder-print-options.test.tsx` | Verify mandatory and busy decisions and independent accessible IDs and radio selections. |
| `tests/browser/fixtures/nested-dialogs.tsx` | Provide two real dialog instances for native top-layer verification. |
| `package.json`, `README.md`, `app-updates.ts`, `app-updates.test.ts` | Prepare version 2.9.35, document candidate status, append announcement 30 and test upgrade and rollback acknowledgments. |

</details>

### U3 — Medium: Two modes expose a checkbox that cannot change

**Verified for the 2.9.45 release candidate, pending owner QA.** On committed 2.9.44, clicking Replay completed chords in Free Play or Sequences left it unchecked. Both now use the shared volume-only presentation. A Flashcards regression completes a virtual triad with replay enabled and disabled and checks the actual chord playback call.

| Shared audio-control consumer | Instrument volume | Feedback volume | Replay setting |
| --- | --- | --- | --- |
| Free Play | Yes | | |
| Sequences, standalone and hosted | Yes | Yes | |
| Flashcards, standalone | Yes | Yes | Replay completed chords |
| Flashcards, hosted | Yes | Yes | Supplied by the exercise configuration |
| Ear Training, standalone and hosted | Yes | Yes | |
| Staff Builder score toolbar | In volume disclosure | | |

### U4 — Medium: Retained legacy sessions can create duplicate audio-control IDs

**Verified for the 2.9.45 release candidate, pending owner QA.** With a legacy Flashcards exercise retained on 2.9.44, Chromium resolved Free Play’s instrument label and Ear Training’s instrument and feedback labels to hidden sliders. Each slider now generates its ID with React `useId`. Staff Builder’s volume disclosure also owns its panel ID.

At 1280 px, production Chromium checked each visible label’s native control, accessible slider name, focus, arrow-key adjustment, pointer adjustment and percentage feedback. At 360 px, Free Play and Sequences exposed labeled sliders within the viewport. StrictMode coverage checks concurrent instances and stable IDs after rerender. The legacy MIDI regression credited the first fresh attack on return and retained the exercise over twenty round trips. Blocked-storage and installed offline checks passed.

**Weekly Program follow-up.** On 2.9.44, importing revision 3 after selecting revision 2 left only revisions 1 and 3 in the selector. The mounted library now keeps each acknowledged revision for the selected program. The regression reselects revision 2, reads its original instructions and launches revision 3 for practice without reloading history.

**Delayed Weekly history.** A revision 1 read released after the saves of revisions 2 and 3 used to remove revision 2 from the selector. The library now merges saves acknowledged during that read with the returned history for the requested program. Regressions cover first load, re-reading the same program while selecting revision 2, and switching between two programs that both have a revision 1. Each case checks preview contents, focus, program isolation and launch of revision 3.

**Owner QA.** Start a legacy Flashcards exercise, visit Free Play and Ear Training, adjust the labeled volumes, then return and play the target on physical MIDI. On a narrow device with a screen reader, check the slider names, values and replay availability against the table.

**Verification.** Before release preparation, the focused run passed 270 tests in 17 files and full verification passed 5,204 tests in 335 files. The final 2.9.45 candidate passed 317 focused tests in 18 files and 5,207 tests in 335 files under `pnpm verify`. Production Chromium retained the revision 2 preview and launched revision 3 at both 1280 and 320 px. The production build reported the existing plugin-timing advisory and the VexFlow chunk above 500 kB (1,119.96 kB minified).

**Worker lifecycle.** A canceled reload preserved an edited preset under the 2.9.44 worker. After saving it, the confirmed upgrade to 2.9.45 restored the preset and offered only entry 40. Its acknowledgment survived rollback to 2.9.44 and return to 2.9.45. With the origin unavailable, the installed standalone app opened every mode twice and relaunched into its remembered mode.

**What’s New entry 40 for 2.9.45.** Free Play and Sequences now show only the sound controls they support. Volume labels focus the correct slider when a Practice Session stays open in the background. In Weekly Programs, earlier revisions stay available for preview when you save a newer one.

### U5 — Medium/high: Primary action contrast needs correction and verification

Many current controls use white text on `bg-sky-500`, including selected mode buttons (`App.tsx:123`), Ear Training playback (`ear-training-card.tsx:31`), and lesson actions. The audit's fresh production CSS confirms the token `oklch(68.5% .169 237.323)`. An analytical conversion with simple sRGB clipping gives approximately RGB(0,166,244), with white-text contrast around **2.71:1**.

This is an estimate from a compiled artifact, not a fresh browser measurement; gamut mapping can differ. It strongly supports checking the actual emitted controls. Several newer Improv buttons already use darker sky tones.

**Recommendation:** define one readable primary-action color and use measured foreground/background pairs. Set a design target of at least 4.5:1 for ordinary text. Check muted helper text too, especially `text-white/40`. Preserve separate shape/text indicators for correct, incorrect, warning, selected, and disabled states.

**Acceptance:** actual computed colors for default/hover/focus/selected states, text over translucent panels, and focus outlines. Do not claim accessibility conformance from a token calculation alone.

#### U5 production results

**Implementation review, 11 December 2026.** Clean committed 2.9.49 (`5ccd0d7`, including Daily Fundamentals) reproduced the original estimate. Chrome 159.0.8154.58 painted white on sky-500 at 2.71 to 1. Melody, legacy completion and Weekly confirmation inherited a slightly darker foreground and measured 2.46 to 1. The ordinary baseline inventory contained 66 below-threshold samples and 79 passing samples, plus 15 browser-painted focus rings for visual inspection and one disabled action. States count separately. A pointer could not reach Free Play’s Mobile Play entry at 390 px, so only its default label was measured on the baseline.

**Selected measurements.** Each pair gives effective sRGB foreground and background in hex, followed by the contrast ratio to one. An unchanged pair has the same result in both builds. The minimum column distinguishes text from meaningful non-text indicators. See the [production commands](../TESTING.md#u5-contrast-and-readability) for the complete per-state JSON and screenshots.

| Surface and state | 2.9.49 pair · ratio | U5 pair · ratio | Minimum |
| --- | --- | --- | --- |
| Free Play selected, also Flashcards, Sequences, Ear Training, Melody, Staff Builder, Sessions, Tuner and MIDI Diagnostic | FFFFFF / 00A6F4 · 2.71 | FFFFFF / 0069A8 · 5.86 | 4.5 |
| Daily Fundamentals, Piece Library, Piano Rolodex and Improv selected | FFFFFF / 0069A8 · 5.86 | Unchanged | 4.5 |
| Unselected mode, default and hover | D4D4D8 / 27272A · 10.08 and / 3F3F47 · 7.06 | Unchanged | 4.5 |
| Free Play held-note hint | 6B6B6D / 09090B · 3.74 | 9D9D9D / 09090B · 7.34 | 4.5 |
| Version | 71717B / 09090B · 4.12 | 9F9FA9 / 09090B · 7.59 | 4.5 |
| Connect MIDI, disconnected and connected | 3F3F47 / F4F4F5 · 9.49 and 016630 / DBFCE7 · 6.48 | Unchanged | 4.5 |
| Free Play key field boundary | 303032 / 161617 · 1.37 | 858590 / 161617 · 4.96 | 3 |
| Focus Staff boundary | 046285 / 09090B · 2.93 | 38BDF8 / 09090B · 9.29 | 3 |
| Flashcard unselected / selected setting border on 161617 | 38383A · 1.55 / 0783B0 · 4.20 | 858590 · 4.96 / 38BDF8 · 8.44 | 3 |
| Flashcard stats on paper, translucent settings legend | 71717B / FFFFFF · 4.83 and 8B8B8C / 161617 · 5.31 | Unchanged | 4.5 |
| Ear prompt, Staff Builder Create Piece and Begin, legacy Start Practice, Weekly Practice current revision | FFFFFF / 00A6F4 · 2.71 | FFFFFF / 0369A1 · 5.93 | 4.5 |
| Melody count-in, legacy Finish Session and Weekly Save program | F4F4F5 / 00A6F4 · 2.46 | FFFFFF / 0369A1 · 5.93 | 4.5 |
| Piece Library Practice | FFFFFF / 0284C7 · 4.10 | FFFFFF / 0369A1 · 5.93 | 4.5 |
| Piece Practice Start, default and hover | F4F4F5 / 0084D1 · 3.66 and / 00A6F4 · 2.46 | FFFFFF / 0369A1 · 5.93 and / 0075B4 · 5.00 | 4.5 |
| Continuous tempo Prepare Range, default and hover | F4F4F5 / 0069A8 · 5.33 and / 0084D1 · 3.66 | FFFFFF / 0369A1 · 5.93 and / 0075B4 · 5.00 | 4.5 |
| Ear prompt, pressed | FFFFFF / 00A6F4 · 2.71 | FFFFFF / 075985 · 7.56 | 4.5 |
| Melody Try Another | 09090B / 00BCFF · 9.13 | Unchanged | 4.5 |
| Melody missed pitch, dashed paper outline | 38BDF8 / FFFFFF · 2.14 | 0369A1 / FFFFFF · 5.93 | 3 |
| Missed pitch in the dark legend | 38BDF8 / 09090B · 9.29 | Unchanged | 3 |
| Melody selected review filter border | 52525C / 09090B · 2.58 | 38BDF8 / 09090B · 9.29 | 3 |
| Staff Builder input border | 52525B / 18181B · 2.29 | 858590 / 18181B · 4.86 | 3 |
| Pitch, movement and timing evidence | F4F4F5 / 09090B · 18.10 | Unchanged | 4.5 |
| Rolodex filter boundary | 71717B / 18181B · 3.67 | Unchanged | 3 |
| Improv Start Take | FFFFFF / 0069A8 · 5.86 | Unchanged | 4.5 |
| Daily begin and next, default and brightened hover | FFFFFF / 0369A1 · 5.93 and / 047CBE · 4.53 | Unchanged | 4.5 |
| Daily active note | 000000 / FAFAFA · 20.12 | Unchanged | 3 |
| Daily inactive note | A1A1AA / FAFAFA · 2.46 | 80808A / FAFAFA · 3.74 | 3 |
| Sequences inactive note after inversion | 5E5E55 / 09090B · 3.04 | 7F7F75 / 09090B · 4.92 | 3 |
| Daily progress fill against track, screenshot pixels | 008000 / 808080 · 1.30 | 38BDF8 / 3F3F46 · 4.88 | 3 |
| Daily chord correction and success | 18181B / FAFAFA · 16.97 | Unchanged | 4.5 |
| Daily soft time warning | FAFAFA / 242A31 · 13.87 | Unchanged | 4.5 |
| Daily summary evidence | C4C4CB / 18181B · 10.21 | Unchanged | 4.5 |

**Scope and exceptions.** The screen rule targets solid blue primary buttons, including Continuous Tempo’s lighter hover variant. Selected modes retain the existing white rim and gain an underline. Practice choices, review filters and current presets also use a non-color cue. The keyboard outline is separate from selection. For example, the explicit outline on the Ear Training action measures 11.93 to 1 against the dark panel. Chromium's native automatic rings can contain two colors. No failure ratio was inferred from their CSS alone. The disabled Weekly save keeps its reduced opacity. Musical red, green and held-note fills stay distinct. A contrasting end mark supplements held keys. Score results still show pitch, movement and timing separately.

**Readability.** At 390 px the Free Play staff pushed hints into navigation and actions behind the keyboard. A held C4 also fell outside the magnified Mobile Play viewport. The staff now fits between the instructions and actions, and the magnified view anchors the clefs and notes at the left. Daily's four-note SVG previously extended the page to 491 px at 320 and 390 px. It now scales inside its panel. These changes preserve the underlying viewBox, notes and exercise rules. Browser checks cover 1440 × 900, 1366 × 768, 768 × 1024, 390 × 844 and 320 × 844, plus a 200% desktop zoom profile. Inspect scaled notation and composited edges separately. These results describe sampled surfaces only.

**Consolidated owner QA.** From the bench on the piano and Chromebook, Tab through navigation, connect MIDI, hold white and black keys, and compare the current target with read-ahead notes. On a phone check both playing views, the lowest and highest notes, and the continuation and exit controls. Complete a chord, let the soft warning appear, advance and read the summary. Check filter selection and dialog focus with a screen reader, then compare a Standard and Ink saver sheet on the actual printer. Physical hardware, other browser engines and assistive technology remain open. A deferred update notice can cover lower content on narrow screens. Track that existing overlap separately from U5.

**Verification.** The focused run passed 731 tests in 29 files. Full `pnpm verify` passed lint, TypeScript, 5,296 tests in 339 files and the production PWA build. The existing plugin-timing and large VexFlow chunk advisories remain. All 164 applicable candidate measurements passed at standard zoom, with one disabled control recorded separately. All 11 zoom measurements passed. The four additional ordinary samples are the previously obstructed Mobile Play entry's hover, press, focused label and ring. The lowest applicable text ratio was 4.53 to 1. The lowest sampled indicator ratio was 3.67 to 1.

Production Chromium exercised modal keyboard loops and return focus, legacy completion, Weekly import, Rolodex filters and the installed offline app. Melody retained its distinct pitch, movement and timing scores at 1280, 360 and 320 px. Both builds passed the 14-PDF repertoire checks. All 25 candidate pages matched the corresponding baseline rasters at 144 dpi. Standard and Ink saver retained identical music geometry with 44.2–44.3% lower summed grayscale darkness for Ink saver in the full-score pairs.

**Proposed 2.9.50, What’s New entry 45.** Practice buttons, selected settings and keyboard focus are easier to see. Free Play keeps held notes and controls in view, and Daily Fundamentals makes upcoming notes and progress clearer on small screens.

### U6 — Medium/high: The virtual piano is difficult to traverse and touch

`piano-keyboard.tsx:131–132` defaults to MIDI 36–84: **49 focusable keys**, including 29 white keys. Every key is a regular Tab stop (`:203,278`). The full range is distributed over available width (`:172–176,257,331`). At 320px before padding, a white key is about 11px wide and a black key about 7px. Responsive containment does not make those targets easy to play.

**Recommendation:** provide one keyboard Tab entry with Left/Right/Home/End navigation and accessible names such as “C4, MIDI 60.” Preserve multi-note selection and existing pointer/momentary semantics. On narrow touch devices, offer a usable octave window with octave controls or a deliberately scrollable keyboard with minimum key widths. Keep full-range reference available on desktop.

**Acceptance:** selecting a triad without a mouse; leaving the keyboard with one Tab; octave navigation; multi-touch release/cancellation; portrait/landscape phone testing. Explain toggle-versus-held behavior where it differs; do not silently change musical input collection.

### U7 — Medium: Mobile Play and browser fullscreen can diverge

`use-mobile-play.ts:84–159` manages explicit entry/exit but does not observe `fullscreenchange`. Browser Escape can exit fullscreen while app state remains Mobile Play. Several modes also hide/remove the entry control without moving focus to the new playing surface.

**Recommendation:** explicitly define browser-exit behavior, synchronize state where appropriate, and move/restore focus on entry/exit. Remember that Mobile Play must still work when fullscreen or orientation locking is denied; fullscreen availability must not become a prerequisite.

**Acceptance:** browser Escape, app Exit, denied/fullscreen-unsupported contexts, orientation changes, pending permission completion after exit, held pointers, and return focus. This is a lifecycle enhancement requiring cross-mode review.

### U8 — Medium: Global update notices can obstruct active work

`app-update-notices.tsx:19` fixes a notice in the lower-right corner at z-index 100, above Mobile Play, Study View, and custom print options. Historical Improv screenshots show the compact notice overlapping content at 320px. Current obstruction has not been freshly measured.

**Recommendation:** during active playing, use a compact status affordance outside essential music/input controls, or reserve space. Keep deliberate Reload and Later behavior. Never force refresh while temporary recordings, unsaved music, or performance evidence exist.

**Acceptance:** each active practice surface and dialog at narrow widths and short heights; update ready during capture; later/reopen focus; no hidden primary action.

### U9 — Medium: Validation and connection feedback is inconsistent

- Staff Builder tempo input silently restores the previous value for invalid edits (`staff-builder-tempo-control.tsx:17`). Preserve the entered value and explain the integer/range requirement inline; keep Escape as deliberate cancellation.
- MIDI connection errors/status use a changing button label and ordinary paragraph (`midi-status.tsx:45–77`). Add appropriate status/error announcements when focus is elsewhere.
- Legacy Weekly Plan validation inserts an IssueList without focused error summary/live announcement (`weekly-practice-import-dialog.tsx:12–16,31–34`), unlike the V2 alert treatment. Give users a clear route from summary to offending input.

**Acceptance:** keyboard submission of invalid values, retry, screen-reader announcements without repetition, and successful correction. Do not announce rapidly changing pitch readings continuously.

### U10 — Verification risk: Staff descriptions need real assistive-technology testing

The shared MusicStaff has meaningful text in `aria-label` on a generic div (`music-staff.tsx:175`). Tests query that label while mocking rendering. This does not prove how a screen reader exposes the actual VexFlow SVG. Staff Builder's separate semantic score descriptions are a stronger local precedent.

**Recommendation:** verify exposure with actual assistive technology, then choose an explicit image/group role or semantic text alternative and hide purely decorative SVG internals appropriately. Retain correct note spelling, octave, clef, and context. Avoid announcing the answer automatically in modes intentionally testing note recognition; accessibility presentation must respect the exercise's learning objective. Keep user-requested accessible musical descriptions available and determine an appropriate equivalent learning task with assistive-technology users.

This is not a claim that all notation is inaccessible. Validation requires a musical-accessibility decision as well as a technical one.

### U11 — Enhancement: Preserve setup and meaningful location

Top-level location is React state defaulting to Free Play (`App.tsx:25–40`). Most standalone features unmount on navigation; their settings return to initial state on re-entry. Browser Back does not traverse Prelude's modes and a reload cannot restore a meaningful mode URL.

**Recommendation:** persist each feature's last-used setup or offer explicit presets/resume, and later introduce durable route/history state with guarded departures. Do not retain every active audio/input engine merely to keep preferences. Existing independent mounting and retained-session contracts are deliberate and tested.

**Acceptance:** configure a task, visit Tuner, return; reload a bookmarked destination; Back/Forward during active/unsaved work; focus lands at the destination's meaningful heading. Keep performance evidence distinct from navigation preferences.

**Implementation status (U11):** The 2.9.32 candidate remembers standalone setup and the safe startup destination. Flashcards and Sequences require Start on a cold launch. Staff Builder returns to Piece Library on restart. Browser history and bookmark routing remain separate navigation work.

| Standalone mode | Choices restored |
| --- | --- |
| Flashcards | Clef, note categories, notes/triads, qualities, inversions, target names and virtual chord replay |
| Sequences | Clef, exercise, roots, intervals, scales, arpeggios and directions, scale repertoire/order, progression keys/templates, target names and whole-sequence display |
| Ear Training | Selected intervals and directions |
| Melody | Staff, key, measure count, tempo, supported difficulty, continuous practice and its duration |
| Free Play | Notation key and chromatic spelling |
| Piece Practice | Practice mode, assessed staff, keyboard/acoustic input, instrument, tolerance and pitch-first passage |
| Continuous Tempo | Passage and quarter-note BPM per piece. The existing physical input preference requires a matching connected port. |

Settings includes **Reset practice preferences**. Each mode validates its local record. The two passage lists each retain up to 16 piece IDs and resolve endpoints by measure ID. Instruments, setup and display choices can be restored without retaining an input consumer. Feedback and instrument volumes already have shared stores. Export location, lesson/repertoire selections, instrument calibration tolerance and acoustic diagnostics keep their existing owners. Targets, timing, calibration observations, recording consent, temporary keyboard visibility and fullscreen views belong to the current interaction. Saved run configurations and frozen prescriptions belong to their evidence stores.

Reset keeps the open exercise and its evidence intact. Edits in a setup that was open during reset apply to the current visit. Reopening loads defaults and enables saving again. A successful write clears the warning for that preference. Denied storage, failed writes and incompatible records have distinct feedback. Reset is the explicit way to replace an unreadable record. A hosted lesson can use a previously selected, connected MIDI port and choose another for that lesson. Its choice does not replace the standalone device hint.

**Final verification for 2.9.32.** All 351 focused tests in 15 files and all 5,009 tests in 327 files passed. Eight Chrome scenarios passed on the production build, including reset during an open exercise, recovery from failed writes, preservation of incompatible records, reopening a retained early-stop report and relaunching the installed PWA offline. Browser checks used synthetic MIDI. Physical-device acceptance remains with the owner.

### U12 — Enhancement: Practicing saved music should not require finding authoring tools

Piece Library, Study View, Piece Practice, and Practice Rolodex are entered through Staff Builder (`staff-builder-session.tsx:99`, `staff-builder-library.tsx:62–70`). “Staff Builder” communicates creation, not playing existing repertoire.

**Recommendation:** add direct Piece Library and Rolodex entry points that reuse existing owners. Keep “Edit in Staff Builder” explicit. A small navigation improvement can test discoverability before a full shell redesign.

**Acceptance:** a new user can find a saved piece, practice it, save a difficult passage, and return to that passage without being taught the internal feature names.

**Implementation status (2.9.31 release candidate):** Piece Library and Piano Rolodex now open directly from the main navigation. Both use the existing score and passage workspaces. Practice and reports return to their launch destination, and editing opens Staff Builder. Owner device and discoverability checks remain pending.

### U13 — Enhancement: Guided practice needs a usable first-run path

Start Today's Lesson becomes available only after a suitable saved program is selected; the empty state directs the user toward importing one (`practice-program-library.tsx:171–175`). The import description leads with “Schema 2” (`practice-program-import-dialog.tsx:44`) and the AI guide requires a copy/paste/JSON round trip.

**Recommendation:** offer a previewable starter lesson/program using existing engines and conservative settings, alongside advanced importing. Show input requirements before setup. Do not make an AI service or account necessary for a first successful exercise.

V1 already sits in a collapsed legacy section. Do not redesign on the false premise that both versions have equal prominence. Improve naming and explain outcomes while preserving both storage/execution contracts.

### U14 — High: A failed or stale legacy import can erase a newer source draft

**Executed current React component in jsdom.** `src/features/practice-session/components/weekly-practice-import-dialog.tsx:32–36` replaces the source after an unfenced file read and explicitly clears it on failure. The textarea remains editable while reading. Two separate probes confirmed:

- Select deferred file A, type newer source B, then resolve A: A replaces B.
- Paste a source draft, then select a 262,145-byte file: the 262,144-byte preflight limit rejects it and the existing draft becomes empty.

This is distinct from A4's whole-library overwrite: here the importer itself loses unsaved text before any successful import. Preserve the current draft on failure and fence earlier reads against later selection, edits, and closure. V2 already demonstrates generation-fenced reading.

Acceptance: failed/oversized reads preserve prior text; editing or choosing B invalidates pending A; closing/reopening cannot receive A's result; status identifies which file was rejected. Add these cases to the current four importer tests. The probes used synthetic deferred reads and memory-only state; they do not establish browser-specific file-picker behavior.

### U15 — Medium copy/lifecycle improvement: “Cancel” still means Close after a program save starts

**Implemented against committed 2.9.43 (`cef064e`), included in the 2.9.44 release candidate.** A held-commit regression on the baseline found “Cancel” after submission and a durable revision after Escape. The dialog had unmounted before its success callback could notify the library.

The library now owns the submitted text, pending save and terminal outcome. Before submission, Cancel dismisses the draft. After submission, Close and Escape return focus to the importer button and the pending transaction continues. Reopening shows the submitted definition with submission disabled. Acknowledgment publishes the saved revision and refreshes the list. On failure the library explains how to reopen the retained JSON, validate again and retry. Draft retention after failure is in memory for the mounted library visit. Physical and screen-reader acceptance remains pending.

**Original observation.** `practice-program-import-dialog.tsx:35–47` keeps Cancel available after Save starts, while the requested transaction continues. `practice-program-library.test.tsx:66–70` explicitly protects completion after closure. This is an intentional durable-save contract, **not an unauthorized-save defect**.

Once saving begins, label the action “Close” and explain that saving continues. Let the owning library reconcile success/failure even after the dialog closes. Before Save starts, Cancel can retain its current meaning. Do not suggest that closing rolls back a committed or in-flight transaction.

Acceptance: close during delayed success and delayed failure; reopen while pending; no duplicate save; clear library status; no stale dialog callback. Keep actual transaction acknowledgement as the source of truth.

### U16 — Medium: Filtering out a changed Rolodex row loses keyboard focus

**Implemented against committed 2.9.43 (`cef064e`), included in the 2.9.44 release candidate.** A focused regression reproduced the only-row Pause case on the baseline: the saved row disappeared and the active element was BODY. The corrected library retains the focused control until the write and listing refresh settle. If the row disappears, focus follows the original visible order to the next survivor, then a preceding survivor, then the library heading when empty. Surviving rows have a Manage passage disclosure named for the passage. The same logic handles status, priority, removal and target reactivation. A later filter choice, focus change or departure takes precedence. The filters are instrument, piece, status and priority.

A write failure leaves the row in place with retry and reload actions. A refresh failure following a successful write announces the committed result and offers a read-only retry. The component tests control the write and the listing read independently. The production Chromium driver uses keyboard activation, native IndexedDB, a competing revision and a held Weekly save at desktop and narrow widths.

**Implementation verification.** The focused Rolodex, Weekly Program, persistence and modal suites passed 226 tests in 16 files. Full `pnpm verify` passed 5,193 tests in 335 files. Reproduce the production keyboard workflows after `pnpm build` with `node tests/browser/piece-practice-writers.mjs "<Chromium executable>" dist --library-keyboard`. Chromium 159 passed at 1280 × 800 and 320 × 800 using native modal focus and IndexedDB acknowledgments. A competing passage revision was reloaded on desktop. On the narrow layout, an aborted Weekly save retained its JSON and a reviewed retry produced one revision. The maintained modal suite passed at four viewport sizes, and the installed offline lifecycle opened every mode twice. The controlled component tests additionally cover first, middle, last and retained rows, focus or filter changes while waiting, departure, revision conflicts and a committed removal followed by a failed listing read. The Rolodex has four filters and no free-text search field.

**Final candidate corrections.** After a committed removal, a failed listing read marks the displayed passages as potentially out of date and disables practice, editing and export. Repeated Retry Load failures preserve the removal acknowledgment. Successful reload restores the survivor or empty-list focus target without issuing another write. Weekly Program keeps an acknowledged revision available even if the separate list refresh fails. A reader viewing an earlier revision can keep that preview and launch the current revision. Choosing another program during the save preserves that selection and its keyboard focus.

**2.9.44 release verification.** Focused suites passed 272 tests in 17 files. Full `pnpm verify` passed 5,196 tests in 335 files. On the release build, Chromium 159 passed the library keyboard workflows at 1280 and 320 px, native modal checks at four viewport sizes, and standalone offline first and repeat entry into every mode. The native worker upgrade from committed 2.9.43 offered only entry 39. Rollback and return preserved acknowledgment and the saved preset survived the upgrade. Entries 1–38 were also compared with the committed catalog.

**Revision ordering follow-up.** With a second writer committing revision 2 between the listing and history transactions, the original candidate launched revision 1. The corrected library launches revision 2. In the inverse test, a delayed revision-1 history snapshot arrives after the acknowledged revision-2 list refresh. Revision 1 stays selected for preview, both options stay in ascending order, keyboard focus stays in place, and current practice launches revision 2. The focused Weekly Program suites passed 274 tests in 17 files. Full verification of the correction passed 5,198 tests in 335 files, and the production Chromium library-keyboard check passed at 1280 and 320 px.

**Consolidated owner QA (three minutes).** With a keyboard or screen reader, open Active in Piano Rolodex, pause a passage and listen for its status. Check the visible focus on the next passage or the heading, then find the passage under Paused and resume it. In Weekly Programs, open an import, preview and cancel it. Reopen, submit a disposable valid program and check the acknowledgment and saved revision. On the Chromebook or phone, check that the status and actions remain readable. Delayed commits and failures are covered automatically.

**Approved What's New entry 39.** “Piano Rolodex keeps your place when a passage leaves the list. You can close a Weekly Program import while it saves and see the result in the library.”

**Original observation from the library component in jsdom.** Under the default Active filter, focus Pause, activate it, and complete save/reload: the paused row disappears and `document.activeElement` becomes `BODY`. The announcement only says “Passage updated locally.” Source: `src/features/piece-practice/rolodex/rolodex-library.tsx:31,59–68,78–80,113–119`.

Move focus to the next suitable row or list heading when the focused item leaves the filter, and announce the concrete result: “Passage paused. Find it under Paused.” Provide a visible route to that filter. Existing editor-return and suggestion-dismissal focus handling in the same component offers a local precedent.

Acceptance: pause/archive/resume under each applicable filter; first/middle/last/only row; save failure; keyboard focus remains useful after completion. The probe used the real library/model but stubbed unrelated Editor, Practice, and Download children. This proves DOM focus behavior in that setup, not a screen-reader outcome; verify announcements with assistive technology.

### U17 — Medium semantic clarification: Melody's “mastered” status describes pitch only

**Implemented for the 2.9.46 release candidate, based on committed 2.9.45 (`2878522`).** The seed-3 exercise has two half-note attacks. Playing both correct pitches 600 ms late earned pitch mastery with no missed or extra attacks. The same scored examples before and after the wording change gave the following results.

| Seed-3 performance | Pitch | Movement | Timing | Pitch mastery |
| --- | ---: | ---: | ---: | --- |
| Both notes correct, 600 ms late | 100% | 100% | 0% | Earned |
| Both notes correct, on time | 100% | 100% | 100% | Earned |
| First note one semitone high, both on time | 96% | 92% | 100% | Still needs pitch review |

A trial earns pitch mastery when every expected attack has the correct pitch in a single attempt, with no missed or extra attacks. The existing predicate recognizes the original sight read or any successful retry. A later unsuccessful retry preserves the earlier achievement. The displayed percentage is rounded; the presentation reads the existing trial predicate directly.

| Surface | Achievement and completion wording |
| --- | --- |
| Single-phrase result and accessible metric chips | Pitch, Movement and Timing retain independent values. Reading trial complete and the live completion announcement describe a finished attempt. |
| Timed session overview | Initially pitch-perfect counts original sight reads. Pitch mastered counts all trials that earned the achievement. Pitch mastered on a retry counts trials that first earned it during repair. |
| Trial and review controls | Pitch mastered on first reading, Pitch mastered on a retry, or Needs pitch review. The filter, Review pitch mistakes and Next trial needing pitch review use the same criterion. |
| Legacy and Weekly native diagnostics, including print | The shared report uses the same trial labels. Original averages retain their source, and expanded detail identifies the latest retry. Prescribed units, bonus units, completion and interruption retain their separate meanings. |

**Implementation verification.** The focused Melody and hosted regressions passed 361 tests in 33 files. Full `pnpm verify` passed 5,212 tests in 335 files. The deterministic evidence comparison matched all eight workloads from ordinary phrases to 20,000 attacks, including alignment, scores, detail, notation highlights and native reports. Production Chromium showed the original Pitch 0% and repaired Pitch 100%, Movement 100%, Timing 0% at both 1280 and 360 px. The E10 browser run retained earlier results after interruption and verified hosted exit evidence. Reproduce with `--melody-pitch-review` on the repository production Chromium driver.

**Earned achievement after a later miss.** The standalone review, legacy report and Weekly native report retain the source of mastery after a pitch-perfect original followed by a miss, and after a missed original followed by a pitch-perfect repair and another miss. In both cases the latest retry can score Pitch 0%. Its heading reads “Latest retry scores (earlier pitch mastery retained)”. A pitch-perfect retry with Timing 0% continues to show the three independent scores.

**Final 2.9.46 verification.** The focused run passed 413 tests in 34 files. Full `pnpm verify` passed 5,219 tests in 335 files. The build reported the existing plugin-timing advisory (92% of plugin time in Vite asset processing) and the VexFlow chunk above the 500 kB minified threshold.

**Production release checks.** At 320 px the full text of all three review actions fit inside their buttons. Chromium exposed each full accessible name, and the enabled actions accepted focus. The installed app opened every mode twice while offline. The 2.9.45 worker preserved an edited preset through a canceled reload. After saving, the upgrade restored the preset and offered only entry 41. Its acknowledgment survived rollback and return in the same profile.

**Owner QA.** Finish a timed Melody trial with a wrong note, then retry it with the correct pitches played late. Miss the next retry and compare the retained achievement with its latest scores. Inspect the pitch-review filter, and check sustain-pedal continuation on the physical instrument.

**What’s New entry 41 for 2.9.46.** Melody review and practice reports now show whether you mastered a trial’s pitches on the first reading or on a retry. Timing and movement scores are shown separately.

## Proposed navigation and task model

This is a presentation hypothesis to test, not a recommendation to merge engines or move feature-owned settings into global state.

| Destination | Existing capabilities it exposes | Primary task |
| --- | --- | --- |
| Today | Today's Piano Lesson, preferred program, resumable work, due passages | Start or resume today's practice |
| Practice | Flashcards, Sequences, Ear Training, Melody, Piece Practice entry | Choose a musical skill and practice it |
| My Music | Piece Library, Study View, Practice Rolodex | Practice, study, or manage saved music |
| Play & Create | Free Play, Improv, Staff Builder | Explore, record, or author music |
| Tools & Settings | Tuner, MIDI Diagnostic, exports, shared audio, help/build details | Prepare the instrument and troubleshoot |

On desktop, use labeled groups or a modest sidebar rather than making every feature look equally primary. On mobile, test four main destinations plus a clearly labeled More/Tools entry. Preserve existing feature names inside groups and offer an experienced user's preferred landing destination.

A lower-risk first step is simply to add Today and direct Piece Library/Rolodex shortcuts, then move build details and diagnostics to a utility area. Measure whether users find the right activity before undertaking route restructuring.

### Suggested first-use choices

| User intent | Immediate next step | Required clarity |
| --- | --- | --- |
| I have a MIDI piano | Connect, select/check input where required, choose task | Connection and verified note receipt are different states |
| I want to try without equipment | Open an immediately playable virtual-key activity | Explain held/toggled notes and touch limitations |
| I want to practice my own music | Piece Library: example, Create, Import | Saved locally; what import accepts; where Practice appears |
| I want to tune violin/ocarina | Open Tuner with explicit Start Listening | Tuner is separate from graded acoustic Piece Practice |

Do not request microphone access as part of generic onboarding. Keep permission at the moment it is needed. Continuous tempo's explicit selected-input/test-note flow is a strong existing pattern; preserve its verification gate.

What's New currently shows only the newest release to a fresh user, with Close and Escape available. Returning users with a recognized older marker can receive multiple later entries. This is not a first-run full-history bug. A welcome/action path for newcomers and collapsed older updates for returning users are optional improvements.

## Practice-screen hierarchy

Across modes, organize presentation into three clear states without unifying their logic:

| State | Dominant information | Primary action | Secondary information |
| --- | --- | --- | --- |
| Setup/Ready | Skill or piece, input readiness, range/key/tempo, what is assessed | Start / Play Prompt / Begin count-in | Advanced settings, explanations, examples |
| Playing | Readable notation or prompt, current progress, concise feedback | Mode-appropriate play/answer; Stop/Pause reachable | Configuration tucked away; persistent warnings when action is needed |
| Review | What happened, one useful repeat target, truthful save status | Retry / Repeat passage / Next exercise | Detailed evidence, exports, diagnostics, limitations |

Preserve differences: Free Play is ungraded; Ear Training should not reveal answers; pitch-first waits for correct input; continuous tempo plays through mistakes; Improv insights describe possibilities rather than correctness.

At piano distance, prioritize staff size and stable control placement over dashboard density. Avoid moving the score or primary action when status text changes. Keep active recording, unsaved audio, save failure, capture limits, and required input verification visible; these affect what the user should do now.

## Mode-by-mode improvement opportunities

| Area | Preserve | Improve next | How to evaluate |
| --- | --- | --- | --- |
| Free Play | Immediate notation, ungraded exploration, theory-aware spelling | Remove dead replay control; retain notation preferences; improve narrow keyboard | Play a chord, release it, change key context, return after visiting Tuner |
| Flashcards | Fast answer loop and accurate spelling | Put current target/feedback ahead of setup; clear retry versus next-target cues; keyboard ergonomics | First correct note without instructions; no accidental extra answers after transition |
| Sequences | Ordered validation and whole/current-measure views | Fix generator safety first; simplify configuration disclosure; remove dead replay control | Configure scale/arpeggio, understand direction, find current step |
| Ear Training | Explicit prompt playback, standard interval labels | Strong replay affordance and clear audio-failure recovery; consistent answer focus | Replay, answer wrong, retry, continue using keyboard only |
| Melody | Count-in, stable reading and hands-free continuation | Keep preparation/playing/review states visually distinct; preserve staff geometry under feedback changes | Actual piano at 1280×800, timing/cursor comfort, pedal continuation |
| Staff Builder | Capture then rhythm correction; structural validation | Better beginner entry, clearer save versus validated state, modal repair, less action-dense library | Create four measures, correct rhythm, validate, save, reopen |
| Piece Practice | Expected/actual distinction, targeted repetition, explicit input limits | Direct library entry; consistent setup/review layout; durable-save and conflict recovery | Practice existing music and repeat one weak passage without reconfiguring |
| Continuous tempo | Verified physical input, meter-aware preparation, pitch/timing distinctions | Input compatibility visible early; stable full-staff reading; actionable results | Real MIDI onset/timing and disconnected-input recovery |
| Practice Rolodex | Frozen source context, retention provenance, conservative qualification | Direct discovery; due/last-practiced/priority scan; clear eligibility | Save passage today and locate it tomorrow |
| Practice Sessions | Existing guided lesson and retained work | Starter program; task-oriented naming; reduce schema/revision language in ordinary flow | First-run lesson without external help, then independent program import |
| Improv | Explicit capture/replay, First-Take identity, bounded evidence, conservative insights | Lead review with listen/select/repeat; reduce prose density via disclosure; keep caveats attached to relevant claims | Find a repeated figure and replay it without interpreting coverage as probability |
| Tuner | Clear note/cents, stale reading distinction, local audio handling | Idle performance fix; concise readiness and failure status | Real single-note input, denied mic, silence/stale transition |
| MIDI Diagnostic | Detailed raw inspection and bounded capture | Place in utilities; simple entry explanation and copy-result path | Diagnose one disconnected/wrong input without distracting normal practice |
| Exports/Settings | Native dialogs, deliberate downloads, truthful PDF naming | Explain scope of settings; consistent success/cancel states; backup discovery | Cancel/save/download, denied folder access, reopen without surprises |

## Visual system and copy

### Shared visual conventions

- **Actions:** one primary button per immediate decision; secondary outline/neutral actions; visibly separate destructive actions. In a library row, make Practice dominant and place Rename/Duplicate/Delete/Export in a clearly labeled secondary menu where usability testing supports it.
- **Text:** readable body/help text, predictable heading hierarchy, shorter line lengths for dense explanations, tabular numeric feedback. Avoid hiding essential context in faint text.
- **Spacing:** use a small shared spacing scale. Reduce nested bordered panels where grouping is already obvious; keep the notation area visually dominant.
- **Focus:** one visible focus convention across buttons, sliders, disclosures, and score interaction. Never remove outlines without an equivalent replacement.
- **Touch:** prefer comfortably separated targets; 32px editing controls in current narrow Staff Builder CSS need real phone testing. Key width matters as much as height.
- **Motion:** preserve existing reduced-motion handling and keep animation subordinate to musical timing. A moving cursor must not be the only indication of position.
- **Status:** pair color with text/symbols. Consistently distinguish Saved locally, Unsaved changes, Saving, Save failed—retry, and Temporary audio.

A shared control vocabulary is worthwhile. A large generic component framework or global style rewrite is not needed to achieve it.

### Lead with practical consequences

| Current style/example | More useful lead | Keep in details |
| --- | --- | --- |
| “Import a schema-2 definition” | “Import a weekly program” | Schema/version requirements |
| “Legacy Practice Sessions (V1)” | “Older saved practice presets” | Compatibility and version explanation |
| Internal acknowledgement/write terminology | “Results are not saved yet. Keep this tab open and retry.” | Exact persistence/diagnostic evidence |
| Long algorithmic selection description | “Due passages appear first, followed by music you have practiced less recently.” | Full ordering and tie-break rules |
| Dense Improv evidence before exploration | “Explore a passage, then replay it.” | Coverage formula, controller uncertainty, all alternatives |

These are copy directions, not exact approved replacement strings. Do not replace correct musical terms with inaccurate simplifications. Do not remove a limitation that changes the meaning of an analysis or grade. For example, Improv's scale coverage must remain visibly distinct from confidence in a key, and microphone pitch cannot establish finger placement.

## Responsive and accessibility acceptance matrix

| Context | Tasks to perform | Pass criteria |
| --- | --- | --- |
| Keyboard only | Navigate all destinations; configure; play/select; open/close every overlay | Predictable order, no lost focus/traps, visible focus, nested Escape correct |
| Screen reader | Hear task context, input status, staff alternative, errors, result/save state | Accurate names and relationships; no duplicate-ID ambiguity; no high-frequency announcement flood |
| 320/375px portrait | Find mode, use virtual keys, open settings/import, inspect results | Usable touch targets; deliberate local scrolling; primary actions reachable |
| Phone landscape/short height | Start/exit Mobile Play, open print/download options | Dialogs scroll; no clipped controls; safe-area handling |
| 200% text zoom | Setup, practice, review, long titles/errors | Reflow preserves actions and context without overlap |
| 1280×800 at piano distance | Connect, start lesson, read score, use pedal/next action | Legible notation, stable geometry, minimal reaching |
| Unsupported/denied input | MIDI unavailable, microphone denied, fullscreen rejected | Explain available alternatives; no dead-end setup |
| Offline/update | Open cached features, revisit saved music, receive update | No forced reload; visible recoverable failure; no obscured playing controls |
| Storage failure/conflict | Failed save, full storage, two-tab changes | Truthful state, retry/export path, no silent loss |

The current automated suite is valuable, but jsdom label queries and mocked SVG/audio do not establish these browser/device outcomes. Reuse selected existing QA journeys in a maintained smoke suite rather than writing tests that simply assert class names.

## User research and success measures

Run a small formative study with a novice keyboard learner, a returning MIDI user, a teacher/author, and an acoustic-instrument user. Include keyboard-only or assistive-technology participants where possible. This is a way to uncover task failures, not a statistically representative conversion study.

Give tasks without teaching navigation: play a first exercise; find and practice saved music; save a difficult passage; reopen it later; create/correct a short score; recover from an input or save failure. Observe where users hesitate and whether the displayed feedback matches their interpretation.

Measure a baseline before redesigning:

- Time and actions to first played/scored note.
- Time and actions to resume a known task.
- Unprompted discovery of Piece Practice and Rolodex.
- Completion of first import and recovery from a malformed file.
- Accidental exits, repeated configuration, and uncertainty about whether data is saved.
- Keyboard-only task completion and touch mis-selection.
- Ability to explain what a score/insight actually measures.

No numeric improvement claim is made here. Prefer direct observation/local QA initially; introducing analytics or cloud services is a separate product/privacy decision.

## Suggested delivery sequence

| Phase | Deliverable | Size/risk | Review gate |
| --- | --- | --- | --- |
| 1 | Modal/focus repair, dead controls, unique IDs, contrast | Small focused changes; shared controls can affect several modes | Browser keyboard/zoom and accessible-name checks |
| 2 | Virtual keyboard/mobile lifecycle and validation feedback | Medium interaction work | Phone plus assistive-technology acceptance |
| 3 | Direct library/Rolodex shortcuts and clearer language | Moderate presentation change | Task-discovery study |
| 4 | Starter lesson and remembered setup | New behavior; explicit plan required | Musical defaults, input compatibility, persistence approval |
| 5 | Navigation/history and broader visual consistency | Larger cross-mode work | Departure guards, retained-session behavior, migration/navigation testing |

Pair all phases with the data-safety fixes in the application audit. An attractive “Saved” state is only useful when persistence actually guarantees it.

## Historical visual evidence inspected

These files were already present under ignored `.dev` and were not generated by this audit. They are local evidence, not portable tracked assets or current-build verification:

- `.dev/bundle-freeplay-cold.png` — explicitly shows v2.9.18; useful for staff/keyboard/nav hierarchy only.
- `.dev/qa-runs/improv-insights-7oqrsB/insights-1366.png` and `insights-320.png` — desktop/narrow information density and update-overlay placement.
- `.dev/qa-runs/rolodex-d-CtgoEi/screenshots/enabled-overview-1366x768.png` and `enabled-overview-320x768.png` — older lesson setup with expanded repertoire settings. Expanded details are not evidence of the default collapsed layout.
- `.dev/qa-runs/rolodex-d-CtgoEi/screenshots/native-results-1366x768.png` — older result hierarchy and terminology.

Historical overflow, control placement, and visual dimensions were not promoted into claims of a current regression without source support. Physical readability, exact computed contrast, and present-day responsive behavior remain acceptance work.

