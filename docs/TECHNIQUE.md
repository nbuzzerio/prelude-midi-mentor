# Scales & Technique

Open **Scales & Technique**, connect a MIDI piano and use the piano’s own sound. Prelude uses the shared **MIDI piano** choice. If several ports appear, play a key before starting and select the port that reports it. Calibration and practice lock that choice through preparation and performance. After a disconnect, check the input and start a new take. The default is a right-hand C major scale, C3 to C5 and back. Press **Start exercise**, play through any mistakes and choose **Finish**. With the metronome, count four quarter-note clicks and enter on the next downbeat. The click continues until you end the exercise.

**Stop** reviews a partial performance. **Restart** archives the outgoing take as interrupted and opens a fresh one. A Finish before reaching the end is also interrupted. Completion describes traversal, independent of accuracy. **History** shows the 30 most recent performances on this browser. Repeat uses the saved exercise and the connected input’s current calibration. The original review retains its original calibration, pitches and targets.

## The music

Choose the lower tonic register and length. Descending exercises start at the upper end. An inversion starts at the indicated chord member above the lower root and ends at that member in the higher octave. The entire traversal must fit the selected keyboard preset, including any reach beyond a thumb position. Check the displayed endpoints against your instrument.

- Scales cover twelve tonics and one to four octaves, with major, natural minor, harmonic minor and classical melodic minor forms. Classical melodic minor raises degrees six and seven on ascent and uses natural minor on descent. Enharmonic choices keep the notation within single accidentals. A-flat minor, for example, permits a G natural leading tone.
- Arpeggios cover major and minor triads plus dominant, major and minor sevenths, with every inversion. Both families use Prelude’s sequence interval tables and written-letter spelling. The chosen key signature follows chord quality, with a lowered seventh spelled explicitly for dominant sevenths.
- The right-hand major crawl uses diatonic offsets 0, 2, 3, 4, 5, 4, 3, 2, 1. Each shift shares its final thumb attack with the next start. Five shifts give 41 attacks one way and 81 out and back. The C example begins **C E F G A G F E D F G A B A G F E**. Choose 1–21 shifts or change the upper thumb register, which updates the number of shifts. The return retraces the path with one attack at the turn.
- The left-hand crawl is a proposed diatonic reflection. Descending from the upper thumb, reach down by 0, 2, 3, 4, 5, 4, 3, 2, 1 degrees, then continue from the lower thumb. It can extend below the lower thumb register. This version and non-C crawls need teacher validation. They have no instructional numbers.

The score displays six notes at a time with a prepared next system. Clefs and octave indications adapt to register. Read 8va or 15ma one or two octaves higher, and 8vb or 15mb one or two lower. The cursor and the pitch evaluator use the same ordered targets. Redrawing the cursor keeps both engraved systems intact until the next system boundary.

### Fingering sources

The owner supplied the C major right-hand crawl, with fingers 1–2–3–4–5 and 5–4–3–2–1 sharing the fifth finger and the next thumb. MIDI never determines the actual hand or finger.

