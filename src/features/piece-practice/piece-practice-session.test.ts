import { describe, expect, it } from "vitest";
import { equalTemperedFrequency } from "@/lib/audio/monophonic/pitch-math";
import type { AcousticAttack } from "./piece-practice-acoustic-types";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { focusPiecePracticeProjection, projectStaffBuilderPieceForPractice } from "./piece-practice-projection";
import type { PiecePracticeCheck, PiecePracticeMeasure, PiecePracticePiece, PiecePracticeTarget } from "./piece-practice-types";
import {
  advancePiecePracticeNoAttackMeasure,
  createPiecePracticeSession,
  endPiecePracticeEarly,
  recordPiecePracticeMidiAttack,
  recordPiecePracticeMidiRelease,
  getCurrentPiecePracticeTarget,
  getPiecePracticeElapsedMs,
  getPiecePracticeProgress,
  getPiecePracticeMeasureResults,
  getPiecePracticeRolledWindowMs,
  pausePiecePracticeClock,
  expirePiecePracticeRolledChecks,
  restartCurrentPiecePracticeMeasure,
  restartPiecePractice,
  resumePiecePracticeClock,
  skipCurrentPiecePracticeTarget,
  submitPiecePracticeAttempt,
  submitPiecePracticePitch,
  submitPiecePracticeAcousticAttack,
  type PiecePracticeSessionState,
} from "./piece-practice-session";

describe("acoustic session submission", () => {
  const configuration = { mode: "microphone" as const, instrument: "violin" as const, pitchToleranceCents: 25 };
  function setup() {
    const source = piece([3]);
    const repeated = { ...source, measures: [{ ...source.measures[0], targets: [0, 1, 2].map((i) => target(0, i, [64])) }] };
    const created = createPiecePracticeSession(repeated, { startMeasureIndex: 0, startedAtMs: 0, inputConfiguration: configuration });
    if (!created.ok) throw Error();
    return { piece: repeated, state: resumePiecePracticeClock(created.state, 100) };
  }
  const attack = (sequence = 0, cents = 0, confirmedAtMs = 200): AcousticAttack => ({ source: "microphone", captureGeneration: 1, sequence,
    onsetObservedAtMs: confirmedAtMs - 80, confirmedAtMs, frequencyHz: equalTemperedFrequency(64) * 2 ** (cents / 1200),
    nearestSemitone: Math.round(64 + cents / 100), articulation: "after-quiet" });
  const submit = (source: PiecePracticePiece, state: PiecePracticeSessionState, value: AcousticAttack, inputEpoch = state.acousticInputEpoch ?? 0) =>
    submitPiecePracticeAcousticAttack(source, state, { targetId: getCurrentPiecePracticeTarget(source, state)!.id, inputEpoch, attack: value });

  it("advances only once when the same attack is replayed across repeated E4 targets", () => {
    const s = setup(); let state = s.state;
    for (let i = 0; i < 3; i++) state = submit(s.piece, state, attack()).state;
    expect(state.completedTargetCount).toBe(1); expect(state.acousticEvidence).toHaveLength(1);
    expect(state.attackEvidence).toBeUndefined(); expect(state.releaseEvidence).toBeUndefined();
    expect(state.acousticEvidence![0]).not.toHaveProperty("attackVelocity");
  });
  it.each([31, 100, 1200])("records one mistake for rejected articulation %s cents", (cents) => {
    const s = setup(); const once = submit(s.piece, s.state, attack(0, cents));
    const twice = submit(s.piece, once.state, attack(0, cents));
    expect(once.state.mistakeEvidence).toHaveLength(1); expect(twice.submitted).toBe(false);
    expect(once.state.completedTargetCount).toBe(0); expect(once.state.acousticEvidence).toHaveLength(1);
  });
  it.each([-25, 25])("accepts %s cents while preserving deviation in evidence", (cents) => {
    const s = setup(); const result = submit(s.piece, s.state, attack(0, cents));
    expect(result.state.completedTargetCount).toBe(1); expect(result.evidence?.centsFromExpected).toBeCloseTo(cents, 8);
  });
  it("keeps preparation exclusion, then times to confirmed acceptance", () => {
    const s = setup(); const wrong = submit(s.piece, s.state, attack(0, 35, 10_000));
    const correct = submit(s.piece, wrong.state, attack(1, 0, 11_000));
    const later = submit(s.piece, correct.state, attack(2, 0, 14_000));
    expect(correct.state.targetTimings[0]).toMatchObject({ responseDurationMs: 1000, timingBasis: "first-attempt", isHesitation: false });
    expect(later.state.targetTimings[1]).toMatchObject({ responseDurationMs: 3000, timingBasis: "target-activation", isHesitation: true });
    expect(later.evidence?.confirmationDelayMs).toBe(80);
  });
  it("pauses unavailable input, rejects stale epochs and preserves configuration on restarts", () => {
    const s = setup(); const paused = pausePiecePracticeClock(s.state, 200);
    expect(submit(s.piece, paused, attack()).submitted).toBe(false);
    const resumed = resumePiecePracticeClock(paused, 10_000);
    expect(submit(s.piece, resumed, attack(0, 0, 10_200), 0).submitted).toBe(false);
    const accepted = submit(s.piece, resumed, attack(0, 0, 10_200));
    expect(accepted.evidence?.occurredAtActiveMs).toBe(300);
    const restarted = restartCurrentPiecePracticeMeasure(s.piece, accepted.state, 10_300);
    expect(restarted.acousticInputEpoch).toBeGreaterThan(accepted.state.acousticInputEpoch!);
    expect(submit(s.piece, restarted, attack(1, 0, 10_400), accepted.state.acousticInputEpoch).submitted).toBe(false);
    const whole = restartPiecePractice(s.piece, restarted, 11_000);
    expect(whole).toMatchObject({ inputConfiguration: configuration, clockPaused: true });
    expect(whole.acousticEvidence).toBeUndefined();
  });
  it("skip changes the input epoch without awarding completion credit", () => {
    const s = setup(); const skipped = skipCurrentPiecePracticeTarget(s.piece, s.state, 200).state;
    expect(skipped).toMatchObject({ skippedTargetCount: 1, completedTargetCount: 0, acousticInputEpoch: 1 });
    expect(submit(s.piece, skipped, attack(0, 0, 300), 0).submitted).toBe(false);
  });
  it("refuses incompatible targets without turning successive notes into a chord", () => {
    const s = setup(); const chord = { ...s.piece, measures: [{ ...s.piece.measures[0], targets: [target(0, 0, [64, 67])] }] };
    expect(submit(chord, s.state, attack()).submitted).toBe(false);
  });
});

function target(measureIndex: number, targetIndex: number, expectedMidiNumbers: readonly number[] = [60 + measureIndex + targetIndex]): PiecePracticeTarget {
  const sourceMeasureId = `m${measureIndex + 1}`;
  const base = {
    id: `${sourceMeasureId}:attack:${targetIndex * 480}`,
    measureIndex,
    sourceMeasureId,
    startTick: targetIndex * 480,
    absoluteStartTick: measureIndex * 1920 + targetIndex * 480,
    sourceEventIds: [`event-${measureIndex}-${targetIndex}`],
    expectedMidiNumbers,
    attackedPitches: expectedMidiNumbers.map((midiNumber, pitchIndex) => ({
      sourceEventId: `event-${measureIndex}-${targetIndex}`,
      sourcePitchId: `pitch-${measureIndex}-${targetIndex}-${pitchIndex}`,
      staff: "treble" as const,
      midiNumber,
      letter: "C" as const,
      accidental: "natural" as const,
      octave: 4,
      duration: "quarter" as const,
      durationTicks: 480,
      incomingTieIds: [],
      outgoingTieIds: [],
    })),
  };
  return { ...base, checks: [{ id: `${base.id}:normal`, kind: "normal", sourceEventIds: base.sourceEventIds, expectedMidiNumbers, attackedPitches: base.attackedPitches }] };
}

