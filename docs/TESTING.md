# Prelude: MIDI Mentor — Testing

For an assigned correction, find the ticket in the [remediation queue](remediation/README.md#queue), use its [acceptance criteria](remediation/register.json) and [record the results](remediation/maintenance.md). The [future release contract](remediation/release-verification-contract.md) is a proposal. The procedures below describe the existing checks.

## Application-wide MIDI piano

After `pnpm build`, run `node tests/browser/daily-fundamentals.mjs --midi-piano` and repeat with `--midi-single`. The first accepts `--baseline` only for the 2.9.51 reproduction with `PRELUDE_QA_DIST` pointing at its preserved production build. Run `node tests/browser/daily-fundamentals.mjs --daily-ownership` to test disconnects with a pending peer preference in two visible Chrome windows. The driver verifies the native storage event, accuracy progress, deliberate pause, a fresh reading check, interruption evidence and release on completion or departure. These drivers use disposable profiles and browser MIDI ports. Check real hardware separately using the [R-120 evidence and acceptance procedure](remediation/midi-piano.md). Keep the ordinary Daily, Technique, Technique reliability, retained MIDI and upgrade checks.

## Scales & Technique

For the 2.9.51 upgrade check, preserve a production build of committed 2.9.50 (`e36a586`) in a separate directory. Run the following checks from the repository root with the release candidate.

```sh
pnpm test src/features/technique src/lib/technique src/App.test.tsx src/lib/music/generators/sequences.test.ts src/components/midi/midi-raw-input.test.tsx src/components/midi/midi-provider.test.tsx src/features/piece-practice/continuous/continuous-clock-midi.test.ts src/features/app-update
pnpm verify
node tests/browser/daily-fundamentals.mjs --technique
node tests/browser/daily-fundamentals.mjs --technique-reliability
node tests/browser/piece-practice-writers.mjs "<chromium>" "<2.9.50-dist>" --upgrade-to=dist
git diff --check
```

The first flag reuses the local Chromium driver and runs only the standalone technique scenarios in `tests/browser/technique.mjs`. Set `CHROME_PATH` if needed. Use a Chromium build supporting the DevTools PWA handler. The driver serves the production build on loopback, simulates Web MIDI, observes Web Audio scheduling, captures desktop, Chromebook and narrow phone layouts, injects a failed history write and launches an installed app with its origin unavailable. Each run writes screenshots and a build-specific results file under `.dev/qa-runs/technique-*`. The ordinary Daily Fundamentals command stays independent.

The reliability run uses two independent Web MIDI ports, including a key held in Free Play, count-in release, downbeat reattack, held pedal, repeated pitch, restart and disconnect. It checks the native Web Lock in two visible browser windows. It also interrupts a take while both stores refuse writes, returns in the same tab to retry and tests malformed, duplicate and conflicting records against the original archive. Expect six passing scenarios and an empty exceptions list.

The upgrade run installs the 2.9.50 service worker, acknowledges entry 45 and checks that canceling reload keeps an unsaved preset. After saving and confirming reload, only entry 46 should appear. Its acknowledgment must survive rollback to 2.9.50 and return to 2.9.51.

The prefix benchmarks print p95 calculation time for a four-octave scale and a 21-shift return crawl. Treat this timing as host-dependent evidence. See [Scales & Technique](TECHNIQUE.md) for thresholds, fingering sources, evidence limitations and the physical piano trial.

## U5 contrast and readability

Use separate production build directories. For comparison, preserve the output of `pnpm build` on clean 2.9.49 (`5ccd0d7`) before building the candidate. Run the current drivers against both directories. The examples use a local Chromium binary with the DevTools PWA handler. All profiles and fixture data are disposable. No hardware or external services are needed.

```sh
pnpm test src/App.test.tsx music-staff piano-keyboard focus-staff-control modal-dialog vexflow freeplay-session flashcard-session practice-controls sequence-controls sequence-session ear-training-session melody-session melody-timed-session-review staff-builder-session piece-practice-session continuous-workspace practice-session-runtime practice-program-library daily-fundamentals
pnpm verify
node tests/browser/piece-practice-writers.mjs "<chromium>" "<2.9.49-dist>" --upgrade-to="<2.9.50-dist>"
node tests/browser/piece-practice-writers.mjs "<chromium>" "<2.9.49-dist>" --contrast --baseline
node tests/browser/piece-practice-writers.mjs "<chromium>" "<2.9.49-dist>" --contrast-zoom --baseline
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --contrast
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --contrast-zoom
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --melody-pitch-review
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --dialogs
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --library-keyboard
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --retained-midi
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --loading-lifecycle
node tests/browser/daily-fundamentals.mjs
node tests/browser/piece-practice-writers.mjs "<chromium>" dist --repertoire-print
python tests/browser/check-repertoire-pdfs.py "<printed-PDF-evidence-directory>"
git diff --check
```

Each contrast command prints its evidence directory under `.dev/qa-runs`. Pair `contrast.json` records by `surface` and `kind` within each run type. The arrays `fg` and `bg` are effective sRGB bytes. Compare `ratio` to `required` (unrounded values determine pass/fail). Only use `--baseline` for historical contrast evidence. It reports defects and records an obscured phone entry without requiring a pointer hit there. The candidate requires real hit testing, hover and press, Tab and Shift+Tab focus, selected-state cues, visible held notation, page containment and passing ratios. The zoom run sets 200% in a fresh Chromium profile and verifies its effect. Compare the corresponding PNGs, especially `free-390`, `mobile-play`, `settings`, `melody-result`, `weekly-modal` and `daily-320`.

Use the [Daily Fundamentals driver](#daily-fundamentals) for the real soft time warning, summary and installed offline launch. Set `CHROME_PATH` if needed. For print comparisons repeat the two print commands against both builds, with **no** baseline flag. The print driver's historical baseline flag expects the pre-2.9.48 blank-page defect. See [repertoire print quality](#repertoire-print-quality) for dependencies.

### Measurement limits

Chromium resolves computed and inherited colors, including Tailwind OKLCH, into an sRGB canvas. The check composites solid backgrounds and group opacity, accounts for the practice staff inversion and Daily hover brightness, and samples actual screenshot pixels inside the native progress bar. It checks normal text at 4.5 to 1, qualifying large text at 3 to 1, and sampled indicators against their adjacent surfaces at 3 to 1. Controls with disabled semantics have no active threshold. An automatic browser outline can paint two colors, so its single CSS color cannot establish contrast. Review native rings visually on the baseline. The tested candidate actions must expose a measurable keyboard outline.

Inspect the PNGs for glyph legibility, staff-line crossings, overlaid controls, clipping, focus occlusion and selection without hue. The computed fill of a notehead measures its solid ink against the panel. It cannot describe every antialiased edge, intersecting line or overlapping sibling. Neither this sample nor desktop emulation establishes WCAG conformance or replaces device and screen-reader QA. [U5 findings and owner checks](audits/2026-11-06-ux-ui-audit.md#u5-production-results)

## Daily Fundamentals

Run `pnpm test src/features/daily-fundamentals` for the built-in curriculum, mounted MIDI session flow, progression, retention and write/reload races. Every assignment is checked against written pitch and expected MIDI. Every practical score passes through the canonical parser, musical validation, Continuous Tempo projection and a perfectly played reference performance. The curriculum fingerprint identifies the immutable first revision.

After `pnpm build`, run `node tests/browser/daily-fundamentals.mjs` with `CHROME_PATH` pointing to a Chromium executable with the DevTools PWA handler. The runner uses a disposable local profile and serves only the production build. It exercises note and chord correction, genuine audio-clock readings, input handoff, hotplug, immediate reload, the real two-minute allowance, early exit, history and an installed standalone offline launch. It checks aborted writes and retries and captures desktop, Chromebook and mobile notation. Results and PNGs go in the printed directory under `.dev/qa-runs`. The physical piano trial and full assignment inventory are in [Daily Fundamentals](DAILY_FUNDAMENTALS.md).

The same driver holds a real IndexedDB checkpoint open, plays more MIDI, then exercises move-on, early end, mode departure, reload, page hide, a second completed reading and save failure. Two tabs compete over one durable journal. It also checks chord timers across ownership changes and inspects actual SVG accidentals for G major, F major and A harmonic minor. Pass `--reliability-only` to run these cases alone. Set `PRELUDE_QA_DIST` to test a separate build while another preview is in use.

Run `node tests/browser/piece-practice-writers.mjs <chromium> <2.9.48-dist> --upgrade-to=<2.9.49-dist>` for the real waiting-worker update, acknowledgment, rollback and return. Use a build of the committed 2.9.48 release for the release transition. Running it again with the initial Fundamentals preview also exercises a session started before the update.

## Repertoire print quality

Use an ordinary production build and a disposable Chromium profile. The baseline command takes an existing build of committed 2.9.47 (`2cdf9a8`). The runner prints its evidence directory. The PDF checker uses Python with pypdf, pdfplumber, pypdfium2 and NumPy. These are QA tools only.

```sh
pnpm build
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" "<2.9.47-build-directory>" --repertoire-print --baseline
python tests/browser/check-repertoire-pdfs.py "<baseline-evidence-directory>" --baseline
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --repertoire-print
python tests/browser/check-repertoire-pdfs.py "<candidate-evidence-directory>"
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --native-repertoire-preview
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --dialogs
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --notation
pnpm test staff-builder use-browser-print practice-session-print practice-lesson-print piece-practice-report modal-dialog practice-preferences
pnpm verify
```

Chrome 158.0.8127.91 reproduced the reported opening sheet with a comparable 24-measure grand-staff fixture. With background graphics off, every pixel of the leading sheets was white. Both entry points had already prepared the correct two groups of music.

| Output | Baseline pages | Candidate pages and measures |
| --- | ---: | --- |
| Study View, Letter portrait | 3 | 2, measures 1–16 and 17–24 |
| Staff Builder, Letter portrait | 4 | 2, measures 1–16 and 17–24 |
| Study View, A4 portrait | Unmeasured | 2, measures 1–16 and 17–24 |
| Study View, Letter landscape | Unmeasured | 2, measures 1–12 and 13–24 |
| Study View, A4 landscape | Unmeasured | 3, measures 1–8, 9–20 and 21–24 |
| Complete four- and eight-measure scores, plus selected ranges 1–4, 1–8 and 3–4 with 17–18 | Unmeasured | 1 each |

Fourteen candidate PDFs cover both appearances, intact grand staves, the opening title, measure labels, lyrics at a page boundary, and both continuous and disconnected ranges. The short scores include a rolled chord and an interactive Study Note. The established print selection includes the engraved chord and lyric cue. Interactive markers stay in Study View. The offline case disables the local application server, reloads the app through its service worker and prints from the saved library.

The checker reads the PDFs' embedded music glyphs and drawing paths, checks physical sheet sizes and 12 mm margins (1 pt raster tolerance), and compares Standard and Ink saver geometry. Visual review of both Letter portrait pages at 144 dpi covered hollow and filled noteheads, stems, flags, beams, dots, the sharp, ledger lines, rests, ties, clefs, time signatures, lyrics and measure numbers. The score uses the same SVG engraving in both modes. The Letter portrait example had **44.3% lower summed grayscale darkness** in the PDFium render, measured as the sum of 255 minus each grayscale pixel across both pages. Other paper/orientation pairs measured 44.2–44.3%. Paper, printer settings and toner or ink use need a physical check.

The headed test opens the native print preview twice, once from each entry point. After 10.5 seconds, each preview must still report two pages and the suggested title. Cancel must restore the original application title and keyboard focus. The shared lifecycle unit tests cover nonblocking print, active print media, a missing close event, explicit completion, errors, unmount and repeat printing. Other browsers and physical stand-distance readability remain owner QA.

The focused run passed **1,060 tests in 85 files**. Full verification passed **5,227 tests in 335 files**, lint, type checking and the production build.

### Final 2.9.48 release candidate

Chrome 158.0.8127.91 upgraded the native service worker from a production build of committed 2.9.47 (`2cdf9a8`). Canceling Reload preserved the edited preset. Confirming Reload restored the saved preset and offered only entry 43. Acknowledging it, rolling back and returning to the candidate preserved the receipt. The 42 earlier catalog entries match the committed source.

```sh
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" "<2.9.47-build-directory>" --upgrade-to=dist
pnpm test staff-builder use-browser-print practice-session-print practice-lesson-print piece-practice-report modal-dialog practice-preferences app-update pwa
```

The release build passed the 14-PDF matrix and both 10.5-second native previews, including cancellation, title and focus restoration. With the repertoire preference set to Ink saver, the Piece Practice and legacy Practice Session reports retained black headings on white paper in print media. An imported Weekly Program completed an early-finish lesson through the production UI and produced two consecutive PDF summaries with black text throughout. Both print completions restored the title and focus.

The focused release run passed **1,157 tests in 91 files**. Full `pnpm verify` passed **5,228 tests in 335 files**, lint, type checking and the production build. Workbox precached 53 entries. Local release examples are in the ignored `.dev/rc-2948/` evidence directory. Paper acceptance uses the owner's actual repertoire. The automated comparison uses the 24-measure Lesson etude fixture.

## Free Play virtual note playback (E6)

Use a production build of committed 2.9.46 (`05b4651`) in a separate directory. From the candidate repository root, run both builds against the same local Chromium executable.

```sh
pnpm build
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" "<committed-2.9.46-build-directory>" --freeplay-playback --baseline
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --freeplay-playback
```

The comparison records the sample names and counts after rendering and at the return of each input dispatch. Both production builds should make seven media play calls for the common select, deselect, reselect, rapid-toggle and shared-pointer workloads. The candidate also checks synchronous invocation, held keys across Focus Staff and Mobile Play, pointer cancellation and reset, mute and volume restoration. Run `pnpm test freeplay-session` for ordinary and development StrictMode sampler counts. Physical listening and MIDI response are part of consolidated owner QA.

For owner QA, use the virtual piano with speakers or headphones. Activate, deactivate and reactivate one pitch with the keyboard and listen for two attacks. In Mobile Play, hold two pitches, exit and press one again. At 0% volume a held key should still highlight. Restore volume while holding it, then release and press again to hear the fresh attack. With a MIDI keyboard and pedal, visit Free Play during a legacy Practice Session, return and confirm the first fresh target attack advances the exercise once.

## Rolodex and Weekly Program keyboard lifecycle

After `pnpm build`, run the desktop and narrow Chromium keyboard checks from the repository root.

```sh
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library-keyboard
```

## Written and sounding pitch integrity (A5)

Build the candidate, then run the maintained Chromium check from the repository root.

```sh
pnpm build
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --pitch-integrity
```

The check uses the installed service worker offline, independent IndexedDB reads, actual VexFlow noteheads and graded virtual keys. It exercises Undo, Redo, cancellation, draft recovery after reload, two opposing repairs, and Study View, print and export of an extreme octave. To reproduce the original E4/MIDI 60 mismatch, use the same driver with a production build of 2.9.42 (`a733d82`) in place of `dist` and append `--baseline`.

## Melody input evidence (E10)

Use the same Chromium executable, source fixtures and driver for both revisions. From a source copy of committed 2.9.41 (`fd3a748`) and from the candidate, run the following commands, with a distinct computation output directory in each copy.

```sh
node --expose-gc tests/browser/melody-computation.mjs .dev/e10-run
pnpm build
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --melody-evidence
```

Copy the E10 test driver and fixtures into the baseline copy and append `--baseline` to its browser command. This skips the candidate's overflow/recovery assertions. Each computation run compares six evidence digests per workload against the committed baseline outputs in `tests/browser/fixtures/melody-2.9.41-reference.json`. To additionally compare two raw measurement files, pass the first run's `computation.json` as the last argument to the second computation run.

Run the timed commands sequentially on an otherwise idle machine. The computation benchmark discards its first pass, times five more and hashes outside the timing window. Repeat each production build in three fresh profiles, alternating revisions. Each driver run performs three series at 4× CPU throttling, sends note-on/off bytes to the app's Web MIDI listener and controls the audio clock for repeatability. Each count must reconcile against the visible assessment. The driver prints the path to its `melody-evidence.json`. Use `--loading-lifecycle`, `--feature-recovery` and `--retained-midi` separately for offline entry, Retry and ownership. [E10 measurements and limitations](audits/2026-11-06-application-audit.md#e10--high-volume-melody-input-and-evidence)

After timing, the candidate run interrupts single phrases, timed diagnostics, repairs and both hosted modes. It checks the focused heading and keyboard path to the inspector, tests collection of two superseded captures with weak references, and compares an earlier scored trial against the final Weekly IndexedDB row. The resulting `weeklyAfterDeparture` entry in `melody-evidence.json` includes the row size and retained metrics.

## Melody pitch review (U17)

Build the candidate with `pnpm build`, then run the maintained driver against a local Chromium executable.

```sh
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --melody-pitch-review
```

The driver completes a silent first reading, repairs it with two correct notes played 600 ms late, then misses the next retry. It checks the original and latest scores, the retained achievement, and the text bounds and accessible names of the review actions at 320 px. Audio time and MIDI hardware are simulated.

## Targeted practice history in production Chromium (E5)

Use a separate source copy of each revision and the same files under `tests/browser` from the E5 checkout. Run the profile builder from each source root with a fresh output directory. It instruments the two shipped validators and injects synthetic data only in that build. Use the ordinary production build for release and lifecycle tests.

```sh
node tests/browser/build-history-profile.mjs .dev/e5-run/profile
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" .dev/e5-run/profile --history-profile
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" .dev/e5-run/profile --history-profile --large --history-writers
```

Omit `--history-writers` on the baseline. Each invocation reports the path to its `history.json` under a disposable profile. Compare `expected` between builds for identical totals and ordered record IDs. Sample zero counts serialized bytes. Use the remaining three samples for timing. The driver measures both the store API and entry through Weekly Practice. It also reopens Weekly Practice offline and checks unrelated records through a separate native connection. The writer option checks the optimized read counts and exercises duplicate and capacity races after the timed samples. [Measurements and acceptance](audits/2026-11-06-application-audit.md#e5--p2-query-the-needed-history-instead-of-loading-entire-collections)

## Retained legacy MIDI ownership in production Chromium

Use the same browser runner against an ordinary production build from each revision. The baseline switch expects the first correct attack after Free Play to receive zero credit and checks a separate Chromatic Tuner round trip as a positive control.

```sh
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" "<committed-2.9.39-build-directory>" --retained-midi --baseline
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --retained-midi
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --loading-lifecycle
```

The corrected check drives MIDI bytes through the app's Web MIDI listener. It verifies the first returned attack, retained exercise and SVG identity, twenty consecutive Free Play trips, a superseded Staff Builder import, standalone Melody, unsaved edits and the handoff after ending the run. It also advances a two-exercise preset and grades the successor's first fresh attack after a Free Play visit. StrictMode coverage dispatches a pending Next action after the host is hidden and checks which consumer receives each attack. The loading lifecycle check repeats the Free Play trip twenty times with a Weekly queue and reads the interrupted attempt from IndexedDB. [Results and physical QA](audits/2026-11-06-application-audit.md#retained-legacy-midi-ownership-after-free-play)

## Notation engraving in production Chromium (E4)

Build the production app from each revision with the same timing plugin. Select a fresh output directory for each build. The plugin times five synchronous renderer calls and leaves the release configuration untouched. The browser counts newly inserted VexFlow SVG roots independently. Use the E4 scripts from this checkout for both revisions.

```sh
node tests/browser/build-notation-profile.mjs .dev/e4-candidate-run/profile
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" .dev/e4-candidate-run/profile --notation
```

Pass `--baseline` to the browser runner when serving committed 2.9.38. Alternate builds sequentially on an idle host. Each run creates a fresh profile and writes `notation.json` and viewport screenshots under the printed directory. The JSON records the notation bounds for comparing the same regions at native pixel size. The same runner accepts an ordinary `dist` build for the UI, SVG identity and lifecycle checks. Exact renderer timings require the profiling build.

The workload plays virtual MIDI through the app’s input owner, selects annotations, resizes Study View, reopens it eight times, retries an SVG allocation failure, scrubs a saved Improv take and follows the Melody and Continuous Tempo playheads. Chrome collects garbage before sampling heap, DOM counters and weak references to departed SVGs. Device testing covers physical MIDI latency, visual comfort and print output. [Results and scope](audits/2026-11-06-application-audit.md#e4--p2-keep-unchanged-notation-from-redrawing-on-ui-only-updates)

For release verification, serve the ordinary `dist` with `--notation`. The runner fails a later system after the first SVG has been allocated, verifies the partial root detached, then compares every recovered annotation marker's identity and position with the previous successful layout. A separate tab holds the native Bravura font request during print preparation and then supplies the original embedded bytes. The check inspects the refreshed systems, all measure labels and lyrics when Chromium enters native print.

## Audio controls (U3/U4)

Build the candidate with `pnpm build`. Run the maintained driver against committed 2.9.44 to reproduce the inoperative replay boxes and misdirected labels, then against the candidate to verify the correction.

```sh
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" "<committed-2.9.44-build-directory>" --audio-controls --baseline
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --audio-controls
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library-keyboard
```

The audio driver checks native label targets, accessible slider names, keyboard and pointer adjustment, visible percentages, replay availability and the return to a retained legacy exercise. It uses 1280 and 360 px viewports. The library keyboard driver checks successive Weekly Program imports, preview selection and practice launch at 1280 and 320 px.

## Application loading and installed offline entry (E1)

Use a local Chromium executable with CDP PWA support. Run these commands from the repository root. Each invocation creates a disposable profile under `.dev/qa-runs` and serves the specified production directory at a loopback origin.

```sh
pnpm build
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --loading-performance
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --entry-network
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --loading-lifecycle
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" "<committed-2.9.46-build-directory>" --upgrade-to=dist
```

For a comparison, supply the preserved baseline build directory in place of `dist`. Run performance samples sequentially on an idle host. The performance command writes `loading.json` with native timing, trace and resource measurements for a first document and an installed-cache visit. The network command writes `entries.json` for independently opened features with the worker and HTTP cache bypassed. The lifecycle command checks remembered startup, superseded navigation, MIDI delivery, partial weekly progress, actual installed standalone relaunch and cached assets with the origin unavailable. The A3, A4, A6, A8 and U1/U2 commands below cover recovery and guard behavior across these entry points. [E1 measurements](audits/2026-11-06-application-audit.md#e1--p2-reduce-the-initial-feature-graph-without-losing-retained-sessions)

The lifecycle check opens Staff Builder, inspects its saved destination, then starts a fresh document from that preference. U11 restores Piece Library. The separate remembered-destination loop covers every value U11 can save. The worker upgrade check acknowledges entry 41 on 2.9.46, cancels Reload with an edited preset, saves that preset and activates 2.9.47. It checks the exact announcement, acknowledges entry 42 and switches workers back to 2.9.46 and forward again in the same profile. The runner also accepts earlier adjacent release pairs beginning with 2.9.37.

For deterministic pending-import cases, run `pnpm test src/components/retryable-lazy.test.tsx src/app-score-loading.test.tsx src/components/feature-boundary.test.tsx`. These tests control when an import settles so navigation, remounts and Retry can be exercised in a known order.

## Running tests and reading output

| Command | Use |
| --- | --- |
| `pnpm test` | Run all tests with compact progress, failure details, totals and duration. |
| `pnpm test <path>` | Run a single suite. Add `-t "test name"` to select a case. |
| `pnpm test:watch <path>` | Rerun the selected tests as files change. |
| `pnpm test:verbose <path>` | Show individual test names, timings and annotations. Omit the path for the full suite. |
| `pnpm verify` | Run ESLint, TypeScript, tests and the production/PWA build in order. A failed stage stops verification. |
| `git hook run pre-commit` | Exercise the installed Husky hook and its full verification command without creating a commit. |

Local runs, CI and Husky use the same Vitest dot reporter. GitHub Actions also receives failure annotations. Warnings and errors from passing tests stay visible. No console or stderr filters are installed. The 5-, 20- and 60-minute acoustic export measurements are attached to their test cases. To inspect all three, run `pnpm test:verbose src/features/acoustic-analysis/acoustic-analysis-export.test.ts`.

### Canvas and notation in jsdom

VexFlow renders real SVG in the notation suites and uses a scratch 2D canvas to measure text. Vitest loads `src/test/setup-jsdom.ts` before the test modules. Each jsdom canvas gets a stable measurement context with a writable font and deterministic character widths and bounding boxes. Other context types use jsdom's own implementation. This supports assertions about score structure, glyphs and layout relationships without a native Canvas dependency. Use the existing real-browser checks for font metrics, visual spacing, print layout and pixel-level rendering. Browser runs use their native Canvas implementation.

## Feature recovery in production Chromium

Build with `pnpm build` and run the local harness from the repository root.

```sh
node tests/browser/piece-practice-writers.mjs "<path-to-chromium>" dist --feature-recovery
```

The harness uses a disposable profile. It disconnects an uncached Improv import, serves a missing chunk (HTTP 404), and injects a render exception into a test-server response. It checks keyboard focus, explicit retry, navigation, an unsaved preset and a live exercise in the retained host, a pending Staff Builder draft during Study View failure, and cached offline startup and feature entry. Pass the committed 2.9.36 build directory and add `--baseline` to reproduce the empty root. Component tests inject a failed report with a pending checkpoint and temporary audio, and exercise the existing departure guard. Improv tests fail the review during whole-take and passage playback and check disposal before Retry. Hosted recovery tests play a target through the real MIDI provider with simulated input, fail a mounted Note Recognition card, and check input ownership, focus, restart and interrupted weekly history.

## Pitch-first early-stop acceptance

Select a passage starting at measure 7. Play one target, make a mistake, skip one target, then use **End Practice Early**. Check the focused results heading, completed measures, completed targets, skips, mistakes and unattempted targets. Use **Generate Report** and check the suggested PDF name ends in `_early_stop_msgr_07.pdf`. After the save acknowledgment, reload and open the report from **Early-ended practice**. Repeat before playing, with a paused microphone, and after completing the passage normally. Check keyboard activation and button placement in Mobile Play at 320 px.

## Current verification and Sotré worktree preparation

The [24 November persistence recovery record](audits/2026-11-24-persistence-recovery.md) describes the **2.9.26** candidate, retained-worktree findings, regression coverage, remaining A3/A4 work, and validation results. Historical results below belong to their named checkpoints.

Prepare each worktree explicitly with `pnpm install --frozen-lockfile`; use `--offline` when its approved cache is complete and process-local `HUSKY=0` to skip Git hook installation in automation. Do not copy another checkout's `node_modules` or pnpm workspace-state metadata. No exact Node/pnpm pin currently exists: the engine minimum is Node >=22.12.0, CI uses Node 22/pnpm 10, and the recovery is verified with Node 24.18.0/pnpm 11.9.0 (that pnpm requires Node >=22.13.0).

`pnpm-workspace.yaml` explicitly uses a local virtual store and disables implicit pre-script installation. Install changed dependency declarations before verification. Root application-version changes do not require a dependency lockfile rewrite. Then run the unchanged mandatory suite:

```powershell
$env:CI='true'
$env:TZ='UTC'
$env:pnpm_config_update_notifier='false'
$env:npm_config_offline='true'
pnpm.cmd verify
$verificationExit=$LASTEXITCODE
```

Offline mode assumes a prepared installation; registry access for missing dependencies requires the normal authorization. Capture the native exit code, not PowerShell's formatting of native stderr. The suite runs lint, `check-types`, all Vitest tests, and production/PWA build. Manual browser/MIDI/audio/accessibility acceptance remains separate. Scoped Sotré implementation approval and Git boundaries are defined in `AGENTS.md`; do not add another conversational approval gate for authorized tickets.

## Piece Library title search — 2.9.25

Owner-approved scope: local Piece Library title search, matching count, clear action, preserved sorting, and focus recovery after a confirmed Rename/Delete removes its result. The owner separately approved the two app-update catalog/test files required for the approved **2.9.25** patch version. No staging, commits, tags, pushes, or deployment are part of this implementation.

Search performs a case-insensitive title substring match after trimming surrounding query whitespace. Filtering keeps the original saved score objects and existing sort order. Empty libraries and nonempty libraries with no matches have distinct feedback, and Import remains available. The count uses an explicit polite, atomic live region. Clear returns focus to the search field; a confirmed Rename/Delete returns focus there only when its button disappeared and focus fell to the document body. A matching rename, cancellation, or deliberate focus change preserves focus.

Query and sort remain local to the mounted library. Saved-piece Study View hides that same library, preserving its state and opener; entering the editor, Practice, Rolodex, or another top-level mode can unmount it and reset the query. There are no schema, music-rule, shared-type, MIDI/audio, navigation-owner, or persistence changes.

Focused validation passes **4 files / 108 tests**, native exit 0: the library component, Staff Builder session, app-update catalog, and App integration tests. The library file retains its original five tests and adds nine public-behavior cases; the catalog adds two cases for the search announcement and acknowledgment protection from an older cached build. The initial integration run exposed the existing download test's single-status expectation; the search count now uses its independent `aria-live` region, preserving the existing download status and test.

Full `pnpm verify` passes **325 files / 4,724 tests**, native exit 0, including lint, TypeScript, production build, and PWA generation. This adds **11 tests** to the audited 4,713-test baseline without removing or weakening existing coverage. The focused 108 tests are a subset of the full suite. Non-failing diagnostics remain: the existing acoustic-input cleanup-ref lint warning, jsdom Canvas/media limitations, and build plugin-timing/large-chunk notices. PWA generation retains 36 precache entries, now 8,181.24 KiB.

Logs: `.dev/piece-library-search-focused.log` and `.dev/piece-library-search-verify.log`. Commands use process-local `CI=true`, `TZ=UTC`, `pnpm_config_verify_deps_before_run=false`, `pnpm_config_update_notifier=false`, and `npm_config_offline=true`, with explicit native exit-code capture.

Independent review compared the catalog with `HEAD`: all first 19 published entries are exactly unchanged, the catalog validator accepts all 20, and the new entry matches `package.json`. Search/source identity and focus behavior were inspected separately. Fresh browser layout, touch, and screen-reader announcements remain unverified: the audit's browser host was unavailable and automatic approval review rejected opening Brave without a stated reason; no alternate browser path was used to bypass that rejection. Manual acceptance should include narrow layouts, typing/clearing, a rename leaving the filter, and returning from Study View with the original query/sort/focus.

| Changed file | Responsibility |
| --- | --- |
| `src/features/staff-builder/components/staff-builder-library.tsx` | Local search/filtering, accessible count/clear controls, and confirmed-mutation focus recovery |
| `src/features/staff-builder/components/staff-builder-library.test.tsx` | Nine regression cases for matching, empty states, clearing, sorting, exact source callbacks, incoming library changes, and focus |
| `src/features/app-update/app-updates.ts` | Append the owner-approved sequence-20 search announcement without changing prior entries |
| `src/features/app-update/app-updates.test.ts` | Preserve historical release/acknowledgment assertions and verify the new package-matched entry and cached-build protection |
| `package.json` | Approved semantic patch version 2.9.25; visible UI version continues to derive from this field |
| `README.md` | Search workflow and current candidate/version description; earlier audit corrections retained |
| `docs/TESTING.md` | Validation evidence, scope, remaining manual acceptance, and this file-by-file handoff |

Earlier audit-only changes to `docs/ARCHITECTURE.md`, `docs/ONBOARDING.md`, and the three documents under `docs/audits/` remain in the working tree and were not expanded by this feature. Their audit evidence describes the inspected 2.9.24 baseline.

## Improv Musical Insights V1

Implementation starts from clean `master` at `6ca081142fd930c9c0990ff2ae149858404190bb`, with version/announcement metadata explicitly held at **2.9.24**. The pre-implementation Improv baseline passes **16 files / 505 tests**. Studio worktree status and branch changes were inspected read-only; A1/PDF, Rolodex, Melody and Ear Training remain outside this change.

Analysis tests reuse existing persisted schema-v1/v2 fixtures and cover tonal alternatives, chromatic/sparse input, complete held/broken chords, pedal overlap, polyphony, repeated/transposed interval-rhythm patterns, pauses versus rests, timing/continuity anomalies and immutable export evidence. Worker/hook tests cover unavailable/failure states, Strict Mode cleanup and stale completion fencing. Review tests cover explicit selection without audio, passage replay, keyboard navigation and replacement. Replay tests cover exact half-open ranges, absolute musical position, preceding note ownership, channel/pedal context, pause seams and the existing cancellation routes.

Local production browser QA reuses the existing CDP and isolated-profile utilities. `.dev/improv-insights-fixtures.mjs` generates backups through the real persisted test fixtures and unchanged encoder; `.dev/improv-insights-browser.mjs` restores them through the actual application and exercises the emitted worker, review and replay. Evidence lives under `.dev/qa-runs/improv-insights-*`, with a pointer in `.dev/improv-insights/browser-results.json`. These scripts and profiles are ignored local QA artifacts, not a new product test framework.

Initial V1 focused Improv validation passes **23 files / 589 tests**. Full `pnpm verify` passes **324 files / 4,630 tests**, including lint, TypeScript and production/PWA generation. There are **84 additional tests** versus the clean baseline. Existing notices remain: one acoustic-input cleanup-ref lint warning, jsdom Canvas/media limitations, React test diagnostics and large-chunk/plugin-timing build notices. No test was removed or weakened. Process-local `CI=true`, `TZ=UTC`, `pnpm_config_verify_deps_before_run=false`, `pnpm_config_update_notifier=false` and `npm_config_offline=true` prevent implicit dependency refresh during validation. Logs are `.dev/improv-insights/focused.log`, `focused.json`, and `verify.log`.

Initial V1 local **Chrome 156.0.8078.49** production QA passes **11 scenario groups / six viewports / 13 screenshots / zero runtime exceptions** in `.dev/qa-runs/improv-insights-PLIrK4/`. The actual app imports legacy and paused backups into native IndexedDB, computes findings in the emitted worker, navigates with keyboard selection without autoplay, explicitly replays bounded passages, cancels playback, and renders conservative minor/chromatic/sparse/empty states. Musical Insights has no internal clipping or horizontal overflow at **1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768**. Desktop, narrow and dense screenshots were inspected. The initial two harness attempts opened IndexedDB before lazy Improv initialized, creating an empty isolated test database; the harness now waits for actual library initialization. Those failures are retained as QA harness evidence and did not require product/storage changes.

Production offline reload recomputes saved insights with the cached worker and starts native sampled-piano passage playback; saved collection/take/chunk evidence is equal before and after review/replay. The new **18.62 kB worker** is included in the existing PWA cache policy, now **36 precache entries / 8,170.91 KiB**. Existing main and VexFlow assets remain under the unchanged per-file ceiling. No browser capture, microphone or provider permission is requested by analysis.

The initial V1 dense browser scenario imports a fully checkpoint-persisted, encoder-validated legacy fixture with **100,000 MIDI events / 50,000 note attacks** through the actual restore UI, then analyzes it offline. Worker construction-to-result time was **412.4 ms**, including a **100.1 ms main-thread structured-clone transfer**, with **30 main-thread timer ticks** during that interval. This verifies continued event-loop progress during analysis, not zero transfer/load cost or a Chromebook timing guarantee. The unit stress fixture separately expands a persisted seed to isolate analyzer cost from fake-IndexedDB checkpoint copying; the browser fixture exercises the full native saved-take path. Rendering and retained findings remain bounded independently of full-journal statistics.

Suggested owner-controlled release: **2.9.25**. Suggested What's New entry: “Explore saved Improv and First-Take performances with offline Musical Insights, evidence-based observations, and passage replay.” Package metadata and published announcements remain unchanged.

Physical acceptance remains necessary: play sustained and broken harmonies, repeated/transposed figures, dense two-hand material and intentional pauses on the actual MIDI piano; compare observations with the recorded passage and audible replay. Check pedal-boundary behavior, note releases, velocity response and cancellation on the Chromebook, desktop and phone. Inspect narrow touch ergonomics, screen-reader reading/focus, piano-distance readability, installed-PWA offline reopening, and real device load. Synthetic browser input does not establish acoustic fidelity, physical timing accuracy, reliable inferred musical intent or formal key/phrase identification.

### Owner-review corrections: controller evidence and distinguishable figures

The controller regressions distinguish harmless nominal-note controls and parameter selectors from pitch-affecting data entry, independent bend/modulation recovery, persistent unknown tuning, and CC64/66/69 pedal context. Notes already affected remain ineligible after recovery; new notes may recover without resetting unrelated uncertainty. Channel-local controller changes cannot fragment trustworthy harmony or motifs on another channel. Pitch-bent attacks remain in physical-note statistics but cannot support tonal candidates. Initial tuning, instrument mappings and sounding pitches remain unverified; unsupported controls/system data retain conservative uncertainty.

Motif regressions retain suppression of same-direction semitone/whole-tone runs, including varied-rhythm scales, while admitting repeated ascending/descending figures with distinctive leaps and appropriate rhythm. Uniform repeated leaps require contrasting rhythm. Accepted groups receive deterministic Figure 1, Figure 2, etc. labels. A real-engine review integration test checks both groups' occurrences, evidence, selection without autoplay and unchanged explicit passage ranges.

Final focused Improv validation passes **23 files / 643 tests**. Full `pnpm verify` passes **324 files / 4,684 tests**, lint, TypeScript and production/PWA generation: **54 additional tests** since initial V1. Existing warnings listed above remain; no tests were removed or weakened. Logs are `.dev/improv-insights/owner-review-focused.log`, `owner-review-focused.json` and `owner-review-verify.log`. SHA-256 checks confirm all **15 protected files** unchanged for this follow-up, including package/announcement/lockfile, worker/hook, capture, persistence, timing, exports and replay (`owner-review-preservation.json`).

Final **Chrome 156.0.8078.49** production QA passes **14 scenario groups / six viewports / 15 screenshots / zero runtime exceptions** in `.dev/qa-runs/improv-insights-7oqrsB/`. It repeats native saved-review, selection, replay, cancellation, conservative empty/ambiguous states and offline checks; adds distinct figure occurrences/evidence, insufficient bent material, and new-note recovery after bend center. All six layouts retain no Musical Insights clipping or horizontal overflow. Narrow figure/evidence and bent-uncertainty screenshots were visually inspected. The existing global Update ready notice can overlap lower content on narrow screens; this follow-up does not change that notice.

Production offline reload recomputes findings and replays passages with stored MIDI unchanged. The **21.65 kB worker** remains precached under the unchanged policy (**36 entries / 8,174.00 KiB**). The native-import **100,000-event / 50,000-attack** fixture completes offline in **349.6 ms**, including **82.3 ms** main-thread transfer, with **28 timer ticks** during analysis. These local desktop timings do not certify physical Chromebook performance. Physical piano/controller mapping, audible replay, touch, screen reader and installed-PWA acceptance remain outstanding as described above.

This follow-up changes exactly the evidence, tonal and pattern modules and their three test files; aggregate limitation text; the Insights component and its integration test; and `README.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`. The complete uncommitted V1 candidate remains summarized below. Version **2.9.25** remains proposed; metadata remains **2.9.24**. No Studio-owned files or replay/worker contracts change.

### Musical Insights changed-file handoff

All product/test paths below are relative to `src/features/improv/`. Each paired test file is listed explicitly; no dependency, version, announcement, capture, persistence, export or Studio-owned file is changed.

| Files | Responsibility |
| --- | --- |
| `insights/improv-insight-evidence.ts`, `insights/improv-insight-evidence.test.ts` | Full-journal physical note/pedal evidence, recoverable channel-local controller eligibility, timing reliability, activity/rests, overview and continuity regressions. |
| `insights/improv-tonal-insights.ts`, `insights/improv-tonal-insights.test.ts` | Major/minor profile ranking, pitch-uncertain attack exclusion and recovery, uncertainty, conventional labels and tonal fixtures. |
| `insights/improv-harmonic-insights.ts`, `insights/improv-harmonic-insights.test.ts` | Complete held/arpeggiated chord sets, merged regions, root alternatives and ambiguity fixtures. |
| `insights/improv-pattern-insights.ts`, `insights/improv-pattern-insights.test.ts` | Five-note interval/rhythm recurrence, transposition, scale suppression versus distinctive directional figures, deterministic group numbering, overlap suppression and boundary fixtures. |
| `insights/improv-musical-insights.ts`, `insights/improv-musical-insights.test.ts` | Immutable version-1 aggregate, output caps, accurate motif/tonal limitation text, raw/export preservation and maximum-event stress coverage. |
| `insights/improv-insights.worker.ts` | Disposable offline worker entry point and success/failure response. |
| `hooks/use-improv-insights.ts`, `hooks/use-improv-insights.test.tsx` | Worker ownership, per-take lifecycle, stale-result fencing and failure/unavailable handling. |
| `components/improv-insights.tsx`, `components/improv-insights.test.tsx` | Musical evidence disclosures, tonal alternatives, numbered-figure occurrence/evidence integration, paginated keyboard timeline, selection and explicit replay. |
| `components/improv-take-review.tsx` | Saved-review integration, full desktop width, selected passage, staff navigation and offscreen reveal. |
| `components/improv-performance-staff.test.tsx` | Review selection, repeated navigation, retained keyboard focus and existing staff/replay regressions. |
| `improv-replay.ts`, `improv-replay.test.ts` | Optional half-open passage scheduling, preceding note ownership, pedal/pause context, cleanup and immutability regressions. |
| `hooks/use-improv-replay.ts`, `hooks/use-improv-replay.test.tsx` | Passage forwarding, replacement/completion and invalid-range cleanup. |
| `components/improv-workspace.tsx`, `components/improv-workspace.test.tsx` | Guarded passage replay wiring and both whole/selected replay across existing cancellation routes. |
| Repository `README.md` | User workflow, offline behavior and evidence limitations. |
| `docs/ARCHITECTURE.md` | Analysis policies, worker ownership, limits and passage contract. |
| `docs/ROADMAP.md` | Improv candidate status and continuing exclusions. |
| `docs/TESTING.md` | Validation evidence, physical acceptance and this file-by-file handoff. |

## P2A — longer standalone passages and grand-staff reading

Baseline: clean `master`, `76ba6c04f1b5a06005787821893644a30baf4dd4`, package 2.9.24. The owner explicitly holds package/What's New metadata during implementation. Physical MIDI-piano/Chromebook acceptance remains pending.

Deterministic coverage includes exact 1/4/8/16 ranges and 17 rejection; a selected original range within a 512-measure eligible source; source-byte rejection; all three meters; ties/rests across former four-bar boundaries; repeated dense cross-staff chords; actual expected demand, conservative byte admission and exact 2 MiB validation boundary; 2,048-attack and live byte interruption; failed writes, exact Retry and late checkpoint fencing. Canonical engraving tests check shared onset anchors, intrinsic scrolling width, stable ledger envelopes and unchanged default rendering. Reader tests check upcoming/prepared element reuse, bounded SVGs and active resize. History tests require on-demand single-detail reads, honest corruption handling and at most eight inspected records even for an absent piece. Rolodex create/edit/import retains its independent four-measure bound. Existing MIDI ownership/verification, foreground, velocity-zero, channel/CC, pitch-first, Melody and V2 regressions remain in the full gate.

Focused evidence: `.dev/p2a-regressions.json` / `.log`. Full gate: `.dev/p2a-verify.log`. Production browser harnesses: `.dev/p2a-browser.mjs` and `.dev/p2a-cross-mode-browser.mjs`; results and screenshots use disposable profiles under `.dev/qa-runs/p2a-*`. These use local emitted production assets, synthetic ports, actual browser audio time and native IndexedDB. They do not establish physical MIDI timing, acoustic fidelity, installed-shell behavior, touch/assistive technology or piano-distance comfort. The first sandboxed layout run timed out before page setup; the approved local Chrome execution path is used for successful runs. Test harness corrections preserve the production downbeat exclusion rather than changing musical timing.

Native history QA must inspect a mixed ledger near capacity, with larger-than-768-KiB attempts, eight inspected records per cursor page, no getAll from the UI, one validated get for a selected review, unavailable/corrupt evidence preserved, transaction-complete acknowledgement, eviction and frozen-range preparation. Empty filtered pages may have an Older cursor. Raw technical JSON must not be mounted for closed summaries/details. Older builds can reject new 5–16-measure or larger records; never clear or rewrite them for rollback.

Final automated validation passes **35 focused files / 496 tests** and full `pnpm verify` **317 files / 4,546 tests** (30 cases added), including lint/types and fresh production/PWA build, **35 precache entries / 8,140.60 KiB**. Lint retains only the existing acoustic-input cleanup warning; existing large-chunk/plugin build notices remain. Package, announcements and dependency lockfile are unchanged.

Local **Chrome 155.0.8059.85** passes **26 scenario groups / six layout viewports / 24 screenshots / zero application runtime exceptions** across five final harnesses. Main results: `.dev/p2a-browser-results.json` (8 groups); `.dev/p2a-longest-results.json` (2); `.dev/p2a-cross-mode-results.json` (14); `.dev/p2a-profile-results.json` (1); `.dev/p2a-focus-results.json` (1). Final screenshot directories are respectively `p2a-playback-II0jM5`, `p2a-longest-ZcFzFF`, `p2a-cross-mode-ywBf0q`, `p2a-profile-XtyrCw` and `p2a-focus-jI2zWU` under `.dev/qa-runs/`. These results supersede earlier harness failures caused by control-transition timing, selecting an aborted count-in instead of the completed silent record, and sending simulated notes just before the downbeat. No production timing or grading was weakened to satisfy the harness.

At 1280×800, ordinary quarter-note grand staffs occupy two **558×399.94 px** slots, both at y=348–747.94; the earlier eighth-note layout occupies **558×352.69 px**, both within the viewport. Both use 13.5px staff-line spacing. Normal/Focus, dense notation, ledger bounds and narrow screenshots were visually inspected. Upcoming/prepared SVG identity stays stable through all transitions, with at most two visible and three total SVGs. Native runs retain/match **128/128** attacks over 16 bars of 4/4, **48/48** over 8 bars of 3/4, **96/96** over 16 bars of 6/8, and **1,024/1,024** over a dense 16-bar 4/4 passage. The dense terminal record is **1,090,989 bytes**, beyond the old ceiling. A separate attributed profile also matches all 1,024 attacks in **1,094,121 bytes**; its 75/144ms long tasks occur before performance, with none ≥50ms overlapping the scored span. Native `put()` calls take up to 5.4ms in these desktop runs; this excludes total validation/commit latency and is not a hardware guarantee.

The longest 16-bar 4/4 run at 40 BPM completes **96 seconds** of authored music plus its original count-in/tail, captures/matches **128/128**, and makes **49 native put calls** through terminal acknowledgement. Offline reload retains the 16-bar source, explicit input preference and saved review while requiring new ephemeral MIDI verification. Capacity QA seeds a larger-record ledger, restores the **64-record** bound transactionally, reads eight summaries with **zero getAll calls**, performs one full get per selected detail and preserves a deliberately corrupt record. Cross-mode QA covers standalone Rolodex, manual V2 repertoire, Diagnostic, Improv, Melody, pitch-first, foreground loss, disconnect/new IDs and the unchanged zero-input warning. Native Focus Tab/Shift+Tab boundaries and Escape pass without allocating audio.

Owner physical acceptance: verify the real selected piano, play an unscored test note, then authored 8- and 16-measure passages at 40 BPM on the actual 1280×800 Chromebook. Check read-ahead, alternating fixed slots, dense/ledger music, repeated notes/chords/ties, final tail, checkpoint load, Replay, disconnection/reconnection and saved review. Compare normal/Focus readability from piano distance. Narrow portrait layouts retain scale and can require horizontal/vertical scrolling; they are not a claim that both grand staffs fit every phone. No P2B room recording, P2C performance PDF or Melody F3B acceptance is implied.

## v2.9.24 metadata-only release verification

The candidate begins from clean `master` at committed A1 reliability fix `5e26c2a`, package 2.9.23. Scope is package/UI version 2.9.24, appended announcement sequence 19 and associated tests/documentation. All 18 historical entries and acknowledgement contracts remain intact. No feature, music, MIDI, persistence, dependency, PWA registration or infrastructure behavior changes. The previous production artifact is built from that clean committed baseline for same-origin 2.9.23 to 2.9.24 update QA; generated baselines and evidence remain under `.dev/release-2.9.24/`.

Focused release verification passes **8 files / 92 tests**. Full `pnpm verify` passes **314 files / 4,516 tests**, lint (0 errors / 1 existing acoustic cleanup-ref warning), TypeScript and production/PWA generation (**35 precache entries / 8,130.67 KiB**). Existing jsdom Canvas/media and bundle/plugin warnings remain. Logs are `focused.log`, `focused.json` and `verify.log` in that evidence directory. Hash checks confirm **720 protected source/build/dependency files unchanged**, including all A1 behavior, acknowledgement/PWA logic and the lockfile. The package differs only in version; the first 18 announcement records and catalog functions retain their original text (`preservation-results.json`). No dependency refresh or installation was needed.

Production Chrome **155.0.8059.85** passes **11 scenario groups / 6 viewports / 13 screenshots**, with **0 runtime exceptions**, in `.dev/release-2.9.24/browser-run-mOuYNm/`. Fresh use sees only sequence 19's three MIDI reliability improvements; Got it, Close and Escape retain dismissal across reload. An isolated profile installs the actual clean-baseline 2.9.23 production PWA, acknowledges sequence 18, discovers the candidate at the same origin/scope, stays on the old document after Later/cancelled Reload, then explicitly activates 2.9.24 and sees only sequence 19. Fresh and upgraded profiles retain acknowledgements through controlled offline reload. The semantic version remains primary and Build details stays collapsed until opened.

The modal is within bounds without internal horizontal overflow at **1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768**. Desktop notice content fits; 320 px uses the existing internal scroll, with Close initially visible and Got it reachable. Desktop and narrow captures were visually inspected. Inherited Free Play page/keyboard overflow behind the modal remains outside this metadata checkpoint. These local checks do not establish public deployment, installed Chromebook-PWA activation, physical piano acceptance or screen-reader-device acceptance. Owner release review and all Git/deployment actions remain pending.

## A1 MIDI input reliability implementation verification (2.9.23 retained at that checkpoint)

The deterministic regressions exercise explicit second-port selection while the first port is connected and silent, conservative preference restoration, missing/changed/duplicate identities and identical names, storage corruption/failure, Ready Note On confirmation, velocity-zero/releases/CC64 exclusion, MIDI channels, fixed input evidence and count-in exclusion. Session tests distinguish ephemeral verification from stored attacks and preserve silent native counts, attempt identity and same-session Replay verification. Disconnect/replacement, intervening ownership, foreground loss and unmount invalidate verification. Raw transport tests cover failed attachment/retry and metadata replacement on the same port object; existing provider, Improv, pitch-first, Melody and Diagnostic tests remain compatibility checks.

Zero-attack presentation tests cover current/saved native results and shared hosted screen/print summaries without rewriting records or modifying assessment values. Standalone/hosted Rolodex tests now select deliberately rather than relying on the removed first-port default. Practice Sessions V2 and qualification retain their independent evidence and persistence contracts.

Physical acceptance remains separate: identify the actual port, test a note, perform Bells of Notre Dame measures 1–4 at 40 BPM, inspect retained attacks, Replay without another test note or port change, disconnect/reconnect and reverify, check preference restoration after reload/offline startup, then smoke-test pitch-first, Improv, Diagnostic and Melody. Synthetic tests do not establish piano timing, browser-specific identity stability, physical comfort, screen-reader behavior or installed-PWA-shell acceptance. Do not enable automatic Rolodex qualification from synthetic results.

Final focused verification passes **23 files / 479 tests**; full `pnpm verify` passes **314 files / 4,514 tests**, lint (0 errors / 1 existing acoustic cleanup-ref warning), TypeScript and production/PWA build (**35 precache entries / 8,130.03 KiB**). Existing jsdom Canvas/media, chunk-size and plugin warnings remain. Evidence: `.dev/a1-reliability-focused.json`, `-focused.log`, `-verify.log`, and `-browser-results.json`. Package and What's New remain **2.9.23** under explicit owner instruction; no dependency, lockfile or persisted schema changes.

Isolated production Chrome passes **14 scenario groups**, with **0 runtime exceptions**, in `.dev/qa-runs/a1-reliability-FWQIA3/`. It confirms that the silent first port cannot start from notes on the second port, verifies the second port without audio/performance storage, preserves the native 34-missing result for deliberate silence at 40 BPM with an explicit warning, captures only the selected stream on Replay, invalidates verification on foreground/device loss, refuses changed-ID substitution, shows the same saved-review warning, and exercises standalone Rolodex plus manual V2 fundamentals/repertoire and its summary. Diagnostic captures three attributed events, Improv independently selects and persists its three selected-port messages, pitch-first advances its target, Melody retains its separate setup, and a service-worker-controlled offline reload restores the preference but requires fresh verification. Ready overflow checks pass at widths **1366, 768, 375 and 320**. These checks use synthetic inputs and native AudioContext/IndexedDB, not physical-device acceptance.

Browser QA found and fixed stale Prepare availability after returning from a disconnected attempt: both A1 entry owners now resolve the choice against the current input list on every render, and explicit selection updates parent state in the same commit. The pre-implementation inspection-only expected-failure reproducer is preserved at `.dev/a1-input-inspection.baseline.tsx` with its original results; current product regressions replace its historical assumptions in final verification.

## v2.9.23 release identity and announcement verification

The release checkpoint changes package version, curated announcement sequence 18, the primary Prelude v2.9.23 navigation label and a collapsed Build details disclosure. The first 17 announcements, acknowledgement/storage owners, embedded-build verification and PWA lifecycle are unchanged. All pre-existing F3A source/test/CSS files and the lockfile match their pre-checkpoint SHA-256 hashes. Documentation retains the F3A content while updating current release status. No dependencies, schemas, CI workflows or musical behavior change in this checkpoint.

Focused release verification passes **9 files / 93 tests**. Full `pnpm verify` passes **311 files / 4,483 tests**, lint (0 errors / 1 existing acoustic cleanup-ref warning), TypeScript and the production/PWA build (**35 precache entries / 8,126.32 KiB**). Existing jsdom Canvas/media, chunk-size and plugin warnings remain. Logs: `.dev/release-2.9.23/focused.log` and `verify.log`. Local pnpm 11's implicit dependency refresh was disabled per process (`pnpm_config_verify_deps_before_run=false`) to use existing installed dependencies; no install or lockfile rewrite occurred.

Isolated production Chrome **155.0.8059.85** passes **11 scenario groups / 6 viewports / 13 screenshots**, with zero runtime exceptions, in `.dev/release-2.9.23/browser-run-TdD5t8/`. Fresh use shows only v2.9.23; Got it, Close and Escape persist dismissal across reload. A separate profile installs the actual retained 2.9.22 artifact, acknowledges sequence 17, discovers 2.9.23 at the same origin/scope, retains the old document on Later/cancelled Reload, then confirms activation and sees only sequence 18. Both fresh and upgraded profiles reload offline without repeating acknowledged notes. Build details remains collapsed until deliberately opened. Tests separately cover failed acknowledgement/retry and older-cached-build protection. The sandboxed browser startup timed out before application loading; approved local execution passed, and preliminary results remain in the ignored run directory.

Dialog bounds and screenshots were checked at **1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768**. The full notice fits desktop/Chromebook; narrow phones scroll inside the existing dialog, with Got it reachable at the bottom and Close initially visible. No dialog horizontal overflow occurs. The inherited Free Play keyboard/page overflow visible behind the modal is outside this release checkpoint. The final main JS `assets/index-hmQFUyQ8.js` SHA-256 is `875a13de2a14570191ead0bdd42378c8d8f7c59622217b99dbbc47b34dcbdb9c`. This local sandbox build honestly reports unavailable Git revision metadata; the unchanged clean-CI revision embedding and mismatch rejection are covered by tests. Local production QA does not establish public deployment, installed Chromebook PWA activation, screen-reader/device behavior or physical piano latency. Owner review and release/deployment decisions remain pending.

## Flow V2 F3A verification

The approved slice covers deliberate pedal/button continuation in Continuous Practice, initial/finite/Repair manual Ready, three audio-clock quarter pulses and an engraved stationary 3-2-1 marker. Capture excludes preparation; authored expected attacks and scoring credit formulas are unchanged. Regression coverage includes duplicate pedal/button requests, retained originals, stale/rejected starts, Stop, disconnect/ownership loss, suspended audio, expired duration and stable notation across countdown in both clefs. Existing hosted Bonus, Review/Repair, A1 and import tests remain part of verification. Physical piano latency/comfort and actual screen-reader use require owner acceptance. Focused compatibility verification passes **73 files / 806 tests**. Accepted full `pnpm verify` passes **311 files / 4,480 tests**, with lint (0 errors / 1 existing acoustic cleanup-ref warning), TypeScript and production/PWA generation (35 precache entries / 8,125.25 KiB). Logs and the complete 27-file review are in `.dev/flow-v2-f3a/verify-accepted.log`, `focused-final.log` and `handoff.md`. Existing jsdom Canvas/media and build-size/plugin warnings remain.

Chrome 155.0.8059.85 passes **63 main layout captures / 24 observation groups** in `.dev/flow-v2-f3a/browser-run-8f0lkD/`, plus **2 captures / 3 observation groups** in `extra-browser-run-9UBZqP/`. Both runs have zero runtime exceptions; the main run has no document horizontal overflow. The exact main JS SHA-256 `b41ddef4b32cd645f80c312e35337c3f0eb1615aa6407d9549b0b1df458ed596` matches the final build. Real scheduled clicks and sampled visual 3-2-1 are checked with Chrome output muted: observed cue delay was 20.0-30.7ms after scheduled beats in this run, not physical latency certification. Preparation MIDI attacks do not lock the source. Pedal continuation retains one context/provider subscription and stable notation. The actual Manual V2 route, finite treble with reduced motion, Stop, real AudioContext suspension and provider disconnect/reconnect pass. Offline controlled reload and native-summary PDF generation pass (80,707 bytes / one page object); PDF text extraction/rendered-page inspection were not performed.

Screenshots were inspected at 1280x800 and narrow sizes: the stationary thin line and number sit at the first engraved-note X and retain visible notation. Current/upcoming staffs fit the Chromebook Focus view. Inherited normal/phone vertical-scrolling and Mobile update-badge overlap limits remain; twelve main findings record row containers below the viewport rather than horizontal overflow. Screen-reader use, actual piano/device latency, installed Chromebook PWA activation and piano-distance comfort remain physical owner checks. Full details, final asset hashes and failed preliminary harness attempts are retained under `.dev/flow-v2-f3a/`.


## Flow V2 F1/F2 — implementation verification

This checkpoint covers engraved cursor placement and fixed one/two-measure presentation only. Coverage includes `melody-reading-position.test.ts`, `melody-reading-layout.test.ts`, `components/melody-reading-measure.test.tsx`, `components/melody-active-score.test.tsx`, `components/melody-session.test.tsx` and `staff-builder/notation/render-staff-builder-measure.test.ts`. Cases exercise real engraved onsets for every existing rhythm template and both clefs; rests, final-note travel, invalid/stale geometry; compact signature/ledger-note bounds; current/upcoming/completed roles without replacing SVG nodes; and unchanged Ready, two preparatory beats, MIDI/audio ownership, native timing, results and explicit Try Another.

Focused Melody/shared-renderer verification passes **26 files / 313 tests**, followed by a session-only recheck of **1 file / 56 tests**. Final `pnpm verify` passes **310 files / 4,468 tests**, lint, TypeScript and the production/PWA build; the command exits 0. The PWA retains **35 precache entries / 8,122.05 KiB**. Final log: `.dev/flow-v2-implementation/verify-accepted.log`. Existing acoustic-hook cleanup-ref, jsdom Canvas/media, plugin-timing and large-chunk warnings remain. The complete 16-file change inventory is `.dev/flow-v2-implementation/handoff.txt`.

Production Chrome **155.0.8059.85** passes **43 layout captures / 17 recorded observation groups**, with zero runtime exceptions, in `.dev/flow-v2-implementation/browser-run-dW16t9/`. The script `.dev/flow-v2-implementation/browser-qa.mjs` uses a disposable profile, loopback serving, real AudioContext/IndexedDB and explicitly synthetic Web MIDI delivered through the existing provider. It covers 1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768, plus 1280px Focus/Mobile Play and active resize. Ready/count-in preserves the score's offset inside its session and both row heights at every size. Score identity, SVG/notehead nodes, AudioContext and provider MIDI subscription stay stable through ticks and the measure boundary. Finite Results, Try Another → Ready and audio closure on Finish pass. A controlled service-worker offline reload permits native Ready/count-in and saved Finish with exact program definitions retained. The accepted bundle SHA-256 is `0ba96b6affe8e54deeda81b194a1fbbb41e48ebcbf9ef3f1c3b070a6b0698faf`.

Screenshot inspection distinguishes musical ink from SVG text layout bounds. At 1280×800, Focus shows both complete staffs and note glyphs with 18px spacing; their staff-line bounds are y=332.5–404.5px and y=638.69–710.69px. Mobile Play also shows both measures' notes/signatures, although its second white canvas extends below the viewport and the existing deferred Update ready badge obscures a short right-hand staff segment. Normal laptop views require vertical scrolling to see the second staff. Initial 320px/375px Ready views, including Focus, do **not** show both staffs at once; the second requires vertical scrolling. There is no document horizontal overflow in the captures. The nine recorded layout findings describe row containers extending below the 1280px viewport, not failed lifecycle assertions or proof that every view fits both staffs.

The actual acknowledged native-summary PDF is **80,605 bytes / one page object** (`native-summary.pdf` in the successful run). PDF header/page structure and print-DOM text were checked; PDF text extraction and rendered-page inspection were not performed. Provider listener identity does not introspect React consumer identity, and synthetic MIDI does not certify physical timing. Real MIDI-piano timing, piano-distance reading comfort, touch/assistive technology and installed Chromebook PWA acceptance remain owner checks. Historical results below remain unchanged. F3 automatic phrase continuation, new MIDI guards, package/version/What's New and import/persistence changes remain outside F1/F2.

## Manual V2 usability checkpoint — owner review

Coverage includes the shared default-off preference, authored-order Select All/Clear All, empty queue prevention, unavailable/incompatible repertoire, Start-time detached music, stale lookup cancellation, final fundamental acknowledgement, manual Finish/Skip, distinct native stopped/interrupted/completed outcomes, A1 versus Rolodex Retry and full-queue versus single-attempt reporting. Focus regressions include fresh mounts, target acknowledgement, intervening keyboard interaction during saves and no refocus on ordinary native updates.

`.dev/manual-v2-usability-browser-qa.mjs` extends the existing production daily-repertoire QA using disposable profiles, loopback-only serving, real IndexedDB/AudioContext and explicitly synthetic Web MIDI. It adds a nine-exercise manual queue, measured document geometry at 1280×800, Focus/Mobile Play, mobile overflow checks, actual individual/full/mixed PDFs, manual replay/save failures, neutral outcomes and offline service-worker reload. Generated evidence stays under `.dev/qa-runs/manual-v2-*`. Physical Chromebook/piano latency, screen-reader acceptance and installed-PWA shell behavior still require owner testing; browser emulation is not that acceptance.

Final focused verification passes **42 files / 464 tests** (`.dev/manual-v2-focused.log`). Full `pnpm verify` passes **307 files / 4,433 tests**, lint, TypeScript and a fresh production/PWA build (`.dev/manual-v2-verify.log`), with 35 precache entries / 8,116.49 KiB. Existing acoustic-hook cleanup-ref lint, jsdom Canvas/media, plugin-timing and large-chunk warnings remain. The local sandbox bundle reports build revision unavailable; baseline HEAD `05e88307f441d445da8db0fc1fb5bfe468a674e6` was checked independently. No dependencies, package version, What's New, musical policy or persisted/import schemas changed.

Chrome **155.0.8059.85** passes **19 scenario groups / 48 layout captures**, with zero runtime exceptions, in `.dev/qa-runs/manual-v2-tPqUlc/`. At 1280×800 the document is the scroll owner; manual setup, active work, all nine target boundaries, final summary and repertoire Ready retain **x=40px / width=1185px**, despite scrollbar appearance changes. These ordinary manual views have no nested vertical scrollers. The 320px summary fits the 305px client area with a classic scrollbar. Focus/Mobile Play, independent A1/Rolodex save failures, frozen concurrent edits, neutral outcomes and offline manual launch/Finish pass. Final compatibility passes four observation groups in `.dev/qa-runs/checkpoint5-keyboard-th76V8/`, including daily/manual V2, strict V1 import and a one-page V1 PDF, keyboard choice, denied MIDI and standalone defaults.

Actual PDFs are **1 page** for exercise 9's open target-reached snapshot, **4 pages** for the completed nine-fundamental summary, **2 pages** for the manual fundamental plus completed/stopped repertoire summary, and **2 pages** for the existing daily mixed summary. These are deliberately small synthetic exercises, not reproductions of the owner's exact PDFs. Extracted PDF text and all seven rendered manual report pages were inspected. Native open-attempt wording remains distinct from terminal queue outcomes; no blank report pages or missing evidence appeared. Visual QA found the dark document background extending below short non-repertoire reports; a print-only root/body white-background rule in the approved stylesheet corrects it, and the final browser harness asserts both print backgrounds. The complete changed-file summary is `.dev/manual-v2-review.json`; cumulative source/test review is `.dev/_git-diff.txt`.

## v2.9.22 release preparation — Checkpoint F

F starts from clean committed `d0e4a5efa5340bb7ac8b778e29ca75b320727e32`, version 2.9.21. The candidate changes package version to **2.9.22**, app-update catalog/tests and seven documentation files only. No dependencies, lockfile, scoring, native evidence, persisted schemas, MIDI/audio owners or PWA lifecycle change. Announcement sequence 17 preserves the previous 16 records; acknowledgement remains startup-only, with the existing storage-failure and rollback behavior.

Checkpoint E already verified Actions #123 and the served baseline revision under 2.9.21. That is historical evidence, not proof that the future candidate’s Ubuntu build or deployment will pass. Physical MIDI timing, piano-distance reading and installed Chromebook PWA activation remain pending. Leave Automatic Qualification OFF during initial physical QA; no synthetic browser result enables real-user qualification. The detailed 20–25-minute script and worksheet are `.dev/checkpoint-e-piano-worksheet.txt`.

F focused release/update, App, build-identity and service-worker tests pass **9 files / 90 tests**. Final `TZ=UTC, CI=true pnpm verify` passes **306 files / 4,410 tests**, plus lint, TypeScript and a fresh production/PWA build. Installed Windows Node **24.18.0** / pnpm **11** were used with process-local dependency recreation disabled and offline package commands; no installation occurred. Logs: `.dev/release-f-focused.log`, `.dev/release-f-verify-final.log`.

The first full run passed 4,409 tests and failed the unchanged `staff-builder-copy-score.test.tsx:71` focus assertion (expected the fallback textarea to own focus). This intermittent failure was also observed during D validation. Its isolated recheck passed **1 file / 4 tests**, followed by the successful full run without changing any clipboard source or assertion. Initial failure and recheck remain in `.dev/release-f-verify.log` and `.dev/release-f-clipboard-recheck.log`. Existing warnings remain: one acoustic-hook cleanup-ref lint warning, jsdom Canvas/media notices, and large-chunk/plugin-timing notices.

Fresh production Chrome **155.0.8059.85** passes **6 scenario groups / 6 layouts**, with zero runtime exceptions, in `.dev/qa-runs/release-f-H0XDHx/`. It verifies displayed v2.9.22, exactly the new notice after a dismissed 2.9.21 notice, Got it/Close acknowledgement across ordinary revisits, first-use latest-only behavior, no modal reopened by mode navigation, and service-worker offline reload. The isolated profile creates no Rolodex database or physical-acceptance setting. Dialog bounds pass 1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768; Chromebook and narrow screenshots were inspected. Narrow content scrolls inside the existing dialog. No real-user data was touched. Browser evidence: `.dev/release-f-browser-results.json`.

The first smoke invocation mistakenly preceded a successful new build after the failed verify; it encountered the old 2.9.21 artifact and correctly timed out waiting for the new notice. It is retained as `.dev/release-f-browser-stale-build.json`, not counted as candidate evidence. The successful run uses fresh index SHA-256 `568ebc9279bf05cb83c1ba667e79ac36b2e50ca55050506db6f84f97ae98c466`.

Main JS is **1,207,537 bytes**, VexFlow **1,119,962 bytes**, below the unchanged per-file PWA ceiling; precache is **35 entries / 8,110.63 KiB**. The local bundle honestly displays “build revision unavailable” where checkout metadata is inaccessible; existing build tests verify known, dirty, mismatched and missing revision behavior independently of the package version. This does not certify the future Ubuntu Actions run or deployed/installed Chromebook PWA. Owner physical acceptance, release operations and deployment remain pending. Earlier counts and at-the-time review/commit statements below are historical evidence.

## Piece Practice keyboard and recording presentation

Pitch-first Piece Practice follows the existing lesson keyboard convention: connected MIDI hides the virtual keyboard by default; disconnect restores the automatic fallback until the player explicitly chooses Show or Hide. The choice survives target progression, ordinary status refresh and Mobile Play without replacing the input owner. Hidden Mobile Play keyboards reserve no empty keyboard row. The prominent room-audio action delegates to the existing recorder's opt-in/stop/resume methods; no microphone is requested on render. Recording details is a keyboard-accessible link that scrolls and transfers focus to the existing playback/download controls. Skip Target remains an explicit secondary action below the score with unchanged grading and timing.

Regression coverage includes connection/default/override transitions, one input tree, unchanged virtual and physical MIDI evidence, recording start/stop/resume/finalization availability, and details focus. The production-browser harness `.dev/piece-ui-ci-browser-qa.mjs` uses an isolated profile, synthetic MIDI and Chrome's fake microphone with native MediaRecorder; it captures Chromebook 1280×800 and five additional sizes. This verifies presentation and routing, not physical instrument or microphone quality. CI diagnosis and the separate test-only correction are documented in `.dev/ci-122-review.txt`; no dependency, version or workflow change accompanies this UI work.

Combined validation passes **4 focused files / 142 tests** and full `pnpm verify` under **TZ=UTC, CI=true: 306 files / 4,408 tests**, including lint, types and production/PWA build. Chrome **155.0.8059.85** passes six scenario groups and six responsive layouts in `.dev/qa-runs/piece-ui-ci-a1NLRT/`, with no runtime exceptions. The hidden-keyboard Mobile Play score occupies its full content height and the details panel follows without overlap; keyboard activation, native recording/track release, denied microphone recovery and offline service-worker reload pass. Main JS is `index-DVIPDFR-.js` (1,206.29 kB); precache retains 35 entries / 8,109.41 KiB. Existing acoustic-hook lint, jsdom Canvas/media, large-chunk/plugin-timing and local build-revision notices remain. The 320px document minimum plus scrollbar retains its existing 15px client overflow. Local Windows Node 24/UTC success does not certify Ubuntu Node 22 Actions; the owner-controlled push must produce an actual green workflow.

## Practice Rolodex D validation

D tests extend the existing native validation fixtures and IndexedDB transaction test double. Coverage includes exact clean-run predicates, partial chords, timing uncertainty, interrupted/count-in-only/empty music, target fingerprints, device/policy acceptance, three independent runs, delayed contradictory evidence, later-local-day retention, midnight/DST/timezone boundaries, reactivation, bounded summary/pinned retention past 64 native records, restored history, migration, quota/commit failures, concurrent updates and Retry idempotency. Real browser transactions remain required in addition to the test double.

`.dev/rolodex-d-browser-qa.mjs` uses a disposable Chrome profile and production build. Simulated acceptance is explicitly named `SIMULATED-QA-ACCEPTANCE-ONLY` in that isolated profile; it never sets owner-browser acceptance. The script exercises provisional default-off performance, three clean runs, later-day retention, failed progress persistence/Retry, reactivation/failed retention, target changes, version-2 backup and schema-1 compatibility, followed by C's mixed-lesson scenarios, six viewports, offline service-worker reload and actual combined PDF output. Physical comfort, input/output latency, screen-reader acceptance and installed-PWA shell acceptance remain owner tasks.

Physical acceptance checklist: use the real piano and normal audio output on the intended browser/device; study in Ready without a clock; test 3/4, 4/4 and compound 6/8 at 40, 60 and 120 quarter BPM; include eighth/sixteenth passages, chords, repeated pitches, rests and internal ties. Compare comfortable on-time playing with deliberately early/late, wrong, omitted and extra attacks. Check disconnect/background interruption, Replay identity, separate save Retry, and piano-distance readability. Do not enable qualification if timing classifications are inconsistent. After acceptable results, deliberately select the tested MIDI device and confirm physical QA in the Rolodex disclosure. Only future matching runs qualify; three clean runs still require a later-local-day retention performance. Reassess after hardware/browser/audio changes.

Final D verification passes **16 focused files / 177 tests** and full `pnpm verify` passes **306 files / 4,405 tests**, including lint, TypeScript and a fresh production/PWA build. Logs are `.dev/rolodex-d-focused.log`, `.dev/rolodex-d-verify.log` and its extracted build section `.dev/rolodex-d-build.log`. One earlier full run failed an unchanged Staff Builder clipboard-focus test; its focused rerun passed **1 file / 5 tests**, followed by the successful full run without changing or weakening that assertion. Existing acoustic-hook cleanup-ref lint, jsdom Canvas/media, large-chunk/plugin-timing and unavailable local build-revision warnings remain.

Chrome **155.0.8059.85** passes **18 D/mixed-lesson scenario groups and 30 layout captures**, with zero runtime exceptions, in `.dev/qa-runs/rolodex-d-CtgoEi/`. All six requested viewports are covered. Actual IndexedDB transactions verify the version-1 database upgrade without rewriting legacy entries on read, independent progress failure/Retry and versioned backup restoration. The production service worker supports offline reload with retained preferences/passages. Simulated clean arrivals use the native audio clock and an offset within the unchanged on-time window; this is functional routing evidence, not physical latency acceptance. The existing 320px document minimum plus classic scrollbar still produces 15px client-area overflow, equally with repertoire disabled and enabled.

The actual `combined-summary.pdf` has **two pages**, both text-extracted and visually inspected after Windows PDF rendering. Fundamental evidence, completed repertoire and two distinct stopped replays remain separate; no clipped performance block or blank final page appears. This concurrency scenario deliberately changes the saved prescription after lesson launch: incompatible newer progress is correctly absent from the frozen lesson report. Main JavaScript is `assets/index-BE9i_LSF.js` (1,204.47 kB); VexFlow remains 1,119,962 bytes. The PWA precaches **35 entries / 8,107.72 KiB**, with unchanged per-file limits. The tested production index SHA-256 is `1098b7a277b7251243aef69952435a6cfed9e93318063529ae81679c330f5c6c`.

Final-build compatibility passes **14 A1 scenario groups / six layouts** (`.dev/qa-runs/continuous-a1-r4Wa1t/`), **13 standalone Rolodex groups / six layouts** (`.dev/qa-runs/rolodex-b-zXoos9/`), and **four daily/manual-V2/V1/keyboard observation groups** (`.dev/qa-runs/checkpoint5-keyboard-fapMrq/`), all without uncaught application exceptions. The Rolodex compatibility harness only adapts its database probe to the schema upgrade and its expected acknowledgement wording; musical assertions are unchanged. A separate focused production Chrome run (`.dev/qa-runs/rolodex-d-print-raHDXD/`) verifies an actual two-page combined PDF containing **1/3 acknowledged qualifying runs** and native A1 evidence, with an explicitly simulated acceptance context restricted to that disposable profile.


## Daily lesson repertoire C validation

C uses the existing installed dependencies only, with process-local `pnpm_config_verify_deps_before_run=false`, `pnpm_config_update_notifier=false` and `npm_config_offline=true`. Focused tests cover preference opt-in/failure/no-write-on-load; instrument/profile/status/notation eligibility; priority/recency order; immutable launch prescriptions; final V2 acknowledgement gating; A1 save Retry versus Replay; independent date Retry through final review; neutral skipped/unperformed outcomes; and combined printing.

Production-browser QA is `.dev/repertoire-c-browser-qa.mjs`, with isolated Chrome profiles and synthetic records under `.dev/qa-runs/repertoire-c-*`. It uses native IndexedDB transactions and AudioContext with synthetic Web MIDI, six required viewports, separate persistence failures, source/collection changes, deterministic selection, offline service-worker reload and a combined-summary PDF. Existing A1/Rolodex and V1/manual-V2 lesson QA scripts provide compatibility coverage. No owner browser records are used. Physical timing, real-piano comfort and screen-reader acceptance require separate owner testing.

Verification logs, browser result JSON, actual PDFs/rendered page evidence and the complete unstaged CxR remain under ignored `.dev` paths. Exact final counts and limitations accompany the owner-review report.


Final C verification: **11 focused test files / 95 tests**; full `pnpm verify`: **303 files / 4,352 tests**, with successful lint, typecheck and fresh production/PWA build. Existing acoustic-input hook lint warning, jsdom canvas/media limitations, large-chunk/plugin-timing warnings and unavailable local build revision remain. Main/vendor JavaScript are 1,185,297 / 1,119,962 bytes; 35 PWA precache entries total 8,088.91 KiB, within the existing per-file ceiling.

Chrome 155.0.8059.85 mixed-lesson QA passed 14 grouped scenarios with 30 screenshots across the six required viewports and zero runtime exceptions. Standalone A1 passed 14 groups / six viewports; standalone Rolodex passed 13 groups / six viewports. Existing daily/manual-V2/V1/Melody checks remain separate. The actual combined PDF is two pages: text extracted from the PDF and both Windows-rendered pages inspected; white background, distinct native attempts, and no clipped performance blocks. At 320px, the preexisting 320px document minimum plus a 15px scrollbar causes the same overflow with repertoire disabled and enabled.

The initial A1 browser regression exposed a QA injector assumption: wall-clock timers delivered approximately 160ms early relative to AudioContext. The ignored QA script now schedules synthetic arrivals against the authoritative audio clock; its existing early/late/wrong/missing assertions and all product thresholds remain unchanged. Final mixed-lesson QA also asserts ten matched/on-time synthetic attacks. This establishes routing and assessment behavior, not calibrated physical piano latency.

## Practice Rolodex B validation

B uses installed dependencies only, with process-local `pnpm_config_verify_deps_before_run=false`, `pnpm_config_update_notifier=false` and `npm_config_offline=true`. This suppresses pnpm's automatic dependency recreation without installation or repository configuration changes.

Focused tests cover immutable source/range/policy, declared/Unknown instrument defaults, explicit cross-instrument opt-in, unavailable acoustic/unsupported musical execution, duplicate identity and overlapping ranges, optimistic edits, invalid/corrupt records, bounded transaction plans, import collisions, manual save acknowledgement and Retry, native player prescription handoff, and separate Rolodex acknowledgement Retry. Existing A1 and Staff Builder tests run alongside them. Native IndexedDB completion/rollback, MIDI routing and audio lifecycle require production-browser evidence in addition to unit tests.

`.dev/rolodex-browser-qa.mjs` uses a disposable Chrome profile and synthetic full-score library under `.dev/qa-runs/rolodex-b-*`. It exercises manual save/find/native A1 execution, Replay identities, source rename/edit/delete, backup restoration and duplicate/conflict handling, failed native writes and atomic batch rollback, explicit violin-to-piano opt-in, unsupported-meter gating, background/device interruption and service-worker offline persistence. Six viewports are 1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768. Logs/results stay under `.dev/rolodex-*`. Synthetic MIDI establishes routing and lifecycle behavior, not physical timing accuracy or piano-distance comfort.

Owner physical acceptance: save a real two-measure passage under Piano, reconnect a physical keyboard, study Ready, play through mistakes, replay, reload the library, and confirm the same passage/BPM remains after changing its original source. Confirm hardware latency and notation comfort separately. B does not claim violin/ocarina acoustic execution, mastery or daily-lesson integration; separately authorized C validation is described above.

Final B verification: **16 focused test files / 208 tests**; full `pnpm verify` **298 test files / 4,321 tests**, including typecheck, lint and fresh production/PWA build. Chrome **155.0.8059.85** passed **13 Rolodex scenario groups** with six-viewport save/library/Ready evidence (`.dev/rolodex-browser-results.json`, `.dev/qa-runs/rolodex-b-QUNXyd/screenshots/`). The A1 regression passed **14 scenario groups / six viewports** (`.dev/continuous-browser-results.json`, `.dev/qa-runs/continuous-a1-DJkiaw/`). Existing lesson/manual-V2/V1/Melody browser regression passed four observation groups (`.dev/qa-runs/checkpoint5-keyboard-nIPPuM/results.json`). These successful runs recorded no uncaught application exceptions.

Main JS is **1,175,349 bytes**, VexFlow **1,119,962 bytes**; both remain below the unchanged 2 MiB per-file PWA limit. Production precaches **35 entries / 8,079.20 KiB** and passed service-worker offline reload with saved passages and no original piece. Existing warnings: acoustic-hook cleanup-ref lint warning; jsdom Canvas/media implementation notices; build plugin-timing/large-chunk notices. Local sandbox builds show “build revision unavailable”; HEAD was independently verified read-only. No installed-PWA/device or screen-reader acceptance is inferred.

QA harness corrections were confined to ignored scripts: the first Rolodex probe inadvertently opened an empty A1 database before its native schema owner ran; the corrected probe checks database existence first. An A1 regression reload race was corrected by waiting for a new document identity. Sandbox Chrome could not enable CDP; successful runs used the approved external execution path with disposable profiles. These failures were not bypassed by changing application assertions or musical behavior.

## Local QA directory layout

Generated browser profiles and disposable historical runs belong in `.dev/qa-runs/`. Local QA scripts use `.dev/qa-run-paths.mjs` to create unique run directories there. Source fixtures, scripts, logs, review manifests and source companions stay directly under `.dev` where applicable. The primary CxR artifact remains **`.dev/_git-diff.txt`**, with the existing `.dev/cxdu.sh` and `.dev/export-git-diff.cmd` workflow unchanged. Existing `.gitignore` rules already ignore run artifacts; this housekeeping does not change application versions or dependencies.

Historical evidence files retain their exact contents, including recorded absolute paths. **`.dev/qa-runs-relocations.json`** maps each former `.dev/<run-name>/` to `.dev/qa-runs/<run-name>/`; apply that prefix substitution when locating an old screenshot, downloaded fixture or profile. QA readers that consume recorded profile/session paths use `resolveQaPath()` from the local helper. `.dev/qa-runs-housekeeping.txt` records before/after counts, retained directories, verification and changed local scripts; `.dev/qa-runs-source.txt` contains the local-script companion. These local artifacts follow the existing ignored QA convention.

Do not move dependency stores, reusable build baselines, fixture/source directories, ambiguous fixed-name profiles or directories used by running Chrome/Node processes. The current migration leaves the active `preferred-export-interactive-cezWbw` session, `pnpm-store`, `microphone-spike`, `bundle-baseline-2.9.17`, `ledger-browser`, `ledger-chrome-profile` and `ledger-chrome-profile-2` at the `.dev` root. The microphone-spike sources, production baseline and ledger build remain reusable at their established paths; the fixed-name ledger profiles have ambiguous reuse. Future generated microphone-spike profiles also go under `qa-runs`, while its source and existing nested profiles remain untouched. Close active QA sessions before considering a later move, then add any relocation to the mapping without rewriting evidence.

A1's committed baseline is **2.9.21**, HEAD `9b08d467`; its working changes retain that version by explicit owner instruction. Earlier pending-checkpoint descriptions and counts below are historical. Report exact files/tests from a fresh `pnpm verify` in each validation handoff rather than treating an older count as current. Implementation, automated validation and physical support evidence are separate facts; the [rolling roadmap](./ROADMAP.md) preserves physical QA as a continuing lane.

## Continuous-tempo Piece Practice A1

Baseline: committed `9b08d467d07499ae6ab405fb17f81467bab63cfd`, package **2.9.21**, initially clean index/worktree. A1 deliberately changes no dependency, lockfile, package/version, What's New, canonical score schema, blocking/microphone grading, Targeted Practice, Melody scoring or Practice Sessions V1/V2 record contract. Existing suites remain compatibility checks.

Feature-local deterministic suites cover 3/4, 4/4 and grouped 6/8 count-ins/capacities/BPM/accents; original one-to-four-measure projection; inherited source context and detached frozen snapshots; rests/unisons/chords/ties and incoming-tie rejection; endpoint gaps, eighth/sixteenth spacing and one-to-one matching; early/late/on-time/uncertain/wrong/missing/extra/partial groups; fixed expectations after misses and incomplete observation boundaries. Lifecycle tests cover indefinitely untimed Ready, count-in exclusion, final association tail, ownership/connection loss, background-equivalent interruption, suspended/denied audio, cancellation during pending Start, delayed/failed start and terminal acknowledgements, same-identity Retry, new-identity frozen Replay, stale queued messages, checkpoint failure, Strict Mode mounting and cleanup. Store tests reject corrupt/oversized/inconsistent provenance, duplicate evidence, stale revisions and rewritten terminal records. Renderer tests verify full grand-staff spacing, canonical-source delegation, moving/following geometry without SVG redraw, unique descriptions and keyboard-focusable scroll regions.

Use the existing installed dependencies only. After pnpm 11 unexpectedly attempted automatic dependency recreation, the owner explicitly approved continued validation with that check disabled; no installation or upgrade was authorized or performed. Validation commands use process-local `pnpm_config_verify_deps_before_run=false`, `pnpm_config_update_notifier=false` and `npm_config_offline=true`. Focused tests pass **7 files / 85 tests**. Final `pnpm verify` passes **291 files / 4,254 tests**, lint, TypeScript and production/PWA build. Logs are `.dev/continuous-focused.log`, `.dev/continuous-verify.log` and `.dev/continuous-build.log`. Existing warnings include the acoustic-hook cleanup ref, jsdom Canvas/media notices, plugin timing and large bundles. The fresh build retains 35 PWA precache entries; main and VexFlow chunks remain below the unchanged 2 MiB per-asset limit.

`.dev/continuous-browser-qa.mjs` serves the fresh production build over loopback in an isolated Chrome profile. It seeds synthetic saved pieces only, routes synthetic Web MIDI through the real app provider, uses actual browser user gestures/AudioContext and native IndexedDB, and captures 1366×768, 1280×800, 1024×768, 768×1024, 375×812 and 320×768 layouts. The evidence manifest points to screenshots under `.dev/qa-runs/continuous-a1-*/screenshots/`. Cases include two-staff 4/4 with a partial chord and wrong/missed/early/late/extra notes, correct later attacks after misses, 3/4, compound 6/8, rests, internal ties, exact frozen Replay, failed native start/save plus Retry, background interruption, MIDI loss, original measures 59–60, four-measure following, bounded native retention, source deletion after launch, legacy pitch-first and service-worker offline reload. Synthetic routing proves implementation behavior; it does not validate physical piano latency, Chromebook/tablet hardware, touch ergonomics, screen-reader use or an OS-installed PWA shell.

Physical acceptance remains with the owner:

1. Connect the real MIDI piano, select a familiar two-staff saved piece, and prepare measures 59–60. Read in Ready for a minute; verify stationary music and no clicks or scoring.
2. At 40, 80 and 120 quarter BPM, check the 4/4 and 3/4 count-ins and an uninterrupted passage with a deliberate miss followed by correct later notes.
3. In 6/8, verify exactly two dotted-quarter pulses per bar and the displayed dotted-quarter equivalent.
4. Play block chords, simultaneous staves, repeated pitches and an internal tie. Hold a note across a later repeated expectation; verify no fabricated attack. Confirm incoming-tie guidance.
5. Deliberately play early, late, a different pitch and a note in a rest; compare result notes and per-measure counts to what was actually played. Treat browser timing thresholds as provisional.
6. Replay several times; verify fresh Ready and independent attempts with identical source, range, tempo and policy. Reload and inspect acknowledged local history.
7. Stop, background the tab, unplug MIDI and exit; verify silence, truthful incomplete results and no automatic resumption. Use Retry after a storage failure and verify it remains the same performance.
8. At piano distance, confirm that both staves, upcoming notes, ledger lines, ties, bar transitions and four-measure following remain comfortable without manual bar-by-bar scrolling. Narrow displays show less look-ahead and require physical review.

## Export counters and PDF titles (pending 2.9.21 checkpoint 1)

Counter regressions cover name/format separation, shared sanitized/Unicode identities, reloads, manual high/low overrides, 000 rejection, 999 exhaustion and deliberate reuse, unavailable/corrupt/read-blocked/write-blocked storage and cross-tab re-reading. Mounted dialogs cover automatic Name changes versus explicit Number edits, storage-event refresh, retry, ordinary initiation versus native close, cancellation/denial/picker/create/write/close/extension failures, native renaming, duplicate requests and Strict Mode/unmount fences. Existing serialization, native Blob and recorder/evidence tests remain compatibility checks.

Print-title tests cover piece/preset/fallback sanitization, duplicate report suffixes, no `.pdf` or remembered PDF counter, mounted-before-print timing, afterprint/cancellation, thrown print, fallback/repeat, print-media exit, pagehide/pageshow/freeze, Strict Mode/unmount, overlapping ownership and independent application-title changes. Staff Builder library/Study View retain their shared flow; Piece Practice recovered reports and Practice Session reports have title assertions alongside existing content/options/pagination coverage. A mocked print function cannot prove Chrome's native suggested filename or saving.

Focused validation passes **18 files / 300 tests**; full `pnpm verify` passes **260 files / 3,785 tests**, plus lint, TypeScript and production build. Three new suites contribute to **56 additional tests** over the documented 2.9.20 baseline. Logs: `.dev/qol-checkpoint1-focused.log` and `.dev/qol-checkpoint1-verify.log`. Validation uses process-local `CI=true`, `pnpm_config_verify_deps_before_run=warn` and `pnpm_config_offline=true`: pnpm reports stale workspace metadata after the version bump, but existing pinned dependencies run without installation, external network access or lockfile changes. The existing acoustic-ref lint warning, jsdom Canvas/media notices and bundle-size/plugin timing warnings remain.

Local **Chrome 155.0.8059.40** passes **11 actual ordinary downloads** and **10 controlled native-save exports**, byte-identical to captured MIDI/JSON/audio Blobs or current serializers. Actual App/Strict Mode, synthetic physical MIDI, native oscillator microphone streams and real IndexedDB/OPFS streams cover all six export routes. Reload suggests 002 after 001; a manual JSON 009 makes the same-named scalar analysis suggest 010, demonstrating cross-activity identity sharing. Native cancellation/stale selection/failed close do not advance; existing explicit normal/elsewhere destination behavior and retained original Take 1 remain. Modal keyboard/focus and 44px actions fit desktop, Chromebook-sized, tablet, 375px and 320px views. Evidence: `.dev/qol-checkpoint1-download-results.json`, `.dev/qol-checkpoint1-native-results.json`, and corresponding screenshots/logs. Native Windows replacement/overwrite behavior was not repeated; picker selection is controlled in these stream tests.

Actual desktop Chrome print preview receives `bells_of_notre_dame_001` for library and Study View, `hallelujah_001` for Piece Practice, and `weekly_practice_report_001` for Practice Sessions. Native cancellation restores the original application title for each. Headless/native and separately controlled synchronous/error/fallback/unmount checks pass, with compact report-options layout checks down to 320px. Evidence: `.dev/qol-checkpoint1-print-preview-results.json`, `.dev/qol-checkpoint1-print-results.json` and `.dev/qol-checkpoint1-print-layouts.json`; per-preview data remains in its organized QA run. This validates suggested document/preview titles, not the OS PDF-save filename field, actual PDF saving or universal browser behavior.

Production inspection passes: main **1,000,972 bytes** (growth **4,234**), unchanged VexFlow **1,119,962 bytes**, with **1,096,180 / 977,190 bytes** headroom under the unchanged Workbox 2 MiB cap. React stays in one runtime, static chunk imports are acyclic, Improv and Study View stay lazy, and all application JS is present in the **35-entry** precache. Actual production service-worker offline reload restores the preferred folder and next suffix; online 001 and offline 002 OPFS score saves both match the expected **1,028 bytes**. Evidence: `.dev/qol-checkpoint1-inspection-results.json` and `.dev/qol-checkpoint1-offline-results.json`. No physical-instrument, other-browser, screen-reader or OS-installed-PWA-shell support is inferred. Source/untracked companion: `.dev/qol-checkpoint1-source.txt`; manifest: `.dev/qol-checkpoint1-review-manifest.json`. Protected housekeeping lines and historical QA artifacts are preserved.

## Violin calibration tolerance (pending 2.9.21 checkpoint 2)

Focused preference, collector, calibration/analysis, preflight, acoustic hook/Strict Mode and grading regressions cover the unchanged ±10 default; valid/invalid/blocked persistence; 1–30 step-1 native control semantics and ±1 buttons; exact signed boundaries and just-outside medians; identical measurement gates; stopped-state candidate/revision reset; preserved completed and unfinished evidence metadata; disabled listening/accepted edits; no settings-triggered microphone allocation/start; and detached setters. Existing precise v1, fixed beginner v3 and historical v2 export cases retain their shapes and meanings. V4 effective tolerances validate additively in scalar schema 1; invalid v4 metadata is rejected. Ocarina remains direct practice with its existing grading configuration.

Focused validation passes **17 files / 405 tests**; full `pnpm verify` passes **261 files / 3,828 tests**, adding **one suite / 43 tests** over owner-reviewed Checkpoint 1. Coverage also records the current effective context when analysis is enabled after a stopped adjustment. Lint, TypeScript and production build pass using the same process-local offline/warn settings, without installation, dependency/lockfile changes or external network access. Logs: `.dev/qol-checkpoint2-focused.log`, `.dev/qol-checkpoint2-verify.log`.

Actual App/Strict Mode in **Chrome 155.0.8059.40** passes native ArrowLeft/ArrowRight/Home/End and ±1 button interaction, default 10, reload persistence at 5, disabled listening edits, and a stopped adjustment to 30 with zero new streams. Native capture/detector processing of an oscillator measures approximately **+12.00 cents**, rejected at ±5, then **+26.00 cents**, accepted at ±30 while fixed tuning-quality guidance remains red. The same run rejects approximately +28 cents under Piece Practice's independent ±25 grading tolerance, exports valid scalar schema-1 v4 metadata alongside fixed v3, and confirms no ocarina calibration control. Calibration controls fit 1366/1024/375/320px; slider and adjustment buttons provide 44px targets. The 320px screenshot is visually inspected. Evidence: `.dev/qol-checkpoint2-browser-results.json`; its isolated `.dev/qa-runs/` profile contains the screenshot and scalar JSON fixture. This is synthetic browser evidence, not physical violin intonation/device support or actual Chromebook/touch/screen-reader QA.

Production inspection retains one VexFlow vendor chunk, singleton React, lazy Improv/Study View, acyclic static chunk imports and all application JS in the **35-entry** PWA precache. Current exact chunk sizes/headroom are recorded in `.dev/qol-checkpoint2-inspection-results.json`. Physical violin intonation, microphone/device accuracy and OS-installed-PWA behavior remain owner QA; a ±1 setting does not establish one-cent measurement precision. Preserve Checkpoint 1 evidence and all eight housekeeping additions above. Checkpoint 2 source/QA companion and review manifest are `.dev/qol-checkpoint2-source.txt` and `.dev/qol-checkpoint2-review-manifest.json`.

## Improv replay playhead (pending 2.9.21 checkpoint 3)

The cumulative baseline matches all 40 owner-reviewed pending files at committed HEAD `1003fa1a`, committed version 2.9.20 and pending version 2.9.21; the index is empty. The eight original housekeeping lines, including CRLF bytes, remain protected. No capture, durable Improv evidence, storage, MIDI export, detector or grading implementation changes are included. Calibration's only final delta is accessible singular “Plus or minus 1 cent”; existing pending What's New entry 16 covers all four features.

Deterministic replay regressions cover scheduler-anchor position, monotonic/invalid reads, leading/trailing silence, terminal duration, Stop/failure freeze and restart. Existing chord, release, sustain, voice-limit and capture-pause scheduling cases pass. Mounted renderer/hook/workspace tests verify indexed 512-note bounds, zero per-frame queries or React commits, ten-Hz archived slices, 12/6-second windows and the 80% threshold, unchanged saved trail lengths, reduced-motion updates, navigation disable/restore, selected-take fencing, replacement/collection/background/departure/Strict Mode/unmount cleanup, stale callbacks and unchanged collection JSON. Existing full capture/MIDI/export histories remain compatibility checks.

Final combined focused validation passes **46 files / 1,178 tests**. Full `pnpm verify` passes **262 files / 3,843 tests**, with lint, TypeScript and production build; Checkpoint 3 adds **one suite / 15 tests** over Checkpoint 2. Logs: `.dev/qol-checkpoint3-focused.log`, `.dev/qol-checkpoint3-replay-focused.log` and `.dev/qol-checkpoint3-verify.log`. Process-local offline/warn dependency settings avoid installation, network or lockfile changes. The existing acoustic-ref lint warning, jsdom media/Canvas notices and bundle/plugin-timing warnings remain.

Actual local **Chrome 155.0.8059.40**, App/Strict Mode and native HTMLAudio samples verify short/40-second takes, visible cursor position against the read-only transport, automatic scrolling, Stop/restart/natural completion, reduced motion, transport failure, replacement/deletion/collection switching/navigation and an actual capture with an intentional Pause/Resume break. That captured break is absent once from replay duration; MIDI/JSON bytes match before/after replay and original Take 1/history retain their identities. Six layout checks cover 1366, 1024, 768, 375 and 320px plus 200% CSS reflow; cursor geometry stays visible and note output bounded. Desktop/320px screenshots are visually inspected; CSS reflow does not establish actual browser-zoom/device support. Evidence: `.dev/qol-checkpoint3-browser-results.json`, isolated screenshots under its `.dev/qa-runs/` profile.

Dense native-sample startup can fail when rapid releases/pedal cleanup precede HTMLAudio startup. The unchanged adapter/transport reports failure, freezes the cursor and restores navigation; this is recorded rather than treated as successful audio playback. Dense 512-note visualization and reduced motion are checked with Prelude's existing volume=0 setting, retaining the actual scheduler. No sample-accurate acoustic alignment, subjective listening, physical piano, physical Chromebook/touch or screen-reader support is inferred.

Production inspection passes: main **1,007,290 bytes**, lazy Improv **115,975 bytes**, unchanged Study View **7,053 bytes** and VexFlow **1,119,962 bytes**. Main/VexFlow headroom remains **1,089,862 / 977,190 bytes** below the unchanged 2 MiB cap. Singleton React, acyclic static chunk imports, vendor preload and lazy Improv/Study View remain, with all JS in the **35-entry** PWA precache. Actual production offline reload opens saved Take 1, loads lazy Improv and local piano samples through the service worker, moves/completes/restarts/stops the replay cursor, and leaves native IndexedDB records/chunks byte-equivalent. Evidence: `.dev/qol-checkpoint3-inspection-results.json` and `.dev/qol-checkpoint3-offline-results.json`; the 375px production screenshot is inspected. An OS-installed PWA shell and physical audible alignment remain owner QA.

Final checkpoint/source inventory and complete untracked-source companion are `.dev/qol-checkpoint3-review-manifest.json` and `.dev/qol-checkpoint3-source.txt`. The established CxR path stays `.dev/_git-diff.txt`; earlier review artifacts and the reviewed baseline copy remain intact. All three checkpoints remain unstaged/uncommitted for final owner review.

## Preferred Export Folder (pending 2.9.20)

Clean baseline `e0c4f237b4d71b05fdbbe700e5edf588b96bcd69`, committed 2.9.19. Focused tests pass **33 files / 798 tests**; `pnpm verify` passes **257 files / 3,729 tests**, including **3 new files / 51 additional cases**, lint/types/build. The approved package-version bump invalidates pnpm's workspace metadata; validation uses process-local `CI=true`, `pnpm_config_verify_deps_before_run=warn` and `pnpm_config_offline=true`. This permits checks using the repaired pinned dependencies without implicit installation, downloads or lockfile edits. Evidence: `.dev/preferred-folder-focused.log`, `.dev/preferred-folder-verify.log`.

Ten mounted keyboard correction cases verify direct synchronous picker invocation with edited filenames and the original Blob, duplicate-submission fencing, explicit normal delivery, unconfigured/unsupported fallback, denied/prompt/stale/pending access and native cancellation/failure without automatic downloading. Real Chrome Input.dispatchKeyEvent checks confirm Enter in the filename field preserves active user activation, a focused Download Normally button uses only normal delivery, unavailable access refuses implicit delivery, and unsupported/unconfigured states download normally. Permission/API failure states remain controlled test inputs; this is not new native OS overwrite evidence.

Regressions cover the independent database identity, opaque handle selection/reload, current permission rechecks on cached handles before reuse without startup prompts, explicit renewal/forgetting, clone/storage failures, late/blocked database opens, unsupported/restricted APIs, native cancellation and rejected/stale startIn, exact supported extension proposals/refusal, captured Blob bytes, write/close failure and cleanup, rapid clicks, Strict Mode/unmount fences, keyboard focus and background shortcut isolation. Native integration covers score JSON, MIDI, committed backup JSON, room audio, Piece Practice segments and Acoustic Analysis notices; musical evidence, temporary recordings/URLs, actual Take 1 identity and departure guards remain intact. App tests verify Settings does not remount hosts or lose retained builder/recording guard state. Mocked picker tests cannot prove native overwrite behavior or disk durability.

Preserved **owner-operated Windows Chrome 154** native QA already PASSED. The owner explicitly accepted replacement, verified isSameEntry and directory membership, observed original **388 bytes truncated to 0 before application writing**, then successful write/close and exact **404-byte** readback. Node independently compared final bytes/hash. Declining replacement and canceling Save As preserved the earlier original fixture. Full raw event JSON was not supplied; owner-reported dialog/API observations and independent disk checks are labeled separately. Evidence: `.dev/preferred-export-final-handoff.txt`, `.dev/preferred-export-final-native-browser.json`, `.dev/preferred-export-final-native-disk.json`. This destructive native QA is not repeated during implementation. It establishes consent and successful completion on that setup, not atomic replacement or restoration after failure; current UI discloses the limitation before selection and on failures.

Implementation **Chrome 154** QA passes **10 recorded byte-identical exports** spanning all six pathways, including Unicode score naming, Improv MIDI/backup/room audio, piano/violin/ocarina microphone containers and both scalar-analysis branches. This uses the actual App/controllers, synthetic MIDI and a real oscillator microphone stream. Picker selection is controlled; actual IndexedDB structured cloning/reload of an OPFS directory handle, real OPFS write/close/readback, current Settings controls and modals are exercised. Settings opens/closes without replacing the active score DOM. Native top-layer modality blocks background focus, including after picker failures. Tab/Shift+Tab/Enter/Escape/focus return and dialog bounds pass at 320px/375px plus larger sizes. Inspected 320px screenshots show readable wrapped content and scrollable export actions without internal horizontal overflow; pre-existing page overflow behind Staff Builder is outside this modal change. Controlled canceled/stale/close-failing picker cases request no automatic normal download, and explicit Save As elsewhere omits startIn. Forget restores the ordinary-download-only dialog. No runtime exceptions were recorded. Evidence: `.dev/preferred-folder-browser-results.json`, `.dev/preferred-folder-settings-320.png`, `.dev/preferred-folder-dialog-320.png`.

A separate unmodified Chrome API probe accepts all six helper-generated MIME/extension proposals (including `.prelude.json`) through format validation; a deliberately invalid extension produces TypeError. No target is selected or written. Headless AbortError results are used only for option validation, never as overwrite evidence. Evidence: `.dev/preferred-folder-format-results.json`.

The final emitted production build passes worker-cached offline startup, IndexedDB preference restoration with no startup picker call, and one additional exact **1,028-byte** OPFS score save through the controlled native selector. All loaded application JS responses come from the service worker. Evidence: `.dev/preferred-folder-offline-results.json`. This is actual offline UI/storage/stream behavior, not a second native Windows overwrite test. Desktop local-directory permission expiration/renewal after app restarts, other browsers, physical ChromeOS/Android devices, screen readers/touch keyboards, physical instruments and OS-installed PWA shell interaction remain owner QA; no broad File System Access support guarantee is made.

Production inspection passes: main **996,738 bytes**, unchanged VexFlow **1,119,962 bytes**, with **1,100,414 / 977,190 bytes** headroom under the unchanged Workbox 2 MiB cap. All JS chunks are precached in the unchanged **35-entry** strategy, React remains a singleton, static chunks are acyclic and Improv/Study View remain lazy. Evidence: `.dev/preferred-folder-inspection-results.json`. Existing warnings remain; no application tests are weakened.

## App-controlled download naming (committed 2.9.19; historical validation)

Verified clean committed **2.9.18** at `20f9e0f543fa72a23000274ff06b63d63612b6a5`. Focused file/dialog, Staff Builder, Improv, Piece Practice, Acoustic Analysis, app-update/App and PWA/configuration regressions pass **127 files / 2,183 tests**. Full `pnpm verify` passes **254 files / 3,678 tests**, including **46 new cases**, lint, types and production build. Logs: `.dev/download-focused.log`, `.dev/download-verify.log`.

Tests cover NFC Unicode/combining marks, unsafe/control characters, empty/activity fallbacks, UTF-8 length bounds, exact extensions, default 001, reserved 000 and manual 001-999. Mounted dialogs preserve a captured Blob through filename edits/parent changes, trap focus, restore the opener, cancel on Escape, block invalid numbers and retain exports after failure/retry. Snapshot regressions compare Staff Builder canonical text, Improv MIDI bytes and full JSON against unchanged serializers; collection/take identity remains unchanged. Acoustic snapshots survive later collected evidence without regeneration. Native `.webm`/`.m4a`/`.ogg` segments deliver the same Blob while preserving preview URLs and temporary-audio guards. Strict Mode/unmount recording cleanup remains covered; jsdom's zero-delay selection-event tasks are drained before asserting no leaked capture intervals. Repeated/failing delivery and post-unmount URL cleanup are exercised.

Production inspection passes: main **982,028 bytes** (growth 6,148), unchanged VexFlow **1,119,962 bytes**, with **1,115,124 / 977,190 bytes** of headroom under the unchanged 2 MiB cap. All application chunks remain in the **35-entry precache**, imports/preloads resolve, React remains one runtime and the static chunk graph is acyclic. Improv/Study View remain lazy. Evidence: `.dev/download-inspection-results.json`. Only existing acoustic-ref lint, jsdom Canvas/media and over-500-kB chunk warnings remain. No package installation or external network is used.

Local **Chrome 154.0.8037.98** QA downloads **10 actual files** across all six export paths, including Unicode score filenames, two Staff Builder exports, MIDI, collection JSON, Improv room audio, piano/violin/ocarina microphone recordings and both scalar-analysis branches. Downloaded bytes match their existing serializer or captured immutable source Blob exactly. Synthetic physical-MIDI events exercise Pause/Resume and a later take without changing original Take 1. Native oscillator microphone streams produce real Chrome WebM containers; this is not physical-instrument/acoustic fidelity certification. Cancel keeps audio and requests no file; repeated dialogs reset to 001. Keyboard Tab/Shift+Tab, Enter submission, Escape and focus return pass. Dialog bounds/44px buttons pass at 1366, 1024, 768, 375 and 320px; its inspected 320px screenshot has no internal horizontal overflow. Existing page-layout issues behind the modal are outside this change.

A separate emitted-production smoke passes offline service-worker reload and an **11th actual score download**, byte-identical to the canonical source. Main/vendor assets load from the worker; required lazy chunks are present in cache. Headless facilities do not certify OS-installed PWA download UI, ChromeOS/physical hardware, other browsers, actual touchscreen/mobile-keyboard behavior or screen readers. Native `.m4a`/`.ogg` mappings are tested deterministically; this Chrome browser generated WebM. Evidence: `.dev/download-browser-results.json`, `.dev/download-offline-results.json`, `.dev/download-dialog-320.png`, and ignored QA/new-source companion `.dev/download-source.txt`. All profiles/downloads remain inside `.dev`; the app never changes global download settings or acquires folder permission.

## VexFlow vendor chunk (committed 2.9.18; historical validation)

Verified clean committed baseline `604b67213533bedea5d3bffa09630fc72fdcfa99`, package 2.9.17. Focused configuration, App, notation, app-update, Staff Builder, Piece Practice, Improv and PWA regressions pass **122 files / 2,121 tests**. Full `pnpm verify` passes **251 files / 3,632 tests**, including **nine new configuration cases**, lint, types and production build. Published What's New remains at 13 historical notices; its latest notice stays version 2.9.17 and the displayed application version continues deriving from package.json.

Production artifact inspection (`.dev/bundle-inspection.mjs`, `.dev/bundle-inspection-results.json`) compares emitted JS byte-for-byte with the actual config's in-memory output and verifies package membership, all embedded fonts, one React/React DOM runtime, resolved static/dynamic imports, vendor HTML modulepreload and an acyclic static chunk graph. Actual main is **975,880 bytes** versus **2,096,576** before; dedicated vendor is **1,119,962**. Headroom under the unchanged 2,097,152-byte Workbox cap is **1,121,272 / 977,190 bytes**. All application JS chunks appear in the **35-entry** production precache; Improv/Study View remain lazy. Existing acoustic-ref lint, jsdom Canvas/media and over-500-kB chunk warnings remain; no new graph warnings are reported. Verification log: `.dev/bundle-verify.log`. No dependencies or external network are needed.

`.dev/bundle-browser-qa.mjs` passes against emitted production files in local **Chrome 154.0.8037.98**, using a fresh profile and separate origins for upgrade and uncached startup. Native 2.9.17-to-2.9.18 service-worker installation, Later, canceled/accepted Reload and saved-library preservation pass. At 4x CPU throttling, initial Free Play renders its staff and a simulated physical-MIDI note; no lazy feature executes on startup. Offline reload fetches main/vendor from the worker, and previously unopened Improv and Study View load from precache. Offline Improv Start/Pause/Resume/Stop saves locally, Piece Practice renders after Start Practice, keyboard Enter opens Study View, and all top-level mode transitions complete without runtime exceptions or missing assets. Screenshots of Free Play/Study View were inspected. Evidence: `.dev/bundle-browser-results.json`, `.dev/bundle-freeplay-cold.png`, `.dev/bundle-study-offline.png`; ignored QA source companion: `.dev/bundle-source.txt`.

Headless facilities do not test OS-installed PWA launch/update; the native production worker update was tested instead. CPU throttling is not physical Chromebook certification, and synthetic MIDI is not piano/acoustic QA. Existing fresh-install Update ready notification and desktop Free Play page overflow were reproduced identically on committed 2.9.17 and pending 2.9.18 (scroll width 1,597 versus client width 1,351 at a 1,366px viewport); they are independent follow-ups, not changed here. No startup speed comparison or other-browser/screen-reader certification is claimed.

## Improv coordinated Pause/Resume (committed 2.9.17; historical validation)

Baseline independently verified: clean HEAD `75629f8787f861ebc726e1af2708c581b3d31424`, committed version 2.9.16. Focused validation passes **35 files / 738 tests** across Improv journal/persistence/timing/replay/export/timeline/native-audio/workspace, Free Play, MIDI provider/raw/diagnostic/useMidi, shared Piece Practice recording/capture/controls/MIDI recording and What's New. Full `pnpm verify` passes **251 files / 3,623 tests**, including **81 new cases**, plus lint, type checking, production build and **34-entry PWA precache**. Main JS is 2,096,576 bytes (2,096.57 kB), leaving only **576 bytes** below the unchanged 2 MiB per-file cap; the lazy Improv chunk is 113.66 kB. Future eager additions need renewed budget checks or separately scoped code splitting. Only the pre-existing acoustic-ref lint, jsdom Canvas/media and bundle-size warnings remain. Logs: `.dev/improv-pause-focused.log` and `.dev/improv-pause-verify.log`. Commands use existing dependencies with `pnpm_config_verify_deps_before_run=false`; no installation or external network is needed.

Deterministic tests cover both activities, one continuous number, multiple/leading/long pauses, frozen clocks, immutable paused raw MIDI, FIFO cross-channel/equal-pitch ghosts, velocity-zero releases, missing/unmatched releases, sustain observations, timing anomalies and open-pause Stop. Version-2 JSON/record controls round-trip while legacy version-1 remains compatible; malformed/reordered controls are rejected. Checkpoint tests gate Resume on durable authorization, retain/retry quota failures at pause/request/ack/effective cutover, recover a safely classified lease-expired prefix and prohibit silently resumed history. Forty-second paused lease renewal, paused raw backlog and 512-cycle control limits remain bounded. Replay excludes 10,000 paused system messages before scheduling; MIDI binary decoding checks compressed durations, ordered generated pause/terminal cleanup and explicit pedal-restoration provenance. Saved review matches live projection without raw mutation.

Native-recorder fakes cover delayed/inconsistent acknowledgments, unsupported methods, thrown calls, timeout, twenty-minute wall limit while paused, independent microphone/track loss with healthy MIDI, coordination failure, Stop during transitions, source/background/owner loss, stale callbacks and finalization/cleanup. Mounted tests cover keyboard Pause/Resume/departure focus, save failure/Retry, frozen/continuing staff, Stop while paused, unmount/Strict Mode and existing native-audio/MIDI independence. Existing burst regressions retain bounded React commits; paused context is still journaled and consumes the same safety budgets.

`.dev/improv-pause-browser-qa.mjs` exercises actual App/Strict Mode, the single provider, native Chrome IndexedDB and native MediaRecorder using synthetic physical-MIDI messages and an oscillator microphone stream. It passes keyboard Pause/Resume, chords/rolled/held/repeated attacks, release/sustain continuity, 402 paused raw messages, frozen musical timer/staff, resumed silence scrolling, two-pause Stop without fictitious Resume, saved Take 1 keyboard Home/End, replay start/stop, paused source loss/reconnection freeze, independent microphone failure followed by MIDI-only Resume, native pause coordination failure, Stop during delayed native Pause/Resume, and real version-2 JSON download/restore of six histories into six distinct restored histories. Downloaded WebM has the native EBML header and preview works. A synthetic native sample decodes to 1.38 seconds versus approximately 1.362 seconds observed active audio; this single QA measurement is not synchronization/fidelity certification or a product conversion/export feature.

Accessibility-tree image/slider labels and keyboard focus were checked. Visually inspected screenshots at desktop and 320px show readable note placement and controls. Layouts 1366x768, 1024x768, 768x900, 375x812 and 320x780 have no page-wide overflow; Stop/Resume fit above the fold at normal scale. Compact help keeps the taller staff partly visible at 320px (top about 578px), with ordinary internal/page vertical scrolling for lower content. At 200% CSS reflow, normal vertical scrolling is necessary. No runtime exceptions. Evidence: `.dev/improv-pause-browser-results.json`, `.dev/improv-pause-1366.png`, `.dev/improv-pause-320.png`; source/changed-file companion: `.dev/improv-pause-source.txt`. Browser profiles/downloads remain inside `.dev`.

Owner QA still required: physical piano note/pedal timing across Pause/Resume (especially missing releases/equal-pitch overlap), microphone permissions/fidelity, actual browser zoom, screen readers, touch devices, Safari/Firefox/mobile native formats and multi-tab/browser-crash/quota behavior. Deterministic IndexedDB failures/recovery are not real quota/eviction/crash validation. Paused microphone remains acquired and temporary audio is lost on reload; audio/MIDI native/storage transition edges are approximate. The observed audio wall span includes breaks and is not decoded duration. Unknown initial keys/pedal state remains unknown, and deterministic FIFO does not prove physical voice identity. No transcription, grading, WAV/MP3, permanent audio or new permissions are claimed.

## Improv rolling performance staff (committed 2.9.16; historical validation)

Pure timeline tests cover empty/leading/trailing silence, chord versus rolled attack timing, repeated/channel-overlapping FIFO releases, velocity zero, missing/unmatched releases, CC64 display interpretation, full MIDI pitch/key spelling/ledger/octave-displacement geometry, frame-clock regressions, Phase 4 timing compatibility, interruptions, fresh/first-take isolation, 15-minute runs, high-frequency non-note input and bounded live/review windows. Mounted SVG tests verify blue frame-driven movement without React commits, retained release history, threshold scrolling, terminal freeze, no late attacks, dense detail caps, reduced motion, Strict Mode teardown and saved slider/buttons/selection reset. Workspace tests use the real provider/journal/persistence fake to verify only accepted messages, final safety-limit events, immutable `loadTake` review without writes, and original-first history after later takes. Existing room-audio independence/guards remain covered.

Focused validation passes **31 files / 600 tests**. Full `pnpm verify` passes **250 files / 3,542 tests**, including **58 new regression cases**, plus lint, type checking, production build and **34-entry PWA precache**. Main JS is 2,095.93 kB and the lazy Improv chunk is 97.17 kB; the unchanged 2 MiB per-file cap still has limited headroom. Only the pre-existing acoustic-ref lint, jsdom Canvas/media and bundle-size warnings remain. Native local Chrome with actual App/Strict Mode, IndexedDB and MediaRecorder passes empty ready state, attacks/releases, chords/rolled attacks/repetitions, extremes, silence scrolling, Stop/interruption/reconnection freeze, a 200-attack/400-message burst, immutable saved-window review, original Take 1 after Take 2, Home/End time navigation, opt-in room-audio Start/Stop and accessible image/slider semantics. Screenshots were visually inspected. Layouts 1366x768, 1024x768, 768x900, 375x812, 320x780 and 200% CSS reflow show no page-wide overflow; primary recording controls fit the normal viewport, and the staff fits during recording at the tested sizes. At 200% CSS reflow normal vertical scrolling is needed. No runtime exceptions. Evidence: `.dev/improv-rolling-browser-results.json`, `.dev/improv-rolling-desktop.png`, `.dev/improv-rolling-320.png`, `.dev/improv-rolling-focused.log` and `.dev/improv-rolling-verify.log`. Source companion: `.dev/improv-rolling-source.txt`. Run with `pnpm_config_verify_deps_before_run=false` to prevent automatic dependency refresh; no dependencies or external network access are needed. Physical keyboard timing, actual pedal acoustics, real hardware throughput, screen readers and actual browser zoom remain owner QA. Display trails are approximate observed key-down intervals; dashed frozen trails lack recorded releases, and no inferred musical rests/beats/measures are supplied.

## Staff Builder quality-of-life (committed 2.9.15; historical validation)

Focused regressions cover direct saved-ID Study View, exact saved score/context/ties/annotation print projection, no editor/practice/storage-write side effects, sort/focus restoration, recovery drafts and missing/corrupt/unsupported/unavailable snapshots. Lock cases cover default/unlock behavior, pending pitch integrity, same-turn stale MIDI/rolled input, queued update fencing, all editor mutation families, Undo/Redo preservation, locked inspection/navigation, Strict Mode/unmount, disabled virtual pointer/keyboard controls and unchanged departure confirmation. Existing Staff Builder, Study View, Piece Practice, provider MIDI, storage and app-update tests run together. Final focused validation passes **110 files / 1,670 tests**. Full `pnpm verify` passes **248 files / 3,484 tests**, including **38 added regression cases**, plus lint, types, build and **34-entry PWA precache**. Main JS is 2,095.40 kB and the existing Study View loads in a 7.04 kB precached chunk; the unchanged 2 MiB per-file cap still has limited headroom. Only the pre-existing acoustic-ref lint warning, jsdom Canvas/media notices and bundle-size warning remain. Logs: `.dev/staff-builder-qol-focused.log` and `.dev/staff-builder-qol-verify.log`. Validation uses existing dependencies with `pnpm_config_verify_deps_before_run=false` to prevent pnpm from automatically reinstalling them after the package version bump; no dependency/lockfile changes or external network access. Earlier release counts remain historical.

`.dev/staff-builder-qol-browser-qa.mjs` uses installed local Vite/Chrome with actual App/Strict Mode and an EventTarget MIDI input. No dependencies are installed and external HTTPS is blocked. It checks library Study View/printing options/Enter/Escape/focus with unchanged storage, held pre-lock note plus rolled note-on/note-off/sustain sequences through the real provider, native pointer activation on a disabled virtual key and notation, unchanged locked storage, Unlock/resumed input, guarded library return, new-piece default and Free Play mode navigation. The lock fits 1366x768, 1024x768, 768x900, 375x812 and 320x780, plus 200% CSS reflow, with at least a 44px target. At 320px the pre-existing 320px minimum page width is 15px wider than the scrollbar-reduced client area; the lock still fits and does not extend the 320px page. Result: `.dev/staff-builder-qol-browser-results.json`; no runtime exceptions.

Manual owner QA remains: real piano note-on timing around Lock, held notes/release/sustain and rolled chords, sound/device hotplug, touch hardware, screen-reader announcements and actual browser zoom, other browsers, offline Study View after an installed PWA update. Before locking, capture pitches remain transient until committed; locking preserves them only for that mounted editor session, without claiming they were saved. Unlock before capture-position/pass changes, validation/Save or Undo/Redo. Measure browsing is blocked if pending pitches would otherwise move to another onset; Study View/scrolling remain usable. Reload/mode change/Practice return starts a fresh unlocked editor; editor Study View retains the lock. No physical MIDI or audible audio validation is claimed by simulation.

## Improv temporary room audio Phase 6 (committed 2.9.14; historical validation)

Final validation passes **33 focused files / 722 tests**, then full `pnpm verify`: **248 files / 3,446 tests**, lint/types/build and 33-entry PWA precache. Phase 6 adds **42 cases** (28 room-audio, 14 mounted workspace), with existing recording/tuner/MIDI/guard/storage/JSON/replay regressions preserved. Only existing acoustic-ref lint, jsdom Canvas and bundle-size warnings remain. Main JS is 2,096.86 kB, just below the unchanged 2 MiB Workbox cap; the lazy Improv chunk is 87.99 kB. Logs: `.dev/improv-phase6-focused.log` and `.dev/improv-phase6-verify.log`.

`improv-room-audio.test.ts` adds 28 deterministic cases with injected native-recorder and track-owner dependencies. They cover explicit audio-only permission, denied/missing/unsupported capture, canceled/late permission, source eligibility changes, recorder-start-before-MIDI, final chunks, empty audio, independent failure, interruption, actual MIME/extension naming, retained-audio guards, delayed download cleanup, hard byte bounds, duration limits, stale callbacks and teardown. The mounted workspace suite adds 14 cases (51 total) covering permission-free MIDI-only Strict Mode, combined capture, finalization independent of MIDI save, no audio in JSON, replacement protection, explicit discard and subsequent MIDI-only Take 2, pending-permission source loss, background/freeze/pagehide/device/consumer loss, audio-aware departure and audio failure with continuing MIDI. The App exclusion test awaits its real lazy module before asserting hosted-session exclusion, avoiding a cold-compilation race without changing the assertion.

Local `.dev/improv-room-audio-browser-qa.mjs` mounts actual App/Strict Mode and uses native Chrome IndexedDB/MediaRecorder with an injected oscillator MediaStream. It checks permission-free MIDI-only capture, audio preparation/Start/Stop/final chunk, native preview/pause and a downloaded WebM EBML header, protected departure, explicit discard, simulated denial/MIDI-only recovery, ready-stream cleanup on departure, native keyboard Enter/Escape and 1366×768, 1024×768, 768×900, 375×812, 320×780 plus 200% CSS reflow. Native preview controls also fit 768/375/320 widths without overflow. Result: `.dev/improv-room-audio-browser-results.json`; no runtime exceptions. This is native browser recorder validation with a synthetic source, not a permission-prompt or physical piano/microphone fidelity test. Actual browser zoom, screen readers, Safari/Firefox/mobile formats and physical microphone dynamics remain manual.

Audio is temporary and absent from IndexedDB/JSON/PWA caches. MIDI durability/eviction/recovery guarantees are unchanged. Audio defaults off for every later take; download initiation leaves protection active until explicit discard. Timing offsets are browser-observed and approximate, and recorder spans are not verified decoded duration. Retained chunk data is capped at 16 MiB, with a shared 20-minute/14-MiB stop threshold; oversized final chunks are reported/refused whole, retaining a usable prefix where possible. Browser buffering and incoming-chunk allocation cannot be bounded by the application.

## Improv playing-first workspace Phase 5 (committed 2.9.13)

Final correction coverage adds `improv-file-browser.test.ts`: deterministic fake timers verify one-second URL retention, immediate synchronous-failure cleanup, repeated download release and cleanup after initiating-component unmount. Coordinator and mounted workspace regressions verify that Stop/interruption clears held-note presentation, post-terminal messages cannot repopulate it or extend the journal, the unsaved-backlog limit clears feedback, and a subsequent take gets fresh live feedback. Presentation uses only accepted events during recording; raw evidence and persistence contracts are unchanged.

Correction validation passes **3 focused files / 56 tests** (download resources 5, coordinator 14, mounted workspace 37), then full `pnpm verify`: **247 files / 3,404 tests**, lint/types/build and 33-entry PWA generation. Eight new cases supplement strengthened existing interruption/backlog regressions. Only the existing acoustic-ref lint, jsdom Canvas and bundle-size warnings remain. Logs: `.dev/improv-phase5-corrections-focused.log` and `.dev/improv-phase5-corrections-verify.log`. Earlier Phase 5 counts/browser results below precede these corrections; no new native-browser or hardware validation is claimed.

`improv-workspace-session.test.ts` tests feature-local coordination against the actual journal, persistence adapter and dependency-free IndexedDB fake. `components/improv-workspace.test.tsx` mounts the real workspace/provider with deterministic transport callbacks, real feature persistence and injected sample voices. Coverage includes both activities, empty/numbered takes, explicit selected-source filtering, raw bytes/pedal preservation, key-aware display, durable acknowledgment versus pending state, quota retention/retry, interruptions, consumer replacement, Strict Mode/unmount, departure choices/focus, first-take deletion/tombstones, rename/deletion, reopened handles, incomplete evidence, MIDI/JSON URL cleanup, validated fresh-history restore and file errors, replay stop/background/navigation/unmount/failure. Provider ownership notification and App hosted-session exclusion/navigation ordering have focused regressions. Legacy MIDI, Free Play, Piece Practice, Staff Builder and persistence suites remain compatibility checks.

The repository-local `.dev/improv-workspace-browser-qa.mjs` runs actual App/Strict Mode and native Chrome IndexedDB with an EventTarget physical-MIDI simulation. Its isolated profile, downloads and results stay inside `.dev`; it uses installed Chrome/Vite only, blocks external HTTPS and installs nothing. It covers Start/Stop, reload/reopen, first/later takes, source loss, fresh-history JSON restore, native downloads, replay startup/cancellation, guarded departure, native keyboard controls/disclosure, accessibility-tree labels, desktop/Chromebook/tablet/375px/320px layout and 200% CSS reflow. CSS reflow is separate from actual browser zoom. Results are `.dev/improv-workspace-browser-results.json`. Synthetic hardware and headless audio are not physical-device or audible-fidelity validation.

Focused Phase 5 validation passes **25 files / 609 tests**. The new coordinator suite has **12 tests**, mounted workspace **36 tests**, provider **11 total (2 added)** and App **15 total (1 added)**: **51 new regression cases**. Existing Phase 1?4, MIDI, Free Play, Piece Practice/Staff Builder persistence and app-update coverage make up the remainder. Logs: `.dev/improv-phase5-focused.log`/JSON, `.dev/improv-phase5-verify.log` and `.dev/improv-phase5-browser.log`. A 200-event raw burst causes no immediate React commit while all events survive save; a 2,049-event burst explicitly interrupts at the 2,048-event pending limit and retains that entire prefix for Retry.

Final Phase 5 `pnpm verify` passes **246 files / 3,396 tests**, lint, type-check, production build and PWA precache generation (33 entries). Only the existing acoustic-ref lint warning, jsdom Canvas notices and large-bundle warning remain. Improv loads as a separate 75.43 kB chunk; the main chunk is 2,096.37 kB, narrowly below the unchanged 2 MiB Workbox per-file limit, so future changes must continue checking this budget. No new warnings remain. Chrome records no runtime exceptions, verifies native keyboard dialog Tab/Escape, and measures recording-control text contrast at 6.42:1. At 320?780 the recording staff ends at 763.8px; setup/review and 200% CSS reflow use ordinary vertical scrolling.

Pending manual checks: real keyboard/device hotplug, dense chords/repetitions and pedal, user-gesture/audio fidelity, screen readers and actual zoom, real multi-tab lease/conflict/quota/eviction/crash/recovery and independent MIDI player import. No room microphone or permanent audio support is claimed. Browser-local storage is evictable; committed-prefix recovery does not guarantee the pending suffix.

## Improv playback and exports Phase 4 (committed 2.9.12)

Five new suites cover pure receipt-timing projection/uncertainty and descriptive metrics; JSON exceptional-number round trips and complete collection history validation; collision-safe atomic restore and transaction rollback; independently decoded type-0 MIDI headers, tempo, absolute-rounded ticks, channel lengths, simultaneous/repeated messages, full CC64, SysEx/omissions and long-delta padding; and injected-clock replay/polyphony/FIFO/velocity/sustain/cancellation plus actual sample-adapter mocks. `improv-test-fixture.ts` creates authoritative loaded evidence through the real journal/store and existing dependency-free IndexedDB fake. No fake represents actual hardware timing, audio fidelity or permanent disk retention.

Focused regressions include all Phase 1–3 Improv/MIDI suites, existing grand-piano/musical-event playback and Piece Practice/Staff Builder persistence. Run package commands with `$env:pnpm_config_verify_deps_before_run='false'` to avoid automatic dependency refresh; no install/network access or Husky bypass is needed. Validation logs are `.dev/improv-phase4-focused.log`/JSON and `.dev/improv-phase4-verify.log`.

Phase 4 focused validation passes **15 files / 364 tests**. The five new suites contribute **112 tests**: timing/metrics 27, JSON/restore 36, SMF 16, replay 22 and piano voices 11. Existing regressions contribute 252: journal 74, library 38, adapter 27, raw input 21, provider 9, useMidi 24, Piece Practice persistence 39, Staff Builder storage 8, grand-piano 2 and musical-event playback 10. These are automated synthetic results; no real device, browser-audio or DAW validation is implied.

Full Phase 4 `pnpm verify` passes **244 files / 3,345 tests**, lint, type-check and production build. Only the pre-existing acoustic acknowledgment-ref cleanup warning, jsdom Canvas notices and >500 kB bundle warning remain (application JS 2,094.76 kB). No new warnings or regressions were found. Validation used existing installed dependencies with automatic pre-run installation disabled for the commands.

Pending manual QA: actual browser audio/user-gesture rejection, rapid same-pitch/polyphonic/pedal passages and release cutoffs; real-device browser background/navigation/disposal behavior; real keyboard event timing; MIDI import in independent DAWs/players including SysEx, long gaps and generated terminal cleanup; actual download/file restore workflows; native multi-tab restore collisions, quota/rollback, reload and storage eviction. Phase 4 supplied no room audio, microphone permission, external MIDI output or Improv screen; Phase 5 now supplies the workspace. Synthesized replay and SMF are projections; JSON is the original-evidence backup. Browser-local storage remains evictable.

## Improv local take library Phase 3 (committed 2.9.11)

`features/improv/persistence/improv-indexeddb.test.ts` exercises the actual IndexedDB implementation through a dependency-free request/transaction fake with structured clone, serialized competing transactions, injected request/commit errors, delayed completion and rollback. It covers Start/first identity, empty/interrupted takes, monotonic cross-handle allocation, duplicate Start, rename isolation, explicit confirmed take/collection deletion and tombstones, bounded listings/allocation, raw bytes/CC64/encodings/nonfinite timestamps and context, async mutation fencing, chunk sequencing/watermark agreement, exact retry, competing ownership, silence liveness, partial/incomplete recovery, missing versus observed terminal boundaries, late writer rejection and corrupt/incompatible records. Reopened fake database handles share committed records; this is synthetic persistence evidence, not an actual browser restart.

`features/improv/improv-take-persistence.test.ts` connects the real Phase 2 journal and Phase 3 store/adapter. It covers idle cancellation, periodic silent checkpoints, native transaction completion acknowledgment, bounded multi-chunk flush and large single messages, all CC64 values/repeats, selected-device interruption without releases, caller-reported background/owner loss, Stop/disposal during writes, quota/unavailable/lost acknowledgments, explicit retry without duplication, exact backlog interruption, explicit over-budget refusal and expired/recovered ownership. Existing journal/raw/provider/useMidi and Piece Practice/Staff Builder persistence suites remain compatibility coverage.

```powershell
$env:pnpm_config_verify_deps_before_run='false'
pnpm.cmd exec vitest run src/features/improv/persistence/improv-indexeddb.test.ts src/features/improv/improv-take-persistence.test.ts src/features/improv/improv-take-recorder.test.ts src/components/midi/midi-raw-input.test.tsx src/components/midi/midi-provider.test.tsx src/hooks/use-midi.test.ts src/features/piece-practice/persistence/piece-practice-runs.test.ts src/features/staff-builder/persistence/staff-builder-storage.test.ts
pnpm.cmd verify
```

Use existing dependencies; the command-local pnpm setting avoids automatic pre-run installation without repository config changes or Husky bypass. Final Phase 3 validation passes **8 focused files / 240 tests**: IndexedDB library 38, persistence adapter 27, journal 74, raw input 21, provider 9, useMidi 24, Piece Practice runs 39 and Staff Builder storage 8. Full `pnpm verify` passes **239 files / 3,233 tests**, lint, type-check and build. Only existing acoustic-ref lint, jsdom Canvas and large-bundle warnings remain; no new warnings/regressions. Logs: `.dev/improv-phase3-focused.log` (plus JSON) and `.dev/improv-phase3-verify.log`.

Pending real-browser QA: IndexedDB denial/quota and low-storage behavior; reopening after reload/browser restart; abrupt termination between requests and transaction completion; two actual tabs racing allocation, liveness/recovery and confirmed deletion; throttled/background/frozen tabs and changed system time; storage clearing/eviction; upgrade/versionchange behavior. Physical MIDI throughput/timing, browser navigation guards and display remain future workspace/hardware work. Native transaction completion is not a promise of permanent disk retention. Test fakes intentionally serialize all transactions and do not model every browser event-loop or durability behavior.

## Improv performance journal Phase 2 (committed 2.9.10)

`features/improv/improv-take-recorder.test.ts` covers explicit Start/Stop including empty takes and silence, first terminal boundary/idempotence, rejected transitions and no implicit resume, new-controller identity, unknown initial keys/controllers and no fabricated releases. Deterministic raw fixtures cover channels/velocities, both release encodings, chords/repeated/unmatched notes, all 128 CC64 values with repeats, other/system/malformed/unavailable messages, equal/regressing/nonfinite/negative timestamps, unverified clock domains and numeric pre-Start/post-Stop relations. Deeply frozen snapshots remain independent of caller mutations and subsequent appends.

Selected-source exclusion, separate disconnect observations, reconnect without fallback/resume, caller-reported lifecycle loss, clock/owner mismatches and non-advancing transport sequence are covered. Exact event/byte boundaries and oversized metadata/message/connection failure preserve the prefix without eviction. Bounded immutable cursor reads preserve contiguous take-local sequence separately from owner sequence gaps and do not imply durable save acknowledgment. No browser listener, recorder UI or storage is mounted; real selected-input readiness, visibility/owner-loss wiring, allocator pressure and hardware throughput require later integration/hardware testing.

Run the journal and Phase 1 compatibility suites with existing dependencies only:

```powershell
$env:pnpm_config_verify_deps_before_run='false'
pnpm.cmd exec vitest run src/features/improv/improv-take-recorder.test.ts src/hooks/use-midi.test.ts src/components/midi/midi-provider.test.tsx src/components/midi/midi-raw-input.test.tsx
pnpm.cmd verify
```

The command-local pnpm setting prevents its automatic pre-run dependency-install path; it does not change repository configuration or bypass Husky. Final Phase 2 validation passes **4 focused files / 128 tests**: journal 74, raw input 21, provider 9 and useMidi 24. Full `pnpm verify` passes **237 files / 3,168 tests**, lint, type-check and build. Only existing acoustic-input cleanup-ref lint, jsdom Canvas and large-bundle warnings remain; no new warnings/regressions. Logs: `.dev/improv-phase2-focused.log`, its JSON report and `.dev/improv-phase2-verify.log`. Browser-local persistence and nonfinite-safe exports remain future contracts, not tested implementations.

## Raw MIDI transport Phase 1 (committed 2.9.9)

`components/midi/midi-raw-input.test.tsx` mounts the real shared provider/owner with deterministic MIDI ports and clocks. It covers frozen copied bytes and source metadata, receipt observation before data access, channel/velocity and both release encodings, all 128 CC64 values plus repetitions, repeated notes and equal/regressing timestamps, system/short/non-note messages, missing/unreadable/truncated/malformed payloads and anomalous timestamps. It checks single-source raw filtering alongside unchanged aggregate normalized behavior, availability loss without substitution, hotplug/reconnect, unavailable identities, current callbacks/selection, consumer replacement/unmount, stale attachment callbacks, Strict Mode, permission failure/retry and late permission completion. High-frequency non-note delivery does not rerender the consumer/context. Existing provider/useMidi, MIDI Diagnostic, Free Play, Melody and Piece Practice suites remain regression coverage; physical timestamp fidelity, high-rate hardware input and browser-specific device identity remain unverified. This is transport coverage, not evidence of an implemented recorder, permanent take storage or acoustic accuracy.

Validation uses existing dependencies only. pnpm 11's automatic pre-run install check attempted an install and aborted before Vitest; command-local `pnpm_config_verify_deps_before_run=false` avoids that install path without changing repository configuration or bypassing Husky. No dependency installation or network access is authorized for this phase. Final fresh counts are recorded in the handoff.

Phase 1 final validation: the new raw-input file passes 21 tests; the affected MIDI/Diagnostic/Free Play/Melody/Piece Practice/native-recording set passes 12 files / 379 tests. Full `pnpm verify` passes 236 files / 3,094 tests plus lint, type-check and build. Existing warnings remain: the acoustic-input cleanup-ref lint warning, jsdom's unimplemented Canvas context and Vite's large bundle notice. Logs: `.dev/improv-phase1-focused.log` and `.dev/improv-phase1-verify.log`. Tests use mocked MIDI and do not establish physical timestamp accuracy or device-specific behavior.

## Provisional ocarina fingering 2.9.8

Pre-commit durability regression investigation: the completion-store fake appends records synchronously but returns a Promise. The session acknowledges the final revision from that Promise, then removes `beforeunload` protection in a React passive effect. An instrumented isolated run reproduced the saved label appearing while the old session listener still protected unload; asynchronous `act` around completion flushed the save update and effect cleanup, leaving zero listeners. The completion/restart test now awaits that action while preserving its saved-label and `defaultPrevented === false` assertions. Production guards, unfinished/failed-save protection, unsaved-audio protection and dependencies are unchanged. The test and production durability logic already existed in committed 2.9.7; installed React 19.2.4, Vitest 4.1.10, Testing Library React 16.3.2 / DOM 10.4.1 and jsdom 29.1.1 match the unchanged committed lockfile. Diagnostic traces are in `.dev/completion-unload-mutation-trace.log` and `.dev/completion-unload-mutation-fixed-trace.log`; instrumentation was removed from the test. Follow-up validation passed five consecutive isolated runs (1 test file, 1 passing / 88 skipped each), the affected file (1 file / 89 passing tests), and full `pnpm verify` (235 files / 3,073 passing tests, lint/type-check/build passing with the existing warnings). No Husky bypass or dependency reinstall was used; the owner-staged 2.9.8 index was preserved.

Model tests independently assert all thirteen concert-pitch mappings and twelve stable hand/thumb/subhole identities, deep immutability, low A4/B4/C5 subholes, D6/E6 thumb releases, F6 left pinky, derived instructions and no fabricated accidentals. Context and component tests cover fresh/stale/uncertain/absent readings, expected/live independence, score-aware enharmonic labels, accessible FRONT/BACK descriptions, unavailable dashed states and no physical-coverage/acceptance claims. Mounted Piece Practice covers instrument-specific rendering, unchanged violin preflight/guide, ocarina target advancement and normal completion, one existing capture owner, native recording finalization/playback/download, unchanged scalar schema/calibration policy and report output without fingering evidence. October 10, 2026 validation: focused affected suites **6 test files, 189 passing tests**; full `pnpm verify` **235 test files, 3,073 passing tests**, lint/type-check/build passing. The unchanged acoustic-input hook has one existing lint warning; build retains its large-chunk warning. Dependencies were restored from the repository-local pnpm store in explicit offline mode (529 reused, zero downloads) after an automatic refresh's registry attempts were blocked.

`.dev/ocarina-fingering-browser-qa.mjs` adapts the existing Strict Mode mounted-session approach: actual session/acoustic hook and stabilizer, controlled observations, native Chrome synthetic getUserMedia/MediaRecorder. All profiles, logs, screenshots and results stay in this repository; browser external hostnames are blocked, and the result asserts zero external application requests. `.dev/ocarina-fingering-browser-results.json` records **14 passing scenarios**: 1366×768 desktop, 1280×720 Chromebook-size, 768/375/320 widths, 200% CSS reflow and effective 683px viewport, keyboard Tab/Shift+Tab/Enter/Space disclosure and Stop Listening, accessible diagram descriptions, visible hole-state text, non-color distinguishability, 16.97:1 light-hole/surface contrast, independent fresh/stale suggestions, native recording finalization/playback/download/cleanup, unsupported authored E♭5 and normal completion. Expected instructions, FRONT and both BACK thumb holes fit the desktop/Chromebook viewport. Smaller screens stack below notation; vertical scrolling is expected. A scoped body minimum correction eliminates the existing 15px classic-scrollbar overflow while this ocarina guide is mounted at 320px.

Automated synthetic success does not validate the owner's instrument, acoustics or manufacturer chart. Owner QA remains: actual 200% browser zoom, real Chromebook/Android/Firefox/Safari, installed PWA/navigation chrome, enlarged fonts and long targets, screen-reader descriptions/announcements, touch use, and actual audio fidelity/downloads. Verify the actual booklet/model and subhole placement; play A4/B4/C5, D6/E6/F6 with an independent pitch reference and varied breath pressure, and confirm the diagram never claims actual coverage or written-duration success. See [OCARINA_FINGERING.md](./OCARINA_FINGERING.md).

## Playing workspace cleanup 2.9.7

Mounted session tests verify violin/ocarina progress and live pitch before notation, recording/details/export afterward, a single unchanged capture owner and equivalent keyboard ordering. Existing native recording, analysis exports, MIDI progression, Targeted Practice, recovery and App guards remain covered. Compact recording notice tests cover active/finalizing/retained, armed, failure and limit states without duplicate numeric announcements. Diagram tests verify every rendered landmark on all strings, narrowing semitone gaps and expected/live alignment; the 32 mappings and live freshness rules remain unchanged. Options start closed and are opened before exercising string/sticker/alternate controls.

Local Chrome QA uses the mounted session and actual acoustic hook, controlled pitch observations and native synthetic microphone recording. `.dev/piece-layout-browser-results.json` records desktop/laptop viewport geometry, 64px feedback, right-side versus stacked layout, 200% CSS reflow/effective viewport, keyboard disclosures, stale clearing and retained downloads/track cleanup. This is separate from physical violin, audio fidelity, screen-reader and actual browser-zoom QA. App/navigation chrome, unusually long labels, smaller laptop heights and enlarged system fonts can require scrolling. Preserve the existing 320px body-minimum baseline on Windows scrollbars; verify real mobile layouts manually.

## Advisory violin fingerboard 2.9.6

Focused model tests cover all 32 supplied string/offset combinations, open-string/fourth-finger alternatives, explicit string overrides, unsupported ranges, proportional spacing, continuous frequency movement and conservative harmonic suppression. Context tests retain the exact shared pitch-panel freshness boundary. Mounted component tests cover score-spelled flats, stickers, distinct shapes, unavailable states and selection persistence. Mounted Piece Practice exercises target advancement and live pitch independently, stale/silent clearing, the previous accepted-target acknowledgment, one existing microphone owner, native recorder segment finalization/download cleanup and unchanged scalar analysis export while disclosures are closed. No chart owns grading/capture/report logic. Existing recording, capture, MIDI, analysis, session/report, Targeted Practice and App suites remain required.

Browser QA must check 1366-pixel desktop right-side placement, Chromebook-size stacking, 320-pixel narrow layout and 200% reflow alongside recording controls and large pitch panels. Exercise keyboard string/sticker/alternate controls and native Enter/Space disclosure activation, authored accidental labels and expected/live independence. CSS zoom reflow is distinct from physical browser zoom. Owner QA still requires a real violin with an independent pitch reference, open strings and low/high stopped notes, intentional alternate strings, flat/sharp pitches, noise/harmonics/silence and recording playback. Confirm the guide never claims actual fingering, calibrated physical distances or held-duration success. Screen-reader announcements, physical zoom, Chromebook/Android/Firefox/Safari and audio fidelity require device checks.

Local headless Chrome QA mounts the actual session/acoustic hook under Strict Mode, replacing only capture observations with controlled pitch while using native synthetic getUserMedia/MediaRecorder. `.dev/violin-visualizer-browser-results.json` records layout, 64px pitch fields, stale clearing, keyboard controls, native recording finalization, download availability and track cleanup. Desktop 1366/1280, stacked 768/375/320, CSS zoom 200% and an effective 683px browser-zoom viewport are checked. The existing global 320px body minimum is allowed at the 320px Windows viewport with a classic scrollbar; it can leave 15px of baseline overflow and is unchanged. This is not physical browser-zoom or real-instrument validation.

## Piano microphone companion recording 2.9.5

`piece-practice-midi-recording.test.tsx` exercises real MidiProvider/input/session owners with controlled physical messages and native recorder fakes, under Strict Mode and normally. Compare recording Off/On repeated notes, Note On zero, Note Off, chords, rolled chords, pedal events, mistakes, completion and persisted evidence. Cover one permission request, exact supplied stream, denial/retry, interruption independent of MIDI, Restart Measure continuity, explicit pause/resume, late grants and callbacks, recording limits, final chunks, piano filenames, playback/download, URL/listener/timer cleanup, recovery Off, beforeunload and Cancel/Discard for restart, Practice Again, targeted entry/return and actual App navigation. Adapter tests isolate track ownership, synchronous ending, canceled startup/watchdog, interrupted/background capture and observer exceptions. Existing acoustic Strict Mode, capture, analysis/export, report, MIDI input and Targeted Practice suites remain required.

Owner QA: Windows Chrome with a physical MIDI piano, Chromebook, Android where simultaneous MIDI/microphone support permits, Firefox and Safari where available. Use audible piano notes, dynamics, repeated notes, chords, pedal, silence and phrasing; check MIDI progression while recording and after denied permission or track loss. Verify headphones-only limitations, explicit resume after pause/backgrounding, final-note cutoff, independent segments, external-player opening of downloaded files, native MIME/extension, limits and feedback avoidance. Test keyboard controls/disclosures, narrow layouts, actual 200% browser zoom, microphone indicator disappearance on stop/navigation and Cancel/Discard for every run/mode change. Controlled browser fakes and synthetic Chrome recording do not establish real piano fidelity or device support.

Local headless Chrome QA uses real getUserMedia/MediaRecorder with Chrome's synthetic microphone and controlled physical MIDI messages, mounted under Strict Mode. It verifies opt-in-only acquisition, continuous Restart Measure, completion track cleanup, nonempty WebM/Opus bytes with matching piano filename, browser playback, native Enter/Space disclosure activation, accessible disclosure semantics, Cancel/Discard and page reflow at 320/768/1366 pixels plus CSS zoom 200%. `.dev/piano-recording-browser-results.json` records that run. Existing notation scrolling is retained; physical browser zoom, external-player opening, audible piano fidelity and device/background behavior remain manual checks.

## Optional local performance recording 2.9.4

Focused suites: recording controller and controls, Piece Practice acoustic hook/session, shared microphone capture/Tuner, App navigation, scalar analysis and reports. Check default Off, one microphone permission request, exact stream reuse, preflight exclusion, mid-practice opt-in, asynchronous final chunks, independent segments, restart/interrupt/completion boundaries, MIME/extension matching, limit overshoot, unsupported/error paths, object URL disposal and recording-Off grading/export parity. Run `pnpm verify` afterward.

Owner device QA: use Chrome desktop, Chromebook, Android Chrome, Firefox, macOS Safari and iOS Safari with violin and ocarina. Enable recording before and after entering practice. Play clear notes, scratches, bow changes, tonguing, pitch searches, silence and rests; confirm playback contains all audible events regardless of pitch detection. Confirm calibration audio is absent, Restart Measure is continuous, Stop/resume gives separate files, final acceptance can cut off the note, and no claim of written duration success appears. Download every segment, play files outside Prelude, and check actual MIME/extension, quality at requested 64 kbps, headphones and feedback prevention. Test denied permission, track end, interruption, background/screen lock, long chunks, limits, 200% zoom, keyboard and screen-reader state changes. Cancel each run/mode departure once to ensure nothing is lost, then explicitly discard. Test browser-close warning where available; mobile termination can bypass it. No audio is uploaded or restored from recovery.

## Focused Piece Practice feedback cleanup 2.9.3

Focused gate: `pnpm test src/features/piece-practice src/features/acoustic-analysis src/features/instrument-learning src/lib/audio/monophonic`, then `pnpm verify`. Regression coverage checks current/total/remaining measures (remaining includes the unfinished current measure, within the selected inclusive range), completion boundaries, signed cents versus detected Hz, stale/uncertain/absent readings, Last graded attempt and Detected frequency at graded attempt labels for lastAttempt evidence independently of live tracker readings, pitch/attack acknowledgment identity/expiry/repeated notes, cleanup, independent current-target highlights, whole-note acceptance wording, collapsed collection/export, completion disclosures, report parity, MIDI controls and Targeted Practice return focus. Native summaries need real-browser keyboard validation; jsdom assertions alone do not establish Enter/Space behavior.

Local Chrome QA: `node .dev/piece-ux-browser-qa.mjs` (repository-local ignored harness) writes `.dev/piece-ux-browser-results.json` and `.dev/piece-ux-320.png`. It exercises real VKB target transitions, repeated pitches, completion controls, native Enter/Space and Tab, accessibility-tree disclosure roles, 320/768/1366 px layouts, 200% CSS zoom reflow and stable microphone panel heights across live/uncertain/absent fixture states. This uses rendered pitch fixtures, not physical microphone evidence. The existing global 320 px body minimum can still overflow by a scrollbar width on a 320 px desktop viewport; the harness checks that this pass introduces no overflow beyond that existing minimum. CSS zoom is not a substitute for physical browser zoom or screen-reader QA.

Owner device QA: piano MIDI note-on/off and rapid/repeated/chord input; violin and ocarina quiet/re-articulation, uncertainty, both cents signs, ringing tails, Stop/resume and interruption; desktop/Chromebook/mobile portrait and landscape, actual 200% browser zoom, long accidentals/chord labels, keyboard-only disclosure/report navigation and screen-reader announcements. Confirm acceptance refers only to pitch/attack, not held duration. Check that changing targets does not move playing controls, that the newest acknowledgment wins, and that pause/restart/new run/exit clears it. Complete microphone and piano runs, inspect every collapsed section, generate/copy reports, and export scalar analysis with collection On/Off. Storage failures and unsaved analysis/focused-result notices must remain visible while disclosures are closed. Performance recording was separate from this 2.9.3 pass; its 2.9.4 QA is above.

## Violin preflight / acoustic analysis 2.9.2

**Implemented provisionally; physical QA pending.** Focused gate: `pnpm test src/features/instrument-learning src/features/acoustic-analysis src/features/piece-practice`. Full acceptance remains `pnpm verify`. Deterministic tests cover short plucks/decay, repeated compatible candidates, tuning adjustment separation, skip-all entry, tail boundaries, raw versus smoothed pitch, beginner and preserved precise settling/duration/sample gates, interpolated quantiles/MAD, exact spread/drift/tuning boundaries, clock/generation gaps, harmonic ambiguity, calibration revisions/choices, accessible preflight, grading/time isolation, final-tone leakage, collector failure isolation, actual-timestamp bins, context/visit/capture boundaries, diagnostic ring/window limits, preference, JSON validation/linkage/privacy and bounded long sessions. Existing Tuner, MIDI/VKB, V1/V2, Staff Builder, Targeted Practice and app-update suites remain regression gates.

### Owner physical procedure — required

1. On desktop, Chromebook, Android and installed PWA where relevant, record browser/device class, audio route, room/distance, violin tuning and an independent reference in private QA notes. Do not record audio. Start Listening once and test ordinary short open G3/D4/A4/E5 plucks, including ringing decay and repeated plucks. Compare Hz/cents with the independent reference; bowing remains supported. Real analyzer eligibility, not audible duration alone, determines whether enough usable evidence exists.
2. Test deliberate mistuning of both signs near the beginner 5/10/25-cent boundaries, plus larger offsets. Green means ready for beginner practice; yellow adjust tuning; red significantly off. Check automatic acceptance from agreeing estimates and advancement after 1.2 seconds even if sound stops immediately after confirmation. Off-target readings must update on the next pluck without Retry. Test tuning adjustments large enough to replace old evidence. Use Skip Calibration and Start Practice at G/D/A/E and during accepted acknowledgment; accepted strings must remain accepted and missing strings skipped. A flat baseline never shifts concert-pitch grading or changes the selected practice tolerance.
3. Try attack noise, clean fundamentals, harmonic-rich plucks/bowing, natural harmonics, genuine octaves, background noise, weak/short decay and pitch fluctuations. Usable raw estimates must update even while the smoothed tracker is acquiring. Rejected estimates must give honest persistent feedback; historical Hz stays labeled Last heard and retains its deviation color. A high-periodicity octave remains the measured octave and cannot become a baseline. Let the previous string continue ringing during acknowledgment: its unchanged tail must not certify the next string. Confirm quiet/new attack releases that boundary. A single erroneous frame cannot accept; repeated compatible short plucks may combine within the bounded three-second candidate age. Confirm 50 px notes, stable rows and no flashing warnings.
4. During preflight, confirm practice time stays zero and no note creates attempts/mistakes or feedback chirps. Sustain the last calibration tone while entering practice: no target should answer until a real quiet/re-articulation boundary. Test permission denial, Stop/start, background/interruption, and recovery. Recovery must not restore transient calibration. Verify keyboard focus, 200% zoom, portrait/landscape, text assessments and bounded screen-reader announcements.
5. Run 5-, 20- and 60-minute sessions with Analysis On and Off. Record actual observation cadence, retained bins, gaps, JS heap/resource trends, dropped frames, heat, export size and export duration. Export is disabled while capturing; Stop Listening first, then export, and also export from completed results. A limit/error must preserve earlier evidence and stop only collection. Verify Off affects neither calibration operation nor grading; only enabled collection enters the analysis bundle.
6. Inspect JSON units, A440/cents convention, raw versus tracked Hz, periodicity disclaimer, target visit/capture identities, authored spelling, attack/attempt linkage, calibration revision/retained samples, gaps and truncation. Restart Measure should create another visit, not conflate attempts. Continued sound after acceptance must not be treated as proof of the next intended note. Effective sample rate is unknown in this MVP, not guessed.
7. Explicitly upload an exported bundle to the owner's chosen external AI assistant and ask it to explain limitations and evidence without Prelude source. This is an owner action; Prelude never uploads. Confirm there are no raw waveforms, audio blobs, device names/IDs, full user agent, account/location or unrelated score text.
8. Export before Restart Piece, Practice Again, Targeted Practice, leaving or reload. Verify old analysis is not recovered from IndexedDB and that only the On/Off preference survives. Ocarina uses existing practice/analysis without a violin preflight; its provisional fingering guide contributes no grading or export evidence.

### Synthetic size characterization — not physical performance evidence

The deterministic constant-pitch test generates nominal 30 Hz scalar envelopes without running audio detection. An initial local run produced 3,000 bins / approximately 2.33 MB pretty JSON for 5 minutes, 12,000 bins / 9.33 MB for 20 minutes, and 26,211 retained bins / 20.40 MB in a simulated 60-minute session before conservative memory accounting stopped collection around 43.7 minutes. Collection+snapshot+serialization took roughly 19/79/159 ms on that test host; these are not microphone/browser/device latency claims or heap measurements. Real targets/events/windows consume extra capacity. Run `pnpm test src/features/acoustic-analysis/acoustic-analysis-export.test.ts --silent=false --reporter=verbose` for fresh measurements.

The collector's ~16 MiB allowance estimates retained row/event costs; serialized text, export clones and the browser heap are different sizes. Diagnostic reserved intervals are capped at 60 seconds, with 10 seconds protected for calibration. The ring is bounded by both four seconds and 160 observations; beginner calibration candidates by 24 observations and three seconds of age. The precise collector retains its 128-observation safety cap; the default calibration UI has no Retry button. Omitted calibration raw windows retain their summaries and explicit retained-sample counts. Threshold and budget changes require measured evidence and regression updates.

## Acoustic Piece Practice 2.9.0

**Implemented, automated coverage; physical acoustic reliability pending.** Existing Tuner extraction gate passed before Piece Practice integration: 6 files / 79 tests. The initial pure gate passed 4 files / 60 tests; later integration adds coverage, so use final handoff counts for the executed current suite. New tests cover scalar pitch math, tolerance boundaries, retained-identity safety, repeated E4, quiet and corroborated discontinuities, false rearming, clock/generation resets, half-open eligibility, unisons/chords/rolls/ties, source-specific submission/timing, configuration comparison, V1 normalization/V2 recovery, reports/copy/print, exclusive ownership and explicit microphone lifecycle. The existing MIDI/VKB/tuner suites remain regression gates. Full `pnpm verify` includes lint, type checking, all Vitest tests and the production build; do not substitute synthetic audio tests for physical evidence.

### Owner procedure — pending

Use the owner's actual **He's a Pirate (easy)** score first, especially **E4 → E4 → E4** and **G4 → G4**. That authored piece is not present as an acoustic QA fixture in this repository; synthetic repeated-note fixtures test invariants, not this instrument performance. Keep the score's authored notes, ties and focus visible. On desktop, Chromebook and Android, record browser/device, microphone/audio route, instrument model and tuning, room noise/distance, selected range/focus/tolerance, and any independent pitch reference. Record only scalar observations and written notes; do not record/upload audio for this workflow.

1. Select Microphone and each instrument label. Confirm this requests no permission. Try Both Staff on a chord, a focused staff still containing chords, a roll, a distinct overlap and an out-of-range note: Start Practice should explain the measure/range problem before permission. Choose an eligible focus/range; duplicate unisons, adjacent notes and ordinary ties should remain eligible.
2. Start Practice, then Start Listening. For violin, complete or explicitly Skip the preflight strings and Enter Piece Practice first. Give a brief quiet baseline. Sustain E4 across the three repeated targets: only one advances. Re-articulate with a clear gap, then bow restart or tonguing without full silence. Repeat G4 pairs. Record missed articulations and false duplicate attacks separately. If a weak restart is missed, test the visible brief-gap guidance.
3. On violin, test open G3/D4/A4/E5, first-position stopped notes, isolated attacks, stepwise and legato changes, same-note bow restarts, slow slides into pitch, vibrato, inside/outside tolerance, harmonics/octave errors, silence and resets. After an outside-tolerance same-note rejection, sliding into tolerance without re-articulation must not advance. A new articulation may retry.
4. On the actual identified ocarina, test isolated notes, repeated tonguing, connected/slurred notes, breath gaps, pressure bending, consistent tuning offset, tolerance boundaries and harmonic/octave errors. Do not generalize results to all ocarina systems or models.
5. Test ±15, ±25 and ±40 cents and custom 1/49; reject empty, fractional, zero and ≥50 custom settings. Check sharp and flat boundaries with a trusted reference if available. An accepted sharp/flat pitch must say accepted within tolerance, not in tune. Confirm authored enharmonic spelling survives in expected notation and screen/copy/print evidence.
6. Test wrong first and later attempts, pauses, Skip, Restart Measure, targetless Next Measure, tied continuations and range-boundary reattacks. Sustained sound after Skip/Restart must not create an initial attack; it needs quiet. Ordinary progression preserves consumed articulation. Confirm one rejected attack counts once, no invented velocity/release evidence, and response timing includes confirmation delay rather than speculative onset.
7. Verify denied permission, pending-prompt cancellation, Stop during startup, late grant, track mute/end/unplug, AudioContext interruption, hidden tab, freeze/pagehide, lock/unlock, navigation and unmount. The microphone indicator should turn off; returning foreground requires Start. Repeat ten Start/Stop cycles. When browser audio cleanup fails, tracks must still stop and another context must not be allocated until cleanup resolves.
8. Restart Piece and Practice Again: verify a new run, preserved source/instrument/tolerance and microphone off. Reload/resume a saved microphone run: paused with explicit Start. Launch and return from Targeted Practice; configuration and original evidence must survive. Open a historical V1 keyboard run and a completed report; no microphone permission request should occur.
9. Connect MIDI while in microphone mode: it cannot advance the acoustic run, no interactive piano appears, and no success/error tones play. End an active hosted Practice Session before listening. Keep other app playback quiet or use headphones; test interference deliberately as a separate condition.
10. Review screen, copied text and print/PDF for source, instrument, tolerance, expected/nearest pitch, Hz, signed cents, acceptance/reason, articulation and observation confirmation delay. Check narrow portrait/landscape layout, 200% zoom, keyboard focus, labels/errors and that continuous pitch frames do not flood screen-reader announcements. Run a sustained foreground session to observe responsiveness, heat and cleanup.

For every passage, record **missed articulation**, **false duplicate articulation**, **wrong/octave pitch**, and **observation confirmation delay** independently, with repeat counts and conditions. The displayed confirmation delay is algorithmic observation-to-confirmation time, not measured hardware latency. Note unsupported combinations and preserve failures as future regression inputs. Current thresholds (50 ms quiet, 6 dB corroborated dip, 250 ms recovery) are provisional. Violin preflight is described above; manufacturer-verified ocarina profiles/calibration, detector octave-error correction and polyphonic analysis remain unimplemented. No broad reliability claim is authorized by automated success alone.

## Chromatic Tuner Phase 2

Run focused validation with `pnpm test src/features/tuner src/App.test.tsx src/features/practice-session/components/practice-session-builder.test.tsx`, then `pnpm verify`. The approved dependency restoration uses the existing frozen lockfile, with install scripts disabled to avoid unrelated Husky/Git configuration. Package and lockfile hashes remain unchanged. On this environment's pnpm 11, set `$env:pnpm_config_verify_deps_before_run='false'` for verification commands to prevent its automatic pre-script reinstall after the deliberate script-free restoration; this changes no repository configuration or dependency versions.

Six feature test files cover all chromatic C3–C7 clean sine/harmonic fixtures at 44.1/48 kHz, cents and spelling, quiet/noise/DC/clipping abstention, out-of-range estimates and the known dominant-second octave failure. Stabilization tests exercise acquisition, frozen clocks, gaps, expiry, reacquisition, octave dwell and declining level. Capture and hook tests cover explicit activation, permission/device/activation failures, late grants, timeout, stop/restart, eligibility at asynchronous boundaries, context/track interruption, background/unmount, Strict Mode and 100 cleanup cycles. App and builder tests preserve navigation, version and MIDI behavior while checking the active-run guard through hidden, completion, Bonus and summary states.

The owner-approved audit correction excludes only `.dev/microphone-spike/**/*.test.mjs` from Vitest discovery, preserving Vitest's default exclusions. These ignored experimental files use Node's test runner; normal source and root configuration tests remain discoverable. Run ordinary `pnpm verify` without command-line discovery exclusions. Capture regressions reproduce rejected/thrown closure, repeated failures without context growth, later recovery, pending cleanup across controller replacement, already-closed contexts and stale cleanup completions. They also cover track mute/end and transient mute/unmute during pending activation, normal initial suspension, actual context interruption, late activation and explicit restart. Stop immediately releases tracks; unresolved audio closure stays owned and blocks new context allocation until cleanup can succeed. No retry timer runs while cleanup is blocked.

After `pnpm build`, `node .dev/tuner-browser-qa.mjs` runs the source and compiled production/PWA App with installed headless Chrome, existing Vite dependencies and an isolated `.dev/tuner-chrome-qa-*` profile. It uses Chrome's fake device and silent browser-generated streams, checks 320/768/1366px layouts and >=44px controls, denial/cleanup, pitch/uncertainty display, late permission, context/track interruption, background/navigation, repeated Start/Stop and the real hosted Practice Session guard. The production detector benchmark uses 588 clean analytic frames. Benchmark batches and normal live-DSP responsiveness are measured in separate browser tasks. Browser evidence and profile/screenshot paths are recorded in `.dev/tuner-results.md`; neither the script nor evidence is tracked by Git. Injected interruption/visibility events do not establish physical device behavior. Production offline installation/update remains physical/browser QA.

### Evidence classifications and physical QA

- **VERIFIED BY AUTOMATED TEST:** deterministic musical, signal, stabilization, lifecycle and ownership behavior; exact final suite counts are reported in the handoff.
- **VERIFIED IN BROWSER:** desktop generated/fake capture and full App smoke, including measured detector cost and short live responsiveness. This does not establish physical onset latency or instrument accuracy.
- **OWNER-OBSERVED LIMITED PHYSICAL EVIDENCE:** one successful real violin test reported by the owner. No controlled corpus, device matrix, range/latency measurements or octave-reliability rate is established by this observation.
- **CONTROLLED DEVICE/INSTRUMENT QA — PENDING:** Chromebook/Android microphone permission UI and indicator, broader violin/ocarina/sung-voice coverage, quiet/noisy conditions, independent pitch reference, octave errors, capture-to-display latency, mobile route interruption and sustained performance. Record device/browser, instrument/range, conditions, reference, failures and unsupported combinations when testing occurs.

Owner procedure: use HTTPS/localhost and enable the normal navigation's Tuner. Test a fresh denied permission, grant/retry, cancel an unanswered prompt, Stop during startup and restart. Play violin G3/D4/A4/E5 and several sustained ocarina notes, with an independent trusted frequency reference where available. Repeat each in quiet and noisy rooms, at different dynamics and through bow/breath attacks, vibrato and decays; distinguish wrong-octave episodes from uncertainty/clearing. Verify a fading tone does not become a reliable new harmonic note. Check 120–2300 Hz limits and chromatic accidentals/octave transitions. Keep other playback quiet, then deliberately test acoustic interference without recording audio.

On both devices, hide/switch apps, lock/unlock, interrupt or unplug the audio route, revoke permission, and return: capture should stop and require Start. Navigate away while listening and while the prompt is pending; a late grant must not restore capture. Start an active hosted Practice Session, leave it hidden and confirm tuner Start is blocked; return, End Session, and confirm listening becomes available. Repeat ten Start/Stop cycles and check the browser microphone indicator extinguishes. Check portrait/landscape, 200% zoom, keyboard focus, accessible error messages and announcement rate. Run >=30 minutes foreground to assess heat, responsiveness and cleanup. Physical onset-to-display latency is unmeasured without an independent synchronized setup. Do not store or upload audio.

Include violin open strings and beginner first-position stopped notes; compare independent references through bow attacks, dynamics, decays and octave transitions. For ocarina, identify the actual instrument/tuning/system before claiming range or mapping; future diagrams need a verified standard chart. For sung voice, test sustained notes, octave changes and stability in appropriate ranges; this is not speech recognition. Observe permission, route changes and long-run behavior in browser tabs and installed PWAs without recording/uploading audio. Future instrument diagrams need text equivalents and must describe recommended/alternate ways to produce a pitch, not infer the physical fingering used.

Octave ambiguity and provisional decay thresholds remain limitations even when deterministic tests pass. The tuner MVP is implemented; broad device/instrument QA remains pending. Hardware unavailability does not block unrelated musical work. Practice integration and processing expansion require separately approved plans.

### Future acoustic consumer gates (not implemented practice support)

Validate each activity's accepted observation, acquisition, freshness, repeated-pitch rearming, uncertainty, timing semantics, source attribution and octave handling. Ungraded live notation, stable-note answers, intonation summaries and timed attacks require different evidence; passing tuner QA does not validate all of them. Test actual targets/passages for range, polyphony, repeated attacks and tie/roll requirements. No frequency-frame-to-MIDI substitution, invented releases/velocities or expected-answer octave coercion is acceptable. Preserve deterministic regression fixtures for observed failures where practical; controlled physical evidence gates support and grading claims.

## Targeted Practice PROVISIONAL MVP

Focused validation: `pnpm test src/features/piece-practice/piece-practice-targeted-practice.test.ts src/features/piece-practice/components/piece-practice-targeted-practice.test.tsx src/features/piece-practice/components/piece-practice-session.test.tsx`, followed by `pnpm verify`.

The selector tests exercise completed-range eligibility, transparent count priority, score-order ties, native rolled-failure counts, no fabricated retry/time/velocity evidence, immutability, and compatible/incompatible comparisons. UI tests cover actual reasons, provisional-policy text, lazy semantic-staff notation, named keyboard-accessible controls, disabled/unavailable states, clean/incomplete runs and descriptive count comparison.

Session regressions cover fresh focused run identity/evidence, exact original range/snapshot/focus, one input owner, pending/failed original and focused saves, duplicate launch, cancelled/confirmed unfinished return, keyboard focus restoration, repeated passage comparison, incoming boundary ties, ordinary V1 paused recovery, Mobile Play continuity, targetless restart-only measures and ordinary Practice Again reset. Existing full-suite MIDI/roll/tie/Staff Focus/report/recovery tests remain authoritative; Targeted Practice does not alter those engines.

The final owner-audit regressions deliberately settle older original, abandoned focused and pre-restart checkpoint promises after another focused run completes. Both late success and late failure must leave the current result's save status, unload protection and evidence intact. They also verify restoration of an acknowledged unsaved original, and preserve an explicit unsaved comparison notice through failed-save acknowledgement, return and unfinished repetition until a successfully saved replacement completes.

Manual Chromebook/Yamaha checklist (still required):

1. Complete a run containing mistakes, skips, Restart Measure actions and slow responses. Confirm every suggestion explains recorded evidence and concrete problems precede hesitation-only measures. Verify a clean run's empty state.
2. Use Practice measure N under Both/Upper/Lower Staff Focus. Confirm original measure numbering, spelling, lyrics/clefs/meter, boundary ties, ordinary/rolled chords, optional accompaniment and expected keyboard input.
3. Return both before and after completion. Cancel an unfinished return while a chord is partly collected, then continue. Verify original evidence remains intact, completion counts stay descriptive, and repeated attempts replace only that measure's latest completed comparison.
4. Use keyboard and screen reader through recommendation, notation expansion, launch, completion and return. Confirm visible focus, touch targets, scrollable notation and accessible comparison labels at portrait/landscape/zoom sizes.
5. Enter/exit Mobile Play across the whole path; verify one input session, audio and Yamaha sustain/overlap/hotplug behavior. Exercise ordinary Piece Practice without using Targeted Practice.
6. Reload during focused practice and resume paused through ordinary recovery. Reopen a completed report after changing/deleting its library piece; preserve the practiced snapshot. Verify pending/failed save protection where reproducible.
7. Inspect Copy Report and browser Print/Save PDF for original and focused runs separately. Verify cached offline VKB and installed PWA. Comparison/navigation links are intentionally in-tab only and are not part of copied/printed reports.

## Ledger-line indicator readability

VexFlow event bounding boxes exclude ledger lines. Event anchors therefore retain their original interaction geometry and publish separate optional `highlightBounds` that enclose ledger strokes (including stroke thickness, staff-side lines, and displaced chord heads). Only event-highlight rectangles consume those bounds. Selection, touch targets, pointer ownership, palettes, diagnostics, playback, and capture cursors retain their existing geometry and behavior; all existing highlight states retain the notation foreground layering and colors.

Focused rendering tests cover B5/C6/D6/G6/A6/B6, lower A1/C2/D2, displaced upper/lower chords, and a chord spanning both ledger ranges with an accidental. They compare actual SVG ledger stroke coordinates with presentation bounds and assert unchanged VexFlow interaction bounds and score data. Real-renderer score-view tests cover all six event-highlight statuses, active/inactive notation, foreground/background CSS, scaled clearance at 480/570/760px, adjacent-note/chord pointer selection, unchanged touch/selection rectangles, and chord duration editing. Mocked canvas metrics in Vitest establish geometry invariants, not visual legibility; local Chrome raster inspection with real VexFlow fonts complements those tests. Device QA remains required.

Focused validation: `pnpm test src/features/staff-builder/components/staff-builder-score-view-ledger.test.tsx src/features/staff-builder/components/staff-builder-score-view.test.tsx src/features/staff-builder/notation/render-staff-builder-measure.test.ts src/features/staff-builder/notation/staff-builder-vexflow-rendering.test.ts src/features/staff-builder/notation/staff-builder-vertical-geometry.test.ts`, then `pnpm verify`.

Chromebook/Yamaha QA after deployment:

- Practice B5/C6/D6 and G6/A6/B6; count every ledger line while each target is active, then compare inactive notation. Confirm the indicator remains easy to locate.
- Repeat at browser zoom 75%, 100%, 125%, and 150%, and with narrow/wide layouts; marker and notation must scale together without clipping or pitch movement.
- Repeat for low A1/C2/D2 and upper/lower chords, including adjacent chord heads, accidentals, beamed notes, and ties.
- Check Piece Practice advancement and success/error highlighting, plus staff-focus ghosting and result diagnostics. Confirm authored pitches are still graded as before.
- In Staff Builder, select closely spaced notes and chords by touch and keyboard, edit their durations, and inspect selection, capture cursor, and playback highlighting.

## Piece Practice physical overlap and note presentation

Staff Focus coverage exercises default strict Both Staves, semantic Upper/Lower filtering through clef changes, shared-pitch onsets, unassessed-only measures, boundary ties, required-pitch completion, optional physical/virtual attacks, block and rolled collectors, held notes, first-attempt timing, raw velocity/release evidence, restart lifecycle, readable ghosted notation, and assessment labels in results, Copy Report, and print/PDF. Optional input uses an exact unassessed sounding span at the current assessed score tick before the inclusive three-semitone register guard; optional attacks do not arm the first target. Manual Chromebook/Yamaha QA should play nearby wrong notes and far authored accompaniment around focused chords and rolls, test the first unarmed target, then inspect high A5/B-flat5/C6/D6 and low bass ledger lines with accidentals, stems, beams, and ties at several zoom levels. Highlight borders and diagnostic markers must stay behind notation. Confirm restart-only measures appear in default PDF scope and Copy/PDF show matching counts; print notation should have no live target highlight.

Focused validation: `pnpm test src/hooks/use-midi.test.ts src/components/midi/midi-provider.test.tsx src/features/piece-practice`, followed by `pnpm verify`.

Regression coverage checks detached A5/G5 transitions, immediate natural legato, several connected notes without target lag, inside/exact/outside 250 ms policy boundaries, stale older notes at subsequent observations, no retrospective single-note failure, and nonrenewal across retries/attacks/snapshots/releases. Chord-to-chord, chord-to-note, and note-to-chord overlap retain required fresh attacks. Extra new pitches fail immediately even when equal to the predecessor pitch. Delayed chord callbacks cannot change eligibility from actual attack times; actual attacks after expiry remain diagnostically relevant. Existing authored-span/tie and parallel-roll checks remain covered, and only entirely completed targets establish predecessors. Lifecycle tests cover skip, measure/piece restart, excerpt/session reset, pause/resume, and disconnect/reconnect.

Shared MIDI tests retain independent CC64 behavior and exercise the real provider/Piece Practice input path across pedal-held legato. Both release encodings remove physical keys and preserve their encoding; conventional release velocity and optional source timestamps remain observations. Disconnect/teardown never generate release evidence. Repeated same-pitch On/On/Off/Off behavior documents the existing Set limitation across channels/inputs and confirms separate attack/velocity events survive it.

Presentation tests cover F5/A5/D6 instead of raw MIDI 77/81/86, authored target and predecessor spelling, effective key context, written octave, and rejection of unrelated score-occurrence spelling. `Show MIDI details` defaults off, adds exact raw numbers when on, and remains independent of `Include MIDI attack strength`. Completed results, clipboard reports, and print/PDF DOM all use the same note-name-first resolver without modifying raw internal evidence or grading. Source/release timing and velocity do not assess articulation, sustain, dynamics, hands, or voices.

Owner manual QA remains necessary: replay the BWV 565 descending passage with natural overlap; hold an older unrelated key into a later target; retry a chord after expiry; operate sustain across releases; restart/skip and disconnect/reconnect while keys are down. Check unexpected-note names and authored flats, keyboard access to both result checkboxes, clipboard fallback, and actual browser Print / Save PDF output with each checkbox combination. No score-schema, persistence, MIDI Diagnostic, or network behavior changes are part of this task.

> **Historical preparation checkpoint:** v2.6.5 Staff Builder Lyric Cues authoring, Study View printing and measure deletion. This records that earlier preparation, not the current version or a release/tag claim.

That earlier recorded checkpoint had 2,230 passing tests across 196 test files; it is not a fresh current result. The complete `pnpm verify` workflow covers ESLint, TypeScript, the automated suite and production/PWA build. Outstanding Practice Session report/print-preview and broader physical MIDI, browser, responsive, accessibility, fullscreen/orientation and offline checks remain ongoing QA where relevant.

> Older checkpoint metadata recorded v2.5.0 as its latest tag and September 29, 2026 as its update date. These are historical, not current tag assertions.

## Purpose

Prelude's tests should provide confidence in its musical rules, practice behavior, and release stability without becoming brittle or duplicating implementation details.

Testing should also make the codebase easier to understand and safely extend.

## Testing Philosophy

- Test behavior and musical rules rather than internal implementation.
- Prioritize pure functions before React hooks or components.
- Prefer small, deterministic tests.
- Test random generators through constraints and invariants.
- Mock randomness only when a specific branch must be controlled.
- Avoid exporting private helpers only for testing.
- Avoid broad snapshots and fragile DOM assertions.
- Do not chase coverage percentage for its own sake.
- Add integration tests only where they provide confidence not already covered by unit tests.

## Testing Stack

Prelude uses:

- Vitest
- React Testing Library
- jsdom (only for hook/component tests)

The v2.0 baseline did not require end-to-end or visual-regression testing. Focused desktop synthetic tuner browser evidence now exists; it does not replace a physical MIDI/device suite or installed-PWA validation.

The current Vitest and React Testing Library workflow is established and should remain the default testing approach for new features.

## Test Organization

Tests should live near the code they verify using the following naming pattern:

```text
source-file.test.ts
source-hook.test.tsx
```

Tests should be grouped by public behavior and use musical terminology in their descriptions.

## Historical Foundation Checklist

These completed blocks record earlier testing milestones, not a current release declaration.

- [x] Block 1 — Core Practice Logic
  - [x] `src/lib/practice/answer-validation.test.ts`
  - [x] `src/lib/practice/session-stats.test.ts`

- [x] Block 2 — Music Theory
  - [x] `src/lib/music/notes.test.ts`
  - [x] `src/lib/music/note-utils.test.ts`
    - [x] theory root-letter candidates
    - [x] sharp and flat theory spelling
    - [x] B♯ and C♭ octave boundaries
    - [x] unsupported double-accidental rejection
    - [x] `getNoteName`
    - [x] `getNoteOctave`
    - [x] `getFullNoteName`
  - [x] `src/lib/music/generators/triads.test.ts`
    - [x] `getTriadMidiNumbers`

- [x] Block 3 — Configuration and Target Generation
  - [x] `src/data/note-ranges.test.ts`
  - [x] Reviewed `src/types/practice.ts`; no runtime tests required
  - [x] `generatePracticeTarget`
  - [x] `generateTriadTarget`

- [x] Block 4 — Stateful Hooks
  - [x] `useFlashcardSettings`
  - [x] `useFlashcardTarget`
  - [x] `useChordAttempt`
  - [x] `useCorrectAnswerSequence`
  - [x] `useMidi`

- [x] Block 5 — Integration
  - [x] `FlashcardSession`

- [x] Final Review
  - [x] Complete Vitest suite passed
  - [x] Lint passed
  - [x] Production build passed
  - [x] Testing documentation completed
  - [x] Testing methodology documented
  - [x] v1.0 release ready

- [x] Block 6 — Sequence Practice
  - [x] `src/lib/practice/sequence-validation.test.ts`
  - [x] `src/lib/practice/sequence-stats.test.ts`
  - [x] `src/lib/music/generators/sequences.test.ts`
    - [x] interval semitone distances and direction
    - [x] scale and arpeggio generation constraints
    - [x] theory-aware interval spelling regressions
    - [x] repeated generation without unsupported spelling crashes
  - [x] `src/features/sequences/hooks/use-sequence-settings.test.ts`
  - [x] `src/features/sequences/hooks/use-sequence-attempt.test.ts`
  - [x] `src/features/sequences/hooks/use-sequence-target.test.ts`
  - [x] `src/features/sequences/hooks/use-sequence-transition.test.ts`

**Historical Result — earlier recorded suite**

- Test files: 137 passed
- Tests: 1,548 passed
- These were the reported local results at that checkpoint, not a fresh validation of the current tree.

## Testing Blocks

### Block 1 — Core Practice Logic

Add the test runner and establish the basic workflow.

Test:

- `answer-validation.ts`
  - exact note and chord matching
  - order-independent chord matching
  - missing, extra, and incorrect notes
  - target MIDI-number extraction

- `session-stats.ts`
  - initial values
  - correct and incorrect updates
  - streak behavior
  - response-time accumulation
  - immutability

### Block 2 — Deterministic Music Logic

Test:

- note names using sharp and flat spellings
- MIDI octave boundaries
- full note names
- triad MIDI numbers for:
  - major
  - minor
  - diminished
  - augmented
  - root position
  - first inversion
  - second inversion

Use table-driven tests where appropriate.

### Block 3 — Target Generators

Test public generator behavior and musical invariants.

Individual-note targets:

- respect the selected clef
- respect natural and accidental filters
- remain inside the clef range
- produce matching MIDI numbers, spellings, octaves, and labels
- reject invalid empty configurations

Triad targets:

- contain exactly three notes
- respect enabled qualities and positions
- remain inside the clef range
- preserve correct chord spelling
- produce correct inversion order
- avoid double accidentals in v2.0
- reject invalid empty configurations

Do not test random distribution. Mock `Math.random` only for targeted branch coverage.

### Block 4 — Stateful Flashcard Hooks

Add hook tests only after the pure suite is stable.

Candidate hooks:

- `useChordAttempt`
  - collects nearby notes
  - completes after the grace period
  - clears and cancels correctly
  - cleans up timers on unmount

- `useCorrectAnswerSequence`
  - schedules feedback and advancement
  - waits for MIDI release when required
  - cancels and replaces sequences
  - avoids stale callbacks

- `useFlashcardTarget`
  - generates and exposes the current target
  - records target start time
  - locks one answer per target
  - unlocks after target generation

- `useFlashcardSettings`
  - preserves at least one enabled option
  - adds and removes selections correctly
  - keeps setting groups independent

Use fake timers for timing behavior.

### Block 5 — Focused Integration Tests

Add only if they provide meaningful confidence after the earlier blocks.

Possible test:

- a controlled virtual-piano answer produces correct feedback and updates session statistics

Avoid a broad `FlashcardSession` test that mocks most of the application.

### Block 6 — Sequence Practice

Test the ordered practice behavior introduced by Sequence Mode.

Current temporal coverage includes 4/4 meter capacity at 480 PPQ, generated quarter-duration conventions, synthetic eighth-note and mixed-duration timelines, cumulative onsets, simultaneous chord steps, exact-barline membership and endings, rejected cross-bar events, and final partial measures. Pure measure-window tests cover first, middle, and final windows plus global-to-local active-index translation.

Presentation and notation coverage verifies current-measure default rendering, `Measure n of m` with authoritative global step progress, presentation-only Whole Sequence toggling and state preservation, supported duration mappings, actual-meter voice configuration, temporal measure division, partial final measures, active styling, simultaneous chords, accidentals, horizontal whole-view behavior, and renderer geometry that keeps the final stave inside its SVG bounds.

Sequence logic:

- exact step validation
- completed-step tracking
- sequence completion statistics
- immutable statistic updates

Interval generation:

- semitone distances
- ascending and descending directions
- natural-note and accidental-note filters
- invalid empty configurations

Sequence hooks:

- required settings remain enabled
- attempt-state transitions
- target locking and regeneration
- MIDI-release-aware delayed transitions
- timer cleanup and cancellation

These tests should verify the public state-machine contracts rather than internal refs or implementation structure.

### Block 7 — v2.0 Music and Free Play

Test:

- theory-aware note spelling for intervals, scales, and arpeggios
- supported sharp, flat, B♯, and C♭ spellings
- deliberate rejection of unsupported double accidentals
- generation invariants across repeated randomized targets
- keyboard visual-mode behavior at the smallest useful layer when practical

Automated tests cover Free Play's music rules and component/renderer contracts. Continue focused manual verification for VexFlow layout, real MIDI interaction, and responsive grand-staff scaling, which are better assessed in the browser than through brittle SVG assertions.

The stale-setting regression is covered: changing an exercise type regenerates a target from the newly selected settings rather than the previous render's state.

### Block 8 — Chord Progressions

Automated progression coverage includes:

- deterministic root-position chord construction
- major, minor, diminished, and augmented chord spelling
- curated progression templates and supported-key realization
- natural-minor roots with explicit major-dominant and diminished-supertonic handling
- exhaustive compatible key/template/clef candidate coverage
- progression-specific range isolation from other Sequence exercises
- protected settings compatibility and target regeneration
- Roman-numeral and concrete per-step chord metadata
- shared chord-attempt timing, cancellation, and unmount cleanup
- physical MIDI rolled and block chord input
- persistent virtual chord selection and toggle removal
- grading and playback at the active step's note count, including variable-size chord compatibility
- statistics, retry, reset, regeneration, Focus Staff, completion, and stale-target cleanup
- Flashcard virtual/MIDI regression protection
- immediate single-note Sequence input for both virtual and MIDI sources

### Block 9 — Free Play Key-Aware Notation

Automated Free Play notation coverage includes:

- exact shared key definitions, stable IDs, labels, modes, tonic spellings, orientations, diatonic scales, and VexFlow signatures
- internal coherence of all 12 supported keys and Chord Progression regression after shared-key extraction
- No Key and named-key notation contexts
- Automatic, Prefer sharps, and Prefer flats chromatic policies
- protection of diatonic spelling from chromatic preference overrides
- MIDI validation across the supported 0–127 range
- enharmonic spelling and written-octave behavior at B/C and E/F boundaries
- duplicate removal, input immutability, and deterministic ascending output
- selected signatures on both treble and bass staves
- signature-relative natural signs and chromatic accidentals with independent stave state
- authoritative written-note accessibility labels
- immediate key and preference respelling while notes remain held
- equivalent physical and virtual MIDI spelling after held-state merging
- held-note preservation and no audio replay during notation-setting changes
- Focus Staff behavior and raw-MIDI virtual-key highlighting
- unchanged Flashcard and Sequence notation and Chord Progression behavior

### Block 10 — Shared Mobile Play

Focused automated coverage includes:

- immediate layout activation independent of fullscreen or orientation success
- missing, rejected, successful, stale, repeated, exit, and unmount browser lifecycle paths
- cleanup limited to fullscreen and orientation acquired by Prelude
- mutual exclusion with Focus Staff, including global Focus Staff activation
- target, statistics, feedback, current-step, held-note, and notation-setting preservation
- graded `onNoteToggle` semantics in Flashcards and Sequences
- Free Play momentary press/release semantics and pointer-note cleanup without clearing physical MIDI
- mode-specific staff scaling with no normal-mode leakage
- common responsive Mobile Play entry markup across supported modes
- removed portrait rotate overlays and singular Free Play/Sequence task-action wrappers
- keyboard-focusable, descriptively labelled Melody practice and result score scroll regions

Melody integration coverage preserves exercise identity, one lazy AudioContext, count-in and clock continuity, recorder/source locking, one keyboard and MIDI owner, results-heading focus, and Retry Same, Try Another, and Settings while Mobile Play remains active.

Current Melody coverage also verifies the two-quarter-beat preparatory display lead-in, timed diagnostic deadlines and interruption, immutable original trial evidence, appended repair retries, Session Review navigation and focus, original-versus-latest comparison, mastery summaries, and separate Sight Read/Repair interval analytics.

### Block 11 — Ear Training and Musical-Event Playback

Automated coverage includes:

- shared interval labels, semitone distances, and diatonic distances
- unchanged Sequence interval generation after shared-domain extraction
- ascending and descending theory-aware Ear Training targets within C4–C6
- required interval and direction settings
- interval-name validation independent of direction
- one incorrect attempt maximum per target and streak semantics
- attempt-hook grading gates, replay lock, duplicate-answer protection, timer cancellation, stale-advancement prevention, and unmount cleanup
- stable unplayed targets, replay, response timing, locking, settings regeneration, reset, and unmount cleanup
- deterministic musical-event offsets, simultaneous notes, durations, completion, replacement, cancellation, playback failure, stale callbacks, and repeated use
- cancellable grand-piano playback handles
- top-level mode switching and Focus Staff suppression
- Ear Training Mobile Play state preservation, accessible status/answer names, and standalone/hosted pedal-to-Play-Prompt routing through one active MIDI consumer

### Block 12 — Staff Builder

Automated coverage includes:

- canonical schema v4 score-domain invariants, v1/v2/v3 migration, unsupported/corrupt data, measure context, meter capacity, notes, chords, rests, ties, annotations, and upward arpeggiation
- Capture Notes routing, rhythmic cursor movement, pending input, replacement, and rest insertion
- Rhythm Correction selection, duration, event type, staff, spelling, independent incoming/outgoing pitch-level ties, long chains, partial chord ties, deletion, and score history
- visible ordinary Ties controls outside detailed correction, initial single-pitch selection, per-pitch chord actions, unavailable guidance, and a distinct collapsed barline split tool
- a real-session 6/8 same-measure tie from an eighth at tick 480 to a dotted quarter at tick 720, unchanged authored rhythm, Undo/Redo, Save/reopen, one playback span ending at tick 1440, and a Piece Practice continuation requiring no attack; canonical file round-trip coverage explicitly includes the same-measure relationship
- validation, guided corrections, draft persistence, validated Save, and local project recovery
- direct-score `.prelude.json` serialization, schema-validated import, round trips, collision-safe insertion, and accessible library file actions
- full-piece, treble-range, and bass-range duplication with fresh copy identity and source immutability
- deterministic event, measure, position, and piece playback, including silence and partial chords
- playback-follow measure display and sliding highlight without editor-state mutation
- renderer projection and public event, position, playback, and notation-control anchors
- deterministic pointer ownership, tap-versus-drag behavior, and responsive interaction geometry
- Duration, Key, and Time radial controls and their opening-gesture guard
- mobile virtual-keyboard lifecycle, safe-area presentation, and responsive state preservation
- accessible score semantics, direct notation controls, disclosures, and workspace integration
- annotation editing/layers and multi-system Study View layout, semantics, and geometry
- rolled-chord editing, schema validation, notation projection, playback, and accessible descriptions

Staff Builder Copy Score for AI coverage verifies actual clipboard text against canonical export and import round trips, title/timestamps/tempo, measures, both staffs, notes/chords/rests, unresolved rhythm, upward arpeggiation, study notes and lyric cues, schema v4 and measure clef changes, exclusion of non-portable metadata, score immutability, current unsaved editor changes, unchanged storage/history, and accessible clipboard-failure selection and retry. Manual browser checks should include keyboard/touch activation, clipboard permission denial, manual copying, and screen-reader status feedback.

Tie discoverability manual QA: create a 6/8 measure with a treble quarter rest, an eighth note and a same-pitch dotted quarter, plus a bass dotted-half rest. Select the eighth and use visible Tie Out without opening detailed correction. Confirm the rendered tie, one sustained playback attack, Undo/Redo, Save/reopen and no second attack at the Piece Practice continuation. Check chord pitch selection, unavailable guidance and cross-measure ties with keyboard/touch. Existing playback and Piece Practice suites continue checking same-measure/partial-chord sounding spans and non-attack continuations; browser audio and physical MIDI behavior still require manual evidence.

Measure-clef regression coverage verifies v1/v2/v3-to-v4 defaults, all four combinations, independent carry-forward/removal, redundant authored changes, insertion/deletion inheritance, canonical files/library/drafts/duplication/Copy Score, current-measure controls and Undo, Middle C/chord/roll/rest/tie/annotation immutability, system/range starts, visible in-system changes, ledger-line reservations, pending previews, Study/print rendering, and invariant Piece Practice MIDI targets, grading, diagnostics, and evidence. Manual QA should exercise keyboard/touch selection, system breaks and print ranges, high/low ledger lines under both clefs, and physical MIDI grading after clef edits.

### Block 13 — Blocking Piece Practice

Automated coverage includes:

- validation-gated projection from authoritative Staff Builder scores without copied persistence or `SequenceTarget`
- score-position grouping across chords, both staves, same-staff polyphony, independent rhythms, rests, and ties
- one aggregated normal check plus independent rolled checks, including mixed and multiple-roll same-onset targets
- exact normal pitch-set grading, tempo-relative upward-roll order/window grading, blocking retries, measure/piece completion, targetless measures, start-at-measure, and restarts
- physical single-note and ordinary 225 millisecond block-chord input, rolled-check expiry scheduling, stale-attempt cleanup, and stable MIDI ownership
- duration-aware authored sounding-span allowances without allowing held notes to satisfy missing attacks; a run started or measure restarted inside a tie chain requires a practice-only boundary reattack while full-piece progression does not
- persistent virtual chord selection and strict MIDI/VKB attempt separation
- read-only score presentation, authoritative multi-event highlighting, feedback, accessibility, and one responsive keyboard
- Staff Builder library eligibility, launch/failure/exit flow, updated-save relaunch, and source/storage immutability
- app-level MIDI connection persistence, token-safe active-feature routing, held-note handoff, idempotent connect, hotplug cleanup, and cross-mode listener stability
- realistic multi-measure 6/8 integration with polyphony, grand-staff chord material, rests, a cross-measure tie, retry, completion, and exit
- ordinary narrow/coarse layouts requiring explicit Mobile Play rather than automatic focus
- Mobile Play preservation of blocking mistakes, current target/measure, original timing, pending physical chord collection, and partial virtual chord selection
- unchanged Restart Measure, Restart Piece, explicit targetless-measure advancement, completion, and distinct Mobile Play/Piece Practice exits
- optional inclusive Piece Practice end-measure validation, bounded target and targetless-measure completion, original measure identity, same-range Practice Again, and through-end compatibility
- attempt-local authored-order measure results derived from normal, rolled-pitch, and rolled-expiry mistake transitions, including explicit clean-measure text and retained Restart Measure mistakes
- transient Piece Practice Skip Target advancement without completion credit, including input-state cleanup, mixed normal/rolled onsets, tied spans, measure/piece completion, restart counters, and boundary-only reattack protection
- Staff Builder editor Practice Piece readiness across validation, pending capture, validated-save snapshots, autosave isolation, edit/Undo equivalence, storage failure, and reuse of the existing Piece Practice projection without implicit writes
- exactly one mounted keyboard and input owner before, during, and after focused presentation

### Block 14 — Production and PWA Configuration

Focused automated coverage protects repository-owned release configuration:

- the Vite production base remains `/prelude/` rather than root `/`
- manifest scope and start URL remain aligned with the deployed subpath
- Workbox navigation fallback remains `/prelude/index.html`
- emitted piano WAV assets remain included in the precache glob
- generated service-worker registration remains in prompt mode

These tests cover stable configuration invariants only. Installed-PWA update behavior, real offline behavior and browser Web MIDI behavior still require manual validation on representative browsers/devices. The focused synthetic tuner harness is not a comprehensive browser E2E suite.

PWA Update + What's New focused validation: `pnpm test src/features/app-update src/lib/pwa/register-service-worker.test.ts src/App.test.tsx vite.config.test.ts`, then `pnpm verify`. Inspect the generated production worker for a message-gated SKIP_WAITING path rather than unconditional skipWaiting, unchanged scope/fallback/WAV precache, and the registration output for prompt mode and supplied `onNeedReload`. Do not infer device support from compilation.

Deterministic coverage establishes catalog identity/order, known/multiple/no missed updates, missing/malformed/unknown/pruned history, future markers, defensive storage failure and stale-tab writes. Hook/component tests cover startup-only notes, failed-write dismissal, accessible modal headings/sections, focus containment/restoration, Close/Got it/Escape acknowledgment, no backdrop acknowledgment, blocked background keyboard shortcuts, nonblocking notices and deferred indicators. jsdom mocks native dialog primitives; actual top-layer background inertness remains browser QA. Platform tests cover waiting/late/external activation, cancellation, confirmation, one navigation per request, consumed permission after cancelled navigation, duplicate callbacks, failure/timeout/replacement/disposal, initial install, throttled online/foreground/hourly discovery, hidden/offline suppression and concurrent checks. App coverage keeps the hidden Practice Session host and current feature intact across notifications.

### Controlled-update production/device QA (pending physical evidence)

Use an isolated test browser profile and TWO ACTUAL PRODUCTION BUILDS A/B served at the same origin and `/prelude/` scope. Both must include prompt registration; B contains a higher-sequence curated record. Use an ordinary tab and installed PWA, then Chromebook and Android where available. The first legacy transition is a separate pair, 2.8.7 to 2.8.8; do not expect new controls in legacy pages.

1. Load/install A online, acknowledge What's New and verify reopen does not show it. For fresh/cleared tracking state, show only newest; storage denial must still allow dismissal. Test keyboard Tab/Shift+Tab, Close/Got it/Escape, focus restoration, native background inertness, zoom and narrow layouts.
2. Publish B at that same test location while A remains open. Allow registration/foreground/online/hourly discovery; no immediate detection promise. Confirm the notice does not move focus or reload. Choose Later, retain the small indicator and verify duplicate callbacks do not reopen it. Cancel Reload; the page and waiting worker remain intact.
3. Confirm Reload, verify B's package version and newest-first notes, acknowledge, and reopen without notes. If browser unload protection cancels navigation, no later callback may retry; another Reload must obtain fresh consent. To test multiple missed entries, use a later real B catalog with at least two newer curated records than A's marker.
4. Repeat during Staff Builder editing and pending input, an active Practice Session (including when hidden), a transient report and Piece Practice. Without confirmed Reload, preserve state. After consent do not expect universal recovery; verify only the existing feature-owned saving/recovery/unload contracts.
5. Keep two A tabs/windows open. Choose Later in one; confirm Reload in the other. The deferred tab must remain open, recognize activation and offer a fresh confirmed reload without waiting for a past event. Check cached piano/VKB/audio assets in that still-open tab before moving onto B.
6. Go offline before B is available; remain usable without discovery. Return online/foreground and discover B. Separately cache a waiting B online, go offline, then explicitly activate/reload it and verify the new shell, notes and piano audio. Do not claim an uncached update can be found offline.
7. For first rollout, keep a legacy 2.8.7 tab/PWA open while deploying the first prompt build. Record waiting/activation behavior: old callbacks cannot be retroactively protected and may reload on activation. Close all old Prelude tabs/windows and reopen if necessary. Confirm the new build provides the controlled flow for later updates.

Record browser/device/build pair, outcomes and failures separately from automated counts. Installed/device and cross-tab asset evidence is still pending until these checks occur; musical QA continues alongside QOL work.

## Intentionally Not Deeply Tested

The initial suite should not deeply test:

- VexFlow's generated SVG structure
- browser audio playback internals
- full browser-level Web MIDI end-to-end behavior
- generated PWA/update/offline behavior beyond focused configuration checks
- GitHub Actions, Nginx, or DigitalOcean deployment
- Tailwind layout details
- random statistical distribution
- implementation-private helper functions
- large snapshots
- coverage percentage targets

These areas are better served by build checks, focused manual verification, or later integration and browser testing.

Prelude does not currently have a full browser Web MIDI end-to-end suite. Installed-PWA updates, navigation fallback, asset availability, and true offline behavior still require a production build plus manual validation on representative browsers/devices.

## Release Verification

Before declaring a release or implementation checkpoint complete, run:

```bash
pnpm verify
```

Use focused manual QA where browser, hardware, audio, or responsive presentation behavior cannot be represented fully in jsdom. Useful areas include:

- physical MIDI connection and note input on real hardware
- block chords and rolls near the 225 millisecond boundary
- sustain-pedal behavior and shared held tones between Sequence steps
- virtual piano note and chord input
- Chromebook mouse and touch behavior for persistent chord selection
- browser audio restrictions and completed-chord playback
- correct and incorrect feedback
- piano and feedback volume controls
- clef, note, triad-quality, and inversion settings
- responsive layouts
- ledger-line readability for progression chords
- Focus Staff entry and exit on real devices
- Free Play key-signature rendering on both staves
- F-natural in G major and B-natural in F major
- B-flat versus A-sharp spelling and sharp/flat preference changes
- simultaneous Free Play notes across both staves
- Chromebook and touch layout for notation controls
- Focus Staff spacing with key signatures
- browser-specific VexFlow glyph and accidental behavior
- browser audio restrictions while changing settings with held notes
- low and high notes placed on the expected staff
- stable blank grand staff when no notes are held
- neutral Free Play key highlighting
- installed PWA behavior
- offline application shell
- production deployment
- Flashcard single-note and triad play while toggling Mobile Play mid-target
- Sequence interval, scale, long-sequence, and chord-progression play while preserving the current step
- Mobile Play and Focus Staff transitions in both directions
- fullscreen and orientation refusal, plus external fullscreen exit while the layout remains active
- Flashcard, Sequence, and Free Play staff scaling on a phone
- Free Play two- and three-finger multitouch, cancelled touches, and stuck-note checks
- folded and unfolded Z Fold layouts
- Chromebook and tablet landscape layouts
- Ear Training first-prompt browser authorization and recovery after refusal
- ascending and descending prompt timing and pitch quality across C4–C6
- rapid Replay replacement, mode switching, reset, and settings changes during playback
- Ear Training answer-grid touch targets, keyboard focus, and screen-reader announcements
- Staff Builder physical MIDI capture and same-position replacement in treble, bass, and grand routing
- Piece Library Recently Played/Recently Updated/Alphabetical ordering, stable non-mutating fallback order, schema-v4 migration without fabricated practice history, launch-only timestamp updates, and non-portable duplicate/import/export semantics
- Staff Builder’s browser-local pedal Lock preference: default/read/write/error handling, valid capture commit/advance, empty-position advance, invalid-input suppression, pedal-up/repeated-down/stale-enable suppression, and unchanged score/draft schemas
- range-aware Staff Builder notation geometry across ordinary and MIDI-endpoint written pitches, single/grand staves, editor SVG bounds, per-system Study View offsets, ties, and the shared Piece Practice score view
- complete, incoming, and outgoing single-measure VexFlow ties, including middle-chain notes, independently tied chord pitches, untied siblings, enharmonic visible spelling, and Piece Practice boundary measures without grading changes
- event-anchored treble Lyric Cue authoring, history, schema-v3 persistence, import/export, recovery, duplication, dedicated range-safe rendering in editor/Study View/Piece Practice, accessibility semantics, and unchanged practice targets
- sequential Lyric Cues pass behavior, ambiguity handling, shared cursor/pedal entry, browser-native print ranges, selected-system rendering, and immutable measure deletion with tie/annotation/history reconciliation
- shared automatic beaming for simple and 6/8 meters, including eighth/sixteenth/mixed runs, beat boundaries, real rests, GhostNote offsets, genuine gaps, and independent derived voices
- discoverable per-pitch Staff Builder enharmonic controls, musical-name accessibility, sharp/flat round trips, chord/tie isolation, key-change retention, score-file persistence, and MIDI-based Piece Practice grading
- Staff Builder on Chromebook mouse and touch, including direct notation targets and tap-versus-swipe behavior
- Android portrait and landscape layout, folded/unfolded devices where available, and the mobile keyboard sheet
- radial Duration, Key, and Time control reachability, touch ergonomics, focus return, and edge clamping
- direct event, rhythmic-position, clef/brace, key, and time taps at responsive score scales
- audition, measure, from-here, and piece playback, Stop, and the sliding playback highlight
- rests, ties, partial chords, trailing silence, key/time changes, Undo/Redo, and guided validation corrections
- local project close/reopen, draft recovery, validated Save, and installed-PWA behavior
- annotations in edit and Study View, multi-system placement, keyboard focus, and screen-reader verbosity
- full-piece, treble-range, and bass-range duplication with the source left unchanged
- authored upward rolled-chord creation, save/reload, export/import, playback, and accessible notation
- Blocking Piece Practice launch from a saved valid piece and disabled-reason behavior for invalid pieces
- physical MIDI single notes, block chords, slightly rolled chords, rapid retries, held tied/sustained notes across later opposite-hand targets, and practice start/restart inside a multi-measure tie chain
- MIDI hotplug/disconnect during practice and clean Staff Builder ownership after exit
- desktop VKB and Chromebook touch chord selection, toggle removal, restart, and source switching
- Android portrait/landscape score readability, keyboard reach, target feedback, safe areas, and exactly one keyboard
- same-staff polyphonic notation/stems with playback and practice attacks aligned; sustained notes must not be re-required
- mixed normal/rolled and multiple rolled chords at one onset, including order, wrong-note, timeout, and tempo-relative window behavior
- rest-only and consecutive targetless measure acknowledgement, Start at Measure, restart statistics, and completion focus
- screen-reader verbosity, expected/missing/extra pitch feedback, disabled Practice explanation, and keyboard focus order
- save, practice, exit, edit, save and relaunch using the latest authored score, while existing durable run reports retain the original practiced snapshot
- sustain-pedal behavior is not graded in Phase 1 and should be observed as a known hardware/browser limitation
- Melody timed-session expiry/interruption, Session Review filters, original/latest evidence, repeated repairs, next-needs-review, and separate Sight Read/Repair interval reports
- visible and audible alignment of the two-quarter-beat preparatory lead-in without counting it as scored evidence

This is risk-based guidance, not an exhaustive manual-QA gate. Non-blocking issues found during normal use may be recorded through the project's bug-log workflow.

### Mobile UX real-device matrix still required

| Device class            | Highest-risk checks                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 360px portrait          | Compact navigation/header, Free Play and Sequence action flow, keyboard adjacency, safe-area Exit controls                 |
| 390–412px portrait      | Mobile Play entry policy, Ear Training header, Flashcard disclosures/stats, Piece Practice rolled-check actions/completion |
| Phone landscape         | Score/keyboard proportions, horizontal overflow, safe areas, explicit exit without session reset                           |
| Chromebook laptop       | Whole Sequence scrolling, narrow/wide breakpoint behavior, keyboard and mouse focus visibility                             |
| Chromebook tablet/touch | Coarse-pointer Mobile Play entry, touch controls, one keyboard/input owner, physical MIDI handoff                          |
| Android Chrome          | Fullscreen/orientation accepted, rejected, and unavailable paths; Escape leaves Prelude Mobile Play active                 |
| Narrow desktop          | Entry visibility below 1024px, document-flow layouts, keyboard scrolling of Melody score and Session Review regions        |
| Wide desktop            | Mobile Play entry hidden for mouse input, desktop navigation/grouping and headers unchanged                                |

Across the matrix, verify real MIDI attacks and chords, no duplicate input, Sequence Whole Sequence active-step discoverability, Staff Builder Study View/duplication/rolled authoring, Melody lead-in/timed review/repair scrolling and focus, and Piece Practice normal-plus-rolled blocking/restart/targetless/completion controls. This QA has not yet been performed.

## Future Opportunities

After v2.0, consider:

- focused audio utility tests
- VexFlow smoke tests
- browser-level MIDI mocks
- end-to-end practice-flow tests
- PWA installation and offline tests
- selective visual regression tests

### Raw MIDI diagnostic coverage

Pure byte-level tests cover Note On and both release encodings, attack/release velocity, channels 1 and 16, polyphonic/channel pressure, CC64 and arbitrary controllers, Program Change, minimum/center/maximum Pitch Bend, common one-/two-/three-byte system messages, reserved statuses, empty/data-only/truncated input, unexpected extra bytes, raw preservation, and MIDI octave-name boundaries. Capture tests cover fractional browser-relative timestamps, ordering, the newest-1,000 ring boundary, monotonic sequence numbers, dropped counts, deterministic TSV, multiple sources, and tab/newline sanitization.

Component tests use browser MIDI mocks for unsupported/rejected access, all initial inputs, multi-source attribution, hotplug/disconnect without duplicate listeners, unmount cleanup, pause/resume, Clear, copy success/failure/retry, selectable fallback text, semantic table structure, and the absence of event-by-event live announcements. App tests cover ordinary-mode reachability and unmount. These tests do not claim Yamaha behavior; velocity range, release encoding, pedal values, chord spread, rolled timing, unexpected messages, and Chromebook/tablet interaction remain physical QA after deployment.

## Release Verification Baseline

Prelude's automated release baseline is the complete `pnpm verify` workflow. Focused manual QA supplements it where hardware and browser behavior warrants direct observation.

### Automated Verification

The following commands were recorded as successful during earlier release preparation:

```bash
pnpm test
pnpm lint
pnpm build
```

Those commands and counts describe historical preparation. Current validation must run `pnpm verify` and report its exact executed test-file/test counts; the historical results above do not establish a present release candidate.

### Manual Verification

The following functionality was also verified prior to the v1.0 release:

- Physical MIDI keyboard input
- Virtual piano input
- Single-note practice
- Triad practice
- Rolled-chord detection and grace timing
- Correct and incorrect answer feedback
- Session statistics
- Clef, note, chord-quality, and inversion settings
- Responsive layouts
- Progressive Web App installation
- Offline application shell

These historical checks establish the earlier baseline only; later capabilities need their own automated and physical validation before release.


### Feature configuration regression coverage

Feature `*-config.test.ts` suites cover exact defaults, JSON round trips, Set/array boundaries, invalid selections, schema errors, Sequence subtype selections and progression compatibility, and separation of Melody generation settings from timed options. Settings-hook tests cover supplied mount-time prescriptions and stable selections on rerender. Settings-controls tests render editors without an exercise engine or MIDI provider and omit runtime reset actions. Existing session tests remain responsible for target regeneration, reset/statistics, input ownership, Mobile Play, and Melody timed behavior.

For changes to these boundaries, manually check Flashcard defaults and settings; every Sequence subtype and its settings; Ear Training selections; and Melody generation settings plus Continuous Practice setup. Configured first-target launch is covered by the engine contract tests below; Scale Repertoire has additional coverage below.


### Configured engine contract coverage

The Flashcard, Sequence, and Ear Training `*-session-contract.test.tsx` suites exercise real settings, generators, locks, and grading with deterministic randomness. Presentation/audio/input boundaries are substituted so the tests can inspect the first presented target and invoke input without browser MIDI/audio. Coverage includes configured first targets, all Sequence subtypes, stable mount-time config, unchanged standalone starters, no Ear Training autoplay, partial and incorrect input, eventual success, exactly-once notifications, callback replacement, Strict Mode, reset/settings changes, delayed advancement, and unmount. Flashcards also exercises a host replacing a keyed engine directly from triad completion.

For standalone manual regression QA, open Flashcards normally and check its starter, settings, and reset. Exercise each Sequence subtype and check settings, completion, and reset. In Ear Training check explicit playback, guesses, replay, and reset. Existing session/input suites continue covering MIDI, virtual keyboard, audio, and engine-owned Mobile Play behavior; Practice Sessions exercise the configured launch contract through their own host.


### Practice Session preset coverage

The focused Practice Session validation suite covers every engine/config/target family, nested feature-parser delegation, independent schema versions, corrupt and unsupported data, positive and missing numeric targets, Scale Repertoire mode compatibility, timed Melody compatibility, preset-local exercise ID uniqueness, library-wide preset ID uniqueness, ordered and detached parsing, duplicate labels, and stale last-used normalization. Runnable validation coverage distinguishes structurally valid drafts from launch-ready prescriptions and checks concise issues for zero exercises, missing counts, empty repertoires, and non-continuous Melody. Library coverage additionally requires v1-to-v2 in-memory migration without write-on-load, v2 serialization, curriculum reference integrity, empty curriculum validity, and referenced-day removal on preset deletion.

Weekly Practice contract coverage validates minimal and realistic partial-week examples, all nine reduced exercise variants, exact keys, unknown fields, duplicate weekdays/selections, string/input/item bounds, detailed contextual paths, strict all-major/all-minor progression compatibility, and selectable Scale Repertoire parity. Every successful external exercise is translated from feature defaults and must pass the existing canonical entry/preset parsers and runnable validation. Schema tests mechanically cover all discriminators, enum sources, limits, Draft 2020-12 declaration without `$id`, examples, and the Copy-for-AI generator's raw-JSON, unsupported-capability, pedagogy, and no-runtime-evidence instructions.

Weekly Practice workflow coverage checks shared paste/file handling, early and authoritative size rejection, readable nine-concept/rest-day previews, detailed issue presentation, deterministic normalized name collisions and editable-name validation, bounded collision-safe identity allocation, cancel/failure non-mutation, atomic ordered merges, preserved existing data and last-used selection, working-versus-saved behavior, success messaging, and dialog keyboard/focus behavior.

Weekly Practice generation-guide coverage checks selective clarification and final raw-JSON instructions, all nine authoritative concept descriptions, contract-derived limits and allowed values, exact generator-to-clipboard parity, repeated copying, accessible success and failure announcements, selectable full-text fallback and retry, independent opener focus restoration, shared modal containment/Escape behavior, and the absence of storage or AI/network mutation.

Piece Practice diagnostics coverage verifies every mistake-producing grading transition, evidence-derived counts, authored measure identity and ordering, retry/restart retention, active-time accumulation, visibility pauses, completion freeze, tempo-derived hesitation thresholds, skip/problem separation, expandable chronological details, problem filtering, and report options. First-target timing tests cover long setup delay, wrong first attacks, block/rolled MIDI and virtual input, leading rests and arbitrary range starts, unarmed skips, pause/resume, restarts, later-target activation timing, and Copy Report/print wording. Staff Builder renderer coverage keeps event anchors stable while verifying pitch-level anchors for diagnostic overlays.

Practice Diagnostic Shorthand coverage verifies feature-local derivation of Pitch, Identification, Hesitation, Retried, and Skipped; distinct accessible semantics for Pitch problem evidence versus Melody's neutral Pitch metric; unavailable Movement handling; absence of inferred hesitation or Melody warning thresholds; retained engine-native detail; and equivalent screen/print presentation without changing Prescribed/Bonus/Recorded phase boundaries.

The Practice Session library suite covers immutable create, rename, add, update, remove, reorder, duplicate, delete, and last-used operations. Duplication tests require fresh IDs and detached config snapshots. Storage tests cover the empty default, explicit JSON save/load, order preservation, no writes during load, stale-preference normalization without rewriting, corrupt/unsupported preservation, unavailable storage, failed writes, and refusal to save invalid libraries. There is no Practice Session UI or runtime manual QA in P4.

P5 builder option tests cover all eight human-facing concepts, parser-valid default entries, null numeric targets, Scale Repertoire's marker target, and Melody's config-owned duration. Presenter tests cover concise concept, configuration, and target language. Exercise-editor tests verify direct reuse of controlled Flashcard, Sequence, Ear Training, and Melody settings, temporary numeric draft input, and atomic numeric/repertoire Sequence target transitions.

Builder integration tests cover empty and valid loading, create/edit/reorder/duplicate/remove flows, readiness text, explicit single-write saves, save failure, preset deletion confirmation, and corrupt-storage recovery. Start Fresh coverage requires an absent saved baseline, an enabled empty replacement save, and unchanged original bytes until Save. App coverage keeps Practice Sessions in the local mode navigation and verifies that its builder remains mounted but inaccessible while hidden.

P6 pure reducer coverage checks detached snapshots, deterministic externally supplied identity/time, numeric achievement and uncapped Bonus, explicit Scale Repertoire completion, ordered final-scale events, Skip/Next/End/Finish dispositions, entered-only records, and stale exercise/run callback rejection. Runtime component tests substitute the four engine presentation boundaries to verify one keyed engine, exact initial config, immediate advancement, host progress, and Melody continuation success/failure without remounting.

Builder start tests cover Ready-only launch, current unsaved working presets, clean preference-only persistence, dirty no-write behavior, failed preference writes that do not cancel practice, and recovery-authorized no-write behavior. Engine contract tests verify hosted settings/reset suppression alongside unchanged standalone controls and retained performance actions. Melody review coverage separately preserves repair interactions while hiding Settings and New Timed Session in hosted presentation.

After deployment, create a short Ready preset with count, Scale Repertoire, Ear Training, and one-minute Reading Flow entries on the Chromebook/tablet. Start without an intervening configuration screen; reach one target, use Bonus, then advance. Confirm repertoire progress includes its final scale, Melody waits for its own timed Review, Skip advances neutrally, End produces a comprehensive authored-order report including never-entered work, Back restores unsaved builder state, and hosted Mobile Play remains continuous across prescribed exercises. Briefly verify standalone settings/reset and engine-owned Mobile Play remain present. Reading Flow here is the existing timed Melody prescription, not validation of future sustained Flow.

P7 hosted Mobile Play coverage verifies that the stable Practice Session runtime acquires fullscreen/orientation once, exposes one Exit action, remains the only fixed `.mobile-play-mode` shell, and retains that lifecycle across every four-engine transition. Tests keep one keyed child mounted, distinguish embedded hosted layouts from standalone fixed engine ownership, keep Skip/End/completion/Bonus controls reachable, preserve count and Melody Bonus without remounting, and confirm End/Finish/final Skip cleanup plus summary focus and Back behavior. Explicit Exit retains the active engine and restores focus to the host entry action. Existing hook and engine suites remain responsible for standalone acquisition, cleanup, Focus Staff interaction, Melody audio/timer continuity, Ear Training prompts, and local entry/exit behavior.

The hosted-presentation suite additionally covers independent Practice Session Focus and keyboard visibility state, persistence of both across Next and Skip, unchanged child identity, and no fullscreen/orientation reacquisition while either is toggled. Flashcard, Sequence, and Melody contract coverage verifies that hosted keyboard hiding reclaims its wrapper while physical MIDI behavior and standalone defaults remain intact. Target completion coverage verifies the labelled modal dialog, initial action focus, focus containment, Escape blocking, inert background, still-mounted exercise, reducer-owned progress freeze, same-instance count and Melody Bonus, and unchanged Next/Finish semantics. Final presentation QA is intentionally deferred to the deployed Chromebook/tablet for viewport allocation, touch ergonomics, physical MIDI, fullscreen/orientation, installed-PWA, and safe-area behavior.

Phase 3 reporting coverage verifies each engine-local report selector independently, including native completion/identification terminology, retry evidence, response/completion timing, unresolved attempts, repertoire coverage, and Melody's existing diagnostic semantics. Boundary/final coverage proves equal snapshots produce no Bonus report, appended evidence is attributed to the correct phase without mutating the boundary, unresolved evidence remains phase-local, and missing/untrustworthy boundaries do not fabricate a split. Host report tests cover authored order, never-entered exercises, neutral outcomes, prescribed versus Bonus presentation, active-time derivation, collapsed detailed diagnostics, and conditional Bonus diagnostics. Runtime integration retains summary focus and Back behavior while rendering the comprehensive report.

Phase 4 print coverage verifies all six default options and toggles, dialog focus containment/Escape/Cancel restoration, skipped/not-entered filtering with truthful authored numbering, independently controlled summary/detail/timing/diagnostic content, prescribed/Bonus and Recorded-evidence output, and compact Melody semantics without notation duplication. Lifecycle coverage verifies mounted-before-print behavior, `afterprint` and fallback cleanup, repeat generation, unmount cleanup, and regressions through the existing Staff Builder and Piece Practice print paths.

Final viewport, safe-area, browser chrome, physical keyboard and orientation behavior still requires verification after deployment on the actual Chromebook/tablet. P7 intentionally adds no broad browser/device matrix and preserves the established browser-Escape behavior.


### Scale Repertoire coverage and manual checks

`scale-repertoire.test.ts` checks all 28 catalog identities, exactly 26 selectable entries, disabled G-sharp altered-minor forms, exact 15-note C major and A natural/harmonic/melodic minor sequences, E major and C-sharp melodic minor spelling, and realization of every selectable scale in both clefs. Finite traversal tests check explicit order, deterministic shuffle permutations, no repeats, one completion boundary, fresh cycles, and no advancement from realization.

Sequence config tests cover version 2, explicit rejection of old/unknown versions and unsupported scales, ordered JSON round trips, detached arrays, Random defaults, and empty setup. Session contract tests cover first repertoire target, mount-time props, all-15-notes completion, retry/partial input, exactly-once native/traversal notifications, reset/reorder/mode changes, Shuffle cycles, empty input blocking, and Strict Mode/unmount. Target-hook coverage confirms regeneration cannot advance a traversal and repeated completion calls cannot advance a locked target twice. Settings tests cover 28 visible checkboxes, the accessible disabled reasons, selection/removal, and focus retention when reordering. Card coverage keeps status inside the existing Mobile Play layout.

Manual QA: open Sequences - Scales and verify Random first. Switch to Repertoire - In Order; select C major, A natural minor, A harmonic minor, A melodic minor, and G major. Reorder them, complete one 15-note scale, and verify the next selected scale appears. Try Shuffle and finish a full cycle without repeats. Check G-sharp natural minor is selectable and both altered forms are visible/disabled with the explanation. Reset traversal, clear the selection, then select again. Check Mobile Play retains one keyboard and readable notation/status. Briefly exercise Intervals, Arpeggios, and Chord Progressions. No CI or runner configuration is involved.


### Melody configured launch and timed-target contract coverage

`melody-session.test.tsx` uses the existing seeded generator, controllable audio clock, and animation-frame harness, plus fake interval timers. Coverage checks all configured generation settings/options in the first generator call, unchanged defaults, mount-only props, no pre-Start audio/deadline, and expiration during count-in/performance or between phrases. Completion assertions inspect committed Review and final trial evidence from the callback itself. Tests cover Strict Mode, latest callback delivery, no repeated notification, immediate host continuation/unmount, unfinished unmount, delayed audio startup, Settings cancellation, and fresh timed runs.

Runtime-ref continuation tests retain original and Repair evidence across fresh phrases and Review retries, reject concurrent continuation calls, and confirm that no new countdown or notification appears. Non-continuous results do not notify. Existing review, interval-analytics, recorder, audio, and Mobile Play suites continue guarding their respective feature behavior. Reusable settings controls remain tested independently of the performance engine.

Manual QA: open Melody directly and check standalone defaults; change staff/key/tempo/length and start a phrase (pitch/rhythm difficulty remain the existing easy-only settings). Enable Continuous Practice with a one-minute duration and confirm the countdown starts with the normal Start/count-in. Let the deadline expire during or between phrases; confirm the final phrase/result is retained in Review. Retry a reviewed phrase and check Original versus Latest results. Return to Settings and start again; also try New Timed Session and standalone Mobile Play. Standalone Melody exposes no host continuation button; Practice Session invokes that API through its own Bonus action, as covered by automated host tests.


### Staff Builder AI guide validation

`staff-builder-llm-specification.test.ts` verifies deterministic output, parity with current domain values, every embedded example through the real piece importer, practice-ready examples through musical validation, v4 clef/pitch round trips, and the distinction between import acceptance and practice readiness. Parser regression probes cover unknown-field canonicalization, IDs/timestamps, unsupported values, and lyric-cue restrictions.

`staff-builder-guide-dialog.test.tsx` covers exact clipboard output, failure/manual selection, retry, concurrent-copy prevention, modal focus, Escape/Close, and focus restoration. `staff-builder-session.test.tsx` verifies guide preview/copy/failure/retry leave editor history and all stored draft/library/metadata data unchanged, and retains the separate current-score copy path.

Manual checks: open the ? dialog on desktop/tablet/mobile; inspect the expandable guide; copy into a text editor; deny clipboard access and manually copy the selected text; verify Escape/Close returns focus. Import the guide's practice-ready example through Piece Library and confirm validation succeeds. No AI or provider calls are required.


### Piece Practice durable autosave and recovery

Focused automated validation: `pnpm test src/features/piece-practice/persistence/piece-practice-runs.test.ts src/features/piece-practice/components/piece-practice-session.test.tsx src/features/staff-builder/components/staff-builder-session.test.tsx`. The persistence suite covers V1 read normalization, V2 score snapshots and microphone configuration/evidence, focus, unarmed and armed timing, clock rebase, evidence round trips, strict rejection, stale-revision guarding, revision 2 through 100 active-write coalescing, terminal supersession and cross-run ordering, terminal retention, bounded retry, and explicit discard. Component tests cover initial save, authoritative checkpoint transitions, Restart Measure/Piece identity, confirmed/cancelled Exit, held and failed final completion saves, unload protection through final commit, historical completion, and paused focused recovery. Staff Builder tests directly cover Resume, Open Report, persisted snapshot/focus, selected-run Discard, and corrupt/future-version rejection. The native IndexedDB adapter and physical browser lifecycle still need device QA.

Manual Chromebook QA after deployment:

1. Start a run, play partway, reload, then resume from the recovery card. Repeat after mistakes, while paused, and in Upper/Lower Staff focus; verify the focus label and unassessed-staff ghosting.
2. Start and reload without playing. Verify the first target remains unarmed. Reload after its first attack and verify paused/closed time is excluded from active time and response timing.
3. Reload during a block chord and during a roll. Retry those incomplete inputs; completed checks and evidence should remain, but the old input window should be gone. Verify no synthetic release is reported.
4. Complete a run, leave without printing, return, and open Last completed practice. Edit or delete the source library piece and repeat. Check note spelling, Copy Report, Show MIDI details, attack-strength values, and Print / Save PDF from the recovered report.
5. Try Exit and Cancel, then Exit and confirm. Check that a completed run exits without a PDF prompt, browser reload shows the native active-run warning, and a fresh start or Restart Piece uses a new run ID.
6. If practical, force storage to reject a save with completed history already present. Verify practice shows an unsaved warning and reopening the app recovers the previous history and checkpoint. Repeat for Restart Piece and verify the previous run remains resumable after a failed replacement save. With storage working, create a ninth terminal run and confirm retention removes the oldest terminal record after the new record commits.

**Competing tabs (A3).** Run `pnpm build`, then `node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>"` from the repository root. This uses a fresh profile, a loopback origin and native IndexedDB. It exercises both terminal outcomes against an active checkpoint, then closes Chromium and restarts it with the same profile and the server offline. Recovery runs through the production service worker.

Component tests hold and reject the final Exit and Return transactions while recording. They check segment finalization, playable and downloadable audio, cancellation and retry. Store tests exercise parsed V1/V2 predecessors with omitted, undefined and populated optional evidence, and reject edits to existing completed evidence alongside a late MIDI release.

For Human QA, use two updated tabs in the same browser profile with a disposable score.

1. Start pitch-first practice in tab A. In tab B, open its recovery card so the run is loaded and paused. Complete or end early in A and wait for the saved message.
2. Resume in B and restart a measure. Check the conflict alert, end early and copy or print B's report. Cancel Exit once to check that the local report stays available. Confirm Exit and reopen A's saved report. Compare the absolute stopping measure and evidence.
3. Start another run, record a checkpoint, then close the tab. With Prelude cached, go offline, reopen and explicitly resume. Check the original passage, assessment focus and input configuration, then end early and reopen the saved report.
4. For the audio correction, resume a disposable active run in tab B and record a segment there. Save a new checkpoint in A. Choose Exit in B and accept both prompts. Check that B stays open, shows the conflict and lets you finish, play and download the segment. Cancel the next audio-discard prompt and verify the download is still available. For Return to Targeted Practice, start the focused run in B and resume that run in A before making the competing save.

### Report and dialog accessibility

Build the application and run the local Chromium check with its disposable profile.

```sh
pnpm build
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --dialogs
```

The test opens Print from both the library and Study View. It checks the accessible dialog name, description and modal state in Chromium's accessibility tree, tries to focus a background control, traverses both ends with real keyboard events and closes each layer separately. Viewports cover 1280×800, 768×1024, 320×360 and 640×320 with 200% root text in the short landscape case. It checks canceled and failed downloads, successful retry, two native print requests with the absolute early-stop filename, clipboard denial with selected report text, and the legacy Practice Session report.

The release check answers one displayed flashcard on the virtual keyboard, presses Escape twice at Practice Complete, then explicitly finishes the session. It holds the export folder picker promise while sending Escape and a native close request to Settings, then settles the picker and closes Settings. A separate browser fixture builds two instances of the weekly dialog in memory, opens one inside the other, checks all four accessible references and restores the child and parent openers in order. The fixture is only loaded by the browser test.

To replay the original failures, give the runner a production build of commit `55de338` and add `--baseline`. The baseline probe checks the observed failure in each workflow. Running the ordinary acceptance assertions on those same assets fails on the initial Print focus.

Owner QA uses a screen reader to check dialog names, descriptions and return focus. At a narrow viewport, open Print from Study View, press Shift+Tab, then Escape twice. Try canceling a file picker with a temporary recording, retrying its download, and canceling the system print sheet for an early-ended run. Confirm the recording or report remains available.

### Storage failure resilience (A6)

Build once with `pnpm build`, then run both checks from the repository root with a local Chromium executable.

```text
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --storage-failures
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --blocked-site-data
```

The first check injects quota errors and denied storage getters before Prelude mounts. In one mounted Ear Training screen it fails writes for both volume controls, retries instrument volume and checks that the feedback setting and its warning remain local. Retrying feedback volume clears its own warning. An independent tab checks the exact saved values. The check also exercises What’s New dismissal, repertoire selection and a partial reset. A fresh page loads from the service worker with the server offline and localStorage denied, then reads its migrated score from IndexedDB. To replay the four original symptoms, point the same runner at a preserved production build of `80ed5b0` and add `--baseline`.

The second check creates a fresh Chromium profile with site data blocked in its native preferences. It requires a browser-generated `SecurityError`, toggles middle C on the virtual piano, adjusts feedback volume and opens practice screens. The score and run libraries must report unavailable storage. Both candidate scenarios create a named legacy preset, configure Note Recognition for one correct answer, play the displayed note, finish and check the summary. On return to the editor they verify the selected preset, unsaved status and disabled Save button, then read the downloaded JSON from the profile’s download directory and compare the full document with the expected working library. In the seeded scenario, the independent reader compares all four IndexedDB documents, their migration receipt and the retained localStorage snapshots before and after the workflow.

For owner QA, use a separate browser profile. Block site data, reload and open Legacy Practice Sessions. Create a preset, add Note Recognition, set Target to 1 and enable Show target name. Answer on the virtual piano, finish and return to the editor. Check that **Unsaved local presets** is visible. Download the JSON and open the file to check the preset name, exercise and target. Allow site data, reload and check the original saved library. A previously installed offline copy requires its service worker and cache to remain accessible.

**Local preset recovery.** Copy or download the JSON before closing or reloading the tab. The schema-2 file captures the open working library, including presets, exercises, curricula and the last-used preset ID. An unavailable saved library stays in its original storage. Recovery from the downloaded file is manual. With site storage available, recreate the desired presets using the file as a reference and choose **Save**. The weekly-plan importer expects its own plan format. The session summary offers a separate report before leaving the completed session.

### Library concurrency and draft recovery (A4)

Run `pnpm test src/features/staff-builder src/features/practice-session src/features/app-update src/lib/storage src/App.test.tsx` and `pnpm verify`. The production runner starts a disposable Chromium profile and a localhost server for each invocation.

```text
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library --preset-stress
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library --historical=1
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library --historical=2
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library --historical=3
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --library --historical=4
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist --migration-errors
node tests/browser/piece-practice-writers.mjs "<path-to-Chromium>" dist
```

Run the profiles sequentially. Every library run queues two first-launch migrations behind a real IndexedDB transaction, preserves the exact source bytes and checks all 40 pairs of concurrent preset additions. Each tab creates a unique ID and name, enters an unsaved state and clears the preceding acknowledgment before saving. An independent reader compares the full ID-to-preset map, prior ordering, curricula and selection after every pair. The 80 generated UUIDs use the prefix `a4000000-0000-4000-8000-` and twelve-digit suffixes 1 through 80. Their names identify the round and tab. The runner prints a digest of the stored ID order, including the original migrated preset. It also compares independent score edits with their drafts, aborts a partly written transaction, checks quota feedback, cancels a queued import, fences a stale edit and deletion, and compares every document after a full offline Chromium restart.

The default source fixture was captured by creating a piece, inserting a measure and saving a Note Recognition preset in the committed 2.9.33 production build. Historical cases exercise supported wire shapes, ties, annotations, curricula, practice metadata and a competing draft. The migration error suite preserves malformed and future data and denies IndexedDB access. The final command runs the independent A3 regression. To reproduce earlier failures, use the 2.9.33 build with `--library --baseline`, or the reviewed Web Lock candidate with `--library --legacy-storage --preset-stress`.

For Human QA, finish older saves and close older tabs. Open two updated tabs in the same browser profile. Check a familiar pre-update piece, its annotations, a preset and a recoverable draft before working with disposable new pieces.

1. Create a different score and legacy preset in each tab. Reopen the libraries and verify all four additions.
2. Open one score in both editors. Insert a measure in one and a different measure in the other. On conflict, download the local piece. Reopen the saved library and verify the winning edit. Restart offline, open the losing version under Recoverable drafts or Restore Draft, and compare the measures.
3. Leave a card open in one tab and edit that piece elsewhere. Try deleting from the old card. Check the warning, reopen the saved library, and review the current title and score before confirming any new deletion.
4. Before first launch in a disposable profile, place unreadable text in the old preset key. Choose Start Fresh, create and rename a preset, save, and reload. Repeat with the stored document changed in another tab before Save. Add a second local preset and check that the backup contains both.
5. After a musical conflict, close the editor, open another piece, and reopen the saved library. Recover the losing draft and check that its measures survived. Use Discard draft only when ready to remove that copy.

### MIDI Diagnostic musical projection and report

Focused validation: `pnpm test src/components/midi/midi-diagnostic-capture.test.ts src/components/midi/midi-diagnostic-message.test.ts src/components/midi/midi-diagnostic-musical.test.ts src/components/midi/midi-diagnostic-report.test.ts src/components/midi/midi-diagnostic.test.tsx`.

Coverage includes both release encodings/velocities, precise duration, repeated and overlapping notes (FIFO plus ambiguity), independent pitches/channels/inputs, missing endpoints, continuity across pause/resume and disconnect/reconnect, malformed/invalid payloads, nonfinite/backward timestamps, CC64 thresholds and repeated/intermediate values, arbitrary CC, pressure/program/pitch bend/system messages, ordinary F8/FE hiding with raw preservation, background counters after eviction, partial-evidence warnings, deterministic reports, immutable raw evidence, view-only switching, and stable clipboard fallback/retry.

Manual Yamaha check: play and release C4 softly, then firmly; inspect separate velocities and held durations. Repeat with simultaneous notes and same-pitch overlaps, operate sustain, and verify key-release duration is unaffected by pedal state. Switch to Raw MIDI and confirm F8/FE bytes remain. Pause with a pending note, resume and release, then repeat across device disconnect/reconnect: neither case should be paired across the gap. Send enough background messages to overflow the ring and verify prominent partial-evidence warnings. Deny clipboard access, receive more MIDI, and ensure the selected fallback stays unchanged until retry. Check keyboard operation, details, horizontal scrolling, and tablet/mobile layouts. No AI or provider calls are needed.

## Practice Sessions 2.0 — weekly foundation (pending owner review)

Focused tests cover the schema-2 pool and all nine existing native concepts; strict/unknown fields, IDs/revisions, malformed and oversized UTF-8 JSON, numeric/selection limits, rotation references, musical validation, no legacy conversion, and the documentation/Copy-for-AI example. IndexedDB boundary tests use the existing test-only serialized fake (not a new production dependency) for immutable reloads, duplicate/conflicting revisions, confirmation, concurrent/stale writers, commit/request rollback, retry, limits, unavailable/blocked access and corrupt/future records. Native historical settings are retained. Calendar cases cover Sunday/Saturday, month/year/leap boundaries, explicit DST provenance and different UTC/local dates without fixed-millisecond subtraction.

Mounted tests cover explicit save/cancel, revision history, JSON retention/retry, file reads/size rejection, focus return, Strict Mode lifetimes and stale callbacks after close/unmount. An explicit in-flight save is allowed to complete durably after close; it must not update a stale UI. Existing Practice Sessions execution/import/guide tests remain compatibility coverage. Full verify must also retain the protected staged v2.9.21 export, printing, calibration and Improv replay regressions.

Local Chrome QA uses `.dev/weekly-foundation-browser-qa.mjs` and isolated runs under `.dev/qa-runs/`, exercising the actual mounted app, native IndexedDB save/reload/revisions and concurrent transactions, actual File.text, v1 import, AI guidance, navigation and 1366/1024/768/375/320px layouts. Production analysis uses `.dev/weekly-foundation-inspection.mjs`; verify the 35-entry precache, single React owner, VexFlow vendor and lazy Improv/Study View boundaries. Synthetic data/headless responsive evidence does not establish physical Chromebook/phone touch, assistive technology, real storage quota/disk-power-loss durability or musical performance. No new detector/grading claims apply.

The staged 49-file v2.9.21 index and eight original housekeeping lines are protected; final review must compare all index blobs, preserve these lines byte-for-byte and include both staged release and unstaged foundation changes plus all untracked source in CxR. This checkpoint adds no dependency/network operations and no package or What's New mutation. Daily execution, persisted attempts, interrupted-attempt recovery, comparisons and offline device-specific QA belong to later checkpoints.

Weekly foundation validation completed: focused Practice Sessions **21 files / 204 tests**; full pnpm verify **266 files / 3933 tests** (four new suites, 90 new tests). TypeScript, lint and build passed. Lint retains only the pre-existing protected acoustic-input ref-cleanup warning. Expected jsdom canvas diagnostics and existing large-chunk/build timing warnings remain; no dependency installation, lockfile change or network access occurred. Offline/warn configuration handled the existing pnpm metadata mismatch.

Actual local Chrome/155.0.8059.40 native IndexedDB/UI QA passed at 1366, 1024, 768, 375 and 320px: explicit import/save/cancel, duplicate/conflicting revisions, confirmation/history/reload, real concurrent stale-write rejection, file upload, AI guide, legacy v1 import and navigation, with no MIDI/microphone requests. Evidence: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/weekly-foundation-browser-6dFqd2/results.json. New dialogs fit the available client area. Existing body min-width:320px causes 15px document overflow with classic scrollbars at 320px; shared CSS was preserved and this is a known layout limitation.

Production offline service-worker reload, saved-definition viewing and confirmed newer-revision saving passed; the original revision remained unchanged. Evidence: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/weekly-foundation-offline-jTlCYp/results.json. Precache remains **35 entries / 31 unique URLs** (four duplicate icon paths already present). Main JS is **1034414 bytes**, +27124 versus the protected QOL baseline, below the 2 MiB ceiling; Improv **115975**, Study View **7053**, VexFlow **1119962** bytes. Single React ownership, lazy Improv/Study View and standalone VexFlow vendor/font boundaries passed. Validation log and bundle analysis: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/weekly-foundation-validation-3Ey7Y5. No installed-PWA, physical device/touch, assistive-technology, real quota or power-loss durability claim.

## Weekly execution and saved attempts — Checkpoint 2

Focused regressions cover ordered empty/one/multiple/off-rotation selection, advisory rotations/editing, all nine concepts through the existing native adapter, separate occurrence/attempt IDs, completion/early Stop/selection Skip, Bonus versus Repeat, stale/duplicate callbacks, start acknowledgement, progress/terminal coalescing, write failure/retry with original stop instant, interrupted recovery, live ownership/lease fallback, concurrent/stale writes, strict/future data, immutable revision/settings/target metrics and bounded retention. Date cases preserve local start attribution over midnight, travel, Sunday/Saturday, DST and year boundaries. Mounted tests preserve Legacy Practice Sessions and native reports/printing and cover Strict Mode, hidden navigation and input-activity reporting. The existing fake does not model aborted schema upgrades; mounted fixtures initialize it, while fresh native Chrome opening exercises actual Strict Mode.

Chrome QA uses .dev/weekly-execution-browser-qa.mjs and actual mouse interaction with the mounted app/native engines. It exercises all nine launches/stops, native simulation completion/Bonus/Repeat (stored provenance is simulation), injected MIDI through the existing physical-input path, independent saved history, native concurrent transactions, reload interruption and desktop/1024/tablet/375/320 layouts. Production offline QA must verify saved attempts, recovery and new attempt writes. These are synthetic/headless results, not physical piano, subjective audio quality, phone touch, assistive technology or storage power-loss evidence. Existing 320px global body/classic-scrollbar overflow remains outside this checkpoint.

Full verify includes all protected staged v2.9.21 suites. Preserve every index blob and the eight original housekeeping lines; CxR must include protected staged QOL, reviewed foundation and new unstaged/untracked execution work with a complete source companion. Use only existing dependencies and process-local offline/warn pnpm settings.

Final Checkpoint 2 validation: focused Practice Sessions **26 files / 282 tests**; cumulative pnpm verify **271 files / 4011 tests** (five new suites, 78 new tests). Lint, TypeScript and production build passed. Only the existing protected acoustic-input ref-cleanup lint warning remains. Existing jsdom canvas/build size/plugin-timing diagnostics remain. The initial full run discovered four local baseline backup test copies; their bytes were preserved under .snapshot suffixes (no product-test exclusion/config changes), then verify passed. No package/lockfile/dependency/network/index mutation occurred.

Actual local Chrome/155.0.8059.40 mouse/native-engine QA passed all nine launches/stops, simulation completion/Bonus/fresh Repeat with source provenance, separate skips, synthetic MIDI ownership with one explicit connection, real native concurrent-write rejection, fresh Strict Mode schema opening, background/reload interruption and 1366/1024/768/375/320 layouts. Exact definitions remained unchanged; 16 synthetic history rows were checked. Evidence: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/weekly-execution-browser-WqaM6B/results.json. Physical instrument performance and five-minute Reading Flow browser completion are not claimed; target completion for all concepts is deterministic adapter/native-regression coverage.

Production offline service-worker reload, stopped-attempt save, abandoned-start interruption recovery and new native attempt writes passed; original attempts and definitions remained unchanged. Evidence: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/weekly-execution-offline-St366Z/results.json. Main **1065553 bytes**, +31139 versus Checkpoint 1; lazy Improv **115975**, Study View **7053**, VexFlow **1119962** bytes. Single React runtime, lazy boundaries/vendor fonts and **35 manifest entries / 31 unique cached URLs** passed. Validation/bundle evidence: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/weekly-execution-validation-9z49wt. Existing 320px body/classic-scrollbar overflow, physical touch/assistive technology, installed-PWA shell, real quota/power-loss and subjective audio QA remain limitations. Web-Locks-unavailable lease fallback needs refresh after 30 seconds; no silent retention deletion.

## Violin calibration ambient-noise advisory

Presentation regressions cover immediate placement beneath all four open-string headings, static accessible labelling outside live regions, persistence through listening/Uncertain/accepted states, unchanged tolerance/Continue/skip controls and the separate summary entry flow. Validate responsive wrapping in local Chrome at 320px and wider. This is UI guidance based on the owner's physical observation, not synthetic proof of acoustic noise detection or changed acceptance. Existing calibration and Practice Sessions regressions remain required.

Advisory validation passed: focused **39 files / 628 tests**, full `pnpm verify` **271 files / 4018 tests**, TypeScript and production build. Follow-up lint retains only the existing protected acoustic-input cleanup warning. Actual local Chrome/155.0.8059.40 mounted Strict Mode presentation QA passed **80 string/state/width cases** at 1366, 1024, 768, 375 and 320px, plus real mouse skip/summary controls. Notice text wraps without clipping; the existing 320px body minimum/classic-scrollbar document overflow is unchanged. No physical-instrument, microphone, acoustic algorithm or assistive-technology verification is claimed. Screenshots/results: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/violin-noise-browser-LKvchk. Validation log: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/violin-noise-validation-y21gFM/verify.log. Bundle main +596 bytes; single React, lazy Improv/Study View, VexFlow vendor and 35-entry precache remain intact.

## Daily Piano Lesson — Checkpoint 1A

Fresh pre-implementation `pnpm verify` at HEAD `2e5cbe66dac8922ec1653b4755351463caeb5a19`, package 2.9.21, passed **271 files / 4018 tests**, lint, TypeScript and a new production build. Log: `.dev/qa-runs/morning-launch-1a/baseline-verify.log`. Installed dependencies are used with process-local CI/offline/warn settings; no install, lockfile, network or release bookkeeping change is authorized.

`practice-lesson-preferences.test.ts` covers explicit choice/change, exact identity-only persistence, missing/corrupt/future/invalid data, denied reads/writes and no write-on-load. `practice-lesson.test.ts` covers local weekdays, authored order, absent/empty advice, invalid references/settings, duplicate references and detached historical configuration snapshots. `practice-program-morning.test.tsx` integrates the existing program/attempt stores, executor and runtime with mocked native presentation boundaries: card placement, explicit preference, current-head lookup, frozen revision, one-action selection/start, manual edit/fallback, missing/unavailable definitions, delayed/rejected acknowledgement, Retry identity, rapid clicks/Strict Mode, native start scoping, connection/denial and cancellation. The existing serialized IndexedDB fake is reused and initialized for Strict Mode fixtures; it does not certify browser durability.

Native Melody and Ear Training session regressions cover once-only hosted start, unchanged standalone/manual starts, cancelled setup, native cleanup and same-context Melody audio continuation. Existing manual queue, schema-1 import, V1 runtime, recovery, Repeat/Bonus/skips and native report suites remain required. No timing, musical scoring or notation assertions are weakened.

Fresh-build browser QA uses `.dev/morning-launch-browser-qa.mjs`, with random disposable profiles/results under `.dev/qa-runs/morning-launch-1a-browser-*`. The current successful run is recorded in `.dev/qa-runs/morning-launch-1a/browser-path.json`. It uses real Chrome mouse input, native IndexedDB transactions, a seven-second acknowledged-start delay, real AudioContext/HTMLAudio and no artificial Runtime.evaluate user activation. Connected MIDI uses injected browser access/input; a separate real Chrome Web MIDI denial checks permission/error presentation. No real instrument or OS permission click is inferred from injection/CDP permission controls.

Acceptance covers 1366×768, 1280×800, 1024×768, 768×1024, 375px and 320px; explicit preferred choice, revised heads, one-action first native launch, duplicate prevention, missing advice/manual queues, legacy schema-1/V1 entry, native audio activation and save failure/retry. Primary actions must fit the viewport; existing global 320px scrollbar overflow and Reading Flow notation limits must be distinguished from new clipping. Physical piano/audio quality, real MIDI hardware, touch/assistive technology and installed-PWA testing remain owner checks. Final counts and observed native activation outcomes belong in the checkpoint handoff and generated QA results.

Final Checkpoint 1A validation passed: focused **31 files / 378 tests**; full `pnpm verify` **274 files / 4058 tests**, including lint, TypeScript and production build. Three suites and 40 tests are added over the fresh baseline. Only the existing acoustic-input cleanup lint warning, jsdom Canvas notices and build size/plugin timing warnings remain. Logs: `.dev/qa-runs/morning-launch-1a/focused.log` and `verify-final.log`.

Chrome **155.0.8059.80** acceptance against the final emitted `assets/index-De03dNq8.js` passed all six landing sizes and seven recorded workflow cases. Configured Flashcards, Reading Flow and Ear Training each reached playable state with one Start action and zero native continuation actions. A native seven-second IndexedDB transaction delay preserved no-engine-before-acknowledgement and one attempt after rapid clicks. Reading Flow's real context reached running after that delay with transient user activation false and sticky activation true; Ear Training's actual HTMLAudio play promises resolved. Real Chrome Web MIDI denial retained the selected queue with actionable guidance. Synthetic MIDI delivery reached the active native engine and retained MIDI provenance. Repeat, Bonus, separate skips, failed-start retry, manual selection and schema-1/V1 entry passed; saved program definitions stayed unchanged. Evidence: `.dev/qa-runs/morning-launch-1a-browser-Sw1AlF/results.json` and its screenshots. The 320px body/classic-scrollbar overflow remains 15px as before; the new Start button stays fully visible, and no Reading Flow readability fix is claimed.

## Daily Piano Lesson — Checkpoint 1B

Accepted baseline is clean HEAD `766115b9fc6b5d30e0f1fc94511610e625cee1b8`, version 2.9.21, with all 16 accepted 1A files matching their prior review hashes. Fresh baseline lint/typecheck and **274 files / 4058 tests** passed. The baseline verify build collided with early implementation edits; it is not counted as a baseline build pass. A read-only `git archive` copy of committed 1A source was built independently using the same installed dependencies and explicit pnpm directory selection; that build passed. Generated copies live under the ignored QA directory's `node_modules/accepted-baseline` so ordinary lint/test discovery excludes them. No dependencies, lockfile or release metadata changed. Evidence: `.dev/qa-runs/lesson-1b/baseline-verify.log` and `baseline-build.log`.

Focused Checkpoint 1B tests passed **34 files / 413 tests**. Final `pnpm verify` passed lint (one existing acoustic-input cleanup warning), typecheck, **277 files / 4093 tests**, and a fresh production/PWA build. Three suites and 35 tests are added over baseline. Existing jsdom Canvas notices and bundle/plugin warnings remain. Logs: `.dev/qa-runs/lesson-1b/focused.log`, `types.log`, `build.log` and `verify-final.log`.

`practice-program-lesson.test.tsx` covers inactive initial launch, Strict Mode, authored transitions, delayed/failed terminal acknowledgements, rapid Next/Repeat, pending-start Finish, Finish cancelling a delayed Next, stopped-early versus unperformed selections, explicit skips, Bonus identity and the advisory threshold without forced stopping. Executor regressions verify terminal-before-next-start ordering, retry without automatic progression, immutable native entries, distinct Repeat occurrence/attempt identity, deliberate skip evidence, foreground-generation cancellation and queue limits. `use-lesson-pacing.test.tsx` covers foreground availability, excluded waits, Strict Mode, continued practice beyond ten minutes, midnight and daylight-saving wall-clock jumps. `practice-lesson-cues.test.ts` covers real clefs, mixed settings, minor arpeggios, exact single D harmonic minor, classical melodic-minor directions, sharp-tonic repertoire, native engine purposes and invalid/unsupported fallbacks. Native Melody/Ear tests verify unavailable/ready/cleanup activity callbacks; existing standalone/audio/MIDI/result/recovery/manual/V1/schema-1 tests remain in full verification. Accepted morning tests retain current revision, frozen snapshots, preference, MIDI and acknowledgement coverage, with Repeat's intentional lesson hosted-start behavior updated.

Fresh Chrome QA uses `.dev/lesson-browser-qa.mjs` and disposable local profiles; `.dev/qa-runs/lesson-1b/browser-path.json` identifies the final run. Real mouse clicks, native IndexedDB acknowledgement delays, native AudioContext and HTMLAudio exercise a four-engine authored lesson, a deliberate early finish, Bonus/Repeat, explicit Skip, manual fallback and legacy schema-1/V1 entry. Reading Flow runs its actual one-minute target and retains its existing per-phrase Try Another actions. A completed time target is not a claim of correctly played notes. Connected/cold MIDI uses synthetic browser MIDI access/events; physical instrument, OS permission interaction, audible quality and subjective piano-distance comfort are not certified. Browser evaluation grants no artificial user activation.

All six sizes (1366×768, 1280×800, 1024×768, 768×1024, 375px and 320px) are recorded for playing, transition controls and Reading Flow. Normal lesson completion strips reflow without an inner scroll region. Reading Flow's narrow horizontal overflow and small notation are explicitly compared with a fresh committed-1A browser run, identified by `baseline-browser-path.json`: document width remains **434px** at both 375px and 320px. Native staff SVGs remain about **480×189.47 CSS px**, clipped/scrolled inside their existing viewports. This is an existing Checkpoint 2 blocker, not a legibility repair or a new lesson-control regression. No notation geometry, Focus Staff, grading or persistent evidence format changed.

The final Chrome run also uses the real page lifecycle freeze/active controls during a seven-second native attempt-start transaction delay. Acknowledgement retains a closed interrupted attempt, without mounting an engine or automatically resuming. Melody's owned context is observed closed after Finish. All 18 layout captures and 10 resulting attempt/skip records pass the final script, with definitions unchanged and no uncaught browser exceptions. One earlier full run, concurrent with focused tests, failed an unchanged guide-dialog focus assertion; the final independent full verification passed without changing or weakening that test.

### Checkpoint 1B review correction: durable completion wording

The lesson presentation distinguishes Finish intent from acknowledged completion. Failed/pending writes or unresolved current-attempt evidence show **Finishing lesson**, keep the existing Retry saving action and block Return, including the detailed report's return callback. Queue exhaustion alone cannot claim durable success. A saved-attempt label requires resolved evidence; the blanket claim that all attempts are saved is removed. Successful Finish uses neutral wording about unperformed selections, including when nothing was played. Executor behavior, timing, reports and audio/MIDI ownership are unchanged.

Seven additional lesson regressions cover Finish with a failed terminal save and successful Retry using the same attempt, pending terminal acknowledgement, failed initial acknowledgement after Finish with Retry, exhausted-queue error/write/unresolved evidence, and neutral completion with no attempts. The existing pending-start test also asserts no saved claim and a disabled Return before acknowledgement. Focused verification passes **34 files / 420 tests**; full `pnpm verify` passes lint, typecheck, **277 files / 4100 tests** and build. Results are recorded in `.dev/qa-runs/lesson-1b-durability-correction/verify-final.log`. The earlier Chrome runs above remain historical 1B evidence; this narrowly scoped wording/guard correction is verified through component/persistence tests and the full suite.

## Comfortable Reading Flow — Checkpoint 2

The clean accepted baseline is HEAD `2e360b5243320283584ee7ae5446e16aed250b3f`, package 2.9.21. Fresh pre-edit `pnpm verify` passes **277 files / 4100 tests**, lint, TypeScript, production build and the 35-entry PWA precache. `.dev/qa-runs/reading-flow-2/baseline-verify.log` records it. The baseline browser run also finishes before source changes; `baseline-browser-path.json` in that directory identifies its disposable Chrome profile, measurements and screenshots.

New presentation tests cover one/two-measure score windows, lead-in and absolute count ticks, unchanged full-score identity/events, timed progression through both measures, explicit subsequent phrase generation, resize/Focus without regeneration or lost native results, and opt-in notation sizing/scroll follow. Renderer tests exercise both clefs, every supported Melody key, all projected notes/rests/accidentals, extreme ledger notes and unchanged shared defaults. Existing Staff Builder/Piece Practice suites guard editing, geometry, reports and scoring. Hosted Flashcards omission, standalone focus, reachable host Finish and native cleanup/blocked-audio/Strict Mode regressions remain covered without weakening native evidence assertions.

Fresh-build Chrome QA uses `.dev/reading-flow-2-browser-qa.mjs` with isolated profiles under `.dev/qa-runs/reading-flow-2-browser-*`. It captures equivalent lead-in, measure 1, keyboard-hidden, Focus and measure 2 states at 1366×768, 1280×800, 1024×768, 768×1024, 375×812, 320×768 and reduced-height 1024×600. Measurements include SVG/viewport bounds, actual SVG staff-line separation, highlight/scroll geometry, document overflow and control bounds. A fixed wall-clock seed makes before/after music comparable; native performance and AudioContext clocks run in real time. Only real mouse input grants user activation; synthetic Web MIDI access/events are explicitly distinguished from physical instrument QA.

Acceptance additionally checks actual two-measure timing, explicit Try Another, a later Reading Flow exercise, resource closure/background interruption, hosted versus standalone focus, manual V2 and legacy schema-1/V1. One predictable horizontal music scroller is permitted on narrow screens; new document-wide overflow and nested per-measure scrolling are not. Baseline staff spacing is approximately 6.31px; desktop/Chromebook acceptance requires substantially larger notation. Physical piano-distance comfort, real MIDI hardware/audio quality, touch/assistive technology and installed-PWA behavior remain owner checks. Final counts, exact build identity and browser artifact paths are recorded in the checkpoint handoff.

Final focused validation passes **163 files / 2237 tests** and full `pnpm verify` passes lint, TypeScript, **279 files / 4121 tests** and production build. Two suites and 21 tests are added. One focused run concurrent with Chrome failed an unchanged Piece Practice unload-guard assertion; the independent focused rerun and full suite pass without changing that test. Existing acoustic-input lint, jsdom Canvas, dependency-state and large-chunk warnings remain. Evidence: `focused-isolated.log` and `verify-final.log` in `.dev/qa-runs/reading-flow-2/`.

The successful Chrome/155.0.8059.80 run records 35 before-equivalent layouts plus phrase, transition and compatibility screenshots; `final-browser-path.json` identifies it. Staff spacing is **18px**, increasing to **22px** with the keyboard hidden, at all seven sizes. Normal active SVGs are approximately 1244×324, 1157×324 and 902×324 on the three laptop widths, and 792×324 on tablet/mobile. Narrow notation uses one playback-following horizontal scroller. The 375px document now fits its 360px client; 320px retains the existing 15px body/classic-scrollbar overflow. Native timed phrases, subsequent phrase generation, later-engine hosted activation, interrupted/stopped durable outcomes, original definitions and native resource closure pass. An existing collapsed PWA notice overlaps standalone Flashcards' bottom-right exit control; its focused button exits with real keyboard input. This checkpoint does not redesign that notice.

The independent production-offline Chrome run (`offline-browser-path.json`) loads all application assets through the service worker, starts the native Reading Flow lesson, enters Focus, stops/saves honestly and retains exact definitions. The PWA retains **35 manifest entries / 31 unique cached URLs**. Main JavaScript is **1088309 bytes**, +1632 against the fresh baseline; VexFlow remains in its unchanged vendor asset. No package/release, music generation, timing/scoring, executor or durable schema changes are included.

## Daily Piano Lesson teaching feedback — Checkpoint 3

Baseline HEAD `66814203d0043c0079ad78bcb3d341474193bfa7` was clean. Fresh baseline `pnpm verify` passed **279 files / 4121 tests**, lint (one existing acoustic-input ref-cleanup warning), types and production build (35 precache entries). Initial verification unexpectedly triggered pnpm 11 dependency recreation; denied registry requests were stopped. The owner then explicitly authorized offline-only restoration: the owner account restored the frozen lockfile's installed graph from its local cache with zero downloads. Subsequent validation sets `pnpm_config_verify_deps_before_run=false` and offline mode so pnpm cannot auto-install before scripts. No package, lockfile or release metadata changes are part of this checkpoint.

`practice-lesson-feedback.test.ts` checks native Flashcards/Sequences/Ear/Melody evidence and terminology, completed-target denominators, retry counters, response/completion means, null measurements, unknown and simulated sources, prescribed/Bonus boundaries, distinct outcomes, occurrence-based provenance, pending terminal/skips, empty selections and title-independent advice without historical claims. Executor regressions cover acknowledgement-only collection updates, delayed/failed terminal and skip writes, Retry upserts, preserved temporary reports, distinct Repeat identities, old manual attempt exclusion and second same-day lesson resets. Lesson component regressions run under Strict Mode and retain pending-save/Finish/Return behavior; summary tests exercise ordered outcomes and real native print controls. Existing manual V2, V1/schema-1, scoring, Reading Flow and report/print suites remain unchanged regression requirements.

Fresh-build Chrome QA must use isolated profiles, synthetic programs and all six requested sizes (1366×768, 1280×800, 1024×768, 768×1024, 375×812, 320×768). Cover a four-engine authored lesson, concise target feedback, expandable native reports/printing, finished/stopped/interrupted/skipped/unperformed work, Repeat/Bonus, same-day history exclusion, delayed terminal acknowledgement and failed-save Retry, later native activation/cleanup, readable Reading Flow and manual V2/V1/schema-1 compatibility. Record representative exercise and final screenshots including Chromebook/tablet. Synthetic notes establish input/feedback plumbing only; physical MIDI, audible quality, assistive technology and piano-distance comfort remain owner acceptance tests. Final counts and successful browser artifact paths belong in the checkpoint handoff.

Final verification passes **5 focused files / 83 tests** and full `pnpm verify` passes **281 files / 4145 tests**, lint, TypeScript and the fresh production build. There are two new test files and 24 additional tests. Existing acoustic-input lint, jsdom Canvas/media and Vite chunk-size/plugin-timing warnings remain; no scoring assertions were weakened. Final logs are `.dev/checkpoint3-focused-final.txt` and `.dev/checkpoint3-verify-final.txt`.

Both final Chrome/155.0.8059.80 runs identify the exact same `assets/index-DSKmOBJo.js` (1,095,741 bytes, SHA-256 `f63e4627f55f97384ffeab3774b3dbf3cc45a856ec4932227ff15d0dd0dc5331`). Lesson QA passes **24 layout checks**, 11 recorded scenario observations and 43 screenshots in `.dev/qa-runs/lesson-feedback-browser-KFGLyq/`. Reading Flow regression passes **35 layout checks**, 3 scenario observations and 43 screenshots in `.dev/qa-runs/reading-flow-2-browser-PNsDJK/`, covering the six requested sizes plus 1024×600. Both report zero runtime exceptions. Native staff spacing remains 18px / 22px; exact baseline-generated semantics, later native activation, resource closure, manual V2 and V1/schema-1 pass. Lesson QA exercises actual delayed/failed IndexedDB terminal writes and explicit Retry, unknown provenance, omitted unavailable means, completed/stopped/interrupted work, distinct Repeat/Bonus, explicit skips, and separate same-day lesson membership. The closing observation uses the available native result rather than repeating the recommendation cue.

`.dev/checkpoint3-final-boundaries.json` confirms all modified/new files are within the planned scope, with no staged files; package/lockfile, native result selectors/scoring, persistence and Reading Flow rendering owners remain unchanged. VexFlow remains `vexflow-BotlpbQR.js` (1,119,962 bytes), every JavaScript asset stays below the existing 2 MiB Workbox cap, and the precache retains 35 entries. Existing 320px classic-scrollbar/body overflow and the global PWA notice overlap remain accepted baseline limitations. Physical instrument quality, subjective piano-distance comfort, assistive technology and installed-PWA operation are not certified by these synthetic Chrome checks.


## Lesson clarity and build identity — Checkpoint 4

Fresh baseline at 0bde0c49786debbacfcd2abc414cce6013e94bd2 passed 281 files / 4145 tests. Public read-only inspection found successful build and deploy jobs in Actions run 39178713409 for that HEAD, and publicly served main JavaScript exactly matched the fresh baseline (SHA-256 f63e4627f55f97384ffeab3774b3dbf3cc45a856ec4932227ff15d0dd0dc5331). This establishes server provenance, not the owner's Chromebook active bundle.

Baseline isolated Chrome reproduced three retained selections in both V2 workflows. Morning Next already took one action. Manual V2 required Finish Session, Continue to next selection, then Start selected exercise, while displaying native Exercise 1 of 1 and a prominent Back control. V1 legitimately printed one exercise. The owner's exact route remains unknown; no lost-queue defect was established.

Regression coverage checks authored three-selection order, rapid Next with one acknowledged new attempt, delayed/failed terminal writes and explicit Retry, final Finish, distinct Repeat, Bonus/Stop/Skip/Return, legacy report scope, mounted collapsed drafts, hosted reading continuation/diagnostics, clean/missing/dirty/mismatched build revisions and unchanged vendor/PWA contracts. Tests evaluate Vite's production configuration function while retaining every existing vendor and PWA assertion. Package commands disable pnpm's automatic dependency verification and use offline mode; no dependencies or lockfiles are changed.

Fresh-build browser evidence is indexed by .dev/checkpoint4-before-browser-path.json, .dev/checkpoint4-after-browser-path.json, .dev/checkpoint4-boundaries-browser-path.json and .dev/checkpoint4-reading-browser-path.json. Before/after cover landing, active and transition screens at six requested viewports; boundary checks use real IndexedDB transactions and native browser audio with synthetic MIDI. Reading regression checks preserve 18px/22px staff spacing, playback-following, Focus/keyboard score identity, later activation and resource closure. Final counts and PWA update/offline artifacts are recorded in the checkpoint review report. Physical instrument performance, audible quality, installed Chromebook behavior, assistive technology and piano-distance comfort remain owner acceptance tests.


Final Checkpoint 4 validation passes **13 focused files / 209 tests** and **284 files / 4158 tests** in pnpm verify, including lint, types and a fresh build. Existing acoustic-input ref-cleanup, jsdom Canvas/media and Vite chunk/plugin timing warnings remain. Chrome/155.0.8059.80 passes 83 final layout checks plus Chromebook 125% reflow, with 124 screenshots across five successful isolated runs and zero runtime exceptions. Full review/file summaries and representative before/after screenshots are in .dev/checkpoint4-review.md. Final bundle is assets/index-YclCO2ch.js, SHA-256 14e9f4fd1cd6daa450c9e8f03da6896f26b16f81dad54f48e2022a456d7c9b16. PWA update waiting/activation and offline reload/save pass in .dev/checkpoint4-pwa-browser-path.json; single-exercise Finish, sound disclosure and mounted browser draft checks pass in .dev/checkpoint4-extra-browser-path.json. All final evidence uses the same compiled bundle. The local display explicitly includes local changes; no clean deployed revision is fabricated. Dependency graph, executor/evidence/scoring and native ownership boundaries are checked in .dev/checkpoint4-final-boundaries.json. The canonical CxR exporter is the final handoff step.


## Physical piano QA — Checkpoint 5

Baseline at 608d53eab92340c05094b9501f9f8eff8218ca0e: pnpm verify passed 284 files / 4,158 tests. Initial pnpm invocation later attempted auto-install; it aborted before module removal. Owner explicitly approved offline investigation/retry. All subsequent validation uses installed modules, process-local pnpm_config_verify_deps_before_run=false, offline=true and update_notifier=false settings (also npm_config equivalents); no install/upgrade/lockfile change is authorized.

Focused print coverage: exact queue occurrence membership/order, mixed truthful outcomes, prescribed/Bonus scope, pending/failure guards, direct-body print portal, existing options/print lifecycle. Focused Reading Flow coverage: no audio/recorder/grading or regenerated phrase in Ready, five-minute waits, preserved two-beat count and early-note scoring, both measures, Try Another, session-budget exclusion, prescribed/Bonus activity gate, Strict Mode, blocked resume, cancellation, interruption and teardown. Keyboard coverage: initial statuses, late connection, disconnect, explicit overrides, ordinary status refresh, Focus ownership and explicit choice across native V2 mounts.

Chrome QA uses disposable profiles and synthetic MIDI with real native audio clocks, external requests blocked, and artifacts under ignored .dev/qa-runs. Inspect actual Page.printToPDF output by page content, not just HTML. Baseline short native report reproduced 2 pages (second only browser header/footer); unchanged isolated-report probe printed 1. The owner's exact four-page attachment is not available in this workspace. Required acceptance includes full three-selection reports, mixed outcomes, optional diagnostics/narrow initiation, all six requested viewports, V1/manual/daily paths, offline PWA reload and native cleanup. Browser simulation does not certify physical instrument comfort or audible quality.

Final implementation verification: **284 files / 4,169 tests**, lint (one existing acoustic cleanup warning), typecheck, production build and PWA generation passed. Focused A: 5 files / 65 tests at its checkpoint; final focused B: 8 files / 162 tests; focused C: 5 files / 94 tests. Six-viewport Reading Flow acceptance captured 37 layouts; MIDI acceptance includes actual fresh permission denial, late connection, refresh, fallback, explicit overrides, Focus, Mobile Play, V1 and manual/daily V2. Mixed-outcome/failed-save/Retry and offline PWA reload/save/print pass.

Actual Chrome PDFs: native Reading Flow exercise 3 of 3 under Daily Piano Lesson - Short QA **1 page**; complete three-exercise summary **2 pages**; native diagnostics enabled at 320px **3 pages**; mixed five outcomes **2 pages**; V1 native report **1 page**. Extracted per-page PDF content confirms no blank final sheets. Final artifact index and every-file summary: C:/Users/nickb/Code/Repositories/prelude-midi-mentor/.dev/qa-runs/checkpoint5-final-NmK1l7/review.json. Native PDF evidence: .dev/qa-runs/checkpoint5-native-pdf-W52v6M; Reading Flow: .dev/qa-runs/checkpoint5-reading-9zvPEL; MIDI/V1: .dev/qa-runs/checkpoint5-keyboard-zinIHi; mixed/retry/offline: .dev/qa-runs/checkpoint5-boundaries-oDwnHR. No physical instrument or piano-distance comfort certification is inferred.
