# Prelude audit: prioritized implementation backlog

Review date: **6 November 2026**. Application: **2.9.24**.

Start here for the proposed work order. The [application audit](2026-11-06-application-audit.md) contains technical evidence and the [UX/UI audit](2026-11-06-ux-ui-audit.md) contains interaction findings and design proposals. Finding IDs below refer to those reports.

**At the 6 November review, the assessment was complete.** The user authorized audit and documentation only at that time. No source, test, package, or Git-history changes were made. The small current-documentation corrections listed below are complete. This queue is a set of workstreams to split into focused implementation plans, not a single approved refactor.

## Next reliability ticket — restore retained legacy MIDI ownership after Free Play

**Verified for the 2.9.40 release candidate. Physical MIDI acceptance is deferred to consolidated owner QA.** On committed 2.9.39 a legacy Flashcard could remain visible and mounted after a round trip through Free Play with no MIDI consumer to accept the next note.

**Exact reproduction.** Use the real provider and the connected test transport in `src/hosted-exercise-recovery.test.tsx`, in the case named “releases a hidden legacy exercise without moving foreground focus or completing the partial run.” Its schema-2 library contains the “Daily notes” preset, one named-note exercise and a two-correct-answer goal. Enter Practice Sessions, edit the preset name to “Local daily notes,” then run this sequence in the same mounted app, before the first answer:

```tsx
click("Start Practice");
click("Free Play");
click("Practice Sessions");
playTarget();
```

**Evidence.** On committed **2.9.38 (`9776d41`)** and the reviewed E4 implementation, the real provider's ownership notifications left `grants.size` at **0**, expected **1**, at the first assertion in `playTarget()`. The assertion fired before transport delivery. The same sequence through Chromatic Tuner retained the SVG, delivered the note once to the sole owner and advanced the count to one. This reproduction used the integration harness and virtual transport. Physical-device confirmation belongs to owner QA.