function measure(measureIndex: number, targetCount: number): PiecePracticeMeasure {
  return {
    measureIndex,
    sourceMeasureId: `m${measureIndex + 1}`,
    absoluteStartTick: measureIndex * 1920,
    capacityTicks: 1920,
    keySignatureId: "c-major",
    timeSignature: "4/4", clefs: { treble: "treble", bass: "bass" },
    sourceEvents: [],
    restEventIds: targetCount === 0 ? [`rest-${measureIndex}`] : [],
    targets: Array.from({ length: targetCount }, (_value, targetIndex) => target(measureIndex, targetIndex)),
  };
}

function piece(targetCounts: readonly number[] = [2, 1]): PiecePracticePiece {
  return {
    sourceScoreId: "score",
    sourceScoreUpdatedAt: "2026-08-10T12:00:00.000Z",
    title: "Practice study",
    tempoBpm: 96,
    measures: targetCounts.map((targetCount, measureIndex) => measure(measureIndex, targetCount)),
  };
}

function projectedPolyphonicPiece(): PiecePracticePiece {
  const source: StaffBuilderScore = {
    schemaVersion: 4, annotations: [], id: "polyphonic-score", title: "Polyphonic study",
    createdAt: "2026-08-10T12:00:00.000Z", updatedAt: "2026-08-10T12:00:00.000Z",
    tempoBpm: 96, initialKeySignatureId: "c-major", initialTimeSignature: "6/8", ties: [],
    measures: [{ id: "m1", events: [
      { id: "sustain", kind: "notes", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "dotted-quarter" }, pitches: [{ id: "e", midiNumber: 64, letter: "E", accidental: "natural", octave: 4 }] },
      { id: "later-c", kind: "notes", staff: "treble", startTick: 480, rhythm: { status: "final", duration: "eighth" }, pitches: [{ id: "c", midiNumber: 60, letter: "C", accidental: "natural", octave: 4 }] },
      { id: "later-d", kind: "notes", staff: "treble", startTick: 720, rhythm: { status: "final", duration: "eighth" }, pitches: [{ id: "d", midiNumber: 62, letter: "D", accidental: "natural", octave: 4 }] },
      { id: "tail", kind: "rest", staff: "treble", startTick: 960, rhythm: { status: "final", duration: "quarter" } },
      { id: "bass-rest", kind: "rest", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "dotted-half" } },
    ] }],
  };
  const result = projectStaffBuilderPieceForPractice(source);
  if (!result.ok) throw new Error(result.issues.map(({ code }) => code).join(", "));
  return result.piece;
}

function projectedTiedBoundaryPiece(withTickZeroAttack = false): PiecePracticePiece {
  const note = (id: string, startTick: number, duration: "quarter" | "whole", midiNumber: number) => ({ id, kind: "notes" as const, staff: "treble" as const, startTick, rhythm: { status: "final" as const, duration }, pitches: [{ id: `${id}p`, midiNumber, letter: midiNumber === 67 ? "G" as const : "C" as const, accidental: "natural" as const, octave: midiNumber === 72 ? 5 : 4 }] });
  const fullBassRest = (id: string) => ({ id, kind: "rest" as const, staff: "bass" as const, startTick: 0, rhythm: { status: "final" as const, duration: "whole" as const } });
  const source: StaffBuilderScore = {
    schemaVersion: 4, annotations: [], id: "tied-score", title: "Tied boundary", createdAt: "2026-08-10T12:00:00.000Z", updatedAt: "2026-08-10T12:00:00.000Z",
    tempoBpm: 96, initialKeySignatureId: "c-major", initialTimeSignature: "4/4",
    measures: [
      { id: "m1", events: [note("cover1", 0, "whole", 72), note("origin", 1440, "quarter", 60), fullBassRest("bass1")] },
      { id: "m2", events: [note("continuation", 0, "whole", 60), ...(withTickZeroAttack ? [note("tick-zero", 0, "quarter", 72)] : []), note("later", 480, "quarter", 67), fullBassRest("bass2")] },
    ],
    ties: [{ id: "tie", fromEventId: "origin", fromPitchId: "originp", toEventId: "continuation", toPitchId: "continuationp" }],
  };
  const result = projectStaffBuilderPieceForPractice(source);
  if (!result.ok) throw new Error(result.issues.map(({ code }) => code).join(", "));
  return result.piece;
}

