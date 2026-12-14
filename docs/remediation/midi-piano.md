# R-120 · One preferred MIDI piano

**December 13, 2026 · 2.9.52 candidate · In review**
The owner identified **CH345 midi 1** as the intended port on the Chromebook. Only one physical piano was connected. Its complete list of browser ports and event timestamps was not captured. Physical acceptance remains open. R-001 and the remaining remediation queue stay paused.

## Finding and correction

In the preserved 2.9.51 build, Free Play accepted C4 from the second logical input. After starting, Daily stayed at 0 of 15 and Technique at 0 of 29. Daily chose the first input with an ID. Technique defaulted to the first and lost manual selection on remount. Reordering the ports restored both activities. Single-port simulations and a test that deliberately changed Technique’s local selector missed the cross-mode failure. These are confirmed software defects and a plausible explanation of the physical report.

The provider now resolves the local Continuous version 1 preference for the whole application. This preserves prior choices without rewriting practice data. With no prior choice, one unique eligible input can be remembered automatically. Multiple eligible inputs require confirmation. Play a key in **MIDI piano** to identify the source by label and ID. A missing, renamed or ambiguous saved port stays unresolved until it returns exactly or the player explicitly chooses a replacement. No clearing of site data is needed. Storage limitations are shown in the dialog.

