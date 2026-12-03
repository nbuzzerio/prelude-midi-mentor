# Prelude application audit — 6 November 2026

Audited application version: **2.9.24**. Companion reports: [UX/UI audit and design proposals](2026-11-06-ux-ui-audit.md) and [prioritized implementation backlog](2026-11-06-prioritized-backlog.md). Updated with a second audit pass in the same review session.

This is an assessment and proposed backlog, not an implementation plan approved for execution. No application code, package metadata, tests, or Git history were changed. Recommendations involving shared types, persistence contracts, music behavior, or several modes require a separate scoped plan and owner approval.

## Assessment

Prelude has substantial musical functionality, strong domain separation, and unusually careful evidence handling in its newer practice and Improv features. Its most valuable next investment is reliability and usability consolidation. A rewrite or a unified practice state machine would put working behavior at unnecessary risk.

The highest-priority findings are concrete: an available arpeggio configuration can throw; failed persistence can erase previous history; two writers can overwrite completed practice evidence; and snapshot-based libraries can lose changes. Performance opportunities are also clear in the source, especially repeated score calculations, synchronous serialization, and eager loading. Their user-visible cost still needs device measurements.

### Recommended order

| Order | Work | Why first | Evidence |
| --- | --- | --- | --- |
| 1 | Prevent destructive save retries and conflicting run/library writes | Protect authored work and practice history | A2–A4; executed store probes and source traces |
| 2 | Make every selectable generator configuration safe | Prevent practice interruption | A1; deterministic execution |
| 3 | Validate imported sounding pitch against written pitch | Prevent misleading notation and grading | A5; deterministic execution; existing permissive contract needs an explicit decision |
| 4 | Handle unavailable storage and feature exceptions | Keep one failure from taking down the app | A6, A8 |
| 5 | Fix modal interaction, nonfunctional controls, and keyboard/mobile barriers | Make existing features usable and trustworthy | Companion UX report |
| 6 | Remove the measured Improv summary hotspot, then profile loading and storage | Improve responsiveness without weakening recovery or timing | E1–E10; distinguish measured synthetic costs from device experience |
| 7 | Simplify entry points, terminology, and ongoing maintenance | Reduce setup and support effort | Companion UX report; D1–D4 |

## Method, coverage, and limits

- Inspected the application shell, all ten top-level destinations, representative major component/hook paths, music generators and notation, MIDI/audio infrastructure, persistence/import/export, PWA/build configuration, CI, tests, and project documentation. The inventory contains 407 non-test TypeScript/TSX files and 323 test files under `src`; this is a broad risk-based review, not a line-by-line certification of every file.
- Three parallel read-only reviews covered architecture/performance, correctness/data integrity, and UX/accessibility. Findings were reconciled and several claims narrowed after a skeptical second pass.
- Executed small deterministic probes directly against repository TypeScript using Node's in-memory module hooks and existing test fixtures. These created no source/test files and did not access real browser libraries.
- Inspected selected existing desktop/mobile QA screenshots and their corresponding current source. Historical images provide visual context only; they do not prove the current build's layout.
- Fresh browser inspection was blocked: the browser access host was unavailable, and automatic approval review rejected opening Brave without stating a reason. No substitute browser automation was used to bypass that rejection.
- No physical MIDI keyboard, microphone, audible playback, assistive technology, installed PWA, actual browser storage failures, or mobile device was tested in this audit. No dependency-vulnerability service or external security scan was run.
- **Executed** means a current repository function/store path was run. **Source-confirmed** means the mechanism is visible in source. **Proposal** means expected benefit requires measurement or user testing. A green unit suite does not negate the executed findings below.

Priority: **P1** = address before substantial feature expansion because of loss, crash, or incorrect musical behavior; **P2** = important reliability/usability/scaling work; **P3** = targeted optimization or maintenance. These are project priorities, not formal security severity scores.

## Correctness and data integrity

### A1 — P1: B augmented arpeggios can crash generation

**29 November follow-up.** Commit `74e25e7` already excluded unsupported arpeggio roots. Repeating the 24,400-selection sweep produced 72 exceptions on the audited generator (`bcd9bb8`) and zero on the committed 2.9.27 baseline (`f0a10a8`). The current implementation also produced zero exceptions and zero empty targets.

Random intervals, scales and arpeggios now draw from roots with a valid spelling across the entire traversal. In a range with only B as a possible tonic, selecting major and augmented still produces B major. Selecting augmented alone explains the limitation, ignores input and resumes after a settings change. Deterministic regressions cover both clefs, every direction, written pitches, octave bounds and recovery.

Scale Repertoire requests an explicit written tonic. Its realization helper requires a supported spelling and a full octave inside the selected clef range. All 26 selectable repertoire scales produce 15 steps in both clefs. Guided Practice Sessions reject disabled entries and require a nonempty repertoire before launch. The original reproduction follows.

**Executed.** `src/lib/music/generators/sequences.ts:587` chooses a root without first filtering for supported theory spelling. `createTheoryPatternNotes` throws at `:283` when a valid spelling cannot be produced; `src/lib/music/note-utils.ts:149` provides only the natural B root letter for that pitch class.

Reproduction: generate a treble arpeggio with augmented quality, ascending direction, and natural roots. Deterministic random selections `[0, 0, 0.8]` select B4/MIDI 71 and produce **“No valid theory spelling exists for MIDI 71.”** B–D-sharp–F-double-sharp needs an unsupported double accidental. The same issue occurs for B2 in bass and for ascending, descending, and round-trip directions.

A bounded sweep executed **24,400 selections** across interval, scale, and arpeggio families, supported directions, both clefs, natural/accidental root categories, and 100 evenly spaced root selections. It produced **72 throws**, all in the six B-augmented groups. This is deterministic probe coverage, separate from Vitest counts, and does not certify every musical rule.

Recommendation: filter candidate roots through existing spelling constraints before selecting, as triad generation already does. Preserve correct augmented spelling; do not silently substitute an enharmonic pitch spelling or add double accidentals as an incidental fix. Define a recoverable outcome if a future configuration has no supported candidate.

Acceptance: deterministic coverage of every candidate root/quality/direction/clef/category combination; valid spelled intervals and range invariants; no selectable configuration throws. Current random “never throws” arpeggio coverage is limited to major arpeggios (`sequences.test.ts:779`).

### A2 — P1: A failed save can delete old history and still save nothing

**Executed with an in-memory backend.** `src/features/piece-practice/persistence/piece-practice-runs.ts:335` catches every `put` failure, deletes the oldest terminal record, and retries. The catch does not establish that quota caused the failure, and deletion is not atomic with successful replacement.

Probe: retain one parser-valid completed run; make both writes fail with non-quota `UnknownError`. Result: **two failed writes, one old run deleted, zero retained terminal runs, new run not saved**.

Recommendation: preserve existing history on generic/transient failures. If quota reclamation is desired, classify the error and specify an explicit retention policy with safe transactional behavior or user-controlled cleanup. A retry must not trade away previous evidence without a successful replacement.

Acceptance: non-quota failure retains all previous data; failed quota retry also retains required evidence; success/failure status accurately reflects what is durable. Existing tests at `piece-practice-runs.test.ts:502` expect cleanup, while the double-failure test at `:516` starts with empty history and misses this loss.

### A3 — P1: Competing pitch-first run writers can resurrect completed runs

**30 November follow-up. Implemented and verified locally, awaiting owner QA and integration.** On committed 2.9.32 (`7f1f2b9`), two same-origin Chromium tabs independently loaded one run. After terminal revision 2 committed, the stale tab received success for its different revision 2 and stored active revision 3. Both completed and early-ended reports could be replaced. Five deterministic regressions also failed on that baseline.

The corrected IndexedDB transaction compares the complete expected predecessor, acknowledges identical retries and rejects divergent writes. The losing tab keeps its local evidence and offers report recovery. The same browser reproduction preserves both kinds of terminal record. The losing tab's copyable report includes its local measure restart. Simultaneous terminal and active writes produce one winner and one conflict. After a full Chromium restart with the server offline, the PWA resumes the original run ID, score snapshot and restart evidence. Existing V1/V2 records and the version-1 database remain compatible. All writing tabs must run the correction for the guarantee to hold. The later library correction is recorded under A4 below.

The original A3 implementation passed five baseline regressions, 1,080 focused tests in 47 files and 5,027 tests in 327 files under `pnpm verify`.

**2.9.33 candidate corrections.** A failed active Exit or Return to Targeted Practice preserves the recorder and downloadable segments. The user can retry a transient save or explicitly leave with the saved evidence. Historical V1 and V2 records resume through the recovery parser with omitted, undefined and populated optional evidence. A completed keyboard run can append releases only when all prior evidence and metadata still match, including event positions in arrays. The corrected candidate passed 1,153 focused tests in 52 files and full `pnpm verify` with 5,038 tests in 327 files. The maintained production Chromium regression passed both terminal outcomes, both simultaneous races, and offline restart and resume. Quota and commit failures use deterministic faults. Physical MIDI acceptance is scheduled separately by the owner.

The original audit reproduction follows.

**Executed using two real store instances and the repository's fake IndexedDB.** `piece-practice-runs.ts:425` accepts any higher integer revision and silently treats an equal revision as successful, without matching its content or owner.

Scenario: two tabs resume one run. A saves completed revision 2. B saves a different active revision 2: the promise resolves but B's record is not stored. B then saves active revision 3, which replaces A's completed result. All four input records in the probe passed the parser. This verifies store logic, not physical browser disk behavior.

Recommendation: add explicit run ownership/conflict handling and compare-and-swap semantics. Differing equal revisions must not be acknowledged as saved; terminal records should not become active through a stale writer. Study the newer continuous/weekly stores' protections while retaining this feature's independent state machine.

Acceptance: competing owners, equal revisions with different contents, delayed callbacks, owner expiry, resume after reload, and completed-versus-active races. Expose conflicts as recoverable user choices. Storage/type changes require an approved compatibility plan.

### A4 — P1: Whole-library snapshots can overwrite unrelated changes

**A4 corrected and verified in candidate 2.9.34. Owner QA and integration pending.** The committed 2.9.33 baseline (`1fa4c89`) lost the first of two pieces and the first of two presets created from independently loaded libraries. The subsequent Web Lock candidate sometimes passed a single pair, then acknowledged two additions while retaining only one. Two traced writers each read the same 28 presets and added a different 29th ID. Both writers and a third reader settled on 29 records after 30 acknowledgments. Rerunning the operation-specific exact-ID test against the preserved Web Lock build failed at pair 33 with 65 stored IDs after 66 acknowledgments. The final deterministic-ID version independently failed at pair 17 with 33 stored IDs after 34 acknowledgments. The maintained `--legacy-storage` reproduction exercises that build.

| Owner | Writers and protections |
| --- | --- |
| Staff Builder piece library | Create, duplicate and file import insert independent IDs. Rename, editor autosave, validation and confirmed delete compare the score the user acted on. A changed or missing predecessor rejects the mutation. A confirmed import chooses its destination against current storage. Replaying the resolved request keeps that ID. |
| Practice recency | Practice launch changes only the selected piece's last-practiced metadata in its transaction. Older timestamps cannot move it backward. Deletion removes that piece's metadata. |
| Staff Builder drafts | Opening, editing, validated save, restore, close, discard and corrupt-data clearance protect the exact stored draft. A competing editor can keep a separate recoverable copy with its saved-score predecessor. The user can download local music or explicitly reopen saved work. |
| Legacy Practice Sessions | Explicit Save applies changed preset and curriculum IDs from the working copy, including creation, duplication, rename, exercise edits, deletion and confirmed weekly-plan import. A clean practice start writes last-used selection through the same contract. Confirmed Start Fresh checks the exact unreadable document originally presented. |

The dedicated `prelude-libraries` IndexedDB database stores the four existing serialized documents. Each mutation reads and compares its authoritative predecessor inside the same read/write transaction as the write. The transaction completion event acknowledges changes and advances the editor’s saved predecessor. A conflict can preserve the winning score and commit a separate recovery draft. Local editing and export remain available on storage failure.

An owner-authorized migration copies all four original strings, including unsupported or corrupt data, and their receipt atomically. Original localStorage documents remain available on rollback. Updated clients detect later legacy divergence and keep the IndexedDB versions. Close older clients before migration. [Migration and recovery procedures](../LIBRARY_MIGRATION.md)

U12 already retained the shared score workspace and rebased delayed Staff Builder file reads against the latest local state. U14 already protected newer weekly import text. A4 adds cross-tab serialization and a durable home for competing Staff Builder drafts. The two retained November 23 Studio pathways were blocked or awaiting review on separate earlier worktrees.

**Final checks.** Focused persistence, navigation and release suites passed 1,508 tests in 125 files. Full `pnpm verify` passed lint, type checking, 5,068 tests in 329 files and the production PWA build. Five fresh Chromium profiles each ran 40 consecutive pairs of simultaneous preset saves. A third tab compared all expected IDs, preset bodies, ordering, curricula and selection after every pair. The 80 generated IDs per profile have prefix `a4000000-0000-4000-8000-` and zero-padded 12-digit suffixes 1 through 80. The preceding success status was cleared before each operation. Each run compared every IndexedDB document byte-for-byte after terminating Chromium and restarting the PWA offline. Within each profile three pairs of independent piece creations and six pairs of independent musical edits also passed, including concurrent draft writes. Conflicting edits kept the winning score and original draft predecessor. Stale deletion, queued edits, canceled import, divergent draft departure and deliberate discard have separate regression coverage.