For major scales, the [University of West Florida two-octave chart, page 3](https://uwf.edu/media/university-of-west-florida/colleges/cassh/departments/music/pdfs/PianoProficiencyRequirements_06052020.pdf#page=3) and [Ashland University class piano fingering chart](https://www.ashland.edu/sites/default/files/2024-03/pianoplacement211-212_revised2017.pdf#page=3) provide the hand-specific patterns. In D-flat major the right thumb plays F and C. In F-sharp major it plays B and E-sharp, the same physical keys as C-flat and F in G-flat major. [Baylor Piano Basics, chapter 87](https://openbooks.library.baylor.edu/pianobasics/chapter/d-flat-and-g-flat-major-scales/) explains the black-key groupings. The implementation repeats the interior crossings and applies the outside fingers only at the actual endpoints, reversing on the way back. The fixtures pin both hands for C, D-flat and F-sharp.

Root-position major and minor arpeggios on C, D, E, F, G and A use the Ashland two-octave pattern with the fourth-finger left-hand option. Fingerings for other arpeggios, all minor scales and the proposed crawl variants remain blank. These are instructional suggestions for individual review with a teacher.

## Interpreting feedback

Live feedback, review only and unassessed practice share the same moving score. Unassessed practice retains the take and traversal position without grades. Green check means within the selected band, yellow approximation means nearby and red cross indicates a larger deviation. Gray indicates pending or insufficient evidence. A correct pitch can carry a timing or dynamics deviation. There is no combined grade.

**Pitch.** Continuous Tempo’s fixed score windows assume a prescribed clock. Technique needs a self-paced path as well. A bounded edit-distance calculation aligns every recorded attack to the most plausible written prefix, charging one each for insertion, omission or substitution. Equal-cost endpoints favor an exact last pitch and then a length close to the number played. The cursor uses that endpoint. An attack must have the same position across all minimum-cost paths and endpoints before it can receive a technique score. For example, C–D–F may mean a skipped E or a wrong note until the next attack clarifies the pattern. The live cursor can revise a provisional match. The numerator counts certain correct pitches. The denominator covers positions reached, including skips, with extras and the unplayed tail reported separately. Isolated wrong pitches can still supply technique evidence.

**Dynamics.** Velocity is a MIDI value. Physical force, acoustic loudness and artistic quality cannot be inferred from it. Play three comfortable notes each at soft, medium and loud levels. Medians reduce the effect of one stray attack. Each pair of neighboring medians must be at least eight units apart to avoid a collapsed scale. Recalibration replaces only the chosen port’s profile. Without calibration, approximate anchors are 30, 65 and 100. There is no need to aim for velocity 127.

The pp through ff centers interpolate across the two halves of the soft–medium–loud range. A crescendo or diminuendo follows written progress. The arch and valley turn at the midpoint. The contour option follows the traversal direction, including a descending start. Alternation changes every four notes and steps divide the exercise into six successive groups. The velocity plot shows the target in blue and aligned attacks as dots, diamonds or crosses. The guide allows local reversals. Its tolerance is one eighth of the loud–soft range rounded to the nearest unit, with a four-unit floor. This permits normal variation while separating distant levels. Evenness compares the residual from the envelope with the median of up to five prior residuals after two samples. With no level target it compares raw velocities. Near extends to twice the tolerance.

**Timing.** Self-paced timing uses the median of up to five prior reliable adjacent intervals after two samples. This lets gradual pace changes move the reference. Gaps above 2.5 times the reference are reported as pauses and excluded from subsequent pace estimates. Guided timing compares onset in Web Audio time with the written index times 60,000 divided by BPM and subdivision (1, 2 or 4). The four-click lead-in updates physical key and CC64 state on the selected port, including releases of keys held before Start. Preparatory attacks receive no credit. The performance window includes the final 50 ms before the downbeat. Attacks, releases and pedal changes use the same boundary. A delayed event timestamped before this window cannot earn credit on arrival. The tolerance is 15% of an interval with a 20 ms floor for fast playing. Near extends to twice that band. The browser timestamp corrects receipt time when the reported age is between −1 and 50 ms, as in Continuous Tempo. Unreliable times and non-increasing attack times withhold timing evidence. No allowance can establish physical hardware latency.

**Articulation.** Divide key-down duration by the interval to the next adjacent attack. At 100% the key lifts at the next attack. A value over 100% indicates overlap. Legato aims for 85–120% with a near band of 70–140%. Staccato aims for at most 55%, with near up to 75%. These starting bands distinguish connection from deliberate separation across tempos. Natural articulation shows observations without a target. Final notes, missing releases, uncertain placement, non-adjacent transitions and ambiguous same-channel retriggers have no ratio. The plot caps display at 200% and the table gives the measured value. Inherited keys are tracked by MIDI channel and pitch, separately for each port. Prelude only knows about events it received while connected. CC64 sustain is recorded separately and never extends physical key holds. Acoustic connection, tension and fingering are outside the evidence.

Technique counts use only the measured attacks or transitions for that dimension. Open **Note by note** for individual positions. Treat thresholds as practice guides for the owner to evaluate.

**Phrase shape.** For each rising or falling section with at least six positions reached, the review compares median velocity in its first and last thirds with the change between the corresponding target medians. Each third needs at least two confident attacks and at least half its positions covered. Changes smaller than two velocity units count as level, and sections with smaller target changes are omitted. This distinguishes a flat phrase from a real change even when neighboring velocity bands overlap.

## Local storage and interruptions

Validated setup participates in Prelude’s practice preferences. Calibration uses local storage keyed by browser port ID. The separate IndexedDB archive stores immutable per-take UUIDs, times, setup, spelled targets, calibration, envelope, assessment version, raw selected-port note and pedal evidence, and independent outcomes. Each take is bounded at 512 attacks and 2,048 relevant MIDI messages. A further event over the limit closes an interrupted take. No recording is sent off device.

Each save first attempts a synchronous, per-take local storage copy, including on departure.

- **Saved in History** means IndexedDB committed the take on this device.
- **History write pending** means the local storage recovery copy exists. Returning to the feature or choosing **Retry save** tries to archive it again. Replaying an identical take adds no duplicates. A conflicting copy cannot replace an archived performance.
- **Unsaved performance in memory** means there is no confirmed recovery copy. Return to Scales & Technique in this same tab and choose **Retry save**. Reloading or closing the tab loses memory-only evidence.

History skips malformed records. An unreadable recovery copy stays in place and raises a warning. No save can guarantee recovery after forced browser termination. A hard crash before any departure or save event can lose the active take. The app does not resume playing into a previous performance. Losing input, hiding the page, leaving the destination or interrupting the audio clock ends capture. Browser Web Locks prevent concurrent recording of a port where available. Without Web Locks, separate IDs still protect writes but simultaneous capture in two tabs is possible. Use one piano tab at a time.

## Piano trial

1. Play two octaves softly, then loudly. Calibrate if the bands feel misplaced.
2. Choose **Cresc. up, dim. down**. Compare the line and dots with your sense of the phrase.
3. Repeat legato and staccato, looking for useful agreement with what your hands did. Try one mistake without stopping.
4. Play a two-octave arpeggio. Check the crossings, next system and readability from the bench.
5. Play the right-hand C crawl up and back. Check the skip and shared thumb against the lesson. Compare live feedback with review only for distraction.

Report any disagreement between the feedback and your own experience, especially near the turn. Physical piano and assistive technology acceptance remain owner checks.