Daily, Technique, Continuous, Rolodex, hosted repertoire and Improv use that selection. An assessed take holds its source. A different port cannot silently inherit it. A competing window’s preference change waits until release. The raw evidence and the normalized multi-input paths remain separate. Free Play still accepts notes from other ports. The owner’s physical timing acceptance and input-specific calibration remain separate from selecting a device. [Architecture and mode mapping](../ARCHITECTURE.md#application-piano-selection-2952) · [owner decision](../DECISIONS.md).

## Independent timestamp finding

A correctly selected input with a fixed source time of 0 or 1 ms after a later start can still move Free Play while Daily accuracy and Technique reject the note. Their preparation boundaries exclude earlier source events even when receipt is recent. The candidate browser regression pairs these samples with ordinary browser-created timestamps from the same port. The latter earn credit. The earlier audit also saw pitch acceptance with coarse and delayed post-start timestamps. Timed readings have separate clock mapping and uncertainty rules.

There is no source-time trace from this Chromebook establishing that the owner encounters this second condition. The piano dialog shows the last note’s source and receipt milliseconds and flags extremely early values. It does not change the event. Preserve the cutoffs until physical evidence distinguishes a broken source clock from genuine queued preparation events. Substituting receipt time could admit notes played before Start. See the local audit package `.dev/midi-audit-2026-12-13/Audit.md` and its P, O and S controls.

## Daily ownership correction

**Confirmed on the reviewed 2.9.52 build.** The previous Daily lock depended on a currently connected input. When B disappeared, React removed the lock and the provider applied the other window’s waiting preference for A. With both Chrome windows visible, a D4 attack on A advanced the unfinished exercise from 1 to 2 of 15. All three new focused tests failed on that implementation. The original R-120 results below predate this additional scenario.

**Corrected in 2.9.52 without changing entry 47.** The mounted exercise binds its first resolved ID and name, including when the player connects after Begin. The live reader unmounts on loss while the exercise retains its lock. A changed name or a different ID cannot inherit it. The same piano can reconnect without reselection. **Pause and change piano** leaves the exercise and opens the shared control. Resume returns to the same attempt and earned targets. Completion and departure release the lock. The binding is scoped to the presented exercise and adds no journal fields. Reading interruption, count-in, attack cutoffs and grading are unchanged.

| Check | Evidence |
|---|---|
| Reviewed candidate | All 60 files matched the prior manifest. The new `--daily-ownership` scenario failed with 2 of 15 on the wrong device. See `.dev/r120-daily-ownership/ownership-reviewed.log` and `unit-reviewed.log`. |
| Corrected candidate | The index SHA-256 is `9dd923fb3a6b1e67311f4e45b50a6b153018192bb4f39a83153b4ff84550bbb1`. All 60 files match the independent production preflight build. |
| Verification | Focused Vitest passed 168 tests in 10 files. Full `pnpm verify` passed lint, type checking, 5,355 tests in 345 files and the production PWA build. The existing VexFlow size warning remains. |
| Native two-window regression | `node tests/browser/daily-fundamentals.mjs --daily-ownership` passed all three scenarios in Chrome 159.0.8154.58. See `.dev/qa-runs/piano-mJnn3d/results.json`. |
| Owner acceptance | Outstanding on the physical Chromebook. In an unfinished exercise disconnect the chosen piano. Confirm the other port cannot advance it. Reconnect the original or explicitly pause and change pianos, then resume with progress intact. |

The regression uses real same-origin preference changes through the peer’s piano dialog. It checks a trusted storage event and verifies that Daily stayed visible. Only the MIDI ports are simulated. The wrong port now leaves progress at 1 of 15. Exact return resumes the target. The next exercise accepts an explicit change without a new attempt. A timed reading retains the interrupted single attack, requires a fresh check on the original piano and earns one reading after restart. Leaving releases the pending selection. IndexedDB still contains the same attempt, the unchanged interrupted prefix and earned counts of 15, 10, 4 and 1.

The corrected build also passed the 17 Daily scenarios, seven multiport checks, single-input permission recovery and 16 Technique scenarios. Retained ownership, installed offline loading and upgrade through rollback and return passed. The existing client preserved entry 47 and its preference. Local run receipts, commands, exits and build hashes are in `.dev/r120-daily-ownership/runs.json` (SHA-256 `cabc15faa4273fe7415cbd4d3bf91db7eac7a017257c5c28fde7b325b22d3ea8`). These results use simulated MIDI hardware and leave physical Chromebook acceptance open.

## Production evidence

The following records describe the initial review candidate, before the Daily ownership correction.

The predecessor was the preserved production build of `3496dfe688dafd03089435b9e043b96d99ebd68f`. All 61 files matched its audit manifest. The candidate was a local uncommitted build based on that revision. The two builds have different entry documents. No deployed revision or hardware result is inferred.

| SHA-256 | Value |
|---|---|
| 2.9.51 index | `730a72237ffce2bd2a336978ee72f0c8cf827256fe1421e56d218130729b0b09` |
| 2.9.52 index | `424936e2f77ffeb37974e56d27b650ad07b01a4751c88da404f365d50a89e4da` |
| 2.9.52 service worker | `07aa081e6881dd44391322a3aa79860e7e0b29203168bf0166af7756052cb894` |

The focused Vitest run passed 322 tests in 17 files. `pnpm verify` passed lint, type checking, 5,352 tests in 344 files and the production build. Vite warned about the existing large VexFlow chunk. The service worker precached 62 entries. The register check covered 120 tickets and 154 sources.

The following checks use headless Windows Chrome 159.0.8154.58, loopback production builds and disposable profiles. MIDI input is simulated at the browser boundary by dispatching byte events on the input ports. The app performs its own permission check, discovery, attachment, ownership, state tracking, admission, clock mapping and scoring. The new scenarios use native Permissions API results controlled through Chrome and real event timestamps except for deliberate clock cases. See [test commands](../TESTING.md#application-wide-midi-piano).

All rows below exited 0. Browser result files for the first six rows are under `.dev/qa-runs/<run>/results.json` with the expected index hash and zero browser exceptions. The remaining logs and consolidated receipts are under `.dev/midi-2952/`. The local receipts in `runs.json` have SHA-256 `27c51401114215e88232d91fc04b5e39d5227f24c583f8f8a2d4f08a5da39f91`. The command list and file-by-file inventory are available in that directory.

| Driver or flag | Run or log | Observed outcome |
|---|---|---|
| `--midi-piano --baseline` | piano-vmx6u6 | 2.9.51 reproduced both misses between working Free Play controls. |
| `--midi-piano` | piano-3DrReP | Seven checks. The second port advanced Daily, calibrated Technique and earned one assessed note. The saved interrupted prefix contained channel 16 bytes [159,48,83] and [159,48,0] with the original timestamp. Wrong-port attacks earned nothing. Equal names, changed IDs, explicit recovery, mode transitions, reload and installed offline relaunch passed. Pitch-first completed and Continuous and a saved Rolodex passage verified the correct port. |
| `--midi-single` | piano-IEaywJ | One scenario covered denial, retry, single-port memory, denied reload, grant recovery and hotplug. |
| Daily Fundamentals | fundamentals-xDZ9pt | 17 scenarios including real-time readings, interruption, installed offline use and journal recovery. |
| `--technique` | technique-zZjWjO | 10 scenarios including calibration, assessed play, offline reload and interrupted history. |
| `--technique-reliability` | technique-2iHRSE | Six scenarios including preparation, keys and pedal, competing tabs, disconnect and archive integrity. |
| `--retained-midi` | retained.log | Twenty Free Play returns preserved each target. One permission request, no held-note credit and a single listener on reconnect. |
| `--loading-lifecycle` | loading.log | Cold remembered destinations, a retained weekly exercise and two visits to each mode in an installed offline client. |
| `--upgrade-to=dist` | upgrade2.log | Canceled reload, explicit update, only entry 47, preserved preset, rollback, return and restored second port from a 2.9.51 Continuous preference. |

For the last three rows run `node tests/browser/piece-practice-writers.mjs "<chromium>" dist <flag>`. For the upgrade row replace the positional `dist` with the preserved 2.9.51 directory. A prior upgrade fixture failed to initialize its browser port simulation. The final driver uses the existing page preload helper. A final lint pass covered all browser refinements.

The focused checks initially caught consumer remounts when another child appeared and an outdated navigation assertion. Stable child reconciliation and the updated accessible order passed on rerun. An expanded run also caught the Rolodex retry test reading its previous guard before the child’s effect ran. It now waits for the new guard and retains the original failure and confirmation assertions. No change was made to removal or quota handling.

## Chromebook acceptance

1. Check that the installed client shows **2.9.52**. Open **MIDI piano** and allow MIDI if requested. Play and release three keys. If several ports appear, choose **CH345 midi 1** after confirming that it reports the notes. Check that source and receipt times advance.
2. Verify held and released keys in Free Play. Begin or resume Daily Fundamentals and play the displayed targets. Check that progress advances. Return to Free Play.
3. Open Scales & Technique without selecting again. Calibrate with three soft, three medium and three loud attacks if desired. This replaces the calibration for that input. Start an exercise and play its opening notes. Check progress and review. Disconnect during a short second take and confirm interruption. Reconnect and start a fresh take.
4. Close all Prelude windows and reopen the installed app. Confirm the same selection and repeat an opening note in both activities. Try again with the piano connected after launch. If the browser needs permission, grant it. If the ID changed, deliberately reselect the live port.

If a target still fails, record the version and mode, start state, port label, source and receipt values for three spaced notes in the piano dialog outside an exercise, and whether Free Play responds. Preserve practice data. No reset, reinstall or repeated speculative fixes are necessary.

## Integration history

The local integration history and changed paths establish the following records. Release fields stay null. These checks do not attest to any unobserved historical test execution.

| Ticket | Integrating commit | Verified change |
|---|---|---|
| R-103 | `bad04b6f642f5108709d1875761831116ac0d587` | Published the roadmap, original register, source ledger and maintenance guide. |
| R-069 | `86a8526c9db82732e8277f85c191e5a5fd38208b` | Isolated disposable .dev artifacts in ESLint and Vite test discovery. The commit establishes that exclusion. A universal source-root allowlist and all proposed negative controls are not inferred. |
| R-003 | `3b22db30c0616d6b938481053cded1eee248d145` | Synchronized the Rolodex quota fixture with the pending write under both digest orders. |
| R-004 | `3496dfe688dafd03089435b9e043b96d99ebd68f` | Updated the recoverable Study and Staff Builder session tests for import-order independence. |
