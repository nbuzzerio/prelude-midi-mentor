# Daily Fundamentals

Daily Fundamentals is a four-week piano routine. Begin opens the first exercise. The assigned key, clef, material, tempo and objective are ready to play. Ten minutes is an educational target. Each accuracy exercise has a two-minute recommendation and the final reading has four minutes. A player who meets an objective can advance immediately. The first physical trial uses the original exercise lengths.

## Curriculum inventory

Each row describes four ordered assignments. RH and LH denote the suggested right and left hand. “Both separately” means a complete right-hand traversal followed by a left-hand traversal. Scale and arpeggio traversals ascend and descend. Reading assignments have two performances with a one-bar audible count-in before each. All miniature phrases were composed for Prelude.

| Week / session | Mechanics | Recognition | Harmony | Practical musicianship |
|---|---|---|---|---|
| C major 1 | C scale RH | Treble landmarks | C, F, G, C | Morning Prelude |
| 2 | C scale LH | Bass landmarks | C, Am, F, C | Evening Melody |
| 3 | C arpeggio RH | Melodic intervals | I–IV | Little Procession |
| 4 | C scale, both separately | Mixed clefs | I–V | Echo |
| 5 | Broken chords RH | Harmonic intervals | First inversion | Quiet Conversation |
| 6 | C scale LH | Mixed review | I–IV–V–I | The Morning Walk |
| 7 | C arpeggio, both separately | Melodic review | I–vi–IV–V–I | Morning Prelude · returning home |
| G major 1 | G scale RH | Treble landmarks | G, C, D, G | Morning Prelude in G |
| 2 | G scale LH | Bass landmarks with F♯ | G, Em, C, G | Evening Melody in G |
| 3 | G arpeggio RH | Melodic intervals | I–IV | Little Procession in G |
| 4 | G scale, both separately | Mixed clefs | I–V | Echo in G |
| 5 | Broken chords RH | Harmonic intervals | First inversion | Quiet Conversation in G |
| 6 | G scale LH | C mixed review | Cadence with inversions | The Morning Walk in G |
| 7 | G arpeggio, both separately | C melodic review | Cadence with inversions | Morning Prelude · returning home in G |
| F major 1 | F scale RH | Treble landmarks with B♭ | F, B♭, C, F | Morning Prelude in F |
| 2 | F scale LH | Bass landmarks | F, Dm, B♭, F | Evening Melody in F |
| 3 | F arpeggio RH | Melodic intervals | I–IV | Little Waltz |
| 4 | F scale, both separately | Mixed clefs | I–V | Echo in Three |
| 5 | Broken chords RH | Harmonic intervals | First inversion | Waltz Conversation |
| 6 | F scale LH | G mixed review | Cadence with inversions | Three-step Walk |
| 7 | F arpeggio, both separately | C melodic review | Cadence with inversions | Two rocking beats |
| A minor 1 | Natural minor scale RH | Treble landmarks | Am, Dm, E, Am | In the Lamplight |
| 2 | Natural minor scale LH | Bass landmarks | Am, F, Dm, Am | Evening in Minor |
| 3 | A minor arpeggio RH | Melodic intervals | i–iv | Slow Footsteps |
| 4 | Harmonic minor, both separately | Mixed clefs | i–V | Echo over a Bass |
| 5 | Broken chords RH | Harmonic intervals | First inversion | Two Voices |
| 6 | Harmonic minor scale LH | F mixed review | i–iv–V–i with inversions | Under the Arch |
| 7 | A minor arpeggio, both separately | C melodic review | i–VI–iv–V–i | Lamplight Reprise |

Week 1 uses quarter notes, sustained notes, rests and recurring two- and four-bar calls and answers. Week 2 revisits those shapes in G, introduces paired eighth notes and closes with an eight-bar reprise. Week 3 moves from 4/4 to 3/4 before one 6/8 reading with a dotted-quarter pulse. Week 4 introduces a sustained left-hand bass, then two bass attacks per bar. A major dominant in A minor uses G♯. The raised seventh also appears in both directions of the harmonic minor scale. Guidance about fingering, hand use and relaxation is for the player to evaluate.

## Assessment and progression

Use the piano's own sound or your usual MIDI instrument for note audio. Prelude supplies the metronome for the timed readings.

