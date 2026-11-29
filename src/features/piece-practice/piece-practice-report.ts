import { printFilenameTitle } from "@/lib/files/print-filename";
import { formatPiecePracticeMidiPitch, type PiecePracticeAttackEvidence, type PiecePracticeMistakeEvidence, type PiecePracticeExpectedPitchSnapshot, type PiecePracticePitchPresentation } from "./piece-practice-evidence";
import { getPiecePracticeCursorTarget, getPiecePracticeMeasureResults, type PiecePracticeSessionState } from "./piece-practice-session";
import type { PiecePracticePiece } from "./piece-practice-types";
import { classifyPiecePracticePitch, getPiecePracticeBoundaryReattackPitches } from "./piece-practice-input";
import { piecePracticeAssessmentLabel } from "./piece-practice-assessment";
import type { PiecePracticeAcousticEvidence } from "./piece-practice-evidence";
import type { PiecePracticeInputConfiguration } from "./piece-practice-acoustic-types";
import { centsBetween, equalTemperedFrequency } from "@/lib/audio/monophonic/pitch-math";

export type PiecePracticeReportPresentation = Readonly<{ piece?: PiecePracticePiece; showMidiDetails?: boolean }>;

export function piecePracticeReportFilenameTitle(title: string, state: Pick<PiecePracticeSessionState, "status" | "currentMeasureIndex">): string {
  const stem = printFilenameTitle(title, "piece");
  return state.status === "ended-early" ? `${stem}_early_stop_msgr_${String(state.currentMeasureIndex + 1).padStart(2, "0")}` : stem;
}

/** The saved cursor is absolute within the frozen score, including for a selected passage. */
export function earlyStopReportLines(state: PiecePracticeSessionState): string[] {
  if (state.status !== "ended-early") return [];
  return [
    `Practice ended early in measure ${state.currentMeasureIndex + 1}.`,
    `Completed measures: ${state.completedMeasureCount} · Completed targets: ${state.completedTargetCount} · Explicitly skipped targets: ${state.skippedTargetCount}`,
  ];
}

export function earlyStopCoverageLines(state: PiecePracticeSessionState, piece?: PiecePracticePiece): string[] {
  if (state.status !== "ended-early" || !piece) return [];
  const current = getPiecePracticeCursorTarget(piece, state);
  const collected = new Set(state.pendingChordMidiNumbers ?? []);
  for (const progress of state.currentCheckProgress) {
    for (const midi of progress.accumulatedMidiNumbers) collected.add(midi);
    if (progress.completed) {
      const check = current?.checks.find(item => item.id === progress.checkId);
      for (const midi of check?.expectedMidiNumbers ?? []) collected.add(midi);
    }
  }
  const touched = new Set([...state.targetTimings, ...state.mistakeEvidence].map(item => item.targetId));
  for (const attack of state.attackEvidence ?? []) {
    if (touched.has(attack.targetId)) continue;
    const target = attack.targetId === current?.id ? current : piece.measures[attack.measureIndex].targets.find(item => item.id === attack.targetId);
    if (target && classifyPiecePracticePitch(piece, target, attack.midiNumber) !== "optional") touched.add(target.id);
  }
  if (current && [...collected].some(midi => classifyPiecePracticePitch(piece, current, midi) !== "optional")) touched.add(current.id);
  const range = piece.measures.slice(state.startMeasureIndex, (state.endMeasureIndex ?? piece.measures.length - 1) + 1);
  const untouched = range.flatMap(m => m.targets.filter(t => !touched.has(t.id)
    && !(t.startTick === 0 && touched.has(`${m.sourceMeasureId}:boundary-target`)))).length;
  const lines = [`Unattempted targets in the selected range: ${untouched} (ungraded).`];
  if (current && collected.size) {
    const context = getPiecePracticeReportPitchContext({ measureIndex: state.currentMeasureIndex, targetId: current.id }, { piece });
    lines.push(`Unfinished target, pitches collected: ${[...collected].map(midi => formatPiecePracticeMidiPitch(midi, context)).join(", ")}.`);
  }
  for (const progress of state.currentCheckProgress) {
    if (progress.startedAtActiveMs === undefined) continue;
    const check = current?.checks.find(check => check.id === progress.checkId);
    if (check?.kind === "rolled-chord") {
      const pitches = check.attackedPitches.map(pitch => formatPiecePracticeMidiPitch(pitch.midiNumber, { expectedPitches: [pitch] }));
      lines.push(`Roll onset (${pitches.join(", ")}): ${(progress.startedAtActiveMs / 1000).toFixed(3)}s of active practice.`);
    }
  }
  return lines;
}

export function completedTargetLines(state: PiecePracticeSessionState, measureIndex: number): string[] {
  if (state.status !== "ended-early") return [];
  return state.targetTimings.filter(item => item.measureIndex === measureIndex && item.outcome === "completed")
    .map(item => `Completed: ${item.expectedPitches.map(pitch => formatPiecePracticeMidiPitch(pitch.midiNumber, { expectedPitches: [pitch] })).join(", ")} at ${(item.completedAtActiveMs / 1000).toFixed(1)}s`);
}