**Verification.** The exact reproduction also failed in production Chromium on committed **2.9.39 (`24b5283`)**. On the corrected build the first returned attack earned one credit. Twenty consecutive round trips preserved the exercise, target and staff, and twenty returned attacks earned exactly twenty credits. Weekly Practice retained its queue with one interrupted attempt across twenty returns. [Ownership trace, regression coverage and physical QA](2026-11-06-application-audit.md#retained-legacy-midi-ownership-after-free-play)

The release check also covered consecutive legacy exercises. A hidden successor left the foreground grant alone, then graded once on return. Weekly Practice kept its separate interruption policy. The Piece Practice unload-listener timing correction and the targeted warning fixes are recorded in the same audit.

## What the second pass changed

| Finding | New evidence | Effect on the queue |
| --- | --- | --- |
| Improv summary, E9 | Valid 64,000-event missing-release fixture: median 7,391 ms summary versus 134 ms paired-input summary, executed in Node; summary runs synchronously in the review component | Highest measured performance priority; retain abnormal-input caveat |
| Improv listing, E8 | Actual list APIs read 11,000 metadata rows to return 1,000, separately for collections and selected takes | Fix read amplification when touching library performance; latency remains unmeasured |
| Score timing, E3 | Actual 512-measure resolver: median 0.443 ms per call on this desktop | Lower urgency to P3 pending device/end-to-end profiling |
| Legacy import, U14 | The November 6 probe lost newer text when an older read resolved and cleared the draft on oversized input | U14 was corrected before the A4 baseline. Keep its read-generation and draft-preservation tests |
| Rolodex focus, U16 | Reproduced on committed 2.9.43. Implemented and keyboard-tested for the 2.9.44 release candidate | Consolidated device and screen-reader QA |
| Melody evidence, A10/E10 | E10 now bounds incoming evidence per phrase, preserves the prefix and interrupts on overflow. A10's delayed source-time case remains open. | Owner QA for E10. Decide timestamp provenance separately. |
| Melody wording, U17 | Pitch 100% / Timing 0% can intentionally earn “mastered” | Implemented for the 2.9.46 release candidate. Original and repaired pitch achievement are explicit in review and hosted diagnostics |
| Save/print lifecycle, U15/D6 | Save continues after closing by design; print's one-second fallback completes despite active print media in an isolated nonblocking mock | U15 implemented for the 2.9.44 release candidate. D6 corrected and verified on desktop Chrome in the repertoire print candidate. Other engines remain open |

The second pass also rejected apparent defects in PWA reload handling, native download cancellation, continuous assessment boundaries, and Improv replay/pause behavior after tracing the relevant safeguards. Preserving working contracts is part of the improvement plan.

## First ten workstreams

Priorities are local product priorities, not security scores. **P1** protects work, prevents reachable crashes, or resolves misleading musical evidence. **P2** addresses significant usability/reliability/scaling. Sizes are relative: **S** localized, **M** several related files, **L** persistence or cross-feature contracts. They are not delivery-time estimates. The table preserves the original priority order. Implementation updates are recorded alongside their workstreams.

| Order | Workstream | Priority / size | Evidence | Dependency or decision |
| --- | --- | --- | --- | --- |
| 1 | Protect pitch-first history from failed saves and competing writers | P1; M then L | A2 delivered in 2.9.26. A3 corrected and browser-verified, owner QA pending | Retention, conflict, ownership, terminal-state policy |
| 2 | Make every selectable arpeggio configuration safe | P1; S/M | A1: implemented, owner QA pending | Preserve theory spelling and unsupported-double-accidental boundary |
| 3 | Preserve library changes and import drafts | P1; S for U14, L for A4 | A4 transactional correction verified in 2.9.34, awaiting owner QA and integration. U14 delivered earlier | Production two-tab and offline draft regression |
| 4 | Resolve written-versus-sounding pitch inconsistency | P1 decision; M | A5 verified for the 2.9.43 release candidate against 2.9.42. The original score stays recoverable and graded preparation checks every pitch. | Owner approved explicit correction. Physical acceptance pending. |
| 5 | Make storage denial and feature errors recoverable | P1/P2; M | A6 implemented in 2.9.36. A8 verified in the 2.9.37 candidate, pending owner QA | Separate preference fallback from feature-boundary design |
| 6 | Remove expensive Improv summary and redundant library reads | P2, separate patches | E9 committed in 2.9.29. E8 implemented and browser-verified, owner QA pending | Preserve raw evidence, pairing, integrity checks, and library limits |
| 7 | Repair modal focus and focus after list mutations | P2; M, separate feature patches | U1/U2 corrected in the 2.9.35 release candidate, pending owner acceptance. U16 implemented for the 2.9.44 release candidate, pending owner acceptance | Nested Escape, initial heading focus, focus return, background inertness |
| 8 | Make visible controls truthful and usable across input methods | P2; S/M then M/L | U15 implemented for the 2.9.44 release candidate. U3/U4 verified for the 2.9.45 release candidate, pending owner QA. U5 implemented for review against committed 2.9.49. U6, U7 and U9 remain open | Keyboard/multitouch semantics, color measurement, save lifecycle wording |
| 9 | Clarify and protect Melody performance evidence | P2, separate behavior decisions | E10 verified in the 2.9.42 release candidate. U17 implemented for the 2.9.46 release candidate. A10 remains open. | Remaining decisions cover source-time mapping and uncertainty. |
| 10 | Make existing music and first practice easier to discover | P2 enhancement; S then M | U12/U13: current paths; benefit is a hypothesis | U12 direct entries implemented, pending owner acceptance. U13 starter program remains open. |

**U11 follow-up:** The 2.9.32 release candidate includes standalone setup, safe destination restoration, storage feedback and reset protection for open exercises. Hosted MIDI choices stay local to the lesson. The UX audit records validation and remaining owner device acceptance. URL routing and browser history remain separate.

### 1. Protect pitch-first history

**A2 delivered in 2.9.26. A3 corrections are in the 2.9.33 candidate, awaiting owner QA and integration.** Pitch-first saves now check the exact predecessor and terminal state in the same IndexedDB transaction as the write and retention. A competing writer keeps its unsaved work in memory and can copy or print a local report. Fresh starts preserve unrelated active runs. Restart, recovery-card discard and intentional departure use the same evidence protections.

The A3 follow-up records the before-and-after Chromium reproduction. Run the two-tab browser regression against a production build and confirm the report and offline recovery workflow during Human QA. The separately verified 2.9.34 library correction is recorded under A4. [Application audit](2026-11-06-application-audit.md#a3--p1-competing-pitch-first-run-writers-can-resurrect-completed-runs)

### 2. Make selectable generators safe

**Implemented, awaiting owner QA and integration.** Commit `74e25e7` added the original B-augmented exclusion. The current candidate replaces exception-driven spelling checks across random intervals, scales and arpeggios and gives an empty root pool an actionable practice state. The 24,400-selection sweep reproduced 72 exceptions on the audited source and zero on both the committed 2.9.27 baseline and this candidate. See the [A1 follow-up](2026-11-06-application-audit.md#a1--p1-b-augmented-arpeggios-can-crash-generation).

Source cluster: `src/lib/music/generators/sequences.ts`, its tests, and existing eligibility/spelling helpers in `src/lib/music/note-utils.ts` where needed.

Acceptance: every supported root/quality/direction/clef combination produces valid theory-spelled material or is excluded before selection with an explicit reason. Include B augmented in treble and bass, all three directions. Do not repair the exception by relabeling pitches enharmonically in a way that changes the requested theory, or by adding double accidentals outside scope.

### 3. Preserve libraries and source drafts

**A4 corrected and verified in the 2.9.34 candidate.** The Web Lock candidate lost an acknowledged addition. IndexedDB transactions now own the affected libraries and drafts. Five production profiles preserved all 400 acknowledged preset additions, independent score edits and competing drafts through offline restart. Migration and failure gates passed. Owner QA and integration remain pending. E2 editor performance remains separate. [Application audit and changed files](2026-11-06-application-audit.md#a4--p1-whole-library-snapshots-can-overwrite-unrelated-changes)

### 4. Reconcile notation and grading

Source cluster: Staff Builder's `persistence/staff-builder-schema.ts`, `staff-builder-validation.ts`, validation presentation, and Piece Practice's `piece-practice-projection.ts` as needed.

**2.9.43 release candidate, pending consolidated owner device acceptance.** Release checks cover competing and restored repair drafts, tied pitches, frozen-history replay, optional Weekly repertoire and extreme-octave recovery in Study View and print. Structural import and export preserve both pitch fields. Staff Builder identifies each mismatch and offers explicit per-note correction. New graded preparation rejects an inconsistent full score or frozen passage. Existing reports retain their original evidence. Full verification passed 5,177 tests in 335 files. The Chromium checks cover installed offline use, the 2.9.42 worker upgrade, entry 38 acknowledgment, rollback and return. See the [A5 baseline, verification and recovery workflow](2026-11-06-application-audit.md#a5--p1-correctness-decision-imported-notation-can-disagree-with-graded-pitch).

Acceptance: the C4-MIDI/E4-written example cannot appear fully validated while silently grading the other pitch; correct B♯3/C4 and C♭4/B3 relationships remain accepted; octaves and accidentals are checked together; unsupported double accidentals stay outside scope.

### 5. Keep failures recoverable

**A6 is ready for owner QA in 2.9.36.** The release check completed a one-target local preset under storage denial and compared the downloaded file with the unsaved editor contents. It also verified independent volume retries in the same mounted screen. The application audit records storage integrity, offline use, compatibility checks and the 2.9.35 reproduction.

**A8 is ready for owner QA in 2.9.37.** Production Chromium covered a rejected import, an unavailable versioned asset, a render defect and offline cached entry. A failed Improv review stops playback. Mounted legacy and weekly exercise failures release MIDI and preserve their setup. Recovery preserves independent owners and routes departure through surviving guards. The application audit and testing guide record the reproduction and state-loss limits. E1 now uses these boundaries for deferred feature entry.

Source clusters: `src/lib/audio/instrument-volume.ts`, `feedback.ts`, their consumers, and separately `src/App.tsx`/`main.tsx` plus feature recovery presentation.

Acceptance: denied reads/writes do not remove usable volume controls; temporary in-memory volume changes still notify listeners; rejected lazy chunks and descendant rendering failures leave a useful shell and preserve unrelated retained owners. Async/event-handler failures need explicit handling in addition to render boundaries. Retrying must not automatically reload away drafts or temporary recordings. Add containment before expanding E1's lazy-loading boundary.

### 6. Bound Improv derived work

**E9 implemented, pending owner device QA.** The 64,000-event missing-release summary fell from 7,084 to 22.5 ms on the same desktop. Large reviews prepare the summary and staff in cancellable chunks. The [E9 follow-up](2026-11-06-application-audit.md#e9--p2-highest-measured-performance-priority-overlap-heavy-improv-evidence-makes-summary-work-quadratic) records the measurements and equivalence checks.

**E8 implemented, pending owner device QA.** A refresh with 1,000 collections and 1,000 selected takes now issues two metadata requests and examines 2,000 rows. The 2.9.29 baseline issued 33 requests and examined 22,011 rows. Offline browser acceptance covered version-1 compatibility, overlapping cross-tab writes, corruption, cancellation and retry. Median collection switching at that size fell from 217.0 to 23.2 ms. [E8 measurements and scope](2026-11-06-application-audit.md#e8-browser-measurements)

Source clusters: `src/features/improv/improv-performance.ts`, `components/improv-take-review.tsx`, and separately `hooks/use-improv-library.ts`/`persistence/improv-indexeddb.ts`.

Acceptance: summary outputs remain equivalent for overlaps, missing releases, velocity-zero releases, pauses, cross-channel notes, and unmatched events. Scaling checks cover large valid evidence without arbitrary truncation or optimistic certainty. Opening a take remains responsive on a supported modest device. For pagination, preserve corruption/identity checks and ordering while eliminating whole-collection rereads per page; superseded refreshes stop between awaits. Changes to a worker message contract need explicit type/lifecycle review.

### 7. Repair focus behavior

U1 and U2 now have a shared native dialog and a production Chromium regression for the initial backwards Tab, nested Study View Escape, background inertness, focus return and small-screen scrolling. Owner screen-reader and physical-device acceptance is pending. U16 now restores focus after an acknowledged Rolodex mutation and refreshed listing. A failed write preserves the focused row. Changing focus or filters while waiting takes precedence. An acknowledged removal survives repeated listing failures. Actions requiring a current passage are unavailable until Retry Load succeeds.

Source clusters: Staff Builder's `staff-builder-print-options.tsx`, `staff-builder-print-flow.tsx`, `staff-builder-study-view.tsx`; `practice-session-print-report.tsx`; Piece Practice's `piece-practice-results.tsx` and `rolodex/rolodex-library.tsx`.

Acceptance: initial Tab and Shift+Tab remain inside a modal, including when a heading receives initial focus; Escape closes only the innermost layer; background controls cannot receive interaction; close returns meaningful focus. Pausing/archiving a focused filtered row moves focus predictably and announces how to find it. Test first, middle, last, and only-row cases, delayed saves, and failure. A shared dialog presentation pattern is appropriate; shared practice state is not required.

### 8. Make controls truthful and accessible

Source clusters: Free Play and Sequence session components/shared audio controls; `src/components/notation/piano-keyboard.tsx`; `src/hooks/use-mobile-play.ts`; affected styles/tokens; `practice-program-import-dialog.tsx` and owning status presentation.

U15 is implemented for the 2.9.44 release candidate. Weekly Program now distinguishes Cancel from Close during a durable save, reports the outcome after closure and retains a failed submission for review during the mounted library visit. A revision acknowledgment updates the known current revision and preserves deliberate selection and focus even if the follow-up library read fails. The revision-ordering follow-up reconciles the highest acknowledged revision for each program across independent listing and history reads. Both arrival orders passed the Weekly Program regressions. Full verification of the correction passed 5,198 tests in 335 files, and the production Chromium library-keyboard check passed at 1280 and 320 px. Initial U15/U16 release checks passed 272 focused tests in 17 files and 5,196 tests in 335 files in full verification. Production Chromium passed library keyboard, modal focus, installed offline and 2.9.43 upgrade/rollback/return checks. Physical-device and screen-reader acceptance remains pending.

U3/U4 are in the 2.9.45 release candidate. Free Play and Sequences expose their applicable volume controls, each slider has a stable per-instance label target, and the Weekly selector retains successive acknowledged revisions even when an older history read finishes after both saves. Revision numbers are scoped to their program. The final candidate passed 317 focused tests in 18 files and 5,207 tests in 335 files in full verification. Production Chromium verified audio and library controls, retained MIDI, storage failure handling, installed offline launches and the entry 40 acknowledgment across upgrade, rollback and return. Physical-device and screen-reader acceptance is pending.

**U5 implementation review.** The [measurements and owner checks](2026-11-06-ux-ui-audit.md#u5-production-results) distinguish white-on-sky labels, inherited text, translucent boundaries, focus rings and musical indicators. Production Chromium reproduced the 2.71 to 1 primary-action finding. Selected modes now measure 5.86 to 1 and the shared action pair measures 5.93 to 1, with 5.00 on hover. The correction also keeps Free Play actions clear of the staff and fits Daily Fundamentals notation on narrow screens. See the [maintained checks](../TESTING.md#u5-contrast-and-readability). Physical-device and screen-reader acceptance remains in consolidated owner QA. Track possible overlap from the deferred update notice on narrow screens separately. Virtual piano navigation, touch targets and browser fullscreen synchronization remain open. The proposed 2.9.50 and What’s New entry 45 await implementation review.

Acceptance: every enabled control changes the promised behavior; accessible labels target the intended control; white-text/action colors meet the chosen measured contrast requirement; the piano has a deliberate keyboard entry/navigation model and usable touch range; fullscreen denial/exit retains working inline controls and correct focus. Test physical multi-touch and screen readers separately from unit tests. Do not require fullscreen for the core exercise.

### 9. Protect Melody evidence and explain its scope

Source clusters: `src/features/melody/components/melody-session.tsx`, `melody-performance.ts`, `melody-alignment.ts`, and separately `components/melody-timed-session-review.tsx`. Review existing low-level clock helpers without merging Melody with continuous Piece Practice.

E10 preserves the first 20,000 eligible attacks per phrase. The next eligible attack ends capture, exposes the prefix for review and awards no score for that phrase. Completed trials still contribute their original results. Automated and production results are recorded in the [E10 audit](2026-11-06-application-audit.md#e10--high-volume-melody-input-and-evidence). Consolidated physical-device acceptance is pending.

At 20,000 attacks, median recorder time fell from 779.1 to 6.0 ms. Median production Chromium MIDI capture at 4× CPU fell from 1,634.4 to 501.6 ms across nine samples per revision. Release verification covered all five overflow paths, accessible focus and inspector replacement, retained repairs, compact Weekly metrics with earlier credit, reconnect, installed offline entry and A8 recovery. The worker upgrade, entry 37 acknowledgment, rollback and return passed. Full verification passed 5,157 tests in 334 files. The per-phrase budget sets no proven whole-session memory ceiling.

U17 scopes Melody trial status, counters and review actions to pitch. Original and repaired results retain separate evidence. The seed-3 assessment and eight evidence-comparison workloads matched the baseline, and production Chromium verified the repair presentation at desktop and narrow widths. Initial U17 verification passed 361 focused tests in 33 files and 5,212 tests in 335 files overall. Final 2.9.46 verification passed 413 focused tests in 34 files and 5,219 tests in 335 files overall. The release checks confirmed retained mastery after a later miss, readable review actions at 320 px, E10 interruption handling, installed offline launches and the entry 41 acknowledgment across worker upgrade, rollback and return. Physical-device acceptance is pending. A10 still needs a source-time policy for delayed events.

Acceptance: delayed preparation events cannot confidently masquerade as performance evidence; mismatched/missing clock provenance has a defined uncertain path; high-rate input interrupts visibly at a documented budget with the accepted prefix retained. Pitch-perfect/Timing-0% examples clearly describe pitch achievement rather than broad mastery. Preserve original versus repair evidence and current grading unless its change is explicitly approved.

### 10. Expose existing capabilities through users' tasks

Source clusters: `src/App.tsx`; Staff Builder's `components/staff-builder-session.tsx` and `staff-builder-library.tsx`; Practice Session's `components/practice-program-library.tsx`.

U12 is implemented for the 2.9.31 release candidate. The main navigation opens Piece Library and Piano Rolodex using their existing owners. Owner device acceptance is pending. U13 remains open. Plan a previewable starter lesson that works without external JSON or an AI account and explains required input. Keep the broader five-destination navigation proposal as a research hypothesis rather than a prerequisite.

Acceptance: new users can start an appropriate exercise, find and practice a saved piece, and return to a difficult passage without learning the internal ownership names. Observe these tasks with piano/MIDI, virtual-input, and acoustic users. Navigation must preserve or explicitly resolve active sessions, drafts, and temporary recordings.

## Next queue and measurement plan

| Area | What to do next | Completion evidence |
| --- | --- | --- |
| Import/recovery, A7/A9 | Set bounded import policy; offer raw rescue/selected salvage and owner-controlled history/archive tools | Over-limit input rejected without data loss; malformed library remains exportable; near-capacity workflow is usable |
| Initial loading, E1 | Verified in the 2.9.38 release candidate against committed 2.9.37. Consolidated owner device QA and release approval are pending | Free Play loads 26.5% fewer gzip JS bytes and opens zero library databases. First uncached score entry takes 238–251 ms longer on the measured link. The final build passed loader lifecycle, retained ownership, installed offline entry, and worker upgrade, rollback and return. [Measurements and tradeoffs](2026-11-06-application-audit.md#e1--p2-reduce-the-initial-feature-graph-without-losing-retained-sessions) |
| Notation engraving, E4 | Verified for the 2.9.39 release candidate against committed 2.9.38. Consolidated physical-device acceptance is pending | Median reconstructions fell from 449 to zero during 96 wrong-note attacks and from 64 to zero during 16 annotation selections. Same-ID edits, lyric changes and responsive layout refresh geometry. Score and notation-report printing wait for settled font geometry. [Production comparisons and coverage](2026-11-06-application-audit.md#e4--p2-keep-unchanged-notation-from-redrawing-on-ui-only-updates) |
| Editor work, E2–E3 | Measure score serialization and playback timing before changing either path | Real score-size ladder, UI traces and revision invalidation |
| Weekly and Rolodex histories, E5 | Verified for the 2.9.41 release candidate against committed 2.9.40. Physical-device acceptance is deferred to consolidated owner QA. | Large-program coverage opened in 1,172 ms versus 2,309 ms at 4× CPU. Deletion retrieved one passage from 248. The release checks covered A → B → A, immutable history and live checkpoints, duplicate equivalence, offline reopen, both final-slot races and the entry 36 worker upgrade, acknowledgment, rollback and return. The first Weekly integrity scan, aggregate write checks and complete Rolodex UI refresh remain. [Measurements, release verification and limits](2026-11-06-application-audit.md#e5--p2-query-the-needed-history-instead-of-loading-entire-collections) |
| Audio, E6 | Verified for the 2.9.47 release candidate. Each accepted Free Play activation invokes the sampler once in ordinary rendering and StrictMode. The production comparison recorded seven calls on each build. Final checks covered shared pointers, resets, mute, retained MIDI, installed offline operation and the entry 42 worker round trip. [Reproduction and release evidence](2026-11-06-application-audit.md#e6--p2p3-measure-audio-scheduling-and-main-thread-contention) | Physical listening and MIDI acceptance pending. Broader onset latency and jitter profiling is deferred until device evidence justifies it. |
| Idle/long sessions, E7 | Profile idle tuner work. | E10's per-phrase evidence budget and input-flood recovery are covered above. |
| Print, D6 | 2.9.48 RC passed two 10.5-second previews, the three report paths and the 14-PDF fixture matrix. Owner paper acceptance and other browser engines remain open | [PDF results and reproduction](../TESTING.md#repertoire-print-quality) cover document lifetime, title and focus restoration |
| Delivery, D1–D3 | Align pnpm/Node and maintain a small browser regression gate | Reproducible install/verify; exact test totals; tracked browser scenarios independent of ignored historical scripts |
| Offline audio, D5 | Treat sample size as a product tradeoff | Quality, installation/storage cost, format support, and offline behavior measured before changing precache |
| Notation accessibility, U10 | Test meaningful alternatives against each musical task | Real accessibility-tree and assistive-technology checks; descriptions do not accidentally give away the exercise answer |

Avoid optimization claims based only on line count, big-O notation, bundle warnings, or desktop microbenchmarks. Record device/browser, fixture shape, warmup/cache state, median and tail behavior, and whether measurements include rendering/storage/audio. Count operations when a timer would be unstable. The E3 reprioritization demonstrates why measurement matters.

## Decisions to preserve

- Keep Flashcards, Sequences, Free Play, Melody, continuous practice, and Improv ownership distinct. Reuse proven low-level helpers and interaction patterns without merging independent engines.
- Preserve theory-aware spelling, classical melodic-minor direction, and the current unsupported-double-accidental boundary.
- Preserve original performance evidence, terminal acknowledgements, uncertainty, and explicit input/audio permission.
- Do not automatically reload during practice or equate a browser download request with a verified file save.
- Do not silently change intentional mastery, timing, timer-duration, or importer contracts while fixing wording or performance.
- Review the source files, public/shared type changes, test cases, UX effects, and architectural/music risks in each later implementation plan. A later product-code commit requires an explicitly proposed version bump; this audit leaves **2.9.24** unchanged and makes no commits.

## Documentation completed and validation

| File | Change |
| --- | --- |
| `docs/audits/2026-11-06-application-audit.md` | Correctness, data integrity, efficiency, architecture, delivery, measured probes, priorities, limitations, and acceptance |
| `docs/audits/2026-11-06-ux-ui-audit.md` | Interaction/accessibility findings, navigation and first-use proposals, mode-by-mode suggestions, research and acceptance matrix |
| `docs/audits/2026-11-06-prioritized-backlog.md` | This cross-report queue, dependencies, file clusters, decision gates, and completion criteria |
| `README.md` | Corrected destination count, added Improv to the capability diagram, corrected Melody lead-in |
| `docs/ONBOARDING.md` | Corrected destination list/count and Melody lead-in |
| `docs/ARCHITECTURE.md` | Marked the historical two-beat Checkpoint 5 account as superseded by the current three-beat F3A behavior |

Full audit-session verification passed: **325 test files / 4,713 tests**, native exit 0, with lint/type/build/PWA stages complete. The second pass additionally ran **6 test files / 145 tests**, native exit 0, covering browser-print hook, download dialog, native save, PWA registration, Improv performance, and Improv IndexedDB. The focused tests are a subset of the full suite, not 145 additional unique tests. One existing ESLint warning remains. Synthetic probes are separate from those test counts.

Fresh browser access was unavailable; automatic approval review rejected opening Brave without a reason. No bypass was attempted. Browser, physical MIDI/audio, touch, assistive-technology, and actual storage-failure acceptance remain outstanding for future implementation. Historical screenshots and source review do not certify current rendered behavior.

No product fixes, staging, commits, branch changes, release, or deployment occurred. The final handoff refreshes the repository-local CxR artifact and reports its actual result separately.