function initialized(source = piece(), startMeasureIndex = 0, startedAtMs = 1_000, endMeasureIndex: number | null = null): PiecePracticeSessionState {
  const result = createPiecePracticeSession(source, { startMeasureIndex, endMeasureIndex, startedAtMs });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function checkedPiece(checks: readonly PiecePracticeCheck[], tempoBpm = 120): PiecePracticePiece {
  const attackedPitches = checks.flatMap((check) => check.attackedPitches);
  const target: PiecePracticeTarget = {
    id: "m1:attack:0", measureIndex: 0, sourceMeasureId: "m1", startTick: 0, absoluteStartTick: 0, checks,
    sourceEventIds: [...new Set(checks.flatMap(({ sourceEventIds }) => sourceEventIds))],
    expectedMidiNumbers: [...new Set(checks.flatMap(({ expectedMidiNumbers }) => expectedMidiNumbers))].sort((a, b) => a - b),
    attackedPitches,
  };
  return { sourceScoreId: "rolled", sourceScoreUpdatedAt: "now", title: "Rolled", tempoBpm, measures: [{ measureIndex: 0, sourceMeasureId: "m1", absoluteStartTick: 0, capacityTicks: 1920, keySignatureId: "c-major", timeSignature: "4/4", clefs: { treble: "treble", bass: "bass" }, sourceEvents: [], restEventIds: [], targets: [target] }] };
}

function check(kind: "normal" | "rolled-chord", id: string, midiNumbers: readonly number[]): PiecePracticeCheck {
  const attackedPitches = midiNumbers.map((midiNumber, index) => ({ sourceEventId: id, sourcePitchId: `${id}-${index}`, staff: kind === "normal" ? "treble" as const : "bass" as const, midiNumber, letter: "C" as const, accidental: "natural" as const, octave: 4, duration: "quarter" as const, durationTicks: 480, incomingTieIds: [], outgoingTieIds: [] }));
  const base = { id, sourceEventIds: [id], expectedMidiNumbers: midiNumbers, attackedPitches };
  return kind === "normal" ? { ...base, kind } : { ...base, kind, direction: "up" };
}

function submit(source: PiecePracticePiece, state: PiecePracticeSessionState, midiNumbers?: readonly number[]) {
  const current = getCurrentPiecePracticeTarget(source, state);
  if (!current) throw new Error("Expected a current target.");
  return submitPiecePracticeAttempt(source, state, { targetId: current.id, attempt: { attackMidiNumbers: midiNumbers ?? current.expectedMidiNumbers } });
}

function accepted(source: PiecePracticePiece, state: PiecePracticeSessionState, midiNumbers?: readonly number[]): PiecePracticeSessionState {
  const result = submit(source, state, midiNumbers);
  if (!result.accepted) throw new Error(result.reason);
  return result.state;
}

describe("intentional early stop", () => {
  it.each([0, 1, 6])("keeps the partial measure and recorded evidence after starting at index %i", (start) => {
    const source = piece(Array(10).fill(4));
    let state = initialized(source, start, 1000, start + 2);
    // Cover the first measure of practice and a later one within a passage.
    if (start === 1) for (let i = 0; i < 4; i++) state = accepted(source, state);
    state = accepted(source, state, [10]);
    state = accepted(source, state);
    state = skipCurrentPiecePracticeTarget(source, state, 1400).state;
    const stopped = endPiecePracticeEarly(state, 1500);
    const index = start === 1 ? 2 : start;
    expect(stopped).toMatchObject({ status: "ended-early", currentMeasureIndex: index, currentTargetIndex: 2,
      completedMeasureCount: index - start, completedTargetCount: (index - start) * 4 + 1, skippedTargetCount: 1,
      currentMeasureCompletedTargetCount: 1, clockPaused: true, completedAtActiveMs: 500 });
    expect(stopped.targetTimings).toEqual(state.targetTimings);
    expect(stopped.mistakeEvidence).toHaveLength(1);
    const results = getPiecePracticeMeasureResults(stopped);
    expect(results).toHaveLength(index - start + 1);
    expect(results.at(-1)).toMatchObject({ measureNumber: index + 1, skippedTargetCount: 1, mistakeCount: 1, activeDurationMs: 500, completedWithoutMistakes: false });
    expect(endPiecePracticeEarly(stopped, 9000)).toBe(stopped);
    expect(resumePiecePracticeClock(stopped, 9000)).toBe(stopped);
    expect(getCurrentPiecePracticeTarget(source, stopped)).toBeNull();
    expect(getPiecePracticeElapsedMs(stopped, 9000)).toBe(500);
    expect(restartPiecePractice(source, stopped, 9000)).toMatchObject({ status: "practicing", startMeasureIndex: start, completedTargetCount: 0 });
  });
  it("ends a paused silent measure before any notes without completion or skip credit", () => {
    const source = piece([0, 2]);
    const stopped = endPiecePracticeEarly(pausePiecePracticeClock(initialized(source), 1200), 8000);
    expect(stopped).toMatchObject({ completedMeasureIndexes: [], completedTargetCount: 0, skippedTargetCount: 0, mistakeEvidence: [], targetTimings: [], completedAtActiveMs: 200 });
    expect(getPiecePracticeMeasureResults(stopped)).toHaveLength(1);
    expect(getPiecePracticeMeasureResults(stopped)[0].completedWithoutMistakes).toBe(false);
    expect(advancePiecePracticeNoAttackMeasure(source, stopped).advanced).toBe(false);
  });
});

describe("Piece Practice blocking session", () => {
  it("retains run assessment focus across measure and piece restarts", () => {
    const source = focusPiecePracticeProjection(piece([2]), "upper");
    const first = initialized(source);
    expect(first.assessmentFocus).toBe("upper");
    const completed = accepted(source, first);
    expect(restartCurrentPiecePracticeMeasure(source, completed, 4_000).assessmentFocus).toBe("upper");
    expect(restartPiecePractice(source, completed, 5_000).assessmentFocus).toBe("upper");
    expect(resumePiecePracticeClock(pausePiecePracticeClock(completed, 2_000), 3_000).assessmentFocus).toBe("upper");
  });

  it("requires only assessed-staff boundary reattacks at an excerpt start", () => {
    const base = projectedTiedBoundaryPiece();
    const upper = focusPiecePracticeProjection(base, "upper");
    const lower = focusPiecePracticeProjection(base, "lower");
    expect(getCurrentPiecePracticeTarget(upper, initialized(upper, 1))?.expectedMidiNumbers).toEqual([60]);
    expect(getCurrentPiecePracticeTarget(lower, initialized(lower, 1))).toBeNull();
    expect(initialized(lower, 1)).toMatchObject({ status: "awaiting-explicit-measure-advance", firstTargetTimingPending: true });
  });

  it("keeps first-attempt timing unarmed through a measure with only unassessed attacks", () => {
    const base = piece([1, 1]);
    const secondMeasure = base.measures[1]!;
    const secondTarget = secondMeasure.targets[0]!;
    const source = focusPiecePracticeProjection({ ...base, measures: [base.measures[0]!, {
      ...secondMeasure,
      targets: [{ ...secondTarget, attackedPitches: secondTarget.attackedPitches.map((pitch) => ({ ...pitch, staff: "bass" as const })), checks: secondTarget.checks.map((check) => ({ ...check, attackedPitches: check.attackedPitches.map((pitch) => ({ ...pitch, staff: "bass" as const })) })) }],
    }] }, "lower");
    let state = initialized(source);
    expect(getCurrentPiecePracticeTarget(source, state)).toBeNull();
    state = advancePiecePracticeNoAttackMeasure(source, state, 4_000).state;
    expect(state).toMatchObject({ currentMeasureIndex: 1, firstTargetTimingPending: true, currentTargetActivatedAtActiveMs: null });
    const result = submitPiecePracticeAttempt(source, state, { targetId: source.measures[1]!.targets[0]!.id, attempt: { attackMidiNumbers: [61] }, atMs: 9_000 });
    if (!result.accepted) throw new Error(result.reason);
    expect(result.state.targetTimings).toMatchObject([{ timingBasis: "first-attempt", responseDurationMs: 0 }]);
  });

  it("retains observational release encoding/velocity/source timing without changing target, clock, or grading", () => {
    const source = piece(); const state = initialized(source);
    const attack = recordPiecePracticeMidiAttack(source, state, 60, 66, 1100, 123.5);
    const released = recordPiecePracticeMidiRelease(attack, { midiNumber: 60, encoding: "note-off", releaseVelocity: 41, sourceTimeStampMs: 145.75 }, 1200);
    expect(released.releaseEvidence).toEqual([{ sequence: 0, midiNumber: 60, encoding: "note-off", releaseVelocity: 41, sourceTimeStampMs: 145.75, occurredAtActiveMs: 200 }]);
    const withoutRelease = { ...released }; delete withoutRelease.releaseEvidence; expect(withoutRelease).toEqual(attack);
    expect(released.attackEvidence).toEqual([{ sequence: 0, measureIndex: 0, sourceMeasureId: "m1", targetId: "m1:attack:0", midiNumber: 60, attackVelocity: 66, occurredAtActiveMs: 100, sourceTimeStampMs: 123.5 }]);
    expect(recordPiecePracticeMidiRelease({ ...released, clockPaused: true }, { midiNumber: 60, encoding: "note-on-zero" }, 1300).releaseEvidence).toBe(released.releaseEvidence);
    expect(submit(source, released).state.currentTargetIndex).toBe(submit(source, state).state.currentTargetIndex);
    expect(restartPiecePractice(source, released, 1400).releaseEvidence).toBeUndefined();
    expect(restartCurrentPiecePracticeMeasure(source, released, 1400).releaseEvidence).toEqual(released.releaseEvidence);
  });
  it("records authoritative chronological evidence and active measure/target time, excluding hidden time", () => {
    const source = piece([1]);
    let state = initialized(source, 0, 1_000);
    const targetId = getCurrentPiecePracticeTarget(source, state)!.id;
    const failed = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [99] }, atMs: 2_000 });
    if (!failed.accepted) throw new Error(failed.reason);
    state = pausePiecePracticeClock(failed.state, 3_000);
    state = resumePiecePracticeClock(state, 13_000);
    const completed = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [60] }, atMs: 19_000 });
    if (!completed.accepted) throw new Error(completed.reason);
    expect(completed.state.mistakeEvidence).toMatchObject([{ sequence: 0, kind: "normal-attempt", occurredAtActiveMs: 1_000, receivedMidiNumbers: [99], missingMidiNumbers: [60], extraMidiNumbers: [99] }]);
    expect(completed.state.targetTimings).toMatchObject([{ timingBasis: "first-attempt", activatedAtActiveMs: 1_000, responseDurationMs: 7_000, isHesitation: true, outcome: "completed" }]);
    expect(getPiecePracticeMeasureResults(completed.state)).toMatchObject([{ activeDurationMs: 8_000, mistakeCount: 1, hesitationCount: 1, isProblem: true }]);
    expect(getPiecePracticeElapsedMs(completed.state, 99_000)).toBe(8_000);
  });

  it("accumulates measure time and evidence across Restart Measure", () => {
    const source = piece([1]);
    let state = initialized(source, 0, 1_000);
    const targetId = getCurrentPiecePracticeTarget(source, state)!.id;
    const failed = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [99] }, atMs: 2_000 });
    if (!failed.accepted) throw new Error(failed.reason);
    state = restartCurrentPiecePracticeMeasure(source, failed.state, 3_000);
    expect(state.restartEvidence).toEqual([{ sequence: 0, measureIndex: 0, sourceMeasureId: "m1", occurredAtActiveMs: 2_000 }]);
    const completed = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [60] }, atMs: 4_000 });
    if (!completed.accepted) throw new Error(completed.reason);
    expect(completed.state.mistakeEvidence).toHaveLength(1);
    expect(getPiecePracticeMeasureResults(completed.state)[0]).toMatchObject({ activeDurationMs: 3_000, mistakeCount: 1, restartCount: 1 });
  });

  it("counts restart-only measures as process signals and clears evidence for a new piece run", () => {
    const source = piece([1]);
    const first = restartCurrentPiecePracticeMeasure(source, initialized(source, 0, 1_000), 1_200);
    const second = restartCurrentPiecePracticeMeasure(source, first, 1_400);
    expect(second.restartEvidence).toMatchObject([{ sequence: 0, occurredAtActiveMs: 200 }, { sequence: 1, occurredAtActiveMs: 400 }]);
    expect(second.mistakeEvidence).toEqual([]);
    expect(second.skipEvidence).toEqual([]);
    expect(getPiecePracticeMeasureResults(second)[0]).toMatchObject({ restartCount: 2, mistakeCount: 0, skippedTargetCount: 0, isProblem: true });
    expect(restartPiecePractice(source, second, 2_000).restartEvidence).toEqual([]);
  });

  it("skips one authored onset without credit and advances through measure and piece completion", () => {
    const source = piece([2, 1]);
    let state = initialized(source);
    const before = structuredClone(source);

    const first = skipCurrentPiecePracticeTarget(source, state);
    expect(first.skipped).toBe(true);
    state = first.state;
    expect(state).toMatchObject({ currentMeasureIndex: 0, currentTargetIndex: 1, completedTargetCount: 0, skippedTargetCount: 1, completedMeasureCount: 0 });

    const measureEnd = skipCurrentPiecePracticeTarget(source, state);
    expect(measureEnd.skipped).toBe(true);
    state = measureEnd.state;
    expect(state).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: 0, completedTargetCount: 0, skippedTargetCount: 2, completedMeasureCount: 1 });

    const pieceEnd = skipCurrentPiecePracticeTarget(source, state);
    expect(pieceEnd.skipped).toBe(true);
    expect(pieceEnd.state).toMatchObject({ status: "piece-complete", completedTargetCount: 0, skippedTargetCount: 3, completedMeasureCount: 2 });
    expect(source).toEqual(before);
  });

  it("skips a mixed normal and rolled onset once and discards its partial check progress", () => {
    const first = checkedPiece([check("normal", "normal", [72]), check("rolled-chord", "roll", [48, 52, 55])]);
    const next = target(0, 1, [76]);
    const source = { ...first, measures: [{ ...first.measures[0]!, targets: [first.measures[0]!.targets[0]!, next] }] };
    let state = submitPiecePracticePitch(source, initialized(source), { targetId: "m1:attack:0", midiNumber: 48, atMs: 10 }).state;
    expect(state.currentCheckProgress[1]).toMatchObject({ accumulatedMidiNumbers: [48], startedAtMs: 10 });

    const result = skipCurrentPiecePracticeTarget(source, state);
    expect(result.skipped).toBe(true);
    state = result.state;
    expect(state).toMatchObject({ currentTargetIndex: 1, completedTargetCount: 0, skippedTargetCount: 1 });
    expect(state.currentCheckProgress).toEqual([{ checkId: next.checks[0]!.id, completed: false, accumulatedMidiNumbers: [], startedAtMs: null }]);
  });

  it("retains run-level skips on Restart Measure and resets them on Restart Piece", () => {
    const source = piece([2]);
    const skipped = skipCurrentPiecePracticeTarget(source, initialized(source));
    if (!skipped.skipped) throw new Error("Expected an authored target.");
    expect(restartCurrentPiecePracticeMeasure(source, skipped.state)).toMatchObject({ currentTargetIndex: 0, completedTargetCount: 0, skippedTargetCount: 1 });
    expect(restartPiecePractice(source, skipped.state, 2_000)).toMatchObject({ currentTargetIndex: 0, completedTargetCount: 0, skippedTargetCount: 0 });
  });

  it("rolls back only successful targets from the restarted measure when skips and prior measures coexist", () => {
    const source = piece([1, 3]);
    let state = accepted(source, initialized(source));
    const skipped = skipCurrentPiecePracticeTarget(source, state);
    if (!skipped.skipped) throw new Error("Expected an authored target.");
    state = accepted(source, skipped.state);
    expect(state).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: 2, completedTargetCount: 2, skippedTargetCount: 1 });

    expect(restartCurrentPiecePracticeMeasure(source, state)).toMatchObject({
      currentMeasureIndex: 1,
      currentTargetIndex: 0,
      completedTargetCount: 1,
      skippedTargetCount: 1,
      currentMeasureCompletedTargetCount: 0,
    });
  });

  it("does not expose boundary-only reattacks as skippable but skips a merged authored boundary once", () => {
    const boundaryOnly = projectedTiedBoundaryPiece();
    const boundaryState = initialized(boundaryOnly, 1);
    expect(boundaryState).toMatchObject({ currentTargetIndex: -1, boundaryReattackPending: true, completedTargetCount: 0, skippedTargetCount: 0 });
    expect(skipCurrentPiecePracticeTarget(boundaryOnly, boundaryState)).toEqual({ skipped: false, reason: "no-authored-target", state: boundaryState });

    const merged = projectedTiedBoundaryPiece(true);
    const mergedState = initialized(merged, 1);
    const result = skipCurrentPiecePracticeTarget(merged, mergedState);
    expect(result.skipped).toBe(true);
    expect(result.state).toMatchObject({ currentTargetIndex: 1, boundaryReattackPending: false, completedTargetCount: 0, skippedTargetCount: 1 });
  });

  it("leaves authored tied sounding spans unchanged when their onset is skipped", () => {
    const source = projectedTiedBoundaryPiece(true);
    const before = structuredClone(source.soundingSpans);
    const result = skipCurrentPiecePracticeTarget(source, initialized(source, 1));
    expect(result.skipped).toBe(true);
    expect(source.soundingSpans).toEqual(before);
  });
  it("grades and blocks a real polyphonic projection without voice-specific session state", () => {
    const source = projectedPolyphonicPiece();
    const before = structuredClone(source);
    let state = initialized(source);
    expect(getCurrentPiecePracticeTarget(source, state)?.expectedMidiNumbers).toEqual([64]);

    state = accepted(source, state, [60]);
    expect(state).toMatchObject({ currentTargetIndex: 0, completedTargetCount: 0 }); expect(state.mistakeEvidence).toHaveLength(1);
    state = accepted(source, state, [64]);
    expect(getCurrentPiecePracticeTarget(source, state)?.expectedMidiNumbers).toEqual([60]);
    state = accepted(source, state, [60]);
    expect(getCurrentPiecePracticeTarget(source, state)?.expectedMidiNumbers).toEqual([62]);
    state = accepted(source, state, [62]);
    expect(state).toMatchObject({ status: "piece-complete", completedTargetCount: 3, completedMeasureCount: 1 });

    const restarted = restartCurrentPiecePracticeMeasure(source, state);
    expect(restarted).toMatchObject({ status: "practicing", currentTargetIndex: 0, completedTargetCount: 0 }); expect(restarted.mistakeEvidence).toHaveLength(1);
    expect(source).toEqual(before);
    expect("voiceIndex" in state).toBe(false);
  });
  it("initializes on the first target", () => {
    const state = initialized();
    expect(state).toMatchObject({ startMeasureIndex: 0, currentMeasureIndex: 0, currentTargetIndex: 0, status: "practicing" });
    expect(state).toMatchObject({ firstTargetTimingPending: true, currentTargetActivatedAtActiveMs: null });
    expect(getCurrentPiecePracticeTarget(piece(), state)?.id).toBe("m1:attack:0");
  });

  it("excludes a long setup delay from the first correct single while retaining overall elapsed time", () => {
    const source = piece([1]);
    const result = submitPiecePracticeAttempt(source, initialized(source), {
      targetId: source.measures[0]!.targets[0]!.id, attempt: { attackMidiNumbers: [60] }, atMs: 9_000,
    });
    if (!result.accepted) throw new Error(result.reason);
    expect(result.state.targetTimings).toMatchObject([{ timingBasis: "first-attempt", activatedAtActiveMs: 8_000, responseDurationMs: 0, isHesitation: false }]);
    expect(result.state.completedAtActiveMs).toBe(8_000);
  });

  it("arms on an incorrect first attempt and times the retry from that attempt", () => {
    const source = piece([1]);
    const targetId = source.measures[0]!.targets[0]!.id;
    const failed = submitPiecePracticeAttempt(source, initialized(source), { targetId, attempt: { attackMidiNumbers: [62] }, atMs: 9_000 });
    if (!failed.accepted) throw new Error(failed.reason);
    expect(failed.state).toMatchObject({ currentTargetActivatedAtActiveMs: 8_000, firstTargetTimingPending: true });
    expect(failed.state.mistakeEvidence).toMatchObject([{ occurredAtActiveMs: 8_000, extraMidiNumbers: [62] }]);
    const corrected = submitPiecePracticeAttempt(source, failed.state, { targetId, attempt: { attackMidiNumbers: [60] }, atMs: 9_900 });
    if (!corrected.accepted) throw new Error(corrected.reason);
    expect(corrected.state.targetTimings).toMatchObject([{ timingBasis: "first-attempt", responseDurationMs: 900, isHesitation: false }]);
  });

  it("keeps the first target unarmed across leading rests and arbitrary range starts", () => {
    const source = piece([1, 0, 0, 1]);
    let state = initialized(source, 1, 1_000, 3);
    expect(state.currentTargetActivatedAtActiveMs).toBeNull();
    state = advancePiecePracticeNoAttackMeasure(source, state, 4_000).state;
    state = advancePiecePracticeNoAttackMeasure(source, state, 8_000).state;
    expect(state).toMatchObject({ currentMeasureIndex: 3, firstTargetTimingPending: true, currentTargetActivatedAtActiveMs: null });
    const targetId = source.measures[3]!.targets[0]!.id;
    const completed = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [63] }, atMs: 10_000 });
    if (!completed.accepted) throw new Error(completed.reason);
    expect(completed.state.targetTimings).toMatchObject([{ timingBasis: "first-attempt", responseDurationMs: 0 }]);
    expect(completed.state.completedAtActiveMs).toBe(9_000);
  });

  it("records an unarmed first skip without a response duration, then times the next target normally", () => {
    const source = piece([2]);
    const skipped = skipCurrentPiecePracticeTarget(source, initialized(source), 9_000);
    if (!skipped.skipped) throw new Error(skipped.reason);
    expect(skipped.state.targetTimings).toMatchObject([{ timingBasis: "unarmed-skip", activatedAtActiveMs: null, responseDurationMs: null, isHesitation: false, outcome: "skipped" }]);
    expect(skipped.state).toMatchObject({ firstTargetTimingPending: false, currentTargetActivatedAtActiveMs: 8_000 });
    const targetId = source.measures[0]!.targets[1]!.id;
    const completed = submitPiecePracticeAttempt(source, skipped.state, { targetId, attempt: { attackMidiNumbers: [61] }, atMs: 10_000 });
    if (!completed.accepted) throw new Error(completed.reason);
    expect(completed.state.targetTimings[1]).toMatchObject({ timingBasis: "target-activation", responseDurationMs: 1_000 });
  });

  it("preserves first-target arming and active-time exclusion across pause and resume", () => {
    const source = piece([1]);
    const targetId = source.measures[0]!.targets[0]!.id;
    let state = resumePiecePracticeClock(pausePiecePracticeClock(initialized(source), 2_000), 12_000);
    expect(state).toMatchObject({ firstTargetTimingPending: true, currentTargetActivatedAtActiveMs: null });
    const first = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [62] }, atMs: 13_000 });
    if (!first.accepted) throw new Error(first.reason);
    state = resumePiecePracticeClock(pausePiecePracticeClock(first.state, 13_500), 23_500);
    const completed = submitPiecePracticeAttempt(source, state, { targetId, attempt: { attackMidiNumbers: [60] }, atMs: 24_400 });
    if (!completed.accepted) throw new Error(completed.reason);
    expect(completed.state.targetTimings).toMatchObject([{ timingBasis: "first-attempt", responseDurationMs: 1_400 }]);
  });

  it("rearms only a fresh Piece or Measure restart; later target activation remains unchanged", () => {
    const source = piece([2]);
    const firstId = source.measures[0]!.targets[0]!.id;
    const secondId = source.measures[0]!.targets[1]!.id;
    const first = submitPiecePracticeAttempt(source, initialized(source), { targetId: firstId, attempt: { attackMidiNumbers: [60] }, atMs: 9_000 });
    if (!first.accepted) throw new Error(first.reason);
    expect(first.state).toMatchObject({ firstTargetTimingPending: false, currentTargetActivatedAtActiveMs: 8_000 });
    const second = submitPiecePracticeAttempt(source, first.state, { targetId: secondId, attempt: { attackMidiNumbers: [61] }, atMs: 9_900 });
    if (!second.accepted) throw new Error(second.reason);
    expect(second.state.targetTimings[1]).toMatchObject({ timingBasis: "target-activation", activatedAtActiveMs: 8_000, responseDurationMs: 900 });
    const whole = restartPiecePractice(source, second.state, 20_000);
    expect(whole).toMatchObject({ firstTargetTimingPending: true, currentTargetActivatedAtActiveMs: null });
    const measure = restartCurrentPiecePracticeMeasure(source, first.state, 20_000);
    expect(measure).toMatchObject({ firstTargetTimingPending: true, currentTargetActivatedAtActiveMs: null, currentTargetIndex: 0 });
    const afterRestart = submitPiecePracticeAttempt(source, measure, { targetId: firstId, attempt: { attackMidiNumbers: [60] }, atMs: 25_000 });
    if (!afterRestart.accepted) throw new Error(afterRestart.reason);
    expect(afterRestart.state.targetTimings.at(-1)).toMatchObject({ timingBasis: "first-attempt", responseDurationMs: 0 });
  });

  it("advances a correct target to the next target", () => {
    expect(accepted(piece(), initialized())).toMatchObject({ currentMeasureIndex: 0, currentTargetIndex: 1, completedTargetCount: 1, status: "practicing" });
  });

  it("keeps an incorrect answer on the same target", () => {
    const result = submit(piece(), initialized(), [99]);
    expect(result.accepted && result.state).toMatchObject({ currentMeasureIndex: 0, currentTargetIndex: 0, completedTargetCount: 0, completedMeasureCount: 0 });
  });

  it("accumulates unlimited incorrect retries on the current target", () => {
    const source = piece();
    let state = initialized(source);
    state = accepted(source, state, [99]);
    state = accepted(source, state, [98]);
    state = accepted(source, state, [97]);
    expect(state).toMatchObject({ currentTargetIndex: 0 }); expect(state.mistakeEvidence).toHaveLength(3);
  });

  it("returns missing and extra details from an incorrect session submission", () => {
    const source = piece([1]);
    const result = submit(source, initialized(source), [70]);
    expect(result.accepted && result.grade).toMatchObject({ correct: false, missingMidiNumbers: [60], extraMidiNumbers: [70] });
  });

  it("completes a measure after its final target", () => {
    const source = piece([1, 1]);
    const state = accepted(source, initialized(source));
    expect(state).toMatchObject({ completedTargetCount: 1, completedMeasureCount: 1, completedMeasureIndexes: [0] });
  });

  it("automatically advances a completed normal measure", () => {
    const source = piece([1, 1]);
    expect(accepted(source, initialized(source))).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: 0, status: "practicing" });
  });

  it("begins the next normal measure at target zero", () => {
    const source = piece([2, 2]);
    let state = accepted(source, initialized(source));
    state = accepted(source, state);
    expect(state).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: 0 });
  });

  it("stops for explicit action when normal progression reaches a no-attack measure", () => {
    const source = piece([1, 0, 1]);
    expect(accepted(source, initialized(source))).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: null, status: "awaiting-explicit-measure-advance" });
  });

  it("explicitly advances a no-attack measure", () => {
    const source = piece([0, 1]);
    const result = advancePiecePracticeNoAttackMeasure(source, initialized(source));
    expect(result.advanced && result.state).toMatchObject({ completedMeasureCount: 1, completedMeasureIndexes: [0], currentMeasureIndex: 1, currentTargetIndex: 0, status: "practicing" });
  });

  it("requires separate explicit actions for consecutive no-attack measures", () => {
    const source = piece([0, 0, 1]);
    const first = advancePiecePracticeNoAttackMeasure(source, initialized(source));
    if (!first.advanced) throw new Error(first.reason);
    expect(first.state).toMatchObject({ currentMeasureIndex: 1, status: "awaiting-explicit-measure-advance" });
    const second = advancePiecePracticeNoAttackMeasure(source, first.state);
    expect(second.advanced && second.state).toMatchObject({ currentMeasureIndex: 2, status: "practicing", completedMeasureCount: 2 });
  });

  it("requires acknowledgement before completing a final no-attack measure", () => {
    const source = piece([0]);
    const state = initialized(source);
    expect(state.status).toBe("awaiting-explicit-measure-advance");
    const result = advancePiecePracticeNoAttackMeasure(source, state);
    expect(result.advanced && result.state).toMatchObject({ status: "piece-complete", completedMeasureCount: 1 });
  });

  it("rejects explicit advancement outside a no-attack measure", () => {
    const source = piece([1]);
    const state = initialized(source);
    expect(advancePiecePracticeNoAttackMeasure(source, state)).toEqual({ advanced: false, reason: "not-awaiting-explicit-advance", state });
  });

  it("completes a final normal measure exactly once", () => {
    const source = piece([1]);
    const initial = initialized(source);
    const completed = accepted(source, initial);
    expect(completed).toMatchObject({ status: "piece-complete", completedTargetCount: 1, completedMeasureCount: 1 });
    const repeated = submitPiecePracticeAttempt(source, completed, { targetId: "m1:attack:0", attempt: { attackMidiNumbers: [60] } });
    expect(repeated).toEqual({ accepted: false, reason: "not-practicing", state: completed });
  });

  it("rejects a stale target submission without grading the next target", () => {
    const source = piece([2]);
    const initial = initialized(source);
    const next = accepted(source, initial);
    const stale = submitPiecePracticeAttempt(source, next, { targetId: "m1:attack:0", attempt: { attackMidiNumbers: [60] } });
    expect(stale).toEqual({ accepted: false, reason: "stale-target", state: next });
  });

  it("starts at a middle measure", () => {
    expect(initialized(piece([1, 2, 1]), 1)).toMatchObject({ startMeasureIndex: 1, currentMeasureIndex: 1, currentTargetIndex: 0 });
  });

  it("does not count measures before the selected start as completed", () => {
    const state = initialized(piece([1, 1, 1]), 2);
    expect(state).toMatchObject({ completedMeasureCount: 0, completedMeasureIndexes: [] });
    expect(getPiecePracticeProgress(piece([1, 1, 1]), state, 1_000)).toMatchObject({ practiceMeasureCount: 1, practicedMeasureCount: 0 });
  });

  it("starts directly on a middle no-attack measure awaiting action", () => {
    expect(initialized(piece([1, 0, 1]), 1)).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: null, status: "awaiting-explicit-measure-advance" });
  });

  it("starts on and can complete the final normal measure", () => {
    const source = piece([1, 1, 1]);
    const state = accepted(source, initialized(source, 2));
    expect(state).toMatchObject({ status: "piece-complete", completedMeasureIndexes: [2], completedMeasureCount: 1 });
  });

  it.each([-1, 3, 1.5])("rejects invalid start index %s explicitly", (startMeasureIndex) => {
    expect(createPiecePracticeSession(piece([1, 1, 1]), { startMeasureIndex, startedAtMs: 0 })).toEqual({ ok: false, reason: "invalid-start-measure" });
  });

  it.each([-1, 3, 1.5])("rejects invalid end index %s explicitly", (endMeasureIndex) => {
    expect(createPiecePracticeSession(piece([1, 1, 1]), { startMeasureIndex: 0, endMeasureIndex, startedAtMs: 0 })).toEqual({ ok: false, reason: "invalid-end-measure" });
  });

  it("rejects an ending measure before the starting measure", () => {
    expect(createPiecePracticeSession(piece([1, 1, 1]), { startMeasureIndex: 2, endMeasureIndex: 1, startedAtMs: 0 })).toEqual({ ok: false, reason: "end-before-start" });
  });

  it("stops after the configured inclusive ending measure without entering the next measure", () => {
    const source = piece([1, 1, 1]);
    let state = initialized(source, 0, 1_000, 1);
    state = accepted(source, state);
    state = accepted(source, state);
    expect(state).toMatchObject({ endMeasureIndex: 1, currentMeasureIndex: 1, status: "piece-complete", completedMeasureIndexes: [0, 1] });
    expect(getPiecePracticeProgress(source, state, 2_000)).toMatchObject({ practiceMeasureCount: 2, practicedMeasureCount: 2 });
  });

  it("supports an inclusive one-measure range", () => {
    const source = piece([1, 1, 1]);
    expect(accepted(source, initialized(source, 1, 1_000, 1))).toMatchObject({ currentMeasureIndex: 1, status: "piece-complete", completedMeasureIndexes: [1] });
  });

  it("ends after a configured final measure whose authored tie continues into the hidden next measure", () => {
    const source = projectedTiedBoundaryPiece();
    let state = initialized(source, 0, 1_000, 0);
    state = accepted(source, state);
    state = accepted(source, state);
    expect(state).toMatchObject({ currentMeasureIndex: 0, endMeasureIndex: 0, status: "piece-complete", completedMeasureIndexes: [0] });
    expect(source.measures[1]?.sourceEvents.some((event) => event.kind === "notes" && event.pitches.some(({ incomingTieIds }) => incomingTieIds.includes("tie")))).toBe(true);
  });

  it("restarts the current measure at its first target and reconciles target progress", () => {
    const source = piece([3]);
    let state = accepted(source, initialized(source));
    state = accepted(source, state);
    expect(restartCurrentPiecePracticeMeasure(source, state)).toMatchObject({ currentTargetIndex: 0, completedTargetCount: 0, status: "practicing" });
  });

  it("restarts a current no-attack measure without advancing it", () => {
    const source = piece([0, 1]);
    expect(restartCurrentPiecePracticeMeasure(source, initialized(source))).toMatchObject({ currentMeasureIndex: 0, currentTargetIndex: null, status: "awaiting-explicit-measure-advance" });
  });

  it("preserves earlier completed measures when restarting the current measure", () => {
    const source = piece([1, 2]);
    let state = accepted(source, initialized(source));
    state = accepted(source, state);
    const restarted = restartCurrentPiecePracticeMeasure(source, state);
    expect(restarted).toMatchObject({ currentMeasureIndex: 1, currentTargetIndex: 0, completedMeasureIndexes: [0], completedMeasureCount: 1, completedTargetCount: 1 });
  });

  it("keeps session mistakes when restarting the current measure", () => {
    const source = piece([2]);
    let state = accepted(source, initialized(source), [99]);
    state = accepted(source, state);
    expect(restartCurrentPiecePracticeMeasure(source, state).mistakeEvidence).toHaveLength(1);
  });

  it("can restart a just-completed final measure without double-counting", () => {
    const source = piece([1]);
    const completed = accepted(source, initialized(source));
    expect(restartCurrentPiecePracticeMeasure(source, completed)).toMatchObject({ status: "practicing", completedTargetCount: 0, completedMeasureCount: 0, completedMeasureIndexes: [] });
  });

  it("restarts the chosen practice range at its selected start measure", () => {
    const source = piece([1, 1, 1]);
    const completed = accepted(source, initialized(source, 1, 1_000, 1));
    expect(restartPiecePractice(source, completed, 5_000)).toMatchObject({ startMeasureIndex: 1, endMeasureIndex: 1, currentMeasureIndex: 1, currentTargetIndex: 0 });
  });

  it("clears completion and incorrect statistics on Restart Piece", () => {
    const source = piece([2]);
    let state = accepted(source, initialized(source), [99]);
    state = accepted(source, state);
    expect(restartPiecePractice(source, state, 5_000)).toMatchObject({ completedTargetCount: 0, completedMeasureCount: 0, completedMeasureIndexes: [], mistakeEvidence: [] });
  });

  it("attributes authoritative mistakes to original measures and derives authored-order results", () => {
    const source = piece([1, 1, 1]);
    let state = initialized(source, 1, 1_000, 2);
    state = accepted(source, state, [99]);
    state = accepted(source, state);
    state = accepted(source, state, [98]);
    state = accepted(source, state, [97]);
    state = accepted(source, state);
    expect(state.mistakeEvidence).toHaveLength(3);
    expect(getPiecePracticeMeasureResults(state)).toMatchObject([
      { measureIndex: 1, sourceMeasureId: "m2", measureNumber: 2, mistakeCount: 1, completedWithoutMistakes: false },
      { measureIndex: 2, sourceMeasureId: "m3", measureNumber: 3, mistakeCount: 2, completedWithoutMistakes: false },
    ]);
  });

  it("retains measure mistakes across Restart Measure", () => {
    const source = piece([1]);
    const mistaken = accepted(source, initialized(source), [99]);
    expect(getPiecePracticeMeasureResults(restartCurrentPiecePracticeMeasure(source, mistaken))).toMatchObject([
      { measureIndex: 0, sourceMeasureId: "m1", measureNumber: 1, mistakeCount: 1, completedWithoutMistakes: false },
    ]);
  });

  it("resets session timing on Restart Piece", () => {
    const source = piece([1]);
    const restarted = restartPiecePractice(source, initialized(source, 0, 1_000), 8_000);
    expect(restarted.startedAtMs).toBe(8_000);
    expect(getPiecePracticeElapsedMs(restarted, 8_750)).toBe(750);
  });

  it("derives progress and elapsed time from injected timestamps without timers", () => {
    const source = piece([1, 1, 1]);
    const state = accepted(source, initialized(source, 1, 2_000));
    expect(getPiecePracticeProgress(source, state, 3_250)).toEqual({
      currentMeasureNumber: 3,
      totalPieceMeasures: 3,
      practiceMeasureCount: 2,
      practicedMeasureCount: 1,
      completedTargetCount: 1,
      skippedTargetCount: 0,
      incorrectAttemptCount: 0,
      elapsedMs: 1_250,
      status: "practicing",
    });
  });

  it("clamps elapsed time at zero when a clock reading predates session start", () => {
    expect(getPiecePracticeElapsedMs(initialized(piece(), 0, 2_000), 1_500)).toBe(0);
  });

  it("does not mutate the Piece Practice projection through transitions", () => {
    const source = piece([2, 0]);
    const before = structuredClone(source);
    let state = initialized(source);
    state = accepted(source, state, [99]);
    state = accepted(source, state);
    state = restartCurrentPiecePracticeMeasure(source, state);
    restartPiecePractice(source, state, 5_000);
    expect(source).toEqual(before);
  });

  it("does not involve a Staff Builder score in the session API", () => {
    const source = piece([1]);
    expect(accepted(source, initialized(source))).toMatchObject({ status: "piece-complete" });
    expect(source.sourceScoreId).toBe("score");
  });

  it("produces equivalent state for repeated deterministic transition sequences", () => {
    const run = () => {
      const source = piece([2, 0]);
      let state = initialized(source);
      state = accepted(source, state, [99]);
      state = accepted(source, state);
      state = accepted(source, state);
      const advanced = advancePiecePracticeNoAttackMeasure(source, state);
      return advanced.advanced ? advanced.state : advanced;
    };
    expect(run()).toEqual(run());
  });

  it("requires an inherited tie reattack only at a selected or restarted measure boundary", () => {
    const source = projectedTiedBoundaryPiece();
    const boundaryStart = initialized(source, 1);
    expect(getCurrentPiecePracticeTarget(source, boundaryStart)).toMatchObject({ startTick: 0, expectedMidiNumbers: [60] });
    const afterBoundary = accepted(source, boundaryStart, [60]);
    expect(getCurrentPiecePracticeTarget(source, afterBoundary)).toMatchObject({ startTick: 480, expectedMidiNumbers: [67] });

    let fullRun = initialized(source, 0);
    fullRun = accepted(source, fullRun);
    fullRun = accepted(source, fullRun);
    expect(getCurrentPiecePracticeTarget(source, fullRun)).toMatchObject({ startTick: 480, expectedMidiNumbers: [67] });

    const restartedMeasure = restartCurrentPiecePracticeMeasure(source, fullRun);
    expect(getCurrentPiecePracticeTarget(source, restartedMeasure)).toMatchObject({ startTick: 0, expectedMidiNumbers: [60] });
    const restartedPiece = restartPiecePractice(source, fullRun, 5_000);
    expect(getCurrentPiecePracticeTarget(source, restartedPiece)).toMatchObject({ measureIndex: 0, expectedMidiNumbers: [72] });
  });

  it("does not count a boundary-only reattack as an authored target", () => {
    const source = projectedTiedBoundaryPiece();
    const afterBoundary = accepted(source, initialized(source, 1), [60]);

    expect(afterBoundary).toMatchObject({ currentTargetIndex: 0, completedTargetCount: 0, completedMeasureCount: 0, boundaryReattackPending: false });
  });

  it("counts a tick-zero authored target merged with an inherited reattack exactly once", () => {
    const source = projectedTiedBoundaryPiece(true);
    const start = initialized(source, 1);
    expect(getCurrentPiecePracticeTarget(source, start)).toMatchObject({ startTick: 0, expectedMidiNumbers: [60, 72] });

    const afterMergedTarget = accepted(source, start, [60, 72]);
    expect(afterMergedTarget).toMatchObject({ currentTargetIndex: 1, completedTargetCount: 1, completedMeasureCount: 0, boundaryReattackPending: false });
  });

  it("counts only the first authored target after completing a boundary-only reattack", () => {
    const source = projectedTiedBoundaryPiece();
    const afterBoundary = accepted(source, initialized(source, 1), [60]);
    const afterFirstAuthoredTarget = accepted(source, afterBoundary, [67]);

    expect(afterFirstAuthoredTarget).toMatchObject({ status: "piece-complete", completedTargetCount: 1, completedMeasureCount: 1 });
  });

  it("rolls back only authored targets when restarting a boundary measure", () => {
    const boundaryOnlySource = projectedTiedBoundaryPiece();
    const afterBoundary = accepted(boundaryOnlySource, initialized(boundaryOnlySource, 1), [60]);
    expect(restartCurrentPiecePracticeMeasure(boundaryOnlySource, afterBoundary)).toMatchObject({ currentTargetIndex: -1, completedTargetCount: 0, completedMeasureCount: 0 });

    const afterFirstAuthoredTarget = accepted(boundaryOnlySource, afterBoundary, [67]);
    expect(restartCurrentPiecePracticeMeasure(boundaryOnlySource, afterFirstAuthoredTarget)).toMatchObject({ currentTargetIndex: -1, completedTargetCount: 0, completedMeasureCount: 0 });

    const mergedSource = projectedTiedBoundaryPiece(true);
    const afterMergedTarget = accepted(mergedSource, initialized(mergedSource, 1), [60, 72]);
    expect(restartCurrentPiecePracticeMeasure(mergedSource, afterMergedTarget)).toMatchObject({ currentTargetIndex: 0, completedTargetCount: 0, completedMeasureCount: 0 });
  });
});