export function getPiecePracticeReportPitchContext(
  location: Readonly<{ measureIndex: number; targetId: string }>,
  { piece, showMidiDetails = false }: PiecePracticeReportPresentation = {},
  expectedPitches?: readonly PiecePracticeExpectedPitchSnapshot[],
): PiecePracticePitchPresentation {
  const measure = piece?.measures[location.measureIndex];
  const target = measure?.targets.find(({ id }) => id === location.targetId);
  const boundary = piece && location.targetId === `${measure?.sourceMeasureId}:boundary-target`
    ? [...getPiecePracticeBoundaryReattackPitches(piece, location.measureIndex), ...(measure?.targets[0]?.startTick === 0 ? measure.targets[0].attackedPitches : [])] : [];
  return { expectedPitches: expectedPitches?.length ? expectedPitches : target?.attackedPitches ?? boundary,
    keySignatureId: measure?.keySignatureId, showMidiDetails };
}

export function mistakeText(evidence: PiecePracticeMistakeEvidence, presentation: PiecePracticeReportPresentation = {}) {
  const context = { ...getPiecePracticeReportPitchContext(evidence, presentation, evidence.expectedPitches),
    predecessorPitches: evidence.kind === "normal-attempt" ? evidence.predecessorPitches : undefined };
  const pitchName = (midiNumber: number) => formatPiecePracticeMidiPitch(midiNumber, context);
  const expected = evidence.expectedPitches.map((pitch) => formatPiecePracticeMidiPitch(pitch.midiNumber, { ...context, expectedPitches: [pitch] })).join(", ") || "None";
  if (evidence.kind === "acoustic-attempt") return {
    expected, played: `${formatPiecePracticeMidiPitch(evidence.nearestSemitone, { expectedPitches: evidence.expectedPitches })} · ${evidence.centsFromExpected.toFixed(1)}¢ from expected · outside ±${evidence.pitchToleranceCents}¢`,
    missing: [], extra: [], held: [], label: evidence.rejection === "wrong-pitch" ? "Incorrect microphone pitch" : "Microphone pitch outside tolerance",
  };
  if (evidence.kind === "normal-attempt") return {
    expected,
    played: evidence.receivedMidiNumbers.map(pitchName).join(", ") || "No new notes",
    missing: evidence.missingMidiNumbers.map(pitchName),
    extra: evidence.extraMidiNumbers.map(pitchName),
    held: evidence.unexpectedHeldMidiNumbers.map(pitchName),
    label: "Unsuccessful attempt",
  };
  if (evidence.kind === "rolled-unexpected-pitch") return {
    expected,
    played: pitchName(evidence.receivedMidiNumber),
    missing: [], extra: [pitchName(evidence.receivedMidiNumber)], held: [],
    label: "Unexpected pitch during rolled chord",
  };
  return {
    expected,
    played: evidence.accumulatedMidiNumbers.map(pitchName).join(", ") || "No completed roll",
    missing: evidence.missingMidiNumbers.map(pitchName), extra: [], held: [],
    label: "Rolled chord timed out",
  };
}


export function formatPiecePracticeAttackEvidence(attack: PiecePracticeAttackEvidence, presentation: PiecePracticeReportPresentation = {}): string {
  return `Measure ${attack.measureIndex + 1}, target ${attack.targetId}, ${(attack.occurredAtActiveMs / 1000).toFixed(3)}s: ${formatPiecePracticeMidiPitch(attack.midiNumber, getPiecePracticeReportPitchContext(attack, presentation))}, velocity ${attack.attackVelocity}`;
}

export function formatPiecePracticeInputConfiguration(config?: PiecePracticeInputConfiguration): string {
  return config?.mode === "microphone"
    ? `Input: Microphone — Provisional · ${config.instrument === "violin" ? "Violin" : "Ocarina"} · Pitch tolerance ±${config.pitchToleranceCents}¢`
    : "Input: MIDI / Keyboard";
}

export function formatAcousticHeardPitch(attack: Pick<PiecePracticeAcousticEvidence, "nearestSemitone" | "frequencyHz" | "expectedPitches">): string {
  const name = formatPiecePracticeMidiPitch(attack.nearestSemitone, { expectedPitches: attack.expectedPitches });
  const cents = centsBetween(attack.frequencyHz, equalTemperedFrequency(attack.nearestSemitone));
  const displayedCents = Math.abs(cents).toFixed(1);
  return displayedCents === "0.0" ? `${name} · centered`
    : `${name} · ${displayedCents}¢ ${cents < 0 ? "flat" : "sharp"} of ${name}`;
}

