import { generateMelodyExercise } from "@/features/melody/melody-generator";
import { DEFAULT_MELODY_SETTINGS } from "@/features/melody/melody-types";
import { createMelodyPerformanceRecorder } from "@/features/melody/melody-performance";
import { getMelodyTimedExpectedAttacks } from "@/features/melody/melody-timing";
import { alignMelodyAttacks } from "@/features/melody/melody-alignment";
import { evaluateMelodyAttempt } from "@/features/melody/melody-scoring";
import { createMelodyContinuousDiagnosticTrial } from "@/features/melody/melody-continuous-practice";
import { createMelodyPracticeResult, selectMelodyPracticeReport } from "@/features/melody/melody-practice-result";
import { getMelodyResultEventHighlights, getMelodyResultDetails } from "@/features/melody/melody-result-highlights";

export function sampleMelody(workload) {
  const exercise = generateMelodyExercise({ ...DEFAULT_MELODY_SETTINGS, measureCount: 2 }, "e10-comparison");
  const expected = getMelodyTimedExpectedAttacks(exercise);
  const events = [];
  const add = (offset, pitch, source = "midi") => events.push([10 + offset / 1000, pitch, source]);
  if (typeof workload === "number") {
    for (let i = 0; i < workload; i++) add(Math.floor(i / 4) * 8000 / workload * 4, 60 + i % 7);
  } else {
    add(-1, 52, "virtual");
    for (const [i, note] of expected.entries()) {
      if (workload === "silence" || workload === "mixed" && i === 2) continue;
      add(note.expectedTimeMs + (workload === "mixed" && i === 1 ? 120 : 0), note.midiNumber + (workload === "mixed" && i === 1 ? 1 : 0));
      if (workload === "mixed" && i === 3) {
        add(note.expectedTimeMs, note.midiNumber);
        add(note.expectedTimeMs, note.midiNumber + 4);
        add(note.expectedTimeMs, note.midiNumber, "virtual");
      }
    }
    if (workload === "mixed") add(8499, 70);
    add(8500, 77);
  }
  let now = 0;
  const recorder = createMelodyPerformanceRecorder(exercise, { performanceStartedAtSeconds: 10, evaluationEndsAtSeconds: 18.5, nowSeconds: () => now });
  const start = performance.now();
  for (const [time, pitch, source] of events) { now = time; recorder.recordAttack(pitch, source); }
  const captured = performance.now();
  const attacks = recorder.finish ? recorder.finish() : recorder.getAttacks();
  const snapped = performance.now();
  const alignment = alignMelodyAttacks(expected, attacks, exercise.settings.tempoBpm);
  const aligned = performance.now();
  const result = evaluateMelodyAttempt(exercise, attacks);
  const graded = performance.now();
  const trial = createMelodyContinuousDiagnosticTrial(1, exercise, result);
  const report = selectMelodyPracticeReport(createMelodyPracticeResult([trial]));
  const details = getMelodyResultDetails(result), highlights = getMelodyResultEventHighlights(result);
  const reported = performance.now();
  return { times: { capture: captured - start, snapshot: snapped - captured, align: aligned - snapped, assess: graded - aligned, report: reported - graded },
    evidence: { attacks, alignment, result, details, highlights, report }, expected: expected.length };
}