The native migration gate queued two first launches behind an open transaction after an intentionally aborted migration. It compared original bytes and the receipt, exercised the actual 2.9.33 fixture and historical wire formats, detected older-client divergence, and retained corrupt and future documents. Native fault injection covered a late score/draft transaction abort, a preset quota exception and unavailable IndexedDB. Deterministic transaction tests held completion separately from the successful requests. The A3 production test retained its terminal-evidence, report and offline resume assertions. [Commands and Human QA](../TESTING.md#library-concurrency-and-draft-recovery-a4)

The independent-reader digests below cover each final profile’s ordered preset IDs, including the captured seed `e987e65e-a604-4c0c-ba04-b459e1f91cef`. Concurrent additions can commit in either order.

| Migration fixture | Acknowledged additions after offline restart | SHA-256 of ordered IDs |
| --- | ---: | --- |
| 2.9.33 production capture | 80 / 80 | `851093b16fb22b56f61f682e9a8726df19b57548a41cd916b94645fa0c3163e3` |
| V1 | 80 / 80 | `01043d531322b25364dc2e999882127011b75fbeb3eabb8f30821439a01fe715` |
| V2 | 80 / 80 | `17cc95478b3defe27b79faac93c81346c9ba5d2095baca989fa9dc7f5202a179` |
| V3 | 80 / 80 | `76482a7f66e89ee03720e7b8d97a66372aa4346e39a5a057d2abcd1f829a83ad` |
| Populated V4 | 80 / 80 | `e0d822462d8d8dfbba71c6035f1e393b4d7bd63807fc2f83510515342e95a7e8` |

**Retained review corrections.** Start Fresh authorization survives preset creation and editing and remains tied to the inspected document. Local backup controls remain available after conflicts. Staff Builder marks local-only scores, keeps divergent drafts during departure, and fences cancellation while writes are pending.

**Version 2.9.34, What’s New entry 29**

> You can save different pieces and practice presets from two tabs. If both tabs edit the same score, Prelude keeps the saved version and lets you recover or download your draft.

**Changed files for A4**

| Files | Change |
| --- | --- |
| `src/lib/storage/library-database.ts`, `library-database.test.ts` | IndexedDB migration and receipt, transactional access, post-commit acknowledgments, abort, quota and cancellation coverage. |
| `src/lib/storage/use-library-session.ts`, `library-mutations.ts` | Asynchronous opening, legacy divergence, pending status and per-record comparison. |
| Staff Builder’s `use-staff-builder-library.ts`, `staff-builder-storage.ts`, `staff-builder-draft-copies.ts` | Conditional library mutations, preservation of unrelated wire records, separate draft slots and predecessor recovery. |
| `staff-builder-library.tsx`, `staff-builder-session.tsx`, `staff-builder-workspace-placeholder.tsx`, `use-staff-builder-editor.ts` | Pending and failed save feedback, guarded navigation, file-read cancellation, explicit draft recovery and local download. |
| Legacy `practice-session-library.ts`, `practice-session-builder.tsx`, `practice-session-preset-editor.tsx` | Preset and curriculum writes, guarded Start Fresh, conflict backup and reopening the saved editor. |
| `src/test/setup-jsdom.ts`, `library-concurrency.test.ts`, `use-staff-builder-library.test.ts`, `staff-builder-session.test.tsx`, `practice-session-library.test.ts`, `practice-session-builder.test.tsx` | Deterministic write/failure fixtures, competing editors, correct acknowledgments and recovery. |
| `tests/browser/piece-practice-writers.mjs`, `tests/browser/library-writers.mjs` | Production Chromium entry point, real competing writers, exact-ID checks and offline restart. |
| `tests/browser/library-migration.mjs`, `tests/browser/fixtures/library-2.9.33.json` | Independent database reader, migration, fault injection, historical variants and captured production bytes. |
| `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/LIBRARY_MIGRATION.md`, this audit and its prioritized backlog | Write contract, reproducible checks, Human QA and candidate status. |
| `package.json`, `README.md`, `app-updates.ts`, `app-updates.test.ts` | Candidate version, release status, approved announcement and acknowledgment coverage through entry 29. |

**Original audit evidence.** `use-staff-builder-library.ts:92` loads a snapshot once, then `:118`, `:138`, and `:261` replace entire stored libraries. Legacy presets do the same in `practice-session-builder.tsx:21,49` and `practice-session-library.ts:215`.

The legacy probe loaded two empty snapshots, successfully saved “Tab A” from one, then successfully saved “Tab B” from the other. Reload contained **only Tab B**. Staff Builder uses the same stale-snapshot write mechanism. A storage event listener alone would not make these writes atomic.

There is also a same-tab async-import race: `staff-builder-session.tsx:171` waits for `File.text()` and then calls the captured `state.importPiece`; its hook spreads the captured library. Creating/importing another piece while that read is pending can let the older completion overwrite newer work.

Recommendation: transactional per-record updates with revisions, or explicit writer ownership and conflict recovery. Rebase async imports against current state and fence obsolete operations. Preserve corruption protection and drafts; never silently resolve conflicts by discarding one version.

Acceptance: two tabs editing different and identical pieces; simultaneous imports; delayed file read plus create/rename; failure while resolving a conflict. Use actual isolated-browser IndexedDB/localStorage in addition to pure tests.

### A5 — P1 correctness decision: Imported notation can disagree with graded pitch

**2.9.43 release candidate, based on committed 2.9.42 (`a733d82`).** The owner approved preserving structurally valid imports and requiring written and sounding pitch to agree before new graded practice. The original audit evidence follows below.

Staff Builder checks each pitch in each measure using its written octave, natural letter pitch class and explicit accidental. B♯3 and C4 both represent MIDI 60. C♭4 represents MIDI 59. The format supports one sharp or flat. A mismatch identifies the measure, event and chord member. Open the piece and choose **Save** to review issues. Choose **Keep written note and change MIDI** or **Keep MIDI and change written note**, then **Save**. The former choice requires a representable MIDI number that is unused elsewhere in the chord. Draft recovery retains the edit separately from an inconsistent saved original until explicit save. A4's transaction and predecessor checks still own the write.

Pitch-first preparation checks the complete score. Continuous Tempo checks the complete frozen source before selecting its range. Standalone Rolodex and hosted Weekly repertoire use that same preparation path. A corrected library piece can supply a new passage while an existing frozen prescription retains its original identity. Structural parsing, exports, stored run reconstruction and historical assessments keep their existing contracts. A recovered pitch-first run continues its existing snapshot. Starting another run or targeted practice from its inconsistent snapshot is blocked. The library also offers read-only Continuous Tempo history for an inconsistent score.

**Production comparison.** The Chromium regression loads reference E4 and C4 whole notes and measures actual VexFlow notehead positions. The 2.9.42 mismatch engraved at E4's y coordinate (55) and completed on MIDI 60. Keeping the written E4 engraved at 55 and completed on MIDI 64. Keeping MIDI 60 engraved at C4's y coordinate (65) and completed on MIDI 60. Coordinates belong to this fixture and viewport. Unit coverage exercises same-ID revisions, per-pitch chord diagnostics, octave boundaries, structurally recoverable imports, both correction choices, frozen scores with a mismatch outside the selected range, hosted preparation, historical evidence and report replay guards.

Run the production comparison with `node tests/browser/piece-practice-writers.mjs "<Chromium executable>" dist --pitch-integrity`. For the original build append `--baseline`. The driver uses a disposable native IndexedDB and a controlled service worker. Physical piano and Chromebook acceptance remain pending.

**Implementation verification.** Focused regression suites passed 2,383 tests in 138 files. Full `pnpm verify` passed 5,170 tests in 335 files, lint, TypeScript, production build and PWA generation. Chromium confirmed the original mismatch on a fresh build from the baseline Git archive. Offline file import and both repairs passed on the corrected build. An independent IndexedDB read verified the unmodified saved original alongside its corrected draft before Save. An out-of-range written E in octave 1000 remained editable and could be corrected to the stored C4. The maintained competing Piece Practice and library writer, engraving, A8 Retry and installed offline lifecycle checks all passed. The installed PWA opened every mode twice with the origin unavailable.

**Final candidate checks.** In offline Chromium, both correction choices survived Undo and Redo. Canceling correction mode preserved the saved original. A repaired file import survived leaving for Free Play, reloading and restoring the draft. Two tabs chose opposite repairs to the same imported note. The first explicit Save won. The other tab reported a conflict and its repair remained available under Recoverable drafts after reopening the library. Native IndexedDB reads checked the saved predecessor and draft copies separately.

A tied-note test changed only the sounding pitch of one endpoint. Structural validation identified the resulting pitch mismatch and offered to remove the tie. Keeping MIDI preserved the valid tie. The Continuous Tempo regression reopened the earlier assessment through a repaired piece with the same ID. Preparing the historical range reported the frozen E4/MIDI 60 mismatch. Preparing the corrected source succeeded. Both standalone and hosted Rolodex preparation rejected the frozen music, and Weekly fundamentals still ran with the incompatible optional passage.

Study View, single-measure previews and printed notation now check written pitches before engraving. For an out-of-range pitch, the notice identifies the measure and directs the owner to Staff Builder. A score-print request can still select unaffected measures. A historical report can still print its assessment with an explanation in place of unavailable notation. Coverage includes octave 1000 in the offline browser and octave −1,000,000 in report and frozen previews.

**Release verification.** The focused suite passed 2,098 tests in 131 files. Full `pnpm verify` passed lint, TypeScript, 5,177 tests in 335 files and the production build. Workbox precached 53 entries (8,263.67 KiB). All 37 previous announcements match the committed catalog. The native worker upgrade from 2.9.42 showed only entry 38, retained the unsaved preset, and preserved acknowledgment through rollback and return. A3 and A4 competing writers, A8 recovery, E4 notation and print, and the installed offline lifecycle passed in Chromium. Every mode opened twice without the origin. See [the maintained reproduction command](../TESTING.md#written-and-sounding-pitch-integrity-a5).

**Consolidated owner QA (about five minutes).** On the installed Chromebook, open a disposable E4/MIDI 60 piece. Check that the diagnostic and both choices are readable at the piano. Keep the written note, leave the editor, reopen the draft and save. Play E4 on the physical keyboard. Repeat on a second copy keeping MIDI and play C4. Check the printed note on each copy. Physical MIDI, paper output and Chromebook legibility remain pending.

| Changed files | Responsibility |
| --- | --- |
| `note-utils.ts`, `staff-builder-validation.ts`, `staff-builder-validation.test.ts` | Convert written pitches using the theory letter table, report chord-member mismatches, and use consistently spelled fixtures for structural tests. |
| `staff-builder-rhythm.ts`, `use-staff-builder-editor.ts`, `staff-builder-validation-panel.tsx`, `staff-builder-workspace-placeholder.tsx` | Offer deliberate per-pitch corrections through the editor's undo and draft workflow. Keep correction available when an imported octave falls outside MIDI range. |
| `use-staff-builder-library.ts`, `staff-builder-library.tsx` | Preserve the inconsistent saved predecessor while editing its draft. Explain blocked practice and expose saved continuous history. |
| `staff-builder-contract.ts`, `staff-builder-llm-specification.ts`, `staff-builder-playback.ts` | Document import versus practice eligibility and retain structural validation for ungraded authoring playback. |
| `piece-practice-projection.ts`, `piece-practice-runs.ts`, `piece-practice-session.tsx` | Gate new pitch-first targets, reconstruct stored evidence and guard restarts and targeted practice from an old report. |
| `continuous-projection.ts`, `continuous-store.ts`, `continuous-workspace.tsx`, `rolodex-model.ts` | Validate full sources on new range preparation while preserving historical assessment, frozen-entry parsing, and read-only review. Hosted repertoire uses the same frozen-passage preparation. |
| `staff-builder-pitch-integrity.test.ts`, `piece-practice-session.test.tsx`, `tests/browser/pitch-integrity.mjs`, `tests/browser/piece-practice-writers.mjs` | Exercise the theory, file, history, hosted, editor, engraving, offline and graded-result contracts. |
| `staff-builder-study-view.tsx`, `staff-builder-score-view.tsx`, `continuous-score.tsx` | Guard Study View layout, score/report measures and frozen score previews before engraving. |
| `staff-builder-print-flow.tsx`, `staff-builder-print-options.tsx`, `staff-builder-print-score.tsx`, `staff-builder-print-flow.test.tsx` | Check the requested print range, protect embedded report notation and exercise printing an unaffected range. |
| `continuous-workspace.test.tsx`, `rolodex-practice.test.tsx`, `practice-program-manual-repertoire.test.tsx` | Verify historical replay after source repair, both frozen passage entry points and continued Weekly fundamentals. |
| `package.json`, `README.md`, `app-updates.ts`, `app-updates.test.ts`, `tests/browser/application-loading.mjs` | Prepare version 2.9.43 and announcement 38 and check acknowledgment across builds. |
| `docs/TESTING.md`, application audit and prioritized backlog | Record the reproducible Chromium commands, approved policy, scope, verification and outstanding physical acceptance. |

**Executed; existing intentional permissiveness.** An imported pitch with MIDI **60**, letter **E**, natural accidental, octave **4** is accepted by `parseStaffBuilderScore`; `validateStaffBuilderScore` returns no issues; practice projection expects MIDI **60**. The written E4 therefore disagrees with the C4 required by grading.

Evidence: `persistence/staff-builder-schema.ts:120`, `staff-builder-validation.ts:99`, `piece-practice-projection.ts:116`, `notation/staff-builder-notation.ts:246`. `staff-builder-contract.ts:18` explicitly says spelling/MIDI consistency is not checked. This is a contract improvement, not an undocumented recent regression.

Original recommendation: add a semantic consistency issue before declaring a piece “Validated” or enabling practice. Retain the original import for repair; do not guess whether the written pitch or MIDI number was intended. Correct enharmonic spellings such as C-flat/B and B-sharp/C must remain valid, including octave-boundary arithmetic. Keep double accidentals unsupported unless separately approved.

Acceptance: consistent enharmonics, inconsistent octave/accidental pairs, imported legacy records, clear error location, and no silent repair. This change affects public validation semantics and needs a plan.

### A6 — P1/P2: Volume preferences can throw through rendering/audio paths

**Executed.** `src/lib/audio/instrument-volume.ts:16,43` and `src/lib/audio/feedback.ts:16,41` access localStorage without guards. Both getters threw `SecurityError` when reads were denied; both setters threw `QuotaExceededError` when writes failed.

Instrument volume is read during `useSyncExternalStore` rendering (`instrument-volume-control.tsx:25`). Feedback volume is also read by UI/audio paths. With no application error boundary, denied preferences can have consequences beyond losing a setting. A full application render failure was not browser-reproduced.

Recommendation: use an in-memory/default preference when storage is unavailable, notify subscribers independently of write success, and expose a small persistence message where useful. Test denied access to `window.localStorage` itself, throwing `getItem`/`setItem`, malformed numbers, and subscription behavior.

**Implementation status, 30 November 2026.** Corrected against committed 2.9.35 (`80ed5b0`), pending owner acceptance. U11 had already guarded volume acquisition, reads and writes. On this baseline, a rejected volume write moved the slider from 42% to 73% without a warning and a new page restored 42%. A rejected What’s New acknowledgment silently dismissed the notes. A quota error reverted an explicit repertoire selection. An unsuccessful A4 open supplied null document values to its readers, so the preset editor displayed “Saved” and “No presets yet” beside an unavailable-storage warning.

| Production storage consumers | Failure behavior reviewed or corrected |
| --- | --- |
| Instrument and feedback volume, including virtual piano, Staff Builder and practice controls | Use their historical numeric keys. Empty or invalid numbers use the feature default. Sliders and audio use the current in-memory value. U11’s shared status announces a failed write once per affected setting and clears it on success. |
| Startup destination, standalone exercises, sequence display, Piece Practice setup and remembered passages | Existing U11 validation, read-before-update, generation checks and explicit reset protect these keys. A failed removal reports a partial reset and preserves the key whose removal failed. |
| Continuous Tempo MIDI port, violin calibration, acoustic analysis, preferred weekly program and repertoire | The owners already acquired storage inside guarded operations. Repertoire now keeps the selected instruments and opt-in on failure. Acoustic analysis reports the preference outcome immediately, independently of collection and export status. |
| Staff Builder introduction, last opened piece and sustain-pedal input lock | The last-piece and introduction notices now clear independently. A failed removal warns that the closed piece may reopen next visit. The pedal control already retained its checked state and reported a write failure. |
| What’s New, download filename counters and preferred export folder | Failed acknowledgment dismisses notes for the current visit with visible feedback. An unreadable filename counter stays intact through export, with a tab-local number until a readable retry. The existing folder owner distinguishes temporary handles and failed removal. |
| A3 run history and A4 pieces, drafts and legacy practice presets | A3 already rejects failed reads and saves. A4 readers now distinguish an unopened database from a successfully read null document. The preset editor can create, practice with and export a clearly labeled local copy. Migration receipts and snapshot bytes retain their existing contract. |

The production inventory found no sessionStorage consumer. Improv recordings, Rolodex passages, Continuous Tempo attempts and weekly program definitions retain their separate IndexedDB owners. The patch adds no migration, eviction or fallback writer.

Production Chromium reproduced the four baseline behaviors above. The corrected build passes the same workflows under injected read, write and removal faults, a native site-data block, and an offline service-worker load. A separate reader checks the saved volume, migrated documents and original snapshots. [Reproduction and owner checks](../TESTING.md#storage-failure-resilience-a6)

**2.9.36 release candidate.** With site data blocked by Chromium and, separately, with storage getters denied over a seeded library, the production browser check created a local Note Recognition preset, answered its one target, finished and returned to the editor. The selected preset retained its original ID, exercise ID and configuration. The editor displayed **Unsaved local presets** after practice and after download. Chromium wrote `local_practice_presets_001.json` to disk. Its entire parsed document matched the configured library including the updated last-used preset ID. The independent reader found identical bytes in the four authoritative documents and four retained snapshots, and an identical migration receipt. The local file supports manual recreation after restoring site storage. [Recovery limits and owner checks](../TESTING.md#storage-failure-resilience-a6)

The mounted Ear Training screen retained both failed volume adjustments. Retrying instrument volume cleared only that warning and committed the new instrument value. The previous feedback value stayed in storage until feedback volume’s own retry. The approved announcement is entry 31. The catalog suite verified the upgrade from entry 30, acknowledgment, rollback and return. All 30 earlier entries matched committed 2.9.35.

The final focused run passed 397 tests in 21 files. Full `pnpm verify` passed lint, type checking, 5,086 tests in 330 files and the production PWA build. A3 writer and offline recovery, A4’s 40 pairs of simultaneous preset additions and migration-failure scenarios, and U1/U2’s four-viewport dialog check passed. Physical-device acceptance remains with the owner.

**Files for review**

| Changed files | Responsibility |
| --- | --- |
| `volume-storage.ts`, `instrument-volume.ts`, `feedback.ts`, `practice-preferences.ts`, `practice-preferences.test.tsx` | Parse historical volume values, keep current audio levels in memory, report write outcomes through U11, and test isolated notices and partial reset. |
| `use-app-update.ts`, `app-update-notices.tsx`, `use-app-update.test.ts` | Surface a failed dismissal and verify its behavior across visits. |
| `use-piece-practice-acoustic-input.ts` and its test | Keep the acoustic analysis preference notice independent of the collector and export status. |
| `practice-repertoire-preferences.ts` and its test | Retain local opt-in and instrument choices during quota failure and verify the prior saved bytes and retry. |
| `use-staff-builder-library.ts` and its test | Track the introduction and last-piece preference outcomes separately, including a failed removal. |
| `download-counters.ts` and its test | Preserve unreadable counter bytes and reconcile the local number on a later readable export. |
| `library-database.ts`, `library-database.test.ts`, `practice-session-builder.tsx`, `practice-session-preset-editor.tsx` | Represent an unsuccessful database open explicitly and expose local preset editing and backup. |
| `tests/browser/piece-practice-writers.mjs`, `tests/browser/storage-failures.mjs` | Run baseline, quota, native denial and offline scenarios using disposable Chromium profiles. |
| `package.json`, `README.md`, `app-updates.ts`, `app-updates.test.ts` | Prepare 2.9.36, document manual preset recovery, append the approved announcement and check acknowledgment across versions. |
| This application audit, `2026-11-06-prioritized-backlog.md`, `docs/TESTING.md` | Record the A6 disposition, repeatable checks and owner QA. |

### A7 — P2: Staff Builder imports lack resource limits

**Source-confirmed, documented contract gap.** `staff-builder-piece-file-browser.ts:13` reads all text without checking bytes; `staff-builder-piece-file.ts:38` parses synchronously; `staff-builder-schema.ts:236` maps unbounded score arrays. Large AI-generated or accidental imports can monopolize the UI and require full processing before discovering a storage failure. The current UI does report a failed save; the gap is early resource control, not absence of all failure feedback.

Recommendation: preflight file bytes, then bound relevant measures/events/pitches/annotations/text with a useful explanation. Choose limits from realistic scores. Preserve existing data on rejection and define how oversized legacy data remains recoverable. Weekly program imports already demonstrate bounded preflight.

Acceptance: just-under/over limits, nested oversized structures, slow reads canceled by navigation, valid large music, and unchanged library after rejection. Do not claim an exploitable security incident from this finding.

### A8 — P2: Feature failures lack containment and recovery

**Implemented in the 2.9.37 release candidate, pending owner QA.** In committed 2.9.36, an offline Improv import, an HTTP 404 for its chunk, and a descendant rendering exception each emptied the application root in production Chromium. A dirty Practice Sessions editor disappeared along with navigation. The root lacked an error boundary. Suspense covered the loading interval alone.

The shell now isolates the retained practice host from the standalone feature. The shared score library owns its pending transactions and guards above the workspace boundary. Local boundaries cover both Study View entry points, hosted exercises, Piece Practice notation and reports, Continuous Tempo results, and Improv notation and review. Visible recovery focuses its heading. Failed hosted exercises release input and return to setup without replaying a partial run. Preset save/reopen and Improv capture commands handle unexpected promise rejection at the operation.

An explicit lazy retry creates a fresh React lazy type. Chromium recovered in the same document after reconnection. The HTTP 404 case gives the user a fresh-tab option for unavailable versioned assets. A controlled offline document loaded Improv from the production precache. During a separate failed Study View import, an outstanding draft still blocked departure and an independent IndexedDB reader subsequently verified both measures. The report-failure test held a terminal write and verified the recording confirmation after acknowledgment.

**Final ownership checks.** With a saved take already playing, a render exception in ImprovTakeReview removed the Stop button and left the piano replay running. Both whole-take and selected-passage tests reproduced this. The review boundary now stops the transport and disposes its voices on failure. Retry restores an idle review of the same take. Separate coverage retains the finalized room-audio preview, download and departure protection through the fault. The recording controller and collection stay mounted.

The mounted legacy and Weekly Practice checks delivered a MIDI target to the real Note Recognition exercise through the application provider before triggering a card render exception. Both released their input registration. A failure behind the tuner left focus on the foreground control. Standalone Free Play then received MIDI, and the next exercise acquired one new owner. Returning to setup retained the unsaved legacy preset edit and the saved weekly definition. The weekly history recorded an interrupted attempt with one of two prescribed units and zero bonus units. Both subsequent exercises started fresh. These checks use a simulated MIDI transport and deterministic storage.

**Release verification.** Focused candidate suites passed 242 tests in 13 files. Full `pnpm verify` passed 5,101 tests in 332 files, including lint, type checking and the production PWA build. The maintained production Chromium feature-recovery check passed on 2.9.37, including offline startup and cached Improv. The first 31 catalog entries match committed 2.9.36. Entry 32 passed the upgrade, acknowledgment, rollback and return checks. The prior A8 compatibility pass in Chromium 159 verified keyboard Retry, navigation with the original active hosted exercise still mounted, A3 competing writers, A4 library and draft transactions (40 pairs of preset additions), migration failures, A6 storage denial and U1/U2 dialogs. An older tab can still request an asset removed during deployment. Opening a new tab can obtain the current build when the network or offline cache has it.

**Recovery limit.** A failed state owner may lose its current exercise, newest unacknowledged evidence, pending file operation or temporary audio. Previously committed rows retain their original recovery contracts. A failure in the shell itself requires remounting its providers. Physical MIDI, audio and assistive-technology acceptance remain with the owner.

### A9 — P2: Recovery and capacity tools lag behind storage policies

Three related product gaps merit planned follow-up:

- A malformed Staff Builder row can reject the whole library (`staff-builder-schema.ts:282`), although raw data remains preserved. The recovery UI offers clearing the area (`staff-builder-session.tsx:128`). Add raw rescue export and selective, read-only salvage before destructive recovery.
- Legacy V1 preset edits live in a dirty in-memory working copy (`practice-session-builder.tsx:21–23,39,49–52`) with explicit Save but no reload/close draft recovery. Mode switching retains that host; reload does not. Provide recoverable drafts and truthful saved state.
- Weekly programs/history have hard ceilings of 100 programs, 100 revisions per program, and 10,000 history records globally, but no complete owner-controlled archive/export/prune workflow (`practice-program-indexeddb.ts:119`, `practice-attempt-indexeddb.ts:69`, `docs/WEEKLY_PROGRAM_V2.md:111,137`). Add maintenance before users reach those limits; never silently discard evidence.

### A10 — P2 timing decision: Melody drops available MIDI source timestamps at admission boundaries

**Source-confirmed with an executed recorder/adapter probe.** `src/hooks/use-midi.ts:148–156` reads the MIDI event timestamp and `use-app-midi-input.ts:20–22` forwards it. `features/melody/components/melody-session.tsx:534` accepts only the pitch. `melody-performance.ts:38–42` admits and timestamps the attack using callback-time audio time instead of the available event provenance.

With a downbeat at 10 seconds, an event whose synthetic source time was 9,990 ms but whose callback arrived at 10.010 seconds was accepted as a +10 ms performance attack through the same one-argument adapter. It locked the recorder to MIDI and rejected a subsequent virtual attack. Conversely, delivery after the evaluation cutoff is rejected regardless of an earlier source timestamp. This establishes the receipt-time behavior; it is **not a physical latency measurement or browser reproduction**, and browser/audio clocks cannot simply be assumed to share an origin.

The current preparation contract excludes preparation attacks from both grading and source locking. Decide a feature-owned timestamp/provenance policy for delayed delivery, with an explicit mapping between clock domains and conservative treatment of missing/anomalous times. The continuous engine contains useful local safeguards but must remain independently owned; do not transplant its grading engine or silently change Melody's timing tolerance.

Acceptance: preparation input delivered after the downbeat; in-window input delivered after the cutoff; unavailable/backward/implausible timestamps; MIDI-versus-virtual source locking; interruption and restart. Preserve raw timing provenance and distinguish uncertain evidence from a confident timing judgment.

## Efficiency and architecture

These are source-confirmed costs or scaling characteristics, supplemented by the explicitly labeled Node microbenchmarks in E3/E9, operation-count probe in E8, and subsequent production and computation measurements under E10. Each measurement below identifies its environment and workload.

### Fresh production-build baseline

The audit's final local build reported the following. These are emitted sizes and gzip estimates, not measured transfer sizes or load times on a user's connection.

| Asset | Emitted kB | Gzip estimate kB |
| --- | ---: | ---: |
| Main application JS | 1,241.01 | 354.15 |
| VexFlow vendor JS | 1,119.96 | 688.50 |
| CSS | 99.14 | 17.64 |
| Lazy Improv workspace | 128.46 | 37.51 |
| Lazy Study View | 7.05 | 2.54 |
| Improv analysis worker | 21.65 | Not reported |

The generated HTML references the main JS and preloads VexFlow: those two JS assets total **2,360.97 kB emitted / 1,042.65 kB estimated gzip**. The service worker precache contains **36 entries / 8,179.65 KiB**. This supports prioritizing first-entry loading and deliberate offline-payload tradeoffs; it does not establish poor observed performance on every device.

### E1 — P2: Reduce the initial feature graph without losing retained sessions

**Implemented in the 2.9.38 release candidate.** The performance comparison uses committed 2.9.37 (`510e363`) and the reviewed E1 implementation before the release metadata change. Consolidated owner device QA is pending.

The production entry imported VexFlow and included the standalone modes and both library owners. Rolldown assigned 85 Staff Builder, 54 Piece Practice, 52 Practice Session, 29 Melody, 14 Sequence, 13 Ear Training and 10 Flashcard modules to the entry. Improv, Study View and Workbox already had dynamic imports. The hidden preset editor opened `prelude-libraries` and read its migration receipt and four library documents on every fresh Free Play document. It also constructed a weekly definition store. Weekly program listing itself was already conditional on the selected program or a library action.

The shell now selects the remembered mode before mounting a feature. Free Play, its staff and piano, MIDI transport, preferences, Settings and app notices stay eager. VexFlow accounts for 1,119,962 raw bytes, including its fonts. Keeping the existing static preload lets the default staff and shell download together. A remembered non-notation screen still pays that vendor cost. Settings reads its export preference only when opened.

Practice Sessions and Weekly Practice share a deferred host that survives navigation after first entry. The score destinations import one editor and library owner. Melody, Ear Training, Flashcards, Sequences, Tuner and MIDI Diagnostic have independent entry points. Static imports from the hosted runtime still supply the native exercise components to Practice Sessions. Rolldown groups their common code by consumer and Vite preloads the dependency lists in parallel. Moving only the standalone entry imports would have left those engines reachable through the eager builder. Keeping the existing score guards above the views preserves pending saves, imports, and temporary recordings.

The original entry contained 415 modules. The corrected entry contains 72, including the shared flashcard note-duration constant used by Free Play. Both entries statically import the same 97-module VexFlow chunk. Inspection matched the production JavaScript byte for byte, including the hashed dynamic entry points. Each build had an acyclic static chunk graph and one copy of each bundled module.

#### Startup measurements

Windows desktop, Core i9-13900KF, headless Chromium 159.0.8154.6, 4× CPU throttling. Each build ran sequentially in seven fresh browser profiles. The fixture acknowledged What's New and left the default destination at Free Play. Cold was the first app document. Warm was a new document in the same profile after native worker installation. The loopback server sent gzipped JS. Foreground Resource Timing excludes worker precaching. A usable screen had navigation, a virtual piano key, and a rendered staff followed by two animation frames. CDP script duration and V8 trace slices include mount effects through 500 ms after usability. Parse/compile sums non-overlapping intervals per thread for renderer-main compilation and background streaming parsing. The CPU measures overlap and should be read independently. Blocking is the sum of document long-task duration above 50 ms in that window.

| Free Play startup | 2.9.37 cold | E1 cold | 2.9.37 warm | E1 warm |
| --- | ---: | ---: | ---: | ---: |
| JS resource requests | 3 | 3 | 3 | 3 |
| JS decoded bytes | 2,424,274 | 1,411,393 | 2,424,274 | 1,411,393 |
| Network JS bytes including Resource Timing header allowance | 1,061,428 | 780,394 | 0 | 0 |
| V8 parse/compile ms | 128 (125–143) | 103 (94–118) | 154 (152–156) | 117 (109–131) |
| Document script ms | 212 (205–240) | 182 (161–183) | 199 (193–205) | 164 (148–190) |
| Usable screen ms | 427 (404–466) | 407 (377–426) | 450 (441–468) | 412 (384–476) |
| Main-thread blocking ms | 127 (117–157) | 120 (91–124) | 124 (117–133) | 102 (81–149) |
| Application database opens / document reads | 1 / 5 | 0 / 0 | 1 / 5 | 0 / 0 |

Timings are median (minimum–maximum). The three resources are the application entry, VexFlow and the Workbox registration client. Cold JS body size fell from 1,060,528 to 779,494 gzip bytes (26.5%) and decoded size fell 41.8%. Cold medians improved by 25 ms for parsing/compilation, 30 ms for script, 20 ms to usability and 7 ms for blocking. Usability and blocking ranges overlap. The warm visit avoided network transfer on both builds.

#### Entry costs

The first prototype used the original Suspense-based import path unchanged. Even cached Tuner and Diagnostic entries took about 331 ms. The accepted loader shares an in-flight promise, displays the result on resolution, and retains A8's retry and immediate cached remount. Grouping the startup graph also brought the prototype's six initial JS requests back to three.

| Installed cache, 4× CPU, ms | 2.9.37 first | E1 first | 2.9.37 return | E1 return |
| --- | ---: | ---: | ---: | ---: |
| Practice Sessions | 30 | 117 | 31 | 31 |
| Piece Library | 48 | 82 | 31 | 32 |
| Piano Rolodex | 32 | 34 | 31 | 32 |
| Staff Builder | 34 | 34 | 31 | 32 |
| Melody | 148 | 165 | 48 | 45 |
| Ear Training | 47 | 65 | 24 | 20 |
| Chromatic Tuner | 31 | 33 | 27 | 31 |
| MIDI Diagnostic | 46 | 51 | 31 | 31 |
| Flashcards | 46 | 47 | 31 | 29 |
| Sequences | 39 | 41 | 31 | 32 |
| Improv | 383 | 108 | 31 | 32 |

These seven-profile medians measure navigation click through a painted feature. Each feature was visited twice from Free Play, in table order, in the same document. Later modes could reuse imports from earlier visits. Practice Sessions now pays for its first library read and hosted engines on entry (109–125 ms). Piece Library took 80–98 ms after Practice Sessions. Melody had the widest first-entry range at 133–183 ms, including its existing setup rendering.

Five additional pairs alternated the two builds with a 10 Mbit/s link, 40 ms latency and 4× CPU slowdown. Cold native-worker Free Play startup fell from **1,469 ms** (1,426–1,545) to **1,186 ms** (1,153–1,266). Each destination then had its own fresh document. After Free Play rendered, the feature was opened over the limited link with HTTP cache and worker bypassed, then revisited. This exposes the cost when a feature is the first one chosen and its chunks must cross the network.

| Independent destination | 2.9.37 first ms | E1 first ms | E1 return ms | E1 first-entry gzip JS bytes |
| --- | ---: | ---: | ---: | ---: |
| Practice Sessions | 76 | 286 | 31 | 180,240 |
| Piece Library | 99 | 339 | 29 | 219,412 |
| Piano Rolodex | 83 | 322 | 35 | 219,412 |
| Staff Builder | 109 | 359 | 31 | 219,412 |
| Melody | 273 | 334 | 66 | 37,886 |
| Ear Training | 104 | 143 | 31 | 7,624 |
| Chromatic Tuner | 77 | 124 | 31 | 6,171 |
| MIDI Diagnostic | 110 | 171 | 32 | 7,639 |
| Flashcards | 165 | 224 | 49 | 9,613 |
| Sequences | 195 | 238 | 49 | 16,049 |
| Improv | 459 | 277 | 40 | 46,143 |

On this link the 284 ms cold-start saving comes with a 210 ms first-entry increase for Practice Sessions and 238–251 ms for the three score workspaces. All three score destinations use the same import. Switching among them avoids that second transfer. Melody showed the largest spread, 185–419 ms on baseline and 291–402 ms with E1. Installed-cache visits and subsequent entries measure a different user experience. Physical-device timings remain pending.

#### Offline payload and ownership

| Production output, bytes unless specified | 2.9.37 | E1 |
| --- | ---: | ---: |
| Total dist | 8,457,655 | 8,472,286 |
| Workbox manifest entries / distinct URLs | 36 / 32 | 53 / 49 |
| Distinct precache asset bytes | 8,439,680 | 8,452,947 |
| Instrument WAV files / bytes | 12 / 5,721,616 | 12 / 5,721,616 |

Workbox lists four icon URLs twice. Distinct precache bytes increased by 13,267 (0.16%) during background installation. Chromium found every emitted JS and WAV in Cache Storage. A native installed standalone window launched with the origin unavailable, opened all modes twice with HTTP caching disabled, and relaunched directly into remembered Melody awaiting Start.

The final 2.9.38 build, including What’s New entry 33, has **1,411,644 raw / 779,546 gzip bytes** across the three startup scripts. Its distribution totals **8,472,537 bytes** and its 53 manifest entries cover 49 distinct URLs totaling **8,453,198 bytes**. Release metadata adds 52 gzip bytes to the measured startup payload. The VexFlow preload and all 12 instrument samples match the measured build.

The native worker upgrade from 2.9.37 to the final 2.9.38 build waited while the old tab held an unsaved preset. Deferring the update and canceling Reload preserved the same editor input. Saving and explicitly confirming Reload reopened the saved preset and offered only entry 33. After acknowledgment, the test opened Melody, rolled the worker back to 2.9.37 and returned to 2.9.38. Both builds reopened Melody awaiting Start and retained the entry 33 receipt. All 32 earlier catalog entries match committed 2.9.37.

The production checks exercised a pending score import during navigation, all remembered destinations, a failed chunk followed by successful same-document Retry, an unsaved preset and a retained legacy exercise. One synthetic MIDI connection served Free Play, a weekly exercise and Free Play again. The same weekly queue returned with one interrupted attempt and one credited unit. A3, all five A4 fixture profiles (400 acknowledged preset additions), migration failures, A6 including native site-data denial, A8 and four U1/U2 dialog viewports passed. The recording integration suite checked pending terminal writes, Cancel/Discard, and shared score drafts. [Reproduction commands](../TESTING.md#application-loading-and-installed-offline-entry-e1)

The final lifecycle tests used controlled promises to cover simultaneous StrictMode mounts, departure before success or rejection, return during the pending import, and rejection followed by explicit Retry. The first render of the shared score workspace received the latest Piano Rolodex destination and visit. In production Chromium, opening Staff Builder saved Piece Library as the U11 destination. The next cold document entered Piece Library directly, with no editor or Free Play mount. Practice Sessions still opens its first library on entry and retains its host across navigation.

The implementation pass covered 221 tests in 11 focused files. The final 2.9.38 release pass covered 177 tests in 14 focused files. Full `pnpm verify` passed **5,107 tests in 334 files**, lint, type checking and the production PWA build. The maintained loading lifecycle, feature recovery and worker upgrade checks passed against that build.

**Human QA.** On the target device, play a note immediately after launch. Make an unsaved preset, start its legacy exercise, switch modes and return. Leave a partially completed weekly exercise and check its saved progress. Install online, close Prelude, disconnect, launch into a remembered mode and open a previously unused score or audio feature. Confirm readiness, MIDI handoff and actual instrument sound.

### E2 — P2: Persist changed records instead of repeatedly serializing all music

`use-staff-builder-library.ts:268–284` stringifies saved/current scores, writes the whole library, and writes the whole draft. Editor actions invoke this synchronously (`use-staff-builder-editor.ts:101`). Library rendering also validates each score (`staff-builder-library.tsx:50`).

Separate score edits from cursor/preferences, retain revision-based dirty state, and use asynchronous record-level persistence where justified. Coalescing writes is useful only with explicit pending/durable status and a documented recovery guarantee. Fix A4 concurrency as part of the storage design, not as a separate superficial debounce.

### E3 — P3, pending device profiling: Cache score timing instead of rebuilding it every animation frame

`use-staff-builder-playback.ts:50` resolves position every RAF. `staff-builder-playback.ts:24–27` rebuilds contexts and start offsets; `staff-builder-score.ts:148` scans prefixes and `staff-builder-time.ts:90` slices/reduces prefixes. This creates **quadratic measure-count setup per frame**. The playback/editor hooks also stringify the score during rendering.

**Second-pass measurement lowers the urgency.** The actual position resolver was run on valid all-rest 4/4 scores using Node 24.18.0 on this Windows desktop. After 200 warmup calls per size, nine interleaved batches of 300 calls per size produced these median per-call costs:

| Measures | 4 | 16 | 64 | 128 | 256 | 512 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Resolver time, ms | 0.000163 | 0.000861 | 0.009898 | 0.034291 | 0.118729 | 0.443243 |

This confirms unfavorable growth but **does not demonstrate dropped frames**: at 512 measures, the median batch mean was 0.443 ms and batch means ranged from 0.422–0.483 ms. These are batch averages, not maximum individual lookup latency. The 16,200 timed lookups exclude React, engraving, DOM, audio, and score serialization. Slower-device/end-to-end profiling should decide scheduling priority; E9 has much stronger measured urgency.

If profiling warrants it, build an immutable timing index once per musical score revision and use it for position lookup. Keep the visual cursor isolated from editor-wide work. Validate meter changes, ties, exact boundaries, playback cancellation, and long-score frame times; do not alter musical clocks to fit display work.

### E4 — P2: Keep unchanged notation from redrawing on UI-only updates

**Implemented against committed 2.9.38 (`9776d41`) for the 2.9.39 release candidate.** The production renderer timings and independently counted SVG insertions confirmed these causes.

| Path | Baseline behavior and invalidation decision |
| --- | --- |
| Free Play, Flashcards and Sequences | Each parent render gave the engraving effect a fresh props object. Free Play also respelled a newly constructed held-note set. The view now uses the actual note or target, signature, current step and visible window. Free Play reuses its spelling until the held notes or spelling settings change. Focus and Mobile Play sizing remain CSS. A new Sequence step still engraves its per-note VexFlow ink and scrolls the active window. |
| Staff Builder and pitch-first Piece Practice | One layout effect engraved the measure, then computed cursor, selection, target, issue and diagnostic rectangles. Feedback arrays, new callbacks and cursor positions could rerun the whole effect. The current score, measure, preview, visible or ghosted staff, lyric visibility and reading width now own its geometry. Overlays read authoritative event, pitch or timeline anchors from that engraving. A pending captured chord still affects the ink. |
| Study View and printed scores | The old component serialized the layout and copied every system on each render. Reporting geometry to the parent could trigger a second engraving. The document now engraves its immutable score and layout in order, reports one complete geometry snapshot and releases its SVGs on cleanup. Position and measure-number overlays remain in document coordinates. An equal piece ID and timestamp cannot mask a changed score. Print uses its own measured layout, selected measures, horizontal safety inset and bottom label lane. |
| Melody and practice reports | Active Melody already separates the moving cursor from VexFlow. Its result view recreated the display score from the same exercise when the shell changed. That projection now follows the exercise identity. Mistake and hesitation report markers use the shared measure view’s anchors, including individual chord pitches and repeat tallies. |
| Continuous Tempo and saved Improv | Continuous Tempo’s immutable passage, width and measure drive engraving. Its timeline updates the playhead and scrolling. Its scroll observer disconnects on cleanup. Improv’s bounded performance timeline uses React SVG and moves its playhead during replay. Both retained their existing rendering paths. |

All reuse is local to mounted views. The shared exercise staff, measure view and system document remeasure if they first engraved while the bundled Bravura or Academico faces were loading. A new exercise, score revision, lyric-layout change or responsive reflow receives fresh geometry. The app continues to load its E1 chunks and to contain rendering failures inside A8.

**Production comparison.** Five fresh Chromium 159.0.8154.6 profiles per build, alternating the order across pairs, at 4× CPU throttling and 1280 × 850. Each ran the same seeded targets, virtual MIDI input, native DOM, bundled fonts and production feature chunks. A test-only Vite plugin timed five synchronous engraving functions. An independent DOM observer counted new VexFlow SVG roots. The two counts agreed for every measured workload in all ten profiles. Scripting is the CDP ScriptDuration delta. Blocking sums the portion of each observed main-thread task above 50 ms. Times in the table are medians in milliseconds, committed 2.9.38 → E4.

| Workload | Engravings / new SVGs | Engraving ms | Scripting ms | Blocking ms |
| --- | ---: | ---: | ---: | ---: |
| Free Play, add three pitches to a held chord | 3 → 3 | 92.5 → 93.1 | 110.3 → 107.2 | 16 → 16 |
| Free Play, open and close Settings six times | 12 → 0 | 73.6 → 0 | 127.6 → 52.0 | 0 → 0 |
| Flashcards, 12 wrong attacks and releases | 24 → 0 | 67.3 → 0 | 207.2 → 145.8 | 33 → 36 |
| Sequences, 12 wrong attacks and releases | 24 → 0 | 104.8 → 0 | 162.0 → 47.4 | 0 → 0 |
| Open 16-measure annotated Study View | 16 → 8 | 446.6 → 216.7 | 501.0 → 262.1 | 435 → 174 |
| Select Study View annotations 16 times | 64 → 0 | 1,261.5 → 0 | 1,331.9 → 19.9 | 796 → 0 |
| Reflow Study View from landscape to 660 × 920 | 32 → 16 | 278.4 → 115.8 | 291.1 → 126.3 | 265 → 82 |
| Four-measure pitch-first piece, 96 wrong attacks and releases | 449 → 0 | 2,343.9 → 0 | 3,960.3 → 1,443.8 | 0 → 0 |
| Completed Melody result, open and close Settings six times | 12 → 0 | 93.0 → 0 | 133.9 → 38.7 | 0 → 0 |
| Continuous Tempo playhead / active Melody cursor / saved 24-note Improv take scrub | 0 → 0 each | 0 → 0 each | 21.7 → 18.7 / 43.3 → 40.4 / 34.9 → 40.4 | 0 → 0 each |

First Study View entry through visible markers and two animation frames took **615 ms (499–1,364) → 365 ms (347–843)**. Selection scripting ranged from **1,059–2,328 → 19–32 ms** and selection blocking from **487–1,853 → 0 ms**. Pitch-first reconstruction varied from **319–473 → 0** across runs. All saved reports counted exactly 96 mistakes. First MIDI dispatch to the incorrect-highlight DOM update took **15.6 ms (14.3–22.8) → 10.3 ms (8.7–13.4)**. Waiting two animation frames after each attack took **33.5 → 33.4 ms**. The frame-paced pitch-first trial took **6.49 → 6.86 s** overall despite substantially lower scripting. Flashcard blocking ranges overlapped (31–60 → 30–59 ms). These measurements quantify CPU work and DOM feedback on one desktop. Physical key-to-screen latency remains an owner check.

After garbage collection outside Study View, both builds reported **317 DOM nodes, 209 listeners and zero surviving sampled SVG roots** after four and eight open/close cycles. Median JS heap at zero/four/eight cycles was **6.3/6.6/6.7 MiB → 6.1/6.5/6.6 MiB**. This bounded workload cannot establish a long-session heap ceiling. Before/after crops of the held grand staff (1143 × 330), annotated Study system (1224 × 244) and pitch-first feedback (759 × 324) had **zero differing RGB pixels** across all five pairs. The grand-staff comparison excludes the animated keyboard below the notation. [Reproduction commands](../TESTING.md#notation-engraving-in-production-chromium-e4)

The real-VexFlow StrictMode suite replaces a note with a rest under the same piece ID and modification timestamp, checks the new event map and verifies that the old SVG detaches. A separate resize regression asserts that annotation markers survive the new geometry snapshot. The retained-host integration test follows a live Flashcard to Chromatic Tuner and back, checks the same SVG object and delivers a note to the single owner. A separate exploration through Free Play reproduced a pre-existing ownership issue on both revisions in the integration harness. A retained legacy exercise could return with zero MIDI consumers after Free Play unmounted. This warrants a separate MIDI ownership fix and a hardware check.

**Implementation review.** Focused notation, musical projection, exercise, report and recovery suites passed **1,269 tests in 95 files**. Full `pnpm verify` passed **5,110 tests in 334 files**, lint, types and the production build. On the ordinary production build, Chromium independently confirmed the SVG counts, retried a real SVG allocation failure and captured all 16 measure labels, 32 staves and 16 lyrics at native score print. U1/U2 verified keyboard and modal focus, early-stop reports, repeated print and clipboard fallback. A3/A4 exercised competing writes, guarded drafts and offline restart. E1/A8 exercised pending navigation, retained ownership, feature failure and explicit Retry. The installed PWA opened every mode twice with the origin unavailable and relaunched into remembered Melody. Both builds preload the identical VexFlow asset. The measured pre-release build precached 53 entries (8,254.58 KiB).

The historical Improv pause regression used a local production-server adapter and the current numbered-download dialog. Its original development fixture lacked the app's build identifier and expected an immediate download. With the current entry and export UI, native MediaRecorder pause/resume, the 402-message paused burst, six original and six restored takes, the WebM header, decoded audio duration and review accessibility checks passed. The production notation runner independently exercised a 24-note saved take.

**Final invalidation checks.** A single-measure edit preserved the piece ID, timestamp and two event IDs while replacing a note with an engraved sixteenth rest, replacing both chord pitches and removing the highlighted bass event. Tests checked the SVG glyph, both fresh pitch anchors, the diagnostic rectangle and the disappearance of the removed event's selection and highlight. Without a pending chord, changing cursor duration resized only its overlay. Adding, altering or removing a preview changed its ink, and changing its step duration changed its reserved ticks. Hiding lyrics removed the lyric from the SVG. A fitted resize kept the SVG, while Reading Flow reformatted once on crossing an effective width. No production caller subscribes to single-measure `onRender`. Study View receives complete ordered system geometry through `onRenderResultsChange`. Tests installed a new subscriber without engraving, then verified that only the current subscriber received the next snapshot.

**Print correction.** A deterministic delayed-face test reproduced a call to native print while Academico was loading. Score print and Piece Practice reports containing notation now wait for the bundled faces to settle. Text-only and empty selections can print immediately. The regression covers font success and failure. On the production build, Chromium held the real Bravura request, then received its original embedded bytes. All four provisional print roots detached before native print, with one fresh SVG per system, all 32 staves, 16 lyrics and 16 measure labels. A separate A8 fault after engraving the first Study View system discarded the partial root. Explicit Retry restored every marker to its original coordinates with one SVG per system.

**2.9.39 release verification.** Focused suites passed **1,346 tests in 100 files**. Full `pnpm verify` passed **5,119 tests in 334 files**, lint, types and the production build (53 precache entries, 8,254.94 KiB). Chromium 159.0.8154.6, serving the uninstrumented release entry `index-Cu24TWgD.js`, again recorded zero new SVGs during all 96 pitch-first mistakes and 16 annotation selections. The five-pair timing comparison above remains the implementation benchmark. A8 recovery, native report print, dialog focus and installed-offline entry passed. The worker check preserved an edited preset across canceled Reload and a confirmed upgrade from committed 2.9.38, offered only announcement 34, and retained its receipt on rollback and return. The prior 33 catalog entries match the committed baseline. The [next reliability ticket](2026-11-06-prioritized-backlog.md#next-reliability-ticket--restore-retained-legacy-midi-ownership-after-free-play) preserves the separate legacy MIDI reproduction.

**Consolidated Human QA.** On the installed app, play a held chord in Free Play and toggle Focus Staff. In an annotated piece, select a marker, rotate the device, edit a note under the existing piece ID and reopen Study View. Confirm spelling, lyric position and measure labels in print preview. Try a wrong chord and a pause in pitch-first practice, then compare the report highlights with the events played. Check physical MIDI, piano-distance legibility and actual printer output.

#### Files in the 2.9.39 release candidate

| Files | Responsibility |
| --- | --- |
| `package.json`, `README.md` | Authoritative version and release candidate status. |
| `app-updates.ts`, `app-updates.test.ts` | Approved announcement 34 and catalog/receipt regression. |
| `music-staff.tsx`, `music-staff.test.tsx`, `use-notation-fonts-ready.ts` | Exercise staff invalidation, bundled-font readiness and StrictMode cleanup. |
| `freeplay-session.tsx`, `melody-result-detail.tsx` | Stable inputs for held-note spelling and the completed Melody score. |
| `staff-builder-score-view.tsx`, `staff-builder-score-view.test.tsx`, `staff-builder-score-view-ledger.test.tsx` | Measure engraving and overlay ownership, preview changes, authoritative anchors and real SVG regressions. |
| `staff-builder-multi-system-score.tsx`, `staff-builder-multi-system-score.test.tsx` | Ordered system geometry, current callbacks, replacement and disposal. |
| `staff-builder-study-view.tsx`, `staff-builder-study-view.test.tsx` | Lyric layout invalidation and marker placement after reflow. |
| `staff-builder-print-score.tsx`, `staff-builder-print-flow.tsx`, `staff-builder-print-flow.test.tsx` | Stable print layouts and delayed-font print lifecycle. |
| `piece-practice-results.tsx`, `piece-practice-report.test.tsx` | Gate notation-report printing on font readiness and exercise text-only and empty reports. |
| `hosted-exercise-recovery.test.tsx` | Retained staff identity and input delivery through a visit to Chromatic Tuner. |
| `build-notation-profile.mjs`, `notation-rendering.mjs`, `piece-practice-writers.mjs` | Isolated production profiling, native rendering/print checks and the browser runner entry. |
| `application-loading.mjs` | Native worker upgrade, acknowledgment, rollback and return for both supported release pairs. |
| `docs/TESTING.md`, application audit and prioritized backlog | Reproduction commands, measurements and limits, release verification, and the next reliability ticket. |

### Retained legacy MIDI ownership after Free Play

**Baseline.** On committed 2.9.39 (`24b5283`), open the two-answer “Daily notes” legacy Note Recognition preset, rename it “Local daily notes” without saving, start practice, visit Free Play and return before answering. The real-provider integration test sent the displayed pitch and observed zero owners, zero note deliveries and zero credit. Production Chromium reproduced zero credit with the original target and SVG still mounted. A fresh run through Chromatic Tuner earned one credit on the same simulated port. The earlier 2.9.38 and E4 evidence remains in the [reliability ticket](2026-11-06-prioritized-backlog.md#next-reliability-ticket--restore-retained-legacy-midi-ownership-after-free-play).

| Navigation | Baseline ownership | Corrected ownership |
| --- | --- | --- |
| Start a legacy exercise | The engine registers and receives input. | Same. |
| Visit Free Play | Free Play registers. The engine receives a synchronous loss notification and stays mounted. | Same. Foreground key attacks and releases update Free Play. |
| Return to Practice Sessions | Free Play releases its token. The retained engine's registration effect depends only on the stable provider method, so the next attack has no recipient. | The visible displaced engine claims a new token, receives the current held and pedal state, and grades the next attack once. |
| Visit Tuner directly | Tuner leaves the existing grant alone. | The same engine can still grade input while hidden. Returning preserves its grant. |
| End the exercise | The engine's registration is disposed. | A subsequent Free Play visit receives attacks and releases on the existing port. |

The provider's token check already protected a newer registration from late cleanup. The correction makes the retained host's visibility transition available to the consumer hook. Synchronous ownership notifications tell the hook whether it still holds the grant. Only a visible, displaced engine needs to register again. The pedal snapshot on acquisition restores Melody's current pedal state without triggering its results action.

**Production evidence.** Chromium 159.0.8154.6 ran the two-answer reproduction and a subsequent 23-answer exercise. The long exercise earned three credits across Tuner, a delayed Staff Builder import and standalone Melody. Twenty consecutive Free Play returns took it from **3 to 23**. Each trip preserved the exercise element, target pitch and current SVG. Holding the target in Free Play and releasing it on return earned zero credit. The complete run sent **50 attacks and 50 releases**, requested access once, attached one port listener and observed zero detachments through the final Free Play handoff. The original unsaved preset name survived. Under Weekly Practice the corresponding twenty returns preserved the queue and exactly one closed interrupted attempt with **one prescribed unit and zero bonus units**.

**Recovery and verification.** Focused suites passed **593 tests in 41 files**. Full `pnpm verify` passed lint, type checks, **5,126 tests in 334 files** and the production build. StrictMode tests observed ownership grants and actual note deliveries through the real provider. Delaying the departed consumer's cleanup until after the returning engine acquired input preserved that grant. Both note-off encodings arrived once, and acquiring a held pedal triggered no gesture. Visible and hidden hosted failures released only the failed engine and preserved the unsaved preset. A separate browser hotplug check removed the listener once, reattached it once and graded the first returned target with the original access request. A8 recovered a deferred import, preserved a guarded score edit and reopened cached Improv offline. E1 reopened every mode twice in the installed app with the origin unavailable. E4 recorded zero new SVGs for 96 pitch-first mistakes and 16 Study View selections, then passed rendering recovery and delayed-font printing. [Repeat the checks](../TESTING.md#retained-legacy-midi-ownership-in-production-chromium)

**2.9.40 release candidate.** What's New entry **35** reads “You can visit Free Play and return to your legacy Practice Session with the same target, progress and MIDI keyboard ready to play.” The definitions of entries 1–34 match committed 2.9.39. A native worker upgrade preserved the saved preset after a canceled Reload and offered only entry 35. Acknowledging it, rolling back to 2.9.39 and returning to 2.9.40 preserved the receipt and reopened Melody awaiting Start.

**Consecutive legacy exercises.** Only an explicit Next or Skip advances the preset. In StrictMode, Next retired the first engine and the visible successor received one attack and earned one credit. A stress case dispatched the saved Next action after departure. The newly mounted hidden engine made zero registrations behind either Free Play or Chromatic Tuner. Free Play retained its grant, and the successor received its first attack once on return. The ordinary Chromium workflow used a two-exercise preset and confirmed that carrying the successor's target through Free Play earned zero credit until a fresh attack. The Weekly queue still checkpointed its interrupted attempt on departure.

**Piece Practice departure guard.** After a failed focused save, canceling Return correctly kept the unload guard. After explicitly accepting Return, the first committed original report showed its saved acknowledgment while the previous passive listener still canceled `beforeunload`. A commit-time probe reproduced the mismatch even on a run where the later assertion passed. Installing and removing that listener in the layout phase aligns it with the visible report. The test checks protection before confirmation, at the restored report's first commit and afterward. The focused comparison continues to report its failed save.

**Test output.** The report and Improv review fault tests match the exact injected error at their React roots and still exercise recovery. The Lower Staff restart test now answers the actual pending-checkpoint confirmation and verifies a different run ID. Previously jsdom's default confirmation canceled the restart and the old run's focus could satisfy the assertion.

**Final release verification.** Focused MIDI, hosted-exercise, Piece Practice, recovery and update suites passed **773 tests in 47 files**. Full `pnpm verify` passed lint, types, **5,130 tests in 334 files** and the production build. The test run emitted neither the injected React errors nor jsdom's unimplemented confirmation warning. Chromium used release entry `index-BSaU0rB5.js`. A3 exercised competing terminal writes and offline recovery. A8 recovered import and render failures with guarded work intact, and E1 exercised installed-offline entry and the Weekly queue. E4 passed delayed-font print and partial-engraving recovery, with zero new SVG roots for the 96 wrong-note attacks and 16 annotation selections. Workbox precached **53 entries (8,255.76 KiB)**.

**Consolidated physical QA.** Connect a keyboard once, edit a legacy preset name without saving, start Note Recognition and play one target. Visit Free Play, hold the next target, return, release it and play it again. Check that only the new attack counts. Advance to a second exercise and repeat the Free Play trip. Visit Tuner, then end the run and play in Free Play. Carry sustain across a mode change and check the next pedal gesture. In Weekly Practice leave a partially completed exercise and confirm one interrupted attempt on return. Browser measurements used a simulated port. Hardware, drivers and pedal behavior on the owner's instrument await acceptance.

#### Files in the 2.9.40 release candidate

| Files | Responsibility |
| --- | --- |
| `package.json`, `README.md` | Authoritative version and release candidate status. |
| `app-updates.ts`, `app-updates.test.ts` | Announcement 35 and catalog receipt behavior across versions. |
| `midi-context.ts`, `midi-provider.tsx` | Retained-host visibility and the physical sustain snapshot at ownership grant. |
| `use-app-midi-input.ts`, `practice-session-builder.tsx` | Reacquire displaced input when the retained legacy engine becomes visible. |
| `melody-session.tsx`, `melody-session.test.tsx` | Synchronize the pedal on grant and handle the next genuine press in results. |
| `midi-raw-input.test.tsx`, `hosted-exercise-recovery.test.tsx` | Exercise token cleanup, hotplug, grants, delivered notes, consecutive exercises and recovery. |
| `piece-practice-session.tsx`, `piece-practice-session.test.tsx` | Synchronize unload protection with the committed report and verify both return and restart. |
| `improv-workspace.test.tsx`, `piece-practice-midi-recording.test.tsx` | Recognize the injected review and report errors while exercising recording guards and Retry. |
| `retained-midi.mjs`, `piece-practice-writers.mjs` | Run the baseline and release MIDI scenarios in production Chromium. |
| `application-loading.mjs` | Check repeated Weekly returns and native worker transitions through 2.9.40. |
| `docs/ARCHITECTURE.md`, `docs/TESTING.md` | Document the MIDI contract and reproducible release checks. |
| Application audit and prioritized backlog | Preserve baseline evidence, close automated verification and track physical acceptance. |

### E5 — P2: Query the needed history instead of loading entire collections

**2.9.41 release candidate, compared with committed 2.9.40 (`1e8a739`).** The program index already isolated other programs. Recovery fetched, validated and cloned the selected program's complete history twice even when all attempts were closed. The 50 displayed records are only a presentation limit. Coverage and completed, incomplete and skipped counts need the entire selected week across revisions. The date picker can select earlier weeks. Recovery must also detect unfinished checkpoints outside the displayed week.

Weekly Practice now uses one validated snapshot when there is no ownership check to await. After a lock decision or attempted recovery write, it reads the selected program's current primary keys in one readonly transaction. It reuses previously validated skips and closed attempts, which every supported writer treats as immutable. It fetches all open or newly discovered records by key in that transaction, including concurrent checkpoints, and preserves index order. More than 100 needed values uses one bulk read. The snapshot lasts for one recovery operation. The first read still rejects invalid or unsupported program history before attempting a repair. A failed refresh shows unknown coverage and supports Retry. A departed selection cannot display a late result. Attempt IDs, leases, frozen exercises, version checks, prescribed and bonus credit, queue selection and daily scheduling retain their existing contracts.

Piano Rolodex reads the physical-acceptance setting directly when opening a frozen passage. Deletion reads the specified ID and checks its revision before committing. The initial fingerprint check for a native result reads one entry. Its write still rechecks acceptance, music identity and all entries in the same transaction. Save, import, progress and reactivation still validate the full library for aggregate serialized bytes and malformed evidence. Save computes the proposed duplicate key once and compares full musical keys only where range and BPM match. The library screen still refreshes its full listing after a mutation to include concurrent changes. Listing, export, backup, repertoire selection and suggestions still see their full inputs. Program definitions and the separate Piece Practice run store are outside this history change. Improv retains E8.

**Native Chromium comparison.** Production Vite builds of both revisions used the same test-only validator timers. Chromium 159.0.8154.6 on Windows ran at 4× CPU throttling. Each build and size used a fresh profile, one volume pass and three timed warm passes. Small stores held 12 Weekly records (10 selected) and 4 passages. Large stores held 9,600 of 10,000 Weekly records (7,680 selected) and 248 of 256 passages. The fixture includes two programs, two revisions, two weeks, tied timestamps and both completed and interrupted attempts. The orphan workload starts with one expired checkpoint. Entries contain four frozen measures. Byte counts are UTF-8 JSON equivalents of returned values and keys, measured separately from timing. They do not measure disk or wire bytes.

| Large store operation | IDB requests before → after | Values returned | Extra keys returned | Validator calls | Returned bytes before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Weekly recovery, sealed / open history UI | 2 → 1 | 15,360 → 7,680 | 0 | 15,360 → 7,680 | 18,539,522 → 9,269,761 |
| Weekly recovery, one orphan | 4 → 5 | 15,361 → 7,682 | 7,680 | 15,362 → 7,683 | 18,540,687 → 9,395,008 |
| Rolodex acceptance (setting absent) | 2 → 1 | 248 → 0 | 0 | 248 → 0 | 721,138 → 0 |
| Rolodex rename | 3 → 3 | 248 → 248 | 0 | 250 → 250 | 721,138 → 721,138 |
| Rolodex delete | 3 → 3 | 248 → 1 | 0 | 1 → 1 | 721,145 → 2,912 |

Small-store request counts followed the same pattern. Sealed recovery and opening coverage returned 20 → 10 values. Orphan recovery returned 21 → 12 values plus 10 keys, with 22 → 13 validations. Acceptance returned 4 → 0 passage values, rename 4 → 4, and removal 4 → 1. The fixtures approach the record ceilings. Larger frozen scores or records near the byte ceilings may behave differently.

| Operation | Small baseline ms, median [min–max] | Small E5 | Large baseline ms, median [min–max] | Large E5 |
| --- | ---: | ---: | ---: | ---: |
| Weekly recovery, sealed | 6.0 [2.1–9.8] | 4.3 [4.0–6.6] | 2,451 [2,420–2,636] | 1,278 [1,235–1,490] |
| Weekly recovery, one orphan | 8.6 [7.3–10.6] | 6.7 [6.2–6.8] | 2,594 [2,319–3,030] | 1,238 [1,229–1,334] |
| Open Weekly Practice to acknowledged coverage | 43.8 [42.9–44.0] | 47.9 [44.8–63.5] | 2,309 [2,248–2,395] | 1,172 [1,159–1,263] |
| Read Rolodex acceptance | 10.4 [5.9–11.3] | 1.9 [1.8–12.9] | 119 [118–138] | 3.6 [3.2–4.7] |
| Rename passage, store operation | 12.5 [11.8–12.8] | 13.1 [11.3–14.4] | 212 [175–276] | 159 [139–183] |
| Delete passage, store operation | 3.5 [3.2–4.0] | 4.1 [3.1–5.8] | 26.1 [26.0–27.1] | 3.2 [3.2–3.3] |

| Large store operation | Median summed read-request wait, ms | Median synchronous validation, ms | Median main-thread blocking above 50 ms, ms |
| --- | ---: | ---: | ---: |
| Weekly recovery, sealed | 359 → 171 | 1,677 → 902 | 1,989 → 1,057 |
| Weekly recovery, one orphan | 356 → 189 | 1,873 → 836 | 2,122 → 955 |
| Open Weekly Practice to acknowledged coverage | 340 → 175 | 1,612 → 793 | 1,827 → 904 |
| Rolodex acceptance | 8.2 → 0.2 | 92.1 → 0 | 59 → 0 |
| Rolodex rename | 10.7 → 8.6 | 92.7 → 111.9 | 152 → 98 |
| Rolodex delete | 7.2 → 0.4 | 1.7 → 0.8 | 0 → 0 |

Request wait includes dispatch to the browser success listener and may overlap other work. Validation includes cloning by the real validators. The UI measurement includes entry, rendering and browser polling at 30 ms intervals. The other measurements cover store calls through acknowledgment, plus the Weekly progress projection where applicable. Small-store UI, rename and deletion showed no latency gain. The integrity scan still produces about a second of large-store blocking at 4×. The existing indexes contain neither week nor closed status. Adding those indexes would require an IndexedDB upgrade and rollback decisions for installed clients. Weekly remains v1 and Rolodex v2.

**Correctness and retention.** Across builds the large selected week had 1,280 completed and 1,280 incomplete attempts. All aggregate fields and the exact IDs/order of its 50 recent records agreed. Independent connections hashed all Weekly records and every bystander passage before and after the repeated workloads, then checked the same evidence on a fresh service-worker-controlled offline page. The orphan closed exactly once per seeded case. Concurrent native writes admitted one edit from a shared revision, one copy of a duplicate prescription, and exactly one insertion at each database's final slot. A corrupt target, failed read or failed commit retains its error and retry path. After four navigation rounds and forced GC, large-profile JS heap moved from 4.86 to 5.08 MiB on baseline and 4.85 to 5.07 MiB on E5. Both held 488 DOM nodes and 215 listeners at every sample. These short observations do not establish long-session or physical-device memory behavior.

**Owner QA.** Open a populated Weekly program, switch to an older week and back, and compare exercise counts and recent records. Switch programs A → B → A and refresh. The final view should show unknown coverage until its own read settles. Interrupt a Weekly exercise, reopen it and confirm one interrupted attempt with the original progress. Open a saved passage, change its nickname and remove it from a disposable library. Reopen the installed app offline and check both histories. Physical-device acceptance remains deferred. [Benchmark instructions](../TESTING.md#targeted-practice-history-in-production-chromium-e5)

**Implementation verification.** Focused persistence, recovery, history UI, backup, retained MIDI and Piece Practice suites passed **361 tests in 12 files**. Full `pnpm verify` passed **5,138 tests in 334 files**, lint, TypeScript and the ordinary production build (53 precache entries, 8,256.87 KiB). Production Chromium also passed the retained-MIDI, loading lifecycle, feature recovery, storage-failure and competing Piece Practice writer checks, including a browser restart offline.

**Final integrity review.** The Weekly attempt database shipped in 2.9.21 (`2e5cbe6`). Its v1 store source was identical through `1e8a739`, and the candidate retains the identical `save` implementation. New starts, checkpoints, explicit skips and recovery all use that writer. Exact retries acknowledge existing data. A valid replacement that differs from a stored skip or closed attempt conflicts before a put. Weekly imports save definitions or presets. They have no attempt-history writer. A checkpoint marked completed but still open remains mutable during bonus practice and is reread after a lock decision. Tests exercised a held lock, updated active progress, a concurrently closed attempt, and arrivals in both the selected and an unrelated program.

**Final query lifecycle review.** Two regressions reproduced an earlier A acknowledgment reappearing during A → B → A while the new A read was pending. The first displayed a prior success and the second displayed a prior error. The history component now associates each result with the specific query that issued it. Pending selections and explicit Refresh display unknown coverage. Deterministic tests cover older results settling after the latest acknowledgment, consecutive refreshes, unmount and reopening. In-memory query results are scoped to the mounted view and its recovery operation.

**Final duplicate review.** Range endpoints and BPM are validated integers included in the canonical prescription key. The regression compares the save planner against full key equality for copies with distinct source and note identities, metadata changes, revised tempo, equal music in different measures, eligibility and differing music elsewhere in the score. A revision that returns to an existing prescription resolves to the original passage. Full-store parsing and the aggregate byte budget still apply before writes that can grow the library.

**2.9.41 release verification.** Focused suites passed **440 tests in 14 files**. Full `pnpm verify` passed **5,146 tests in 334 files**, lint, TypeScript and the ordinary production build (53 precache entries, 8,257.11 KiB). Vitest emitted no expected fault-injection errors or unmocked confirmation warnings. The final production profile matched committed 2.9.40 for both fixture sizes, including aggregate fields and the exact order of the recent rows. At the larger size, closed recovery read 7,680 records once. Orphan recovery retrieved 7,682 values and 7,680 keys. The independent reader, offline history UI and competing writers at both size ceilings passed. The before-and-after timing comparison above remains the implementation measurement.

The ordinary release build passed installed offline entry to every mode twice, retained MIDI, feature recovery and competing Piece Practice writers. In one native service-worker profile, canceling Reload on 2.9.40 preserved an edited preset. Saving it and activating 2.9.41 restored the preset and displayed only announcement 36. Acknowledgment survived rollback and return. All 35 earlier catalog entries matched their committed objects. Physical-device acceptance remains deferred.

#### E5 changed files

| Files | Responsibility |
| --- | --- |
| `package.json`, `README.md` | Set the authoritative candidate version and describe release status, remaining full reads and owner QA. |
| `app-updates.ts`, `app-updates.test.ts`, `tests/browser/application-loading.mjs` | Append announcement 36, test catalog acknowledgment and exercise the actual worker upgrade, rollback and return. |
| `practice-attempt-indexeddb.ts`, `practice-attempt-ownership.ts` | Read current program membership and changed checkpoints, and avoid duplicate reads when recovery has no work. |
| `practice-program-history.tsx`, `practice-program-history.test.tsx` | Tie visible coverage and failures to the active query and test refresh and selection races. |
| `practice-attempt-indexeddb.test.ts`, `improv-indexeddb-fake.ts` | Test ordered keys, lock conflicts, concurrent arrivals, corruption and read failure. The shared test database implements index key reads. |
| `rolodex-store.ts`, `rolodex-types.ts` | Scope reads to settings, one passage or the full library. Expose the setting read and reduce repeated musical key generation. |
| `rolodex-practice.tsx`, `rolodex-practice.test.tsx` | Capture the setting for a frozen passage, keep a pending read associated with the attempt and report a failed read with a reopening path. |
| `rolodex-store.test.ts` | Verify targeted records, safe deletion and full integrity checks before writing progress. |
| `rolodex-editor.test.tsx`, `rolodex-library.test.tsx`, `practice-program-morning.test.tsx` | Supply the settings-read method on injected Rolodex stores. |
| `tests/browser/build-history-profile.mjs`, `tests/browser/fixtures/history-profile.mjs` | Build an isolated measured app, populate native databases, compute independent hashes and race writers. |
| `tests/browser/history-retrieval.mjs`, `tests/browser/piece-practice-writers.mjs` | Measure real browser operations and run online and offline correctness checks through the existing local runner. |
| `docs/TESTING.md`, application audit, prioritized backlog | Document reproduction commands, measurements, limitations and acceptance status. |

### E6 — P2/P3: Measure audio scheduling and main-thread contention

`musical-event-player.ts:81` schedules onsets with main-thread `setTimeout`; `grand-piano.ts:157,179` clones an HTML audio element per note. Heavy layout can therefore delay scheduling. A decoded-buffer, bounded-lookahead AudioContext scheduler may help after onset jitter is measured. Preserve pitches, durations, volume, cancellation, offline sound, and each feature's ownership. Leave velocity/pedal evidence in other paths unchanged; the shared sampler does not provide those parameters.

**Free Play playback correction, 2.9.47 release candidate.** On committed 2.9.46 (`05b4651`), both the toggle handler and the momentary press handler called the sampler inside React state updaters. Development StrictMode re-executed those updaters. The actual Free Play component produced the following sampler call counts.

| Input | Accepted activations | Baseline ordinary / StrictMode | Candidate ordinary / StrictMode |
| --- | ---: | ---: | ---: |
| Select C4, deselect, reselect | 2 | 2 / 4 | 2 / 2 |
| Toggle MIDI 61, 66, 61, 61 in one batch | 3 | 3 / 6 | 3 / 3 |
| Press 61 twice while held, press 66, release and repress 61, release 66 | 3 | 3 / 6 | 3 / 3 |

The input handlers now track the current held-note sets between renders, publish the next sets for notation and keyboard display, and invoke the sampler directly on activation. Releasing a pointer or toggling a selected pitch off stays silent. A fresh press of the same pitch can sound immediately.

The production Chromium check wraps the HTML media play method and forwards each call. [Baseline and candidate commands](../TESTING.md#free-play-virtual-note-playback-e6)

Both production builds made seven media play calls in the same order. Selecting, deselecting and reselecting C4 yielded 1, 0 and 1. Four rapid toggles yielded C♯4, F♯4 and C♯4. Two pointers sharing E4, releasing it and pressing it again yielded two E4 calls. Navigation away and back added zero calls and restored an empty virtual selection. In the baseline run the recorded calls arrived after event dispatch returned. On the candidate every accepted activation reached media play before dispatch returned, including the repeated attacks in the same batch. The production comparison establishes invocation order and count. An audible production double-trigger remains unverified.

The compatibility review traced every held-note write. Toggle, momentary press and final release copy the previous set and publish the same next set to the ref and React. Mobile Play exit resets both to the same empty set and remounts the keyboard to discard its private pointer ownership maps. Unmount leaves published sets untouched. A component regression also interrupts Mobile Play with global Focus Staff, observes the latched pitch survive and the momentary pitch clear, then reactivates the same momentary pitch once.

Production Chromium checked the highlighted keys and media calls together. Canceling one of two pointers on E4 kept E4 held while a separate G4 released. Mobile Play exit cleared E4 while preserving the latched C4. A fresh E4 played once, even with the old pointer ID. Pressing A4 at 0% highlighted it silently. Restoring the original volume added zero calls until the next A4 activation. Leaving Free Play with both latched and momentary notes and then returning produced an empty keyboard. The first fresh press played once. These checks establish input and playback invocation behavior. Physical MIDI response and audible onset latency remain for consolidated owner QA.

The final 2.9.47 focused run passed 389 tests across 27 files. Full `pnpm verify` passed 5,224 tests across 335 files, lint, type checking and the production build. Vite reported plugin timings and minified chunks over 500 kB. Production Chromium passed audio-control and storage-failure checks, including native site-data blocking. Across 20 Free Play returns to a retained legacy exercise, each fresh simulated MIDI attack advanced the returned exercise once. Held notes and releases earned zero credit. The installed standalone app opened every mode twice with the origin unavailable and relaunched into its remembered destination.

The native worker upgrade from committed 2.9.46 preserved an edited preset through canceled Reload. After saving the preset, the upgrade restored it and offered the exact entry 42 announcement. Acknowledging it, rolling back to 2.9.46 and returning to 2.9.47 preserved the acknowledgment in the same profile. All 41 previous catalog entries matched the committed baseline.

Monophonic detection runs synchronously on the main thread, scheduling the next sample approximately 33 ms after analysis completes (`lib/audio/monophonic/microphone-capture.ts:175`, `pitch-detector.ts:25`). Profile under simultaneous notation work before considering a worker/audio-processing boundary. Preserve freshness, harmonic uncertainty, stream cleanup, and musical acceptance thresholds.

### E7 — P3: Stop idle churn and bound long-session work deliberately

- Tuner's mounted watchdog polls every 50 ms (`use-tuner.ts:29`), while idle `snapshot()` returns a fresh object (`microphone-capture.ts:199`). This sends new React state roughly 20 times a second with the microphone off. Stable empty snapshots/equality checks can remove the churn while retaining stale-reading cleanup.
- Standalone Flashcard, Sequence, and Ear Training journals append by copying growing arrays and scan earlier attempts (`flashcard-practice-result.ts:64`, `sequence-practice-result.ts:40`, `ear-training-practice-result.ts:35`). Benchmark long sessions, then consider incremental indexes/chunked evidence. Define retention explicitly before any cap; never silently drop results.

### E8 — P2/P3: Improv pagination repeatedly loads the complete metadata collection

**Executed operation-count probe, not a latency benchmark.** `use-improv-library.ts:29,32` drains pages of 100 records. Each page in `persistence/improv-indexeddb.ts:116–120,326–332` reads and validates the complete relevant collection; take listing also sorts it. With 1,000 valid collections and 1,000 valid take tombstones, the actual repository APIs made 11 `getAll` calls per listing, reading 11,000 rows to return 1,000. The combined collection/selected-take refresh therefore read 22,000 metadata rows. The fake IndexedDB probe does not reproduce real-browser cloning cost or elapsed time.

The hook checks cancellation only after both page-draining loops (`use-improv-library.ts:33`), so an obsolete refresh can continue reading until that final generation check. Closure or an error can stop it earlier. Data is bounded, which limits growth, but a paginated interface is not currently a paginated storage query.

Recommendation: use actual indexed/cursor pages, or take one verified snapshot per refresh and page that snapshot. Check generation/cancellation between awaited batches. Preserve global integrity, deletion/tombstone semantics, sorting, and storage budgets; do not remove validation just to reduce counts.

Acceptance: unchanged ordering/results at 0/99/100/101/1,000 rows; operation counts proportional to records actually needed; stale refresh stops promptly; malformed records still surface correctly. Prioritize against observed library sizes and E9.

**E8 implemented November 29, 2026. Owner device QA pending.** The 2.9.29 baseline at `36c3285` also reread the selected collection once per take page. Including those 11 parent reads, the original 1,000-tombstone probe used 33 requests and retrieved and validated 22,011 metadata rows. The candidate used two requests and validated 2,000 rows. Both made zero event-chunk requests.

The workspace now reads the collection catalog and selected history in one readonly transaction. Each bounded request includes one extra slot to detect a library over its limit. Collection IDs arrive in primary-key order. The take membership index includes rows with a missing number, so the validator can report corruption. Validated take numbers determine consecutive output positions, including deletion markers. The complete history and original First-Take identity are checked before serving any page. Paging the resulting snapshot incurs zero further database requests.

#### E8 browser measurements

Headless Chrome 158.0.8127.88 on Windows, native IndexedDB, five trials per size per build, with the production PWA already cached and the browser offline. Each fixture contains the indicated number of collections and as many numbered takes in the measured collection. A second collection contains one take for switching. Histories include completed, interrupted, recovered, recording, and deleted records with tied catalog timestamps. Arrows compare committed 2.9.29 with the E8 candidate. Times are medians in milliseconds.

| Collections / selected takes | Initial requests | Initial rows | Selected traversal requests | Selected rows retrieved and validated | Initial UI load | Complete paginated traversal | Database callback JS | UI switch to selected history |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 / 10 | 1 → 1 | 10 → 10 | 3 → 2 | 21 → 20 | 10.4 → 10.4 | 0.7 → 0.5 | 0.2 → 0.2 | 5.6 → 6.3 |
| 100 / 100 | 2 → 1 | 200 → 100 | 6 → 2 | 402 → 200 | 9.7 → 11.4 | 3.4 → 1.6 | 1.0 → 0.4 | 5.5 → 5.5 |
| 500 / 500 | 6 → 1 | 3,000 → 500 | 18 → 2 | 6,006 → 1,000 | 21.2 → 9.5 | 39.3 → 7.3 | 6.5 → 1.4 | 53.5 → 13.0 |
| 1,000 / 1,000 | 11 → 1 | 11,000 → 1,000 | 33 → 2 | 22,011 → 2,000 | 52.2 → 16.4 | 190.5 → 17.8 | 40.1 → 2.7 | 217.0 → 23.2 |

Counts cover metadata requests, returned rows and top-level validator calls. Callback time covers synchronous request-success and transaction-completion work during traversal. Initial UI load measures opening Improv through availability of the collection selector and Create control. The switching measurement ends when the selected history is rendered. At the largest size the median longest gap between samples of a 5 ms timer during switching fell from 31.5 to 7.1 ms. Library size, metadata depth and rendering all affect latency.

In size order, one post-GC retained-heap sample per fixture was 9 → 11, 89 → 125, 450 → 583 and 893 → 896 KiB. These samples include the retained traversal result and browser noise. Peak allocation was not measured. The workspace still renders all options and history rows, and each fresh selection validates the bounded catalog and selected history.

Rapid selection, repeated refresh and unmount abandon superseded reads. A local mutation refreshes the current selection after commit. A concurrent writer in a second offline browser tab left the first snapshot internally consistent, and the next refresh observed the newly committed take. Both adapters could read the same version-1 database. A malformed take number produced an explicit corruption error. Cancellation after the collection read issued no take request, and retry returned the complete repaired history.

Production UI acceptance also switched collections four times in quick succession, surfaced a corrupt history and recovered through Refresh library after fixture repair. Reloading the PWA while offline reopened the persisted 101-take history with Take 1 still marked deleted.

**2.9.30 presentation correction.** Four new workspace regressions reproduced a zero count before verification and enabled actions after read failures. The corrected history heading distinguishes unloaded, loading, empty, populated, failed, and stale results. Counts and original First-Take status require a verified snapshot for the selection. A refreshed deletion or changed take revision also invalidates review actions. The retrieval transaction and schema are unchanged by this correction.

### E9 — P2, highest measured performance priority: Overlap-heavy Improv evidence makes summary work quadratic

**Executed against valid repository-generated takes.** `improv-performance.ts:136` marks every queued attack ambiguous on each overlapping note-on for the same channel/pitch. Repeated attacks whose releases are missing therefore repeatedly scan a growing queue. This is legal raw evidence, not a rejected schema. `components/improv-take-review.tsx:44–45` computes the summary synchronously in `useMemo` when displaying a take, before the separate worker-based insights can help.

Fixtures were generated through the actual recorder, passed `requireLoadedTake`, and remained below the supported 100,000-event limit. The table shows median milliseconds across three summary calls per fixture, excluding generation/validation, on Node 24.18.0 on this Windows desktop:

| Raw events | Paired note-on/off | Same-key note-ons without releases |
| --- | ---: | ---: |
| 1,000 | 1.145 | 3.170 |
| 4,000 | 5.240 | 13.722 |
| 16,000 | 17.061 | 255.999 |
| 64,000 | 134.086 | 7,391.175 |

The 64,000-event overlap runs ranged from 5,736.711 to 7,526.005 ms. These are synthetic abnormal-input resilience results, **not measured normal-playing browser stalls**. A source losing releases or a valid imported journal can nevertheless supply this shape. The combination of measured computation time and synchronous render placement makes this more actionable than a generic bundle-size or complexity concern.

Recommendation: represent ambiguity per key/cohort without revisiting every prior attack, and use efficient queue traversal while preserving conservative overlap/pairing semantics. Avoid expensive derived summary work in a synchronous render path; evaluate worker ownership or staged computation without moving raw evidence into React or silently truncating it.

Acceptance: identical summaries for paired notes, overlapping same-pitch attacks, cross-channel notes, unmatched releases, and missing releases; bounded growth across supported input sizes; responsive loading/cancellation on the supported lower-end device. Use stable operation/scaling checks rather than a fragile universal millisecond assertion.

**November 29 follow-up — implemented, pending owner device QA.** Each active channel/pitch now retains a count and the onset of a still-unambiguous attack. An overlap clears that onset until the count reaches zero. The summary streams timing, extrema and gaps in delivery order. Review builds its staff during the same traversal, yields between saved chunks, and cancels pending work when the selected evidence changes. The staff still pairs individual releases FIFO. The saved journal, replay and musical insights retain their existing contracts.

Median milliseconds for three calls on Node 24.18.0, comparing committed 2.9.28 (`fa246d2`) with the candidate on the same desktop. Fixtures used the capture recorder and passed full loaded-take validation before timing. The paired stream cycles through 36 pitches. The missing-release stream repeatedly attacks one key. Both are synthetic. The 100,000-event fixtures include the recorder's normal event-limit boundary.

| Raw events | Paired before | Paired after | Missing releases before | Missing releases after |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 1.48 | 0.74 | 3.35 | 0.76 |
| 10,000 | 11.04 | 5.04 | 148.96 | 4.84 |
| 32,000 | 39.21 | 13.30 | 1,650.58 | 12.12 |
| 64,000 | 68.99 | 23.93 | 7,084.09 | 22.50 |
| 100,000 | 110.89 | 36.69 | 12,857.15 | 33.37 |

At 64,000 missing releases the summary was 315× faster. Pairing state is bounded by the 2,048 possible channel/pitch combinations. Complete duration, gap and timing-issue arrays still grow with the evidence. At 64,000 missing releases the median increase in used JS heap from just before to just after the call fell from 69.5 to 37.1 MiB. At 100,000 it rose from 34.7 to 57.5 MiB. These immediate deltas depend on GC timing. With collection forced and the result retained, the corresponding before/after deltas were 0.49/0.58 MiB and 0.76/0.87 MiB. Peak memory was not measured.

SHA-256 digests of the complete serialized summaries matched the baseline for all ten size/workload combinations and 32 seeded recordings spanning both schemas, intentional pauses, open or recovered prefixes, interruption, malformed messages and timing regressions. A further 64,000-event paired recording in the current, pause-capable schema matched too and fell from 157.03 to 53.56 ms. The regression suite checks ambiguity after partial draining, channel isolation, pause cutoffs, staff FIFO release order, and review cancellation without wall-clock performance thresholds.

**Production browser acceptance.** Offline Chrome 158 opened the same 64,000-event missing-release take from IndexedDB in each build. In one desktop run per build, time from the Review action to the controls fell from 1,289 to 307 ms, and time to the summary and navigable staff fell from 1,289 to 377 ms. The longest gap observed by a 10 ms timer fell from 1,029 to 260 ms. The candidate responded to input during preparation, kept the original First-Take label, displayed all 64,000 unmatched attacks and finished musical insights offline. Rapidly switching to a one-attack take or leaving the collection during preparation produced no stale result.

With Chrome's 4× CPU slowdown, the candidate exposed controls at 1.53 seconds and finished at 2.54 seconds. Thirty timer ticks and a review interaction ran between those milestones. Loading and validating the journal still precedes mounting the controls. Sending the journal to the existing insights worker took 46 ms on desktop and 227 ms with slowdown. Staged local computation avoids a second worker copy. Final staff indexing and painting also take main-thread time. Physical-device acceptance remains with the owner.

**2.9.29 compatibility check.** Offline Chrome 158 reopened the same 64,000-event take. With replacement preparation held pending, forced garbage collection cleared weak references to the previous loaded take, summary, gap array and staff model. Separate regression tests verified retry after a later chunk fails, live and archived FIFO release order across a pause, and review of an event-only checkpoint followed by a control-only checkpoint and lease recovery. All 43 complete summary digests matched the committed baseline on the final candidate. The 64,000-event missing-release median was 23.66 ms.

### E10 — High-volume Melody input and evidence

**2.9.42 release candidate, measured against committed 2.9.41 (`fd3a748`).** Each eligible attack previously copied all earlier attack references into a new array. At 20,000 attacks that amounts to 199,990,000 earlier references copied before assessment. The duration of a phrase limited elapsed time but allowed an arbitrary number of input events. The original audit's six-note fixture also showed capture dominating assessment.

The recorder now appends frozen entries to a private array in arrival order. Appending costs amortized O(1) per attack and O(N) across the phrase, down from O(N²) for collection. An explicit live snapshot is an independent frozen copy. Finishing seals the existing array once, rejects further attacks and hands the same frozen snapshot to assessment. A new attempt owns a separate recorder. Only the first accepted attack updates the source indicator. The audio clock drives the existing frame updates. MIDI note-on velocity is now carried into raw evidence when the provider supplies it. On-screen attacks have no synthetic velocity. No grading rule consumes velocity.

**Evidence budget.** Each phrase has one or two measures in 4/4, at most 12 written attacks and a 50–80 BPM tempo. The longest admission window is 10.2 seconds including its half-beat tail. The 1/2/3/5-minute continuous session duration bounds the diagnostic period, but neither setting limits input density. At 20,000 retained attacks the current alignment matrix requires at most 260,013 cells. Exhausting that budget even in the longest window takes over 1,960 eligible attacks per second. It preserves the entire largest measured workload and accommodates repeated notes, simultaneous notes and sequenced input. Larger streams have no finite upper bound absent a limit.

Exactly 20,000 attacks can be graded as usual. The next **eligible** attack stops the attempt immediately. Count-in input, input from the other source and events at or beyond the evaluation end do not consume the budget or trigger interruption. The user can inspect any accepted note by position, pitch, relative time, source and available velocity. The prefix earns no score, mastery, diagnostic-trial completion or bonus. Other completed trials retain their evidence. The timed clock stops, and returning to setup or starting a new standalone session releases the prefix. The legacy/Weekly hosts can include it in their temporary reports. Weekly history continues to store compact metrics under the existing 64 KiB record limit. Raw evidence stays out of IndexedDB. Existing interruption policies for ownership loss, disconnects and leaving practice continue to apply.

**Computation.** Identical Vite-minified fixtures ran on Node 24.18.0, one warmup and five timed samples per workload with GC between samples. Hashing runs outside the timer. Durations are milliseconds, except per-attack costs in microseconds. Paired values show baseline → candidate. Capture is timed independently of final snapshot creation, alignment, assessment and report projection.

| Accepted attacks | Capture median (min–max), ms | Mean cost per attack at median, µs | Final snapshot, ms | Alignment alone, ms | Full assessment including alignment, ms | Report, details and highlights, ms |
| ---: | --- | --- | --- | --- | --- | --- |
| 7, ordinary | 0.008 (0.005–0.016) → 0.010 (0.007–0.017) | 1.14 → 1.43 | 0.001 → 0.001 | 0.020 → 0.017 | 0.038 → 0.031 | 0.049 → 0.048 |
| 100 | 0.046 (0.043–0.073) → 0.076 (0.067–0.087) | 0.46 → 0.76 | 0.002 → 0.001 | 0.144 → 0.166 | 0.161 → 0.176 | 0.045 → 0.036 |
| 1,000 | 1.134 (1.071–1.169) → 0.535 (0.513–0.627) | 1.13 → 0.54 | 0.006 → 0.001 | 0.359 → 0.334 | 0.341 → 0.312 | 0.051 → 0.039 |
| 5,000 | 19.418 (17.604–25.173) → 2.296 (2.221–2.597) | 3.88 → 0.46 | 0.004 → 0.002 | 1.156 → 1.045 | 1.175 → 1.108 | 0.070 → 0.051 |
| 10,000 | 69.942 (68.059–87.447) → 4.983 (4.900–5.538) | 6.99 → 0.50 | 0.009 → 0.002 | 2.218 → 2.129 | 2.315 → 2.287 | 0.071 → 0.066 |
| 20,000 | 779.132 (757.390–800.929) → 6.013 (5.858–8.615) | 38.96 → 0.30 | 0.040 → 0.019 | 4.610 → 4.404 | 4.807 → 4.754 | 0.070 → 0.071 |

The alignment-only and full assessment columns time separate calls. Their samples vary independently. Assessment still sorts the incoming evidence and aligns every expected attack against the performed sequence. Report timing covers one completed trial. Hosted publication can additionally copy a result into the host's immutable snapshot. The measured improvement is in capture. At seven notes or 100 attacks the differences are small, and the latter workload was slower on the candidate.

**Production Chromium.** Chromium 159.0.8154.6, Windows, ordinary optimized builds, separate fresh profiles, 4× CPU throttling. Each build ran three series of all five sizes per profile. Timings varied across profiles, so two additional alternating baseline/candidate runs followed the first comparison. The table includes all nine samples per size and revision for the committed and final builds. The driver explicitly starts each phrase and sends paired note-on/off messages through the application's Web MIDI listener with a controlled audio clock. Per burst it sends up to 1,000 attacks before yielding. Each assessment's matched notes plus extras reconciled to the exact input count. Values are medians with ranges shown for capture and results usability.

| Attacks | Total MIDI capture median (min–max), ms | Capture blocking over 50 ms, ms | Post-GC capture heap growth, MiB | End of clock to usable results median (min–max), ms |
| ---: | --- | --- | --- | --- |
| 100 | 5.5 (2.2–10.1) → 5.0 (2.4–7.7) | 0 → 0 | 0.01 → 0.01 | 69.0 (29.8–80.1) → 58.4 (31.5–84.3) |
| 1,000 | 35.1 (21.7–68.5) → 25.3 (20.6–80.0) | 0 → 0 | 0.13 → 0.13 | 49.6 (34.2–96.7) → 49.2 (33.8–88.2) |
| 5,000 | 194.1 (118.7–405.0) → 107.0 (91.6–293.1) | 0 → 0 | 0.60 → 0.62 | 56.9 (35.5–132.4) → 81.7 (43.8–108.0) |
| 10,000 | 475.5 (307.5–997.2) → 260.0 (170.1–508.8) | 54 → 0 | 1.19 → 1.21 | 57.4 (49.5–127.1) → 61.3 (45.5–100.4) |
| 20,000 | 1,634.4 (953.4–2,442.3) → 501.6 (347.9–922.9) | 653 (157–1,463) → 0 (0–49) | 2.38 → 2.44 | 114.0 (58.2–184.3) → 99.8 (57.5–181.3) |

Total MIDI capture sums dispatch time, including transport decoding, held-key handling and recorder calls. The blocking column sums the portion of observed capture tasks above 50 ms under this burst schedule. The results timer ends on the frame after result controls appear. Results include normal frame scheduling and randomly generated standalone score variation. The 5,000-attack median results time rose from 56.9 to 81.7 ms. Overlapping ranges and variable frame scheduling limit conclusions about results latency and ordinary playing. The sealed snapshot and separate assessment measurements show that capture work did not move to finalization.

Live heap still grows with accepted evidence. Velocity and array capacity affect the candidate's footprint. Each series ended by interrupting a further 1,000-note attempt through navigation. Median whole-page JS heap after forced GC across three profiles was 5.225, 5.527 and 5.621 MiB after rounds one through three on baseline and 5.184, 5.397 and 5.503 MiB on the candidate. Third-round ranges were 5.512–5.627 and 5.466–5.587 MiB respectively. These observations include browser and React warmup. They establish neither a memory saving nor a long-session leak bound. The limit is per phrase. Completed session diagnostics and deliberate repair histories retain their existing lifetime.

**Correctness and lifecycle.** Eight fixed workloads cover ordinary playing, mixed pitches and timing, silence, count-in, the final timing boundary and the five stress counts. Six SHA-256 digests per workload match the independent committed baseline for captured attacks, alignment, assessment, result detail text, event highlights and hosted report projection. The comparison uses inputs common to both versions. Separate tests inspect the newly retained MIDI velocity. StrictMode, stale frame/audio continuations, disconnect, ownership loss, feature failure and explicit Retry cover attempt isolation. The browser also inspected the last accepted note, restarted after disconnect/reconnect, opened the legacy report after a flood and independently read the Weekly interruption and zero earned units from native IndexedDB.

**Human QA.** With a physical keyboard, play a one- and two-measure Melody with repeated and incorrect notes, including input during count-in. Compare pitch, highlights and timing in the report. Disconnect during a timed phrase, reconnect and deliberately start the next phrase. Try Reading Flow in a legacy preset and a Weekly queue, checking the earlier completed trial and interrupted attempt after departure. The synthetic flood check is repeatable on a desktop using the [E10 commands](../TESTING.md#melody-input-evidence-e10). Physical-device acceptance remains deferred. A10's source clock/admission policy and U17's achievement wording remain open.

**Implementation verification.** Focused Melody, assessment, MIDI, hosted runtime, Weekly executor, reporting and feature recovery suites passed 403 tests in 36 files. Full `pnpm verify` passed 5,152 tests in 334 files, lint, TypeScript and the production build. The worker precached 53 entries (8,259.41 KiB). Vitest emitted no stderr. Production checks passed for legacy and Weekly MIDI ownership, A8 failure and Retry, E4 notation and installed offline launch. The installed app opened every mode twice with the origin unavailable and relaunched into remembered Melody. The Melody cursor and result-settings interactions reconstructed zero SVG roots in the E4 check.

**2.9.42 release verification.** The recorder supplies the identity of the exercise it actually recorded, including generated successors and a repair of an earlier phrase. On overflow, both standalone presentations focus the input-limit heading. Its accessible description gives the retained count and explains the score outcome. Tab reaches the one-note inspector. It can show the first or last note, restore the last valid position after an invalid edit and return to note one when another capture replaces it, even for the same exercise.

In the release build, Chromium assessed exactly 20,000 eligible attacks in each of three runs. Attack 20,001 interrupted single-phrase, timed diagnostic, repair, legacy and Weekly practice. Earlier diagnostics and completed repairs kept their scores and counts. The legacy End Session action retained the prefix in its report. Weekly kept the exercise open after overflow and closed it on departure. A separate native IndexedDB reader confirmed that an attempt with one earlier completed trial retained its displayed pitch, movement and timing metrics. In the final browser run the serialized row occupied 1,460 bytes, with one completed trial and its original scores (pitch 4%, movement 0%, timing 16%). The 20,000-note prefix stayed in the temporary hosted report. Executor regressions also retained a previously earned timed target after a later bonus interruption. Two successive stopped 20,000-attack arrays were collectible after restarting while Melody stayed mounted. This checks those references. The budget remains per phrase and the whole-session memory ceiling is unproven.

The 48 computation digests matched committed 2.9.41. The performance tables above retain the original comparison and its limitations. Focused release suites passed **479 tests in 41 files**. Full `pnpm verify` passed **5,157 tests in 334 files**, lint, type checking and the production build (53 precache entries, 8,260.01 KiB). Vitest emitted no stderr. The installed PWA reopened all modes offline and relaunched into remembered Melody. The retained-MIDI and A8 recovery regressions passed. All 36 older catalog entries matched committed source. A native worker upgrade from 2.9.41 offered only entry 37. Acknowledgment survived rollback and return with the saved preset intact. Physical-device acceptance is pending.

**Changed files.** Feature source paths below are relative to `src/features`.

| Files | Responsibility |
| --- | --- |
| `melody/melody-performance.ts`, `melody/melody-performance.test.ts` | Append, seal, bound and verify ordered evidence and independent snapshots. |
| `melody/components/melody-session.tsx`, `melody/components/melody-session.test.tsx` | Bind input to the current attempt, interrupt on exhaustion and verify restart, StrictMode, credit and error recovery. |
| `melody/melody-practice-result.ts`, `melody/components/melody-limited-capture.tsx`, `melody/components/melody-timed-session-review.tsx` | Carry and inspect a prefix independently of graded trials. Keep prior trial review available after interruption. |
| `practice-session/components/practice-session-report.tsx`, `practice-session/practice-program-executor.test.ts` | Display partial evidence in the hosted report and verify the Weekly record and credited units. |
| `tests/browser/melody-computation.mjs`, `tests/browser/fixtures/melody-streams.mjs`, `tests/browser/fixtures/melody-2.9.41-reference.json` | Run deterministic workloads, isolate assessment cost and check all six outputs against baseline digests. |
| `tests/browser/piece-practice-writers.mjs`, `tests/browser/melody-evidence.mjs` | Run real application MIDI capture, timing, heap sampling, reconnect and both hosted workflows in Chromium. |
| `package.json`, `README.md` | Set the release version and describe the 2.9.42 candidate. |
| `src/features/app-update/app-updates.ts`, `src/features/app-update/app-updates.test.ts`, `tests/browser/application-loading.mjs` | Append entry 37 and check acknowledgment across upgrades, rollback and return. |
| `docs/TESTING.md`, this application audit, `docs/audits/2026-11-06-prioritized-backlog.md` | Reproduction commands, measured results, limits and owner acceptance status. |

**What's New entry 37 in 2.9.42.** “Melody records dense MIDI passages more efficiently. If too many notes arrive in one phrase, practice stops and you can review the notes it captured.”

## Delivery, testing, and maintainability

### D1 — P2: Make verification reproducible

The package has no `packageManager` field and permits Node >=22.12.0. CI uses pnpm 10/Node 22; this workstation uses pnpm 11.9.0/Node 24.18.0. The first audit verification unexpectedly recreated `node_modules`, a behavior already recorded repeatedly in `docs/TESTING.md`.

Choose a supported package-manager version, align local and CI tooling, and put one current verification procedure near the top of testing documentation. Separate install/refresh from verification. The existing process-local safeguards are `CI=true`, `TZ=UTC`, `pnpm_config_verify_deps_before_run=false`, `pnpm_config_update_notifier=false`, and `npm_config_offline=true`; they assume an intact dependency installation.

### D2 — P2: Promote a small browser regression suite into maintained checks

`pnpm verify` covers lint, TypeScript, Vitest, and production/PWA build. The checked-in workflow runs after pushes to master, then deploys. Extensive local browser scripts exist under ignored `.dev`, but they are not a reproducible CI gate.

Promote a small supported set: cold start; first lazy entry/failure; dialogs and focus; MIDI ownership transition; two-tab storage; import failure; offline/PWA update; narrow layout. Keep physical QA separate and visible. Consider read-only pull-request verification with deployment still restricted to the owner-controlled path. Avoid migrating every historical script at once.

Add meaningful budgets after measuring: initial JS, large-score engraving time, idle render count, import size/time, history query time, and audio onset jitter. `check-types` and `build` both run TypeScript; removing duplicate checking is a minor build-time improvement after correctness work.

### D3 — P2/P3: Test uncovered behavior, not only current implementation contracts

The generator sweep found a gap despite large automated coverage. Persistence tests intentionally codify some permissive/destructive policies. Add the behavioral cases in A1–A6, not implementation-mirroring assertions.

`docs/TESTING.md:156` also records a recurring copy-score focus assertion that passed in isolation/rerun without a fix. `staff-builder-copy-score.test.tsx:71` checks focus immediately while production places it in a passive effect. Determine whether this is scheduling or real focus loss, retain the assertion, and wait for the intended user-visible outcome appropriately. Historical flakiness is not proof of a failure in this audit's final run.

Use fixed clocks/seeds for reproducibility where practical; no new timezone failure was demonstrated. Keep deterministic music invariants and physical-device acceptance separate from test totals.

### D4 — P3: Consolidate current guidance and keep refactors local

**Small documentation corrections completed during this audit.** README and onboarding now list ten top-level modes, include Improv, and describe Melody's three-quarter-beat lead-in. The old architecture Checkpoint 5 narrative remains historical and now explicitly points to the superseding Flow V2 F3A behavior. `melody-preparatory-lead-in.ts:26–31` and the current architecture description agree on three quarter beats in 4/4. No musical behavior changed.

Architecture/testing documents each exceed 260 KB and mix current contracts with many historical checkpoints. A concise current capability/ownership/validation index would reduce search time and contradictory status reading; historical detail can remain linked.

Large feature components and the global stylesheet are maintenance pressure points, but line count alone is not a defect. Split by stable responsibility only when changing that area: setup, current performance, results, persistence orchestration, and presentation. Share proven dialog/control patterns; preserve Flashcards, Sequences, Free Play, and other engines as independent domains.

### D5 — P3 product tradeoff: Offline sample payload

The source contains **12 piano WAV files totaling 5,721,616 bytes**. `pwa-assets.ts` intentionally precaches WAVs alongside application assets, and configuration tests protect this. That buys reliable offline audio at an initial installation and storage cost. Unchanged hashed samples can be reused across updates; changed samples add transfer cost.

Compression, alternate formats, or optional sound packs need audible quality, startup, browser compatibility, and offline tests. Do not remove samples from precaching merely to improve a bundle-size headline. VexFlow's dedicated vendor chunk is already a useful caching boundary.

### D6 — P2 verification risk: Print cleanup can run while a nonblocking print session remains active

`use-browser-print.ts:46` schedules unconditional completion one second after `window.print()` returns if no completion event has arrived. The completion removes feature-owned printable content (`staff-builder-print-flow.tsx:10`; `practice-session-print-report.tsx:67`). The hook also listens for `afterprint` and print-media exit, but the fallback does not inspect whether print media is still active.

An isolated execution of the actual hook with a nonblocking `window.print`, `matchMedia('print').matches = true`, and no completion event produced: before the one-second fallback, completion count 0 and the print title applied; after it, completion count 1 and the original title restored, even though print media remained active. This is a **conditional lifecycle risk**, not an observed blank PDF or a proven failure in a named browser. The existing tests intentionally assert the one-second fallback but do not cover that active-media condition.

Recommendation: verify long-open print preview and cancellation in supported browsers. If the condition occurs, defer teardown while print is known active and retain a bounded recovery path when lifecycle events are unsupported or missing. Preserve title ownership, exactly-once completion, unmount cleanup, and focus return. A timeout alone is not evidence that printing finished.

**December 3 repertoire print correction.** The 2.9.47 baseline produced an all-white opening sheet from Study View and two from Staff Builder with the same 24-measure fixture. Both had already composed measures 1–16 and 17–24 into two groups. Hidden application siblings continued to occupy page space. Printing a body-level score and removing its siblings from print layout yielded exactly two Letter portrait pages. A separate PDF rendering check exposed a lyric split across sheets by the print system's negative vertical offset. Systems with lyrics now retain that upper space.

The shared print hook no longer completes on a timer. Native completion, print-media exit and page lifecycle events still release the document. If the browser omits completion events, keyboard or pointer input back in the app releases it when print media is inactive. Desktop Chrome retained a two-page preview and the suggested title for 10.5 seconds on both routes. Cancellation restored the title and opener focus, and the second print succeeded. Active nonblocking media is also covered independently in the hook regression. [PDF checks, measurements and reproduction commands](../TESTING.md#repertoire-print-quality) record the verified scope. Stand-distance paper reading and other browser engines remain open.

**2.9.48 release candidate.** The production fixture passed all 14 PDF checks and both native preview cancellations. With repertoire Ink saver selected, Piece Practice, legacy Practice Session and Weekly reports retained high contrast. The native worker upgraded from committed 2.9.47, offered only entry 43 and preserved its acknowledgment on rollback and return. Physical acceptance of the owner's score is pending. [Release verification](../TESTING.md#final-2948-release-candidate)

## Strengths and decisions to preserve

- Pure musical generation/validation generally stays separate from React. Theory-aware spelling, classical melodic-minor direction, and unsupported-double-accidental boundaries are valuable contracts.
- Shared MIDI transport has ownership fencing and cleanup. The legacy held-note `Set<number>` deliberately collapses ports/channels; tests assert first-release behavior. Multi-device tracking is an explicit future behavior decision, not an uncovered regression.
- Newer weekly/continuous persistence uses ownership, transactional acknowledgement, interruption handling, and resource budgets. Reuse these lessons without merging feature state machines.
- Improv keeps raw evidence outside React, limits display work, and analyzes insights in a worker. Preserve that architecture while fixing the separate synchronous summary cost in E9; the worker does not cover every derived calculation.
- Permission requests and playback generally require deliberate action. PWA updates do not force an automatic reload during practice.
- The second pass checked the installed PWA plugin's real `onNeedReload` handling, not just its mocked tests. The app's explicit reload boundary is supported by that implementation. Download/native-save paths also fence stale callbacks and handle aborted or uncertain operations deliberately. Do not replace these with optimistic success notices or forced navigation.
- Provisional acoustic/fingering/qualification behavior is labeled conservatively. Keep those limitations; neither unit tests nor synthetic inputs establish physical accuracy or musical mastery.

## Proposed implementation batches

These are approval-sized candidates, not permission to implement them.

| Batch | Scope | Required decisions/risks | Acceptance focus |
| --- | --- | --- | --- |
| Reliability 1 | A1 generator eligibility; A6 preference fallbacks | Correct spelling; unchanged volume behavior | Exhaustive supported candidates; storage-denied rendering |
| Data safety | A2/A3 pitch-first persistence | Retention, ownership, schema compatibility | Failed retry retains data; terminal evidence cannot be resurrected |
| Library safety | A4, UX U14, plus bounded imports/recovery | Multi-tab strategy; draft guarantees; old records | Conflict/async-import probes in a real browser |
| Musical validation | A5 | Written-versus-MIDI repair choice; legacy imports | Enharmonic/octave consistency with actionable errors |
| Interaction repair | UX U1–U6, U15/U16 | Shared modal patterns; touch/keyboard behavior; save wording | Keyboard, screen-reader, phone/zoom regression checks |
| Improv performance | E9, then E8 in a separate change | Evidence pairing, summary ownership, integrity checks | Equivalent output with bounded work; browser responsiveness |
| Other performance | E1–E5 in separate small changes; E3 only when profiling warrants it | Retained-host lifecycle; cache invalidation; persistence | Before/after device measurements and unchanged contracts |
| Melody evidence | E10 implemented, physical QA pending. A10 and UX U17 remain open. | Clock provenance and pitch-only wording | Delayed input and clear achievement states |
| Product flow | UX navigation/onboarding proposals | Target users, first-use defaults, discoverability | Observed user tasks rather than opinion-only redesign |

For a later product-code commit, propose the next patch version in its implementation plan; do not infer release approval from this audit. Version remains 2.9.24 here.

## Validation record

- **Final `pnpm verify`: passed, native exit code 0.** Lint, TypeScript, Vitest, production build, and PWA generation completed.
- **Exact test totals: 325 test files passed; 4,713 tests passed.** No tests were added, removed, or weakened. The 323-file source inventory excludes the root/build test files.
- **Second-pass focused validation: 6 test files / 145 tests passed, native exit code 0.** Covered `use-browser-print`, `download-dialog`, `native-save`, `register-service-worker`, `improv-performance`, and `improv-indexeddb`; log: `.dev/audit-2026-11-06-round2-focused.log`. These are a subset of the full suite, not additional unique tests. Full verification preceded the documentation-only second-pass edits; no product or test code changed afterward.
- Non-failing diagnostics remain: **one ESLint warning** at `src/features/piece-practice/hooks/use-piece-practice-acoustic-input.ts:176` about a cleanup ref, jsdom Canvas/media limitations in tests, and build plugin-timing/large-chunk warnings. They should not be confused with failed checks or with real-browser coverage.
- Final verification log: `.dev/audit-2026-11-06-verify-confirmed.log`. The prior run completed all stages but its PowerShell wrapper returned nonzero after rendering native stderr; verification was repeated with explicit native exit-code capture to resolve the ambiguity.
- The initial verification attempt was interrupted during pnpm's implicit dependency recreation. Offline restore lacked a store package; the approved locked restore then succeeded, reporting 529 reused packages and zero downloads. `HUSKY=0` skipped hook installation. Package and lockfile contents were not changed.
- The deterministic correctness probes, timing/operation-count probes, synthetic print lifecycle, and targeted jsdom import/focus probes are additional audit evidence, not new Vitest cases. Browser, screen-reader, physical MIDI/microphone, audible quality, and device profiling remain unverified in this audit.
- This audit adds three Markdown documents under `docs/audits/` and corrects current/historical descriptions in `README.md`, `docs/ONBOARDING.md`, and `docs/ARCHITECTURE.md`. The prioritized backlog summarizes every changed file. Dependency/build output and audit logs are generated ignored artifacts. No staging, commits, branches, tags, pushes, or deployment were performed; application version remains **2.9.24**.
- Handoff requires `git diff --check`, `git status --short`, then the repository's non-interactive CxR exporter. The actual exporter outcome and generated artifact path are reported with delivery.