export function formatPiecePracticeAcousticEvidence(attack: PiecePracticeAcousticEvidence): string {
  const expected = attack.expectedPitches.map((pitch) => formatPiecePracticeMidiPitch(pitch.midiNumber, { expectedPitches: [pitch] })).join(", ");
  return `Measure ${attack.measureIndex + 1}, target ${attack.targetId}, ${(attack.occurredAtActiveMs / 1000).toFixed(3)}s: Expected ${expected}; heard ${formatAcousticHeardPitch(attack)} (${attack.frequencyHz.toFixed(1)} Hz); ${attack.centsFromExpected >= 0 ? "+" : ""}${attack.centsFromExpected.toFixed(1)}¢ from expected; ${attack.accepted ? "Accepted within" : "Rejected outside"} ±${attack.pitchToleranceCents}¢${attack.rejection ? ` (${attack.rejection === "wrong-pitch" ? "wrong pitch" : "intonation"})` : ""}; ${attack.articulation}; observation confirmation delay ${Math.round(attack.confirmationDelayMs)} ms.`;
}

/** Pure report presentation; attack evidence never participates in correctness or timing grading. */
export function formatPiecePracticeReport({ title, rangeText, state, includeAttackStrength = false, piece, showMidiDetails = false }: Readonly<{
  title: string; rangeText: string; state: PiecePracticeSessionState; includeAttackStrength?: boolean;
}> & PiecePracticeReportPresentation): string {
  const presentation = { piece, showMidiDetails };
  const results = getPiecePracticeMeasureResults(state);
  const lines = [
    `${title} - Piece Practice report`, `Practice range: ${rangeText}`, `Assessment: ${piecePracticeAssessmentLabel(state.assessmentFocus)}`,
    ...earlyStopReportLines(state), ...earlyStopCoverageLines(state, piece),
    `Elapsed time: ${((state.completedAtActiveMs ?? state.activeElapsedMs) / 1000).toFixed(1)}s`,
    `Mistakes: ${state.mistakeEvidence.length}`,
    `Problem measures: ${results.filter(({ isProblem }) => isProblem).map(({ measureNumber }) => measureNumber).join(", ") || "None"}`,
  ];
  if (state.inputConfiguration?.mode === "microphone") lines.push(formatPiecePracticeInputConfiguration(state.inputConfiguration), "Response timing includes observation confirmation; no hardware-latency compensation.");
  for (const result of results) {
    lines.push("", `Measure ${result.measureNumber}: ${result.mistakeCount} mistakes, ${result.hesitationCount} slow responses, ${result.skippedTargetCount} skipped, ${(result.activeDurationMs / 1000).toFixed(1)}s`);
    lines.push(...completedTargetLines(state, result.measureIndex));
    if (result.restartCount) lines.push(`Restarts: ${result.restartCount}`);
    for (const item of state.mistakeEvidence.filter(({ measureIndex }) => measureIndex === result.measureIndex)) {
      const text = mistakeText(item, presentation);
      lines.push(text.label, `Expected: ${text.expected}`, `Played: ${text.played}`);
      if (text.missing.length) lines.push(`Missing: ${text.missing.join(", ")}`);
      if (text.extra.length) lines.push(`Extra: ${text.extra.join(", ")}`);
      if (text.held.length) lines.push(`Unexpected held: ${text.held.join(", ")}`);
    }
    for (const timing of state.targetTimings.filter(({ measureIndex, isHesitation }) => measureIndex === result.measureIndex && isHesitation)) {
      if (timing.responseDurationMs === null) continue;
      const context = getPiecePracticeReportPitchContext(timing, presentation, timing.expectedPitches);
      lines.push(`Slow response: ${timing.expectedPitches.map((pitch) => formatPiecePracticeMidiPitch(pitch.midiNumber, { ...context, expectedPitches: [pitch] })).join(", ")} - ${(timing.responseDurationMs / 1000).toFixed(1)}s`);
    }
    for (const timing of state.targetTimings) {
      if (timing.measureIndex === result.measureIndex && timing.timingBasis === "unarmed-skip") {
        lines.push("Skipped before first attempt; response not timed.");
      }
    }
    if (includeAttackStrength) {
      const attacks = (state.attackEvidence ?? []).filter(({ measureIndex }) => measureIndex === result.measureIndex);
      if (attacks.length) lines.push("Performed (physical MIDI attacks):", ...attacks.map((attack) => formatPiecePracticeAttackEvidence(attack, presentation)));
    }
  }
  if (state.inputConfiguration?.mode === "microphone") {
    lines.push("", "Microphone pitch attacks", ...(state.acousticEvidence ?? []).map(formatPiecePracticeAcousticEvidence));
    if (!state.acousticEvidence?.length) lines.push("No confirmed microphone attacks.");
  }
  if (includeAttackStrength) {
    const velocities = (state.attackEvidence ?? []).map(({ attackVelocity }) => attackVelocity);
    lines.push("", "MIDI ATTACK VELOCITY", `Physical MIDI attacks with velocity evidence: ${velocities.length}`);
    if (velocities.length) lines.push(`Range: ${Math.min(...velocities)}-${Math.max(...velocities)}`);
    else lines.push("No MIDI attack velocity evidence available.");
    lines.push("Exact Note On values only; no dynamics assessment. Other inputs may not provide velocity.");
  }
  return lines.join("\n");
}