describe("Piece Practice rolled-chord checks", () => {
  it.each([
    [60, 1500], [96, 937.5], [120, 750], [180, 500],
  ])("uses a 1.5-quarter-beat window at %i BPM", (tempoBpm, expectedMs) => {
    expect(getPiecePracticeRolledWindowMs(tempoBpm)).toBe(expectedMs);
  });

  it("accumulates unique required tones in any order and ignores duplicate correct pitches", () => {
    const source = checkedPiece([check("rolled-chord", "roll", [48, 52, 55])]);
    let state = initialized(source, 0, 0);
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 55, atMs: 10 }).state;
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 55, atMs: 20 }).state;
    expect(state.currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [55], startedAtMs: 10 });
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 48, atMs: 30 }).state;
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 52, atMs: 40 }).state;
    expect(state).toMatchObject({ status: "piece-complete", completedTargetCount: 1 });
  });

  it("records wrong pitches without starting, clearing, or extending the rolled window", () => {
    const source = checkedPiece([check("rolled-chord", "roll", [48, 52, 55])]);
    let state = initialized(source, 0, 0);
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 99, atMs: 10 }).state;
    expect(state.currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [], startedAtMs: null });
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 48, atMs: 20 }).state;
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 98, atMs: 700 }).state;
    expect(state.currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [48], startedAtMs: 20 });
    expect(state.mistakeEvidence).toHaveLength(2);
    expect(getPiecePracticeMeasureResults(state)[0]?.mistakeCount).toBe(2);
  });

  it("expires only the incomplete roll and preserves completed parallel checks", () => {
    const source = checkedPiece([check("normal", "right", [72]), check("rolled-chord", "left", [48, 52, 55])]);
    let state = initialized(source, 0, 0);
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 72, atMs: 0 }).state;
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 48, atMs: 10 }).state;
    state = expirePiecePracticeRolledChecks(source, state, 760);
    expect(state.currentCheckProgress).toMatchObject([
      { checkId: "right", completed: true },
      { checkId: "left", completed: false, accumulatedMidiNumbers: [], startedAtMs: null },
    ]);
    expect(state.mistakeEvidence).toHaveLength(1);
  });

  it("counts each independent rolled check that expires in the same pass", () => {
    const source = checkedPiece([check("rolled-chord", "lower", [48, 52]), check("rolled-chord", "upper", [60, 64])]);
    let state = initialized(source, 0, 0);
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 48, atMs: 0 }).state;
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 60, atMs: 10 }).state;
    state = expirePiecePracticeRolledChecks(source, state, 760);
    expect(state.currentCheckProgress).toMatchObject([
      { checkId: "lower", accumulatedMidiNumbers: [], startedAtMs: null },
      { checkId: "upper", accumulatedMidiNumbers: [], startedAtMs: null },
    ]);
    expect(state.mistakeEvidence).toHaveLength(2);
    expect(getPiecePracticeMeasureResults(state)[0]?.mistakeCount).toBe(2);
  });

  it("lets the expiry-triggering required pitch immediately start a fresh attempt", () => {
    const source = checkedPiece([check("rolled-chord", "roll", [48, 52])]);
    let state = initialized(source, 0, 0);
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 48, atMs: 0 }).state;
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 52, atMs: 750 }).state;
    expect(state.currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [52], startedAtMs: 750 });
    expect(state.mistakeEvidence).toHaveLength(1);
  });

  it("allows one pitch to satisfy every pending check that expects it", () => {
    const source = checkedPiece([check("normal", "normal", [60]), check("rolled-chord", "roll", [60, 64])]);
    let state = initialized(source, 0, 0);
    state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber: 60, atMs: 0 }).state;
    expect(state.currentCheckProgress).toMatchObject([{ completed: true }, { accumulatedMidiNumbers: [60] }]);
  });

  it.each([
    [72, 48, 52, 55],
    [48, 52, 72, 55],
    [48, 52, 55, 72],
  ])("completes same-onset normal and rolled checks with the normal note first, middle, or last", (...midiNumbers) => {
    const source = checkedPiece([check("normal", "right", [72]), check("rolled-chord", "left", [48, 52, 55])]);
    let state = initialized(source, 0, 0);
    midiNumbers.forEach((midiNumber, index) => {
      state = submitPiecePracticePitch(source, state, { targetId: "m1:attack:0", midiNumber, atMs: index * 100 }).state;
      if (index < midiNumbers.length - 1) expect(state.completedTargetCount).toBe(0);
    });
    expect(state).toMatchObject({ status: "piece-complete", completedTargetCount: 1 });
  });

  it("clears partial rolled state on measure and piece restart", () => {
    const source = checkedPiece([check("rolled-chord", "roll", [48, 52])]);
    const partial = submitPiecePracticePitch(source, initialized(source, 0, 0), { targetId: "m1:attack:0", midiNumber: 48, atMs: 10 }).state;
    expect(restartCurrentPiecePracticeMeasure(source, partial).currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [], startedAtMs: null });
    expect(restartPiecePractice(source, partial, 100).currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [], startedAtMs: null });
  });
});
