# Prelude: MIDI Mentor

**Prelude is a browser-based, notation-first musicianship trainer with MIDI/virtual-keyboard practice, provisional acoustic Piece Practice, and a standalone microphone tuner.**

It displays notes using standard music notation, listens to a connected MIDI keyboard, and provides immediate feedback as the player practices.

The project began as a personal tool for improving note recognition and is being developed into a broader platform for learning how music works—not merely which keys to press.

## Live Demo

[Open Prelude: MIDI Mentor](https://nickbuzzerio.com/prelude/)

No account or installation is required.

A physical MIDI keyboard provides the full experience, but the on-screen keyboard can also be used.

---

## Features

### Connect your piano

Open **MIDI piano** in the top navigation, choose **Connect MIDI** and allow access. Prelude remembers the only eligible input automatically. If the piano exposes several ports, play a key before starting practice and choose the port shown under **Last note**. You can reconnect the same piano or choose a replacement here. Leave an active exercise or recording before switching.

Daily Fundamentals, Scales & Technique, Continuous Tempo, Rolodex, hosted repertoire and Improv share the choice. Free Play still accepts all connected keyboards. A saved connection can resume on this browser and device while permission remains granted. If the browser asks again, allow MIDI for the site. No data reset is needed.

### Saved repertoire: continuous practice and the Practice Rolodex

Open a saved Staff Builder piece and choose Practice. **Pitch-first remains the default.** Continuous tempo uses a physical MIDI piano for one to sixteen complete measures in constant 3/4, 4/4 or 6/8 at 40–120 quarter-note BPM. Study the authored grand staff in untimed Ready, begin the meter-aware count-in, and play through mistakes. Results distinguish correct pitch, early/late timing, wrong/missing/extra attacks and partial chords. Internal ties and rests retain their meaning; unsupported ranges are rejected rather than adapted. Timing thresholds remain provisional.

Standalone continuous practice accepts exact start/end ranges up to 16 measures, with 4/8/16 shortcuts and a two-slot current/upcoming grand staff. **Focus Staff** expands the music; notation follows engraved onsets without changing the musical clock. Play an unscored test note on your chosen piano before the first attempt. Replay retains valid same-session verification. Dense ranges must pass expected-attack and conservative storage admission; a capture limit interrupts visibly and retains the accepted evidence. Local history loads eight summaries per page and one full saved result on demand.

Piano Rolodex and lesson repertoire remain limited to **1–4 measures**. A longer standalone attempt cannot be silently shortened into a Rolodex entry. A1 room-audio recording and performance PDF reports remain deferred. Physical piano/Chromebook timing and reading comfort still require owner acceptance.

Use **Save to Practice Rolodex** from the saved-piece library or continuous setup, without completing a run first. Confirm source instrument, explicit eligibility, range and tempo; the snapshot preserves the full original score and context. Find it later in **Practice Rolodex → Practice Now**. Source edits or deletion do not change the saved music. Continuous execution is Piano-only with physical MIDI; Violin/Ocarina eligibility does not enable an acoustic continuous engine.

Today's Piano Lesson can optionally add one compatible saved Piano passage after its authored fundamentals. Repertoire defaults off; a saved preference avoids repeated morning setup. A1 native results, Rolodex date/progress and V2 fundamental acknowledgements remain separate, with their own Retry. Replay is a new performance. Comparable history and three-clean-run/later-day retention apply only to the exact accepted pitch/onset target; Automatic Qualification defaults off pending physical acceptance. No general mastery, fingering, hand, pedal or expression grade is inferred.

In pitch-first Piece Practice, a MIDI connection initially hides the virtual keyboard; Show/Hide remains available. Optional **Record performance audio** and **Recording details** are prominent, while Skip Target is secondary. Room audio is temporary and separate from MIDI assessment; only an explicit action requests microphone capture.

### Export numbers and suggested PDF names (implemented 2.9.21 checkpoint 1)

Downloads remember the next three-digit number locally for each sanitized name and exact format. Name and Number remain editable; lower manual numbers never lower the remembered sequence, 000 is reserved, and reaching 999 requires a new name or deliberate number reuse. Normal downloads advance after initiation; native Save As advances after successful stream closure. Storage failures retain a tab-local fallback. Prelude does not inspect existing disk files or guarantee unique suggestions across simultaneous tabs. Preferred-folder permissions, native replacement warnings and original MIDI/JSON/audio bytes are unchanged.

Staff Builder library/Study View, Piece Practice and Practice Session printing suggest piece/report titles such as `bells_of_notre_dame_001` and `weekly_practice_report_001`. PDF suggestions always use 001 because Prelude cannot confirm saving; the browser controls the actual filename, extension and destination. The application title is restored after the print lifecycle. Calibration and replay changes are not included in this checkpoint.

### Violin calibration tolerance (implemented 2.9.21 checkpoint 2)

The existing violin beginner preflight offers a locally remembered ±1–30-cent readiness slider, defaulting to ±10 cents, with one-cent adjustment buttons and numerical feedback. Stop listening before changing it; adjustment starts a fresh attempt while preserving prior results and their effective tolerance. The detector, evidence-stability gates, fixed tuning-quality colors and Piece Practice grading are unchanged. A ±1-cent selection does not establish one-cent microphone accuracy. Ocarina calibration is not included.

### Improv replay playhead (implemented 2.9.21 checkpoint 3)

Saved-take replay moves the blue playhead through the existing performance staff and follows it in a bounded 12-second desktop or 6-second narrow review window. The cursor uses the MIDI replay scheduler's musical time, which already excludes intentional capture pauses. Play restarts at zero; Stop and failures retain the last valid position, and completion retains the projected duration. Manual review navigation returns when playback stops. Notes, key-down trails, original Take 1 and MIDI/JSON evidence remain unchanged. Sampled piano audio timing is approximate; the display does not infer a score or grade the performance.

### Improv Musical Insights V1 (implementation candidate)

Open a saved Improv or First-Take performance to explore **Musical Insights**. A local Web Worker analyzes the complete committed MIDI evidence and presents pitch-class and velocity distributions, activity and key-down observations, competing major/minor tonal possibilities, conservative chord outlines, possible phrases, and repeated or transposed five-note figures. Findings include their supporting observations and limitations. Sparse or chromatic playing can remain explicitly insufficient or ambiguous; these are descriptive hypotheses, not an accuracy grade or an AI lesson.

Repeated figures have stable names such as **Figure 1** across their timeline occurrences and evidence. Distinctive ascending or descending leaps can qualify, while commonplace stepwise scale runs remain suppressed. Ordinary expressive MIDI messages preserve nominal-note observations; observed pitch bend or modulation excludes affected pitches until explicit recovery permits new notes. Tonal candidates describe eligible MIDI-note evidence, never verified acoustic pitches. Pedal state is handled separately from physical key-held chords.

The chronological musical timeline supports keyboard navigation and passage selection. Selecting a finding moves the existing performance staff; **Replay selected passage** is a separate action. Passage replay uses pause-compressed musical time, plays only attacks begun inside the selection, and releases replay voices at its end. Notes already sounding before the selection are not retriggered. Sampled-piano sustain remains approximate.

Analysis is disposable and recomputed from saved evidence, including older recordings. It requires no microphone, account, cloud provider, database migration, or recording rewrite. Raw note timing, velocity, sustain, First-Take identity, Pause/Resume controls, and existing MIDI/JSON exports retain their original contracts. After the application has been cached, analysis and replay work offline. See [architecture and analysis policies](./docs/ARCHITECTURE.md#improv-musical-insights-v1) and [validation and device QA](./docs/TESTING.md#improv-musical-insights-v1).

### Ocarina fingering guide (2.9.8, provisional)

Ocarina microphone Piece Practice now shows a **Standard 12-hole Alto C — provisional profile** with FRONT finger/subhole and BACK thumb diagrams, expected-note instructions, and separate fresh live pitch-derived suggestions. Thirteen natural concert pitches from A4 through F6 are mapped; unsupported pitches retain their written targets and show unavailable fingering. Filled means cover; outlined means open, with accessible text equivalents. The manufacturer's chart and physical subhole layout remain unverified. Pitch cannot identify actual covered holes, and the guide changes no grading or recording. See [the complete provisional chart and limitations](./docs/OCARINA_FINGERING.md).

### Playing workspace cleanup (2.9.7, committed)

Piece Practice now keeps its header compact and puts measure progress, large Expected/Actual feedback and essential listening buttons ahead of notation. The violin fingerboard remains a right-side companion on wide screens. Recording controls, Practice Details and acoustic analysis/export follow the workspace; active recording, failure/limit notices and temporary-audio warnings remain visible near the top. The violin diagram enlarges the proportional first-position region, omits the unused string length toward the bridge, and groups string/sticker/alternate controls in **Fingerboard options and details**. Grading, calibration, recording, MIDI and saved evidence are unchanged.

### Violin first-position fingerboard (2.9.6, committed)

Violin microphone Piece Practice includes an advisory four-string fingerboard beside notation on wide desktops, stacked on smaller screens. A diamond identifies the expected pitch and suggested first-position location; a separate dashed circle identifies a reliable live pitch-derived possible location on the assumed string. Choose a string, inspect open-string/fourth-finger alternatives, or hide beginner pitch-name stickers. Written accidentals are preserved where supplied by the score.

Microphone pitch cannot identify the actual string or finger. Stale, uncertain, absent, unsupported and conservatively flagged harmonic readings have no live marker. The schematic uses proportional string length, not measured finger distances; it changes no calibration, grading, duration assessment, recording or evidence. See the [verified mapping and limits](./docs/VIOLIN_FINGERBOARD.md). The separate ocarina guide uses the provisional standard profile described above.

### Optional performance audio recording (2.9.5)

Piano MIDI Piece Practice now offers default-Off **Record performance audio**, extending 2.9.4's violin/ocarina recording. Recording captures the piano sound heard by your microphone; MIDI still handles note grading. Headphones-only piano output may not be captured. Virtual keys can use the same room microphone option but do not synthesize recorded audio. Only explicit opt-in requests microphone permission; no pitch detector or analyzer is started for piano recording.

Recordings stay local and temporary, separate from scalar JSON, reports and saved runs. Stop recording before playback, then open **Performance Recordings** to listen and download each native-format segment. Download desired files before leaving: no audio is recovered after closure, and mobile termination may bypass warnings. Restart Measure remains continuous; pause/interruption releases the microphone, with an explicit **Resume recording** action afterward. Completion can cut off the final note's tail. Existing 20-minute and soft 16 MiB limits remain. See the [recording handoff](./docs/PIECE_PRACTICE_RECORDING_HANDOFF.md) and [physical QA checklist](./docs/TESTING.md).

### Piece Practice feedback cleanup (2.9.3)

Measure progress appears beside the playing pitch fields; remaining measures include the unfinished current measure within the selected practice range. A brief checkmark names the specific pitch/attack just accepted, independently of the next target and live tuning feedback. This does not grade written note duration. Microphone feedback prominently separates signed cents and FLAT/SHARP/CENTERED from detected frequency; graded evidence is labeled Last graded attempt and Detected frequency at graded attempt in collapsed Practice Details. Acoustic Analysis / Export defaults closed while scalar collection continues. Completion summary, statistics and Generate/Copy Report are followed by collapsed measure results, microphone attacks and Targeted Practice details. Unsaved-data notices remain visible, and reports/exports retain their evidence. [Optional local recording is the next research-only handoff](./docs/PIECE_PRACTICE_RECORDING_HANDOFF.md); no audio is recorded in this update.

### Violin preflight and acoustic analysis (2.9.2, provisional)

Microphone Piece Practice for violin offers an optional G3 -> D4 -> A4 -> E5 open-string check. Start Listening once, pluck an open string, read its note/Hz and signed cents, adjust, then pluck again. Bowing also works. Beginner preparation uses a short robust pitch estimate rather than an 800 ms bow hold: ideal/excellent within 5 cents, green/ready within 10 cents, yellow/adjust tuning through 25 cents, red/significantly off beyond 25 cents. Agreeing green evidence commits immediately and advances after a 1.2-second confirmation without further sound. Live estimates, Last heard values and confirmed baselines are labeled separately; no Retry is required. Skip String and explicit Continue remain, and **Skip Calibration and Start Practice** bypasses all remaining strings while preserving accepted results. After the final summary, Enter Piece Practice is prominent. Both entry routes require a quiet gap and fresh articulation; calibration never changes practice tolerance, concert-pitch grading or practice time. These tuning bands are provisional beginner defaults, not universal tuning standards. Real short-pluck recognition still depends on usable microphone estimates and requires physical QA.

Analysis data defaults On for microphone practice and remembers only that preference. It collects bounded local scalar evidence, never audio, and never uploads anything. Stop Listening, then choose **Export Acoustic Analysis**, or export from the current result. The self-describing version-1 JSON includes retained pitch observations, calibration, target visits, attacks, existing grading evidence, coverage and conservative summaries. Export before leaving/reloading/restarting or entering another run: calibration/trace are not part of V2 recovery. Ocarina retains its existing microphone practice and analysis; calibration remains future work. Violin and provisional ocarina guides are separate presentation features.

The trace uses actual observations in 100 ms bins, a four-second diagnostic ring and bounded high-resolution windows. Collection stops visibly at the first duration (60 minutes), event (10,000), or conservative memory allowance (roughly 16 MiB) limit while practice continues. Long sessions may reach that allowance before 60 minutes. Tuning and detector thresholds remain provisional pending physical QA; a stable harmonic can still be the wrong octave. Concert pitch and existing practice acceptance/mistake semantics remain unchanged.

### Flashcard Practice

- Treble, bass, and mixed-clef practice
- Single-note flashcards
- Major, minor, diminished, and augmented triad flashcards
- Root position, first inversion, and second inversion
- Configurable natural-note and accidental-note practice
- Standard staff notation rendered with VexFlow

### Sequence Practice

- Ascending and descending melodic intervals
- Major, natural minor, harmonic minor, and melodic minor scales
- Major and minor pentatonic scales
- Major, minor, diminished, and augmented arpeggios
- Dominant seventh, major seventh, and minor seventh arpeggios
- Curated Roman-numeral chord progressions in supported major and minor keys
- Root-position chord progressions with progression and current-chord labels
- Physical MIDI block and rolled-chord entry
- Persistent virtual-keyboard chord selection with toggle-to-deselect input
- Focus Staff support within Sequence practice
- Step-by-step sequence validation
- Musically correct note spelling for intervals, scales, arpeggios, and chord progressions
- Current temporal measure view with `Measure n of m` and global step progress
- Optional presentation-only Show Whole Sequence view with readable horizontal scrolling

### Free Play

- Ungraded live notation from physical MIDI and the virtual keyboard
- Persistent grand staff with automatic treble- and bass-staff placement
- No Key or 12 supported major and minor key contexts
- Key signatures on both staves
- Key-aware diatonic and enharmonic spelling
- Automatic, Prefer sharps, and Prefer flats chromatic spelling
- Immediate respelling when notation settings change while notes are held
- Focus Staff support
- Neutral held-key highlighting for ungraded practice

### Ear Training

- Melodic interval identification from minor second through octave
- Configurable ascending and descending prompts
- Explicit Play Prompt and stable Replay Prompt controls
- Prompt-oriented feedback, streaks, accuracy, and response-time statistics
- Focus Staff exclusion and a dedicated Mobile Play answer layout

### Staff Builder

- Multi-measure authoring with treble, bass, and grand-staff MIDI or virtual-keyboard capture
- Direct correction of rhythm, rests, spelling, ties, key, time, and staff routing
- Automatic same-staff polyphony and authored upward rolled/arpeggiated chords
- Deterministic event, measure, position, and piece playback
- Local project persistence, draft recovery, structural validation, and validated Save
- Piece Library title search with matching counts, clear action, and preserved sorting
- Study View with score annotations and multi-system presentation
- Per-piece `.prelude.json` download and schema-validated import for local backup and recovery
- Full-piece, treble-range, and bass-range duplication without changing the source piece
- Responsive desktop, Chromebook, and mobile interaction

Use **Search pieces** in the Piece Library to find a title without changing the selected sort. Matching ignores case and surrounding search whitespace; Clear search restores the full list and returns focus to the search field. Your search and sort are retained when you visit a saved piece's Study View. Search resets when you leave the library for editing, practice, Rolodex, or another mode.

### Blocking Piece Practice

- Launch structurally valid saved Staff Builder pieces directly from the local library
- Practice a transient projection of the authored score; durable run records retain the practiced snapshot separately from the library
- Practice one score position at a time; incorrect attempts remain blocked for retry
- Grade same-onset polyphony through one normal pitch-set check plus independent authored rolled-chord checks
- Evaluate upward rolls expressively with a tempo-relative window while retaining ordinary block-chord collection
- Support physical MIDI and persistent virtual-keyboard selection without merging their attempts
- Choose provisional Microphone input for violin or ocarina on eligible monophonic ranges, after Staff Focus
- Set pitch tolerance to ±15/25/40 cents or a custom integer 1–49; start listening explicitly and re-articulate repeated notes
- Respect authored rests, pitch-specific ties, independent grand-staff rhythm, and automatic same-staff polyphony
- Practice an inclusive start/end excerpt—or continue through the end—while retaining authored measure numbering
- Review attempt-local mistake counts by measure, then replay the same selected range with Practice Again
- Restart the current measure or selected practice range and return to the Staff Builder library
- Reuse authored notation without creating a copied Sequence score
- Resume browser-local runs from committed IndexedDB checkpoints and reopen completed reports
- Use provisional Targeted Practice for evidence-led single-measure repair and in-tab original/latest count comparison

Blocking Piece Practice grades pitch attacks and progression only. It does not grade BPM, note-hold duration, rhythmic timing, or continuous performance; those remain separate possible future Accuracy-mode work.

Completed Piece Practice results offer Copy Report alongside print/PDF. Include MIDI attack strength defaults off and controls report presentation only. Physical Note On velocities (1-127), attack sequence, and individual active-time offsets are retained separately for each attack, including repeated pitches and rolled chords, as target-associated evidence in browser-local practice runs. Enabling the option includes exact velocities and a count/range; virtual input has no fabricated physical attack evidence. This does not grade dynamics, roll direction or spacing, infer hands/balance, or change pitch/timing grading, and no raw MIDI recording is stored. Failed clipboard access exposes a selected read-only report for manual copying.


Microphone mode uses the same detector for violin and ocarina; those choices describe the run, not instrument-specific intelligence. A sustained pitch satisfies only one repeated target. A rejected intonation attempt needs fresh articulation; weak bow restarts may need a brief quiet gap. Accepted within tolerance does not mean the Tuner's ±5-cent "in tune." Chords, rolls, overlapping distinct assessed pitches and pitches outside 120–2300 Hz are refused before permission. Microphone runs suppress feedback tones and the interactive piano, store scalar acoustic evidence separately from MIDI, and recover paused with the microphone off. New run records use V2; existing V1 records remain readable as keyboard runs. Optional performance audio is recorded locally only when enabled, stays temporary until downloaded, and is never automatically uploaded by Prelude. Violin calibration is excluded; completion may cut off the final note. Scalar analysis JSON and reports contain no audio. Physical reliability remains provisional; see the [owner acoustic QA procedure](docs/TESTING.md#acoustic-piece-practice-290).

### Real-Time Input and Feedback

- Physical MIDI keyboard support
- Interactive on-screen piano
- Immediate correct and incorrect feedback
- MIDI connection status and diagnostics
- Reachable raw MIDI diagnostic with browser timestamps, source input, channels, velocities, releases, controllers, pressure, pitch bend, system messages, raw bytes, and a bounded copyable capture
- One user-initiated MIDI connection remains active while switching Prelude modes
- Simultaneous MIDI note tracking
- Rolled chord support
- Grace-based transitions between sequence notes
- Sample-based piano playback

### Melody Mode

- Continuous, non-blocking one- or two-measure sight-reading in treble or bass
- C/G/F major and A/D natural minor at 50, 60, 70, or 80 BPM
- Physical MIDI and momentary on-screen-keyboard input
- Count-in/metronome timing and a three-quarter-beat preparatory display lead-in
- Independent Pitch, Movement, and attack-Timing scores
- Pitch-result staff: green correct, dashed light blue missed, red wrong pitch; timing is scored separately
- Seeded Retry Same and Try Another exercises
- Timed diagnostic sessions with Session Review and targeted repair retries
- Original Sight Read evidence preserved separately from latest and accumulated Repair evidence
- Interval Trouble analytics reported independently for Sight Read and Repair attempts
- Explicit Mobile Play that preserves setup, count-in, performance, and results state
- Basic offline VKB workflow after the installed/loaded PWA has cached its assets

Melody is monophonic 4/4 without rests, chords, two-hand material, hold-duration grading, latency calibration, or server-side/persisted analytics. Timed diagnostic and repair evidence lasts only for the current in-memory session.

### Practice Sessions

- Build reusable named presets from Flashcards, Sequences, Ear Training, and timed Melody exercises
- Configure an ordered practice prescription once, then start and advance without reopening each mode's settings
- Use native completion targets, including Scale Repertoire traversal and Melody-owned timed practice
- Continue with Bonus practice, Skip for Today, End Session, and comprehensive authored-order reports including never-entered exercises
- Print configured reports / Save PDF and import Weekly Practice prescriptions through validated paste/upload previews
- Save presets explicitly in the current browser with no account or cloud dependency
- Keep Mobile Play active across exercise transitions on tablet and Chromebook

### Chromatic Tuner

- Explicit microphone Start/Stop with local monophonic pitch detection
- Note/octave, frequency and cents with stabilization and honest uncertainty
- Interruption handling, bounded resource cleanup and capture exclusion during active Practice Session runs
- A4=440 Hz / equal temperament, estimated range 120–2300 Hz; no recording/upload or practice grading

Desktop synthetic browser validation exists, plus one owner-observed successful real violin test. Broader Chromebook/Android and violin/ocarina/sung-voice QA remains pending. Strong harmonics can still produce confident octave mistakes; Piece Practice acoustic input and advisory instrument diagrams remain provisional.

### Practice Statistics

- Accuracy
- Current streak
- Response time
- Session progress
- Separate statistics for flashcard and sequence practice

### Cross-Platform Experience

- Responsive desktop, tablet, and mobile layouts
- Explicit Mobile Play in Flashcards, Sequences, Free Play, Ear Training, Melody, and active Piece Practice
- Best-effort fullscreen and landscape orientation requests with a usable fallback when browser APIs refuse or are unavailable
- Chromebook MIDI support
- Installable Progressive Web App
- Offline application shell
- Update Ready with Reload/Later, confirmed per-tab reload and curated What's New

---

## Why Prelude?

Many piano-learning applications use falling notes, highlighted keys, or memorized finger patterns.

Those tools can help someone reproduce a song, but they do not always develop skills that transfer to unfamiliar sheet music.

Prelude takes a notation-first approach:

```text
Standard Notation
        +
Real-Time MIDI Input
        +
Immediate Feedback
        =
Transferable Musicianship
```

The goal is to connect three ideas:

1. What a note looks like on the staff
2. Where that note exists on the keyboard
3. What that note sounds and feels like when played

---

## How It Works

Prelude currently provides twelve complementary top-level modes/tools:

```text
Flashcards
    └── Identify isolated notes and triads

Sequences
    └── Play ordered intervals, scales, arpeggios, and chord progressions

Free Play
    └── View live notation while practicing without grading

Piece Library
    |-- Study, practice, or edit saved scores and revisit practice reports

Piano Rolodex
    |-- Practice saved passages and review their progress

Improv
    └── Record, replay, and review local MIDI improvisations

Ear Training
    └── Identify ascending and descending melodic intervals by sound

Melody
    └── Perform continuous one- or two-measure sight-reading exercises

Staff Builder
    |-- Transcribe and edit practice material directly on a score

Practice Sessions
    |-- Build and run reusable ordered practice prescriptions

MIDI Diagnostic
    |-- Inspect raw and interpreted hardware input without grading

Chromatic Tuner
    |-- Observe microphone pitch, frequency and cents
```

Flashcards and Sequences generate musical targets, render them using standard notation, validate MIDI or virtual-piano input, and provide immediate feedback.

Free Play removes the target and grading layers. Physical MIDI and virtual-piano notes share the same live held-note state and key-aware spelling pipeline before appearing on a persistent grand staff. Players can use No Key or one of the supported major and minor keys, choose a chromatic spelling preference, and change notation settings without clearing or replaying held notes.

Staff Builder is a separate learning-focused score editor. It combines beginner-oriented capture, direct score correction, sequential Lyric Cue authoring, measure insertion/deletion, validation, deterministic playback, printable Study View, annotations, duplication, and local projects while keeping score authoring separate from future Guided Studies. Study View is score presentation, not the teaching journey. Structurally valid saved pieces can launch Piece Practice, which reads a transient projection of that authoritative score and advances only after all checks at the current score position are complete. Piece Practice is launched from Staff Builder rather than exposed as a separate top-level mode.

Practice Sessions compose the existing Flashcard, Sequence, Ear Training, and Melody engines into reusable local presets. A Ready preset starts from its current configuration, advances directly between exercises, and keeps one hosted Mobile Play presentation active across the playlist without merging the engines' grading or input state.

Shared MIDI, notation, keyboard, audio, interval-domain, and musical-event playback systems keep the experience consistent while each mode retains its own state machine.

---

## Technology Stack

### Application

- React
- TypeScript
- Vite
- Tailwind CSS

### Music

- Web MIDI API
- VexFlow
- Sample-based piano playback

### Progressive Web App

- vite-plugin-pwa
- Workbox

### Deployment

- DigitalOcean
- Nginx
- GitHub Actions
- Self-hosted deployment runner

---

## Getting Started

### Requirements

- Node.js
- pnpm
- A browser with Web MIDI support for physical keyboard input

Google Chrome and other Chromium-based browsers generally provide the strongest Web MIDI support.

### Installation

```bash
git clone https://github.com/nickbuzzerio/prelude-midi-mentor.git
cd prelude-midi-mentor
pnpm install
```

### Start the Development Server

```bash
pnpm dev
```

Open the local URL shown in the terminal.

### Production Build

```bash
pnpm build
```

### Preview the Production Build

```bash
pnpm preview
```

### Lint the Project

```bash
pnpm lint
```

---

### Run the Test Suite

```bash
pnpm test
```

Prelude uses **Vitest** and **React Testing Library** for automated testing.

Prelude's automated suite covers:

- music-theory utilities and notation-aware spelling
- flashcard, interval, scale, arpeggio, triad, and chord-progression generation
- deterministic chord construction and curated progression realization
- answer and sequence validation
- flashcard and sequence statistics
- stateful practice hooks
- Web MIDI integration
- focused session orchestration
- shared Mobile Play browser lifecycle, Focus Staff coordination, state preservation, and mode-specific presentation
- Ear Training target generation, prompt scheduling, grading, and session statistics
- Staff Builder score invariants, capture, correction, validation, persistence, playback, interaction geometry, radial controls, and responsive presentation
- Blocking Piece Practice projection, ties/polyphony, blocking progression, MIDI/VKB input separation, read-only presentation, validation-gated launch, exit, and source/storage immutability
- Staff Builder schema migration, annotations, Study View, duplication, and rolled-chord authoring
- Melody timed diagnostics, Session Review, repairs, interval analytics, and preparatory lead-in

Mobile Play preserves each mode's feature-owned session and input contract: Flashcards and Sequences retain graded toggle input, Free Play alone adds momentary multitouch press/release input, Melody retains its continuous recorder/clock/source lock, and Piece Practice retains blocking progression and pending chord input. Mobile Play and Focus Staff are mutually exclusive where both are available. Fullscreen and landscape lock are enhancements rather than requirements; if fullscreen exits externally, the Mobile Play layout remains active until the user explicitly exits it.

Run the complete release verification workflow with:

```bash
pnpm verify
```

See [`TESTING.md`](./docs/TESTING.md) for the complete testing philosophy and coverage.

---

## Using a MIDI Keyboard

1. Connect the MIDI keyboard to the computer.
2. Open Prelude in a supported browser.
3. Grant MIDI access when prompted.
4. Confirm that the device appears in the MIDI status area.
5. Begin a flashcard session and play the displayed note.

Some MIDI interfaces label their cables from the interface's perspective:

```text
Interface MIDI OUT → Keyboard MIDI IN
Interface MIDI IN  → Keyboard MIDI OUT
```

When a device is not detected, check the cable direction and open **MIDI Diagnostic** from Prelude's mode navigation. Connect MIDI there to inspect every browser-received message from every connected input. Clear starts a fresh timestamp origin, Pause/Resume controls capture without disconnecting, and Copy Capture produces compact diagnostic text suitable for sharing. The newest 1,000 events remain in memory; the viewer reports when older rows were dropped and does not save or grade the capture.

Physical MIDI input depends on browser Web MIDI support and user permission; Chromium-based desktop browsers provide the most reliable current path. The virtual keyboard remains available where physical MIDI is unavailable, but MIDI, touch, audio-autoplay, fullscreen, and orientation behavior can vary by browser and device and should be verified before relying on a particular setup.

---

## Project Structure

```text
src/
├── assets/
│   └── audio/
│
├── components/
│   ├── audio/
│   ├── midi/
│   └── notation/
│
├── data/
│
├── features/
│   ├── ear-training/
│   ├── flashcards/
│   ├── freeplay/
│   ├── melody/
│   ├── piece-practice/
│   ├── practice-session/
│   ├── sequences/
│   ├── staff-builder/
│   └── tuner/
│
├── hooks/
│
├── lib/
│   ├── audio/
│   ├── music/
│   │   └── generators/
│   ├── practice/
│   └── pwa/
│
├── types/
│
├── App.tsx
├── main.tsx
└── index.css
```

- **components/** — React UI components organized by feature and presentation.
- **data/** — Static musical data used by the application.
- **features/** — Feature-specific state, orchestration, and hooks.
- **hooks/** — Cross-feature reusable React hooks.
- **lib/** — Reusable audio, music, practice, MIDI, and platform logic that is independent of React.
- **types/** — Shared TypeScript models used throughout the application.

Current feature domains under `features/` include `ear-training`, `flashcards`, `freeplay`, `melody`, `practice-session`, `sequences`, `staff-builder`, `tuner`, and the Sequence-adjacent `piece-practice` workflow. Piece Practice is launched from Staff Builder rather than exposed as a permanent top-level mode.

For a more detailed technical explanation, see
[`ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

---

## Current Status — v2.9.49 release candidate

The application version is **2.9.49**, derived from `package.json`. What’s New entry 44 reads “Daily Fundamentals brings four weeks of guided piano practice to Prelude. Press Begin for a scale or arpeggio, a reading exercise, chord changes, and a short original piece. Your progress saves locally, so you can resume an interrupted session and practice offline.”

The [Daily Fundamentals guide](./docs/DAILY_FUNDAMENTALS.md) lists the assignments, explains assessment and journal recovery, and includes the physical piano trial.

If a Rolodex write succeeds but the listing cannot refresh, **Retry Load** reads the passages again. Weekly Program keeps a failed submission available to review while its library stays mounted. Physical-device and screen-reader acceptance for these changes is pending.

Imported music can still be edited and exported. Saving a pitch correction enables new practice once the score passes validation. Saved assessments retain their original music. Physical-device acceptance is pending for consolidated owner QA.

Melody can assess up to 20,000 eligible attacks in one phrase. The next eligible attack interrupts that phrase and leaves the captured notes available for inspection. Earlier completed trials and repairs retain their results. Physical-device acceptance is pending for the consolidated owner QA session. [Melody measurements and owner QA](./docs/audits/2026-11-06-application-audit.md#e10--high-volume-melody-input-and-evidence) · [Production Melody checks](./docs/TESTING.md#melody-input-evidence-e10)

An unsaved legacy preset lasts for the current tab. Before closing or reloading, download its library JSON or copy the text. After restoring site storage, use the file as a reference to recreate the preset in Legacy Practice Sessions and choose **Save**. **Import Weekly Plan** accepts a different document format. The backup contains preset definitions and library metadata. The temporary practice report is available separately from the session summary.

Version 2.9.35 added keyboard navigation and focus return for print, report and download dialogs. Physical-device and screen-reader acceptance remain with the owner. [U1/U2 audit](./docs/audits/2026-11-06-ux-ui-audit.md#u1--high-print-options-do-not-behave-like-a-modal)

When upgrading from before 2.9.34, close older Prelude tabs so all editors use the migrated library. [Migration and rollback](./docs/LIBRARY_MIGRATION.md)

Version 2.9.33 introduced competing-tab protection for pitch-first Piece Practice. If a final save fails during Exit or Return to Targeted Practice, you can download temporary audio from the open run and retry the save. Physical MIDI acceptance is pending.

Version 2.9.32 added remembered standalone practice settings and a safe startup destination, including offline. Settings explains how to reset these choices. An open exercise continues with its current setup, and reopening the mode applies defaults.

Version 2.9.31 added Piece Library and Piano Rolodex to the main navigation. Open a saved score to study, practice, revisit a report, or edit it in Staff Builder. Rolodex practice returns to the selected passage.

Version 2.9.29 improved review of long Improv recordings, especially repeated notes with missing releases. You can switch takes while the summary and staff are loading, or retry if preparation fails. [Improv review measurements](./docs/audits/2026-11-06-application-audit.md#e9--p2-highest-measured-performance-priority-overlap-heavy-improv-evidence-makes-summary-work-quadratic)

Version 2.9.28 improved Sequence practice. Random intervals, scales and arpeggios use roots that fit the clef and can be spelled throughout the exercise. Arpeggio settings explain why B augmented requires an unsupported double sharp. [Sequence audit and validation](./docs/audits/2026-11-06-application-audit.md#a1--p1-b-augmented-arpeggios-can-crash-generation)

Version 2.9.27 introduced **End Practice Early** in pitch-first Piece Practice. Results include completed measures and evidence from the stopping measure. Unattempted targets stay ungraded. Open a saved result under **Early-ended practice** in Staff Builder. Print / Save PDF adds `_early_stop_msgr_XX` to the usual filename, using the original piece’s measure number. The [recovery record](./docs/audits/2026-11-24-persistence-recovery.md) documents the 2.9.26 retention changes. The [A3 follow-up](./docs/audits/2026-11-06-application-audit.md#a3--p1-competing-pitch-first-run-writers-can-resurrect-completed-runs) covers competing tabs, local report recovery and the separate open library-concurrency finding. Embedded Git provenance appears under **Build details**. The owner controls review, staging, commits, pushes, tags and deployed-PWA verification. See [RELEASING.md](./docs/RELEASING.md).

Implementation and automated/browser validation are complete for A1–D. **Real MIDI-piano timing and piano-distance acceptance remain pending. Automatic Qualification defaults OFF** and requires deliberate owner acceptance for future compatible attempts; provisional results never qualify retroactively. See [TESTING.md](./docs/TESTING.md) for candidate validation and [RELEASING.md](./docs/RELEASING.md) for the remaining gates. Older checkpoint notes below describe their historical scope, not outstanding authorization or uncommitted feature work.

The top-level tools and the A1–D repertoire loop are implemented. Blocking Piece Practice and continuous A1 retain separate durable records. Practice Sessions V1 remains memory-based; V2 persists independent native fundamental attempts. The combined current-lesson conversation and detailed live diagnostics remain temporary. Device/instrument acceptance is separate from implementation.

Staff Builder projects/drafts use local storage; Piece Practice keeps practiced snapshots/checkpoints in IndexedDB. There is no account or cloud synchronization. Back up important pieces as `.prelude.json`; importing a piece does not restore practice evidence. Clearing site data or losing the browser/profile/device can remove local work.

The PWA caches its shell and piano samples for a basic offline VKB workflow after a successful online load/install. Physical MIDI, microphone permissions, installed-PWA updates and offline behavior need representative browser/device QA.

Update Ready offers Reload/Later without automatically reloading this tab. Reload always warns about active practice, reports and unsaved/in-memory work. What's New shows bundled curated updates newest first, with browser-local acknowledgment; first use shows only the newest entry. This is not automatic recovery. Legacy 2.8.7 tabs may need to close/reopen during the first transition; see [RELEASING.md](./docs/RELEASING.md).

See the [canonical remediation roadmap](./docs/remediation/README.md) for the next assignment, priorities and delivery status. The [rolling roadmap](./docs/ROADMAP.md) describes longer-term product direction.

---

## Rolling Direction

Instrument learning now precedes Improv: Acoustic Piece Practice → violin calibration/acoustic analysis → instrument learning visualizers → later Intonation Search/Practice Coach → Improv. Flow Sight-Reading has a foundation in Melody; sustained reading beyond short trials remains a major future milestone. Guided Studies will teach through explanation, demonstration, experiment, repetition, comparison and reflection while composing native modes.

Violin first-position guidance was committed in 2.9.6; 2.9.8 added a provisional common Alto C ocarina chart through the same presentation-only pitch context. Manufacturer-specific fingerings and ocarina calibration remain unverified/deferred; voice means sung pitch. Microphone Staff Builder authoring remains later. Acoustic participation in practice is conditional on evidence and activity-specific semantics, not automatic MIDI substitution.

PWA Update + What's New is implemented; small QOL work and physical QA continue alongside musical milestones. Broader creative tools extend Improv rather than a competing Composer mode; Prelude remains focused on learning rather than DAW production. See the [open decisions](./docs/remediation/owner-decisions.md) for proposals awaiting owner or instrument review.

---

## Architectural Direction

Prelude uses separate practice models for isolated and ordered exercises.

`PracticeTarget` represents isolated musical concepts such as individual notes and triads.

`SequenceTarget` represents ordered musical material such as intervals, scales, arpeggios, and chord progressions.

Free Play bypasses target generation and grading. It preserves held MIDI pitches, applies Free Play-owned key and chromatic-spelling context, and supplies explicitly spelled notes to the shared grand-staff renderer.

Staff Builder owns an application-level score model independent of VexFlow. Capture Notes and Rhythm Correction are separate workflows over that score; VexFlow remains decorative while React-owned controls use public renderer geometry for direct interaction. Deterministic score playback reuses the shared musical-event player.

These modes share lower-level systems for MIDI input, virtual-piano interaction, music notation, audio playback, and musical note models while keeping their session behavior independent.

Future Guided Studies compose native activities through explicit launch/completion/return contracts. The tuner remains feature-local until another real consumer needs reusable boundaries; conceptual monophonic and future polyphonic paths do not constitute an implemented universal input system.

---

## Documentation

- [`ONBOARDING.md`](./docs/ONBOARDING.md) — Project orientation and development context
- [`VISION.md`](./docs/VISION.md) — Product purpose and learning philosophy
- [Remediation roadmap](./docs/remediation/README.md) — Current queue, [ticket register](./docs/remediation/register.json) and [audit findings](./docs/remediation/source-cross-reference.md)
- [`ROADMAP.md`](./docs/ROADMAP.md) — Product direction and historical milestones
- [`ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Current structure and technical direction
- [`DECISIONS.md`](./docs/DECISIONS.md) — Important product and architectural decisions
- [`TESTING.md`](./docs/TESTING.md) — Testing philosophy and coverage
- [`DEVLOG.md`](./docs/DEVLOG.md) — Implementation/release history and Unreleased work
- [`RELEASING.md`](./docs/RELEASING.md) — Versioning, validation, tagging, and deployment process

---

## Product Principles

Prelude is guided by several principles:

- Learning before novelty
- Standard notation before imitation
- Understanding before speed
- Progression before complexity
- Reuse before duplication
- Browser-first accessibility
- Simple, coherent milestones

Every new feature should strengthen the student's understanding of music.

---

## License

This project is available under the [MIT License](./LICENSE).

## Weekly Programs and daily practice

Practice Sessions supports strict schema-2 **Import Weekly Program**, definition preview, explicit save, immutable local revisions and native execution. **Weekly Program AI Guide** describes that contract. Existing schema-1 **Import Weekly Plan**, daily presets and their execution remain independent. Choose a preferred program for one-action Today's Piano Lesson, retaining authored rotation, Next/Repeat/Skip/Stop, durable fundamental acknowledgements and current-lesson printing. Optional Rolodex repertoire is a local supplement outside the imported queue/schema. See [WEEKLY_PROGRAM_V2.md](docs/WEEKLY_PROGRAM_V2.md).