The note target, its written letter, clef, key signature and expected MIDI pitch come from the same assignment. The dark note identifies the current position within an accuracy pattern. The Flashcards exact-set matcher and its 225 ms chord collection window handle harmonic shapes. A wrong answer keeps the current target available. Fresh attacks are required for each target, including common tones in successive chords. Note-offs, held snapshots and pedal changes award no units.

For rhythm and miniature pieces, read the score, check the piano with any key, and press **Start count-in**. The Piece Practice Continuous Tempo engine schedules the audio click, timestamps attacks from the selected input, and compares pitch and onset against the score. It keeps moving through mistakes. A reading earns one unit when its clock finishes with at least one performance attack. A silent pass earns zero. The session records correct, wrong, extra and missed pitches, plus early, late, on-time and uncertain timing for matched pitches. Missing observations beyond an interrupted performance are excluded. Measurement covers note onsets. Note duration, key release, fingering, actual hand use and expression are outside this assessment.

The screen acknowledges the objective as soon as it is reached. Continue advances to the next assignment. After the allowance expires an unfinished assignment remains playable. Choosing to continue then records **Moved on** with its earned units. Ending early records **Interrupted** for the active unfinished assignment and **Not attempted** for later assignments. Completed categories keep their results. Reaching the end of the fourth category advances the educational position. Calendar dates identify attempts in history. They do not select assignments. After session 28, **Repeat the curriculum** starts a new cycle with earlier attempts intact.

## Ownership, storage and recovery

Daily Fundamentals shares the app’s **MIDI piano** selection. You can connect before or after beginning an exercise. If several ports appear, play a key on the landing screen and select the live port. Once the exercise has a piano, its browser ID and name stay fixed until completion or departure. Other windows can change the saved preference, but a disconnected piano keeps its place in the current exercise.

Reconnect the same piano to continue. Accuracy practice keeps the earned targets and clears partial chords. An interrupted reading keeps the evidence already collected. Check the piano again and restart the unfinished reading with a fresh count-in from measure 1. To switch while disconnected, choose **Pause and change piano**, confirm the new port and select **Resume Daily Fundamentals**. This keeps the attempt and its earned progress.

Accuracy collection is scoped to the presented exercise and input. A timed reading uses the native ContinuousSession with a Fundamentals journal adapter. The normal score projection validates the source used by both the engraver and assessor. All music ships in the installed app's cached assets.

One feature-local IndexedDB journal contains the curriculum position, cycle, UUID of each attempt, start and end dates, active category, assignment IDs, outcomes, elapsed foreground practice time, accuracy counts and per-reading evidence. History references the immutable `fundamentals-v1` curriculum. A regression fingerprint covers its entire inventory. Preserve the old revision and its resolver when introducing a content revision. Future weeks can reuse the same degree-based targets and original phrase definitions.

Each write checks the complete last saved journal inside the IndexedDB transaction. The reader validates the curriculum, assignments, outcomes and assessment counts before displaying them. An aborted save leaves the latest evidence in the tab. **Retry save** writes it, including any progress made before leaving the exercise.

On an orderly interruption the reading engine captures the final attacks synchronously. Reload recovery keeps the outstanding snapshot and its predecessor in tab session storage. If the saved journal matches the predecessor or the in-flight write, the tab can finish saving. If the latest snapshot is already durable, recovery is complete. If the copies diverge, or the tab copy is unreadable, the saved journal remains available for history review. **Download recovery copy** saves the separate JSON for reference. **Discard recovery copy** requires confirmation and enables practice in that tab. Download first to retain the copy beyond the tab’s lifetime. Prelude does not combine attempts or import the downloaded evidence.

Choose **Resume Daily Fundamentals** to return to an interrupted exercise. Hidden time is excluded. An unfinished phrase restarts at measure one with its earlier pitch and timing counts retained. A process crash or forced tab termination can lose attacks after the last durable checkpoint. The engine checkpoints about every two seconds during performance. Browser storage restrictions can also prevent a closing copy from being written.

## Owner piano trial

Connect your physical piano and complete one ordinary session, including both readings of *Morning Prelude*. From the bench, check how easily you can begin, read the staff, feel the response to a wrong note or chord, and move to the next exercise. Note your actual elapsed time and which assignment felt too short, long or difficult. Check whether the summary gives you one worthwhile thing to practice tomorrow.

On a second attempt, play a few notes and leave the objective unfinished through the two-minute allowance. Play another correct note, move on, and reload the page. Resume, end early, and open that attempt in history. The summary should preserve both partial exercises, and the same curriculum session should be available again.
