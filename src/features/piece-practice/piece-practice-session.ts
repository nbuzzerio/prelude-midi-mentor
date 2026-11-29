import { gradePiecePracticeTarget, type PiecePracticeAttempt, type PiecePracticeGrade } from "./piece-practice-validation";
import type { PiecePracticeCheck, PiecePracticeMeasure, PiecePracticePiece, PiecePracticeTarget } from "./piece-practice-types";
import { classifyPiecePracticePitch, getPiecePracticeBoundaryReattackPitches } from "./piece-practice-input";
import type { MidiReleaseObservation } from "@/hooks/use-midi";
import type { PiecePracticeAssessmentFocus } from "./piece-practice-assessment";
import { DEFAULT_PIECE_PRACTICE_INPUT, type AcousticAttack, type PiecePracticeInputConfiguration } from "./piece-practice-acoustic-types";
import { gradeAcousticPitch, validPiecePracticeInputConfiguration } from "./piece-practice-acoustic-validation";
import { acousticTargetEligible } from "./piece-practice-acoustic-eligibility";
import {
  derivePiecePracticeMeasureDiagnostics,
  getPiecePracticeHesitationThresholdMs,
  getPiecePracticeTargetExpectedWindowMs,
  snapshotPiecePracticePitches,
  type PiecePracticeAttackEvidence,
  type PiecePracticeAcousticEvidence,
  type PiecePracticeReleaseEvidence,
  type PiecePracticeExpectedPitchSnapshot,
  type PiecePracticeMeasureDiagnostic,
  type PiecePracticeMeasureTiming,
  type PiecePracticeMistakeEvidence,
  type PiecePracticeMistakeEvidenceDraft,
  type PiecePracticeSkipEvidence,
  type PiecePracticeRestartEvidence,
  type PiecePracticeTargetTiming,
} from "./piece-practice-evidence";

export const PIECE_PRACTICE_ROLLED_WINDOW_QUARTER_BEATS = 1.5;

export function getPiecePracticeRolledWindowMs(tempoBpm: number): number {
  if (!Number.isFinite(tempoBpm) || tempoBpm <= 0) throw new Error("Piece Practice tempo must be positive.");
  return (60_000 / tempoBpm) * PIECE_PRACTICE_ROLLED_WINDOW_QUARTER_BEATS;
}

export type PiecePracticeCheckProgress = Readonly<{
  checkId: string;
  completed: boolean;
  accumulatedMidiNumbers: readonly number[];
  startedAtMs: number | null;
  /** Frozen roll onset on the active practice clock for an early-ended result. */
  startedAtActiveMs?: number;
}>;

export type PiecePracticeSessionStatus = "practicing" | "awaiting-explicit-measure-advance" | "piece-complete" | "ended-early";

export function hasPiecePracticeResults(status: PiecePracticeSessionStatus): boolean {
  return status === "piece-complete" || status === "ended-early";
}

export type PiecePracticeSessionState = Readonly<{
  inputConfiguration?: PiecePracticeInputConfiguration;
  acousticEvidence?: readonly PiecePracticeAcousticEvidence[];
  /** Transient input guards, deliberately excluded from checkpoints. */
  acousticInputEpoch?: number;
  acousticLastAttack?: Readonly<{ captureGeneration: number; sequence: number }>;
  assessmentFocus: PiecePracticeAssessmentFocus;
  startMeasureIndex: number;
  endMeasureIndex: number | null;
  currentMeasureIndex: number;
  currentTargetIndex: number | null;
  completedTargetCount: number;
  skippedTargetCount: number;
  currentMeasureCompletedTargetCount: number;
  completedMeasureCount: number;
  completedMeasureIndexes: readonly number[];
  /** Optional for legacy/non-MIDI sessions; transient, never authored score data. */
  attackEvidence?: readonly PiecePracticeAttackEvidence[];
  releaseEvidence?: readonly PiecePracticeReleaseEvidence[];
  mistakeEvidence: readonly PiecePracticeMistakeEvidence[];
  skipEvidence: readonly PiecePracticeSkipEvidence[];
  restartEvidence: readonly PiecePracticeRestartEvidence[];
  targetTimings: readonly PiecePracticeTargetTiming[];
  measureTimings: readonly PiecePracticeMeasureTiming[];
  activeElapsedMs: number;
  activeSinceMs: number;
  clockPaused: boolean;
  completedAtActiveMs: number | null;
  currentMeasureEnteredAtActiveMs: number;
  currentTargetActivatedAtActiveMs: number | null;
  /** Consumed by the first assessable target, including an unarmed skip. */
  firstTargetTimingPending: boolean;
  currentCheckProgress: readonly PiecePracticeCheckProgress[];
  /** Ungraded keyboard chord at an intentional stop, retained alongside check progress. */
  pendingChordMidiNumbers?: readonly number[];
  boundaryReattackPending: boolean;
  status: PiecePracticeSessionStatus;
  startedAtMs: number;
}>;

export type CreatePiecePracticeSessionResult =
  | Readonly<{ ok: true; state: PiecePracticeSessionState }>
  | Readonly<{ ok: false; reason: "invalid-start-measure" | "invalid-end-measure" | "end-before-start" }>;

export type PiecePracticeMeasureResult = PiecePracticeMeasureDiagnostic;

export type SubmitPiecePracticeAttemptResult =
  | Readonly<{ accepted: false; reason: "not-practicing" | "stale-target" | "optional-context"; state: PiecePracticeSessionState }>
  | Readonly<{ accepted: true; grade: PiecePracticeGrade; state: PiecePracticeSessionState }>;

export type AdvancePiecePracticeMeasureResult =
  | Readonly<{ advanced: false; reason: "not-awaiting-explicit-advance"; state: PiecePracticeSessionState }>
  | Readonly<{ advanced: true; state: PiecePracticeSessionState }>;

export type SkipPiecePracticeTargetResult =
  | Readonly<{ skipped: false; reason: "no-authored-target"; state: PiecePracticeSessionState }>
  | Readonly<{ skipped: true; state: PiecePracticeSessionState }>;

export type PiecePracticeProgress = Readonly<{
  currentMeasureNumber: number;
  totalPieceMeasures: number;
  practiceMeasureCount: number;
  practicedMeasureCount: number;
  completedTargetCount: number;
  skippedTargetCount: number;
  incorrectAttemptCount: number;
  elapsedMs: number;
  status: PiecePracticeSessionStatus;
}>;

function requireTimestamp(timestampMs: number): void {
  if (!Number.isFinite(timestampMs) || timestampMs < 0) throw new Error("Piece Practice timestamps must be finite non-negative numbers.");
}

function progressForTarget(target: PiecePracticeTarget | null | undefined): readonly PiecePracticeCheckProgress[] {
  return target?.checks.map((check) => ({
    checkId: check.id,
    completed: check.kind === "rolled-chord" && check.expectedMidiNumbers.length === 0,
    accumulatedMidiNumbers: [], startedAtMs: null,
  })) ?? [];
}

/** Keep projected IDs/counts compatible with V1 runs; tied-only rolls need no attack. */
export function resolvePiecePracticeEmptyRolledChecks(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  const target = getCurrentPiecePracticeTarget(piece, state);
  if (!target) return state;
  let changed = false;
  const currentCheckProgress = state.currentCheckProgress.map((progress) => {
    const check = target.checks.find(({ id }) => id === progress.checkId);
    if (progress.completed || check?.kind !== "rolled-chord" || check.expectedMidiNumbers.length !== 0) return progress;
    changed = true;
    return { ...progress, completed: true, accumulatedMidiNumbers: [], startedAtMs: null };
  });
  if (!changed) return state;
  const resolved = { ...state, currentCheckProgress };
  return currentCheckProgress.every(({ completed }) => completed) ? advanceCompletedTarget(piece, resolved, atMs) : resolved;
}

function effectiveEndMeasureIndex(piece: PiecePracticePiece, state: Pick<PiecePracticeSessionState, "endMeasureIndex">): number {
  return state.endMeasureIndex ?? piece.measures.length - 1;
}

function activeElapsedAt(state: PiecePracticeSessionState, atMs: number): number {
  requireTimestamp(atMs);
  return state.activeElapsedMs + (state.clockPaused ? 0 : Math.max(0, atMs - state.activeSinceMs));
}

/** Evidence only: do not snapshot the grading clock or alter check progress. */
export function recordPiecePracticeMidiAttack(
  piece: PiecePracticePiece, state: PiecePracticeSessionState,
  midiNumber: number, attackVelocity: number | undefined, atMs: number, sourceTimeStampMs?: number,
): PiecePracticeSessionState {
  const target = getCurrentPiecePracticeTarget(piece, state);
  if (!target || state.clockPaused || !Number.isInteger(attackVelocity) || attackVelocity === undefined || attackVelocity < 1 || attackVelocity > 127) return state;
  const previous = state.attackEvidence ?? [];
  return { ...state, attackEvidence: [...previous, {
    sequence: previous.length, measureIndex: target.measureIndex, sourceMeasureId: target.sourceMeasureId,
    targetId: target.id, midiNumber, attackVelocity, occurredAtActiveMs: activeElapsedAt(state, atMs),
    ...(sourceTimeStampMs !== undefined && Number.isFinite(sourceTimeStampMs) && sourceTimeStampMs >= 0 ? { sourceTimeStampMs } : {}),
  }] };
}

/** Keep real releases after the last attack as well; never change the grading clock. */
export function recordPiecePracticeMidiRelease(
  state: PiecePracticeSessionState, release: MidiReleaseObservation, atMs: number,
): PiecePracticeSessionState {
  if (state.clockPaused) return state;
  const previous = state.releaseEvidence ?? [];
  return { ...state, releaseEvidence: [...previous, {
    ...release, sequence: previous.length, occurredAtActiveMs: activeElapsedAt(state, atMs),
  }] };
}

function snapshotClock(state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  return { ...state, activeElapsedMs: activeElapsedAt(state, atMs), activeSinceMs: atMs };
}

function appendMistakeEvidence(state: PiecePracticeSessionState, evidence: PiecePracticeMistakeEvidenceDraft, atMs: number): PiecePracticeSessionState {
  const current = snapshotClock(state, atMs);
  return { ...current, mistakeEvidence: [...current.mistakeEvidence, { ...evidence, sequence: current.mistakeEvidence.length, occurredAtActiveMs: current.activeElapsedMs } as PiecePracticeMistakeEvidence] };
}

function addBoundaryReattacks(piece: PiecePracticePiece, measure: PiecePracticeMeasure, target: PiecePracticeTarget | undefined): PiecePracticeTarget | null {
  const boundaryPitches = getPiecePracticeBoundaryReattackPitches(piece, measure.measureIndex);
  if (boundaryPitches.length === 0) return target ?? null;
  const base = target?.startTick === 0 ? target : undefined;
  const normal = base?.checks.find(({ kind }) => kind === "normal");
  const attackedPitches = [...(normal?.attackedPitches ?? []), ...boundaryPitches]
    .filter((pitch, index, all) => all.findIndex((candidate) => candidate.sourceEventId === pitch.sourceEventId && candidate.sourcePitchId === pitch.sourcePitchId) === index);
  const normalCheck: PiecePracticeCheck = {
    id: `${measure.sourceMeasureId}:boundary-attack`, kind: "normal",
    sourceEventIds: [...new Set(attackedPitches.map(({ sourceEventId }) => sourceEventId))].sort(),
    expectedMidiNumbers: [...new Set(attackedPitches.map(({ midiNumber }) => midiNumber))].sort((left, right) => left - right),
    attackedPitches,
  };
  return {
    id: `${measure.sourceMeasureId}:boundary-target`, measureIndex: measure.measureIndex, sourceMeasureId: measure.sourceMeasureId,
    startTick: 0, absoluteStartTick: measure.absoluteStartTick,
    checks: [normalCheck, ...(base?.checks.filter(({ kind }) => kind !== "normal") ?? [])],
    sourceEventIds: [...new Set([...(base?.sourceEventIds ?? []), ...normalCheck.sourceEventIds])].sort(),
    expectedMidiNumbers: [...new Set([...(base?.expectedMidiNumbers ?? []), ...normalCheck.expectedMidiNumbers])].sort((left, right) => left - right),
    attackedPitches: [...(base?.attackedPitches ?? []), ...boundaryPitches],
  };
}

/** Resolve the frozen cursor even when input collection has ended. */
export function getPiecePracticeCursorTarget(piece: PiecePracticePiece, state: Pick<PiecePracticeSessionState, "currentMeasureIndex" | "currentTargetIndex" | "boundaryReattackPending">): PiecePracticeTarget | null {
  const measure = piece.measures[state.currentMeasureIndex];
  if (!measure) return null;
  const target = state.currentTargetIndex === null || state.currentTargetIndex < 0 ? undefined : measure.targets[state.currentTargetIndex];
  return state.boundaryReattackPending ? addBoundaryReattacks(piece, measure, target) : target ?? null;
}

function stateForMeasure(piece: PiecePracticePiece, base: Omit<PiecePracticeSessionState, "currentMeasureIndex" | "currentTargetIndex" | "status" | "currentCheckProgress" | "boundaryReattackPending" | "currentMeasureCompletedTargetCount" | "currentMeasureEnteredAtActiveMs" | "currentTargetActivatedAtActiveMs">, measure: PiecePracticeMeasure, boundaryReattack: boolean): PiecePracticeSessionState {
  const boundaryPitches = boundaryReattack ? getPiecePracticeBoundaryReattackPitches(piece, measure.measureIndex) : [];
  const boundaryBeforeFirstTarget = boundaryPitches.length > 0 && (measure.targets[0]?.startTick ?? Number.POSITIVE_INFINITY) > 0;
  const hasTargets = measure.targets.length > 0 || boundaryPitches.length > 0;
  const partial = {
    ...base,
    currentMeasureIndex: measure.measureIndex,
    currentTargetIndex: hasTargets ? boundaryBeforeFirstTarget ? -1 : 0 : null,
    boundaryReattackPending: boundaryPitches.length > 0,
    currentMeasureCompletedTargetCount: 0,
    currentMeasureEnteredAtActiveMs: base.activeElapsedMs,
    currentTargetActivatedAtActiveMs: hasTargets && !base.firstTargetTimingPending ? base.activeElapsedMs : null,
    status: hasTargets ? "practicing" as const : "awaiting-explicit-measure-advance" as const,
  };
  return { ...partial, currentCheckProgress: progressForTarget(getPiecePracticeCursorTarget(piece, partial)) };
}

export function createPiecePracticeSession(piece: PiecePracticePiece, options: Readonly<{ startMeasureIndex: number; endMeasureIndex?: number | null; startedAtMs: number; inputConfiguration?: PiecePracticeInputConfiguration }>): CreatePiecePracticeSessionResult {
  requireTimestamp(options.startedAtMs);
  if (options.inputConfiguration && !validPiecePracticeInputConfiguration(options.inputConfiguration)) throw new Error("Invalid Piece Practice input configuration.");
  const measure = piece.measures[options.startMeasureIndex];
  if (!Number.isInteger(options.startMeasureIndex) || options.startMeasureIndex < 0 || !measure) {
    return { ok: false, reason: "invalid-start-measure" };
  }
  const endMeasureIndex = options.endMeasureIndex ?? null;
  if (endMeasureIndex !== null && (!Number.isInteger(endMeasureIndex) || endMeasureIndex < 0 || !piece.measures[endMeasureIndex])) {
    return { ok: false, reason: "invalid-end-measure" };
  }
  if (endMeasureIndex !== null && endMeasureIndex < options.startMeasureIndex) {
    return { ok: false, reason: "end-before-start" };
  }
  return {
    ok: true,
    state: stateForMeasure(piece, {
      ...(options.inputConfiguration ? { inputConfiguration: options.inputConfiguration } : {}),
      assessmentFocus: piece.assessmentFocus ?? "both",
      startMeasureIndex: options.startMeasureIndex,
      endMeasureIndex,
      completedTargetCount: 0,
      skippedTargetCount: 0,
      completedMeasureCount: 0,
      completedMeasureIndexes: [],
      mistakeEvidence: [],
      skipEvidence: [],
      restartEvidence: [],
      targetTimings: [],
      measureTimings: piece.measures.slice(options.startMeasureIndex, (endMeasureIndex ?? piece.measures.length - 1) + 1).map(({ measureIndex, sourceMeasureId }) => ({ measureIndex, sourceMeasureId, activeDurationMs: 0 })),
      activeElapsedMs: 0,
      firstTargetTimingPending: true,
      activeSinceMs: options.startedAtMs,
      clockPaused: options.inputConfiguration?.mode === "microphone",
      completedAtActiveMs: null,
      startedAtMs: options.startedAtMs,
    }, measure, true),
  };
}

export function getCurrentPiecePracticeTarget(piece: PiecePracticePiece, state: PiecePracticeSessionState): PiecePracticeTarget | null {
  if (state.status !== "practicing" || state.currentTargetIndex === null) return null;
  return getPiecePracticeCursorTarget(piece, state);
}

/** An input attempt arms the first assessable target; preparation remains in overall elapsed time. */
export function armPiecePracticeFirstTarget(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  if (!state.firstTargetTimingPending || state.currentTargetActivatedAtActiveMs !== null || state.clockPaused
    || !getCurrentPiecePracticeTarget(piece, state)) return state;
  return { ...state, currentTargetActivatedAtActiveMs: activeElapsedAt(state, atMs) };
}

function closeMeasureTiming(state: PiecePracticeSessionState): readonly PiecePracticeMeasureTiming[] {
  return state.measureTimings.map((timing) => timing.measureIndex === state.currentMeasureIndex
    ? { ...timing, activeDurationMs: timing.activeDurationMs + Math.max(0, state.activeElapsedMs - state.currentMeasureEnteredAtActiveMs) }
    : timing);
}

export function endPiecePracticeEarly(state: PiecePracticeSessionState, atMs: number, pendingChord: readonly number[] = []): PiecePracticeSessionState {
  if (hasPiecePracticeResults(state.status)) return state;
  const current = snapshotClock(state, atMs);
  const lastActiveMs = state.clockPaused ? state.activeSinceMs : atMs;
  const currentCheckProgress = state.currentCheckProgress.map(check => check.startedAtMs === null ? check : {
    ...check, startedAtMs: null, startedAtActiveMs: Math.max(0, current.activeElapsedMs - (lastActiveMs - check.startedAtMs)),
  });
  return { ...current, currentCheckProgress, status: "ended-early", clockPaused: true, completedAtActiveMs: current.activeElapsedMs,
    measureTimings: closeMeasureTiming(current),
    ...(pendingChord.length ? { pendingChordMidiNumbers: [...new Set(pendingChord)] } : {}),
  };
}

function completeCurrentMeasure(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  const current = snapshotClock(state, atMs);
  const completedMeasureIndexes = state.completedMeasureIndexes.includes(state.currentMeasureIndex)
    ? state.completedMeasureIndexes
    : [...state.completedMeasureIndexes, state.currentMeasureIndex].sort((left, right) => left - right);
  const completedBase = {
    ...current,
    completedMeasureIndexes,
    completedMeasureCount: completedMeasureIndexes.length,
    currentCheckProgress: [],
    currentTargetActivatedAtActiveMs: null,
    measureTimings: closeMeasureTiming(current),
  };
  if (state.currentMeasureIndex >= effectiveEndMeasureIndex(piece, state)) {
    return { ...completedBase, currentTargetIndex: null, status: "piece-complete", completedAtActiveMs: completedBase.activeElapsedMs };
  }
  const nextMeasure = piece.measures[state.currentMeasureIndex + 1];
  if (!nextMeasure) return { ...completedBase, currentTargetIndex: null, status: "piece-complete" };
  return stateForMeasure(piece, completedBase, nextMeasure, false);
}

export function submitPiecePracticeAttempt(piece: PiecePracticePiece, state: PiecePracticeSessionState, input: Readonly<{
  targetId: string;
  attempt: PiecePracticeAttempt;
  atMs?: number;
  predecessorPitches?: readonly PiecePracticeExpectedPitchSnapshot[];
}>): SubmitPiecePracticeAttemptResult {
  const target = getCurrentPiecePracticeTarget(piece, state);
  if (!target) return { accepted: false, reason: "not-practicing", state };
  if (input.targetId !== target.id) return { accepted: false, reason: "stale-target", state };
  const normalCheck = target.checks.find((check) => check.kind === "normal" && !state.currentCheckProgress.find(({ checkId }) => checkId === check.id)?.completed);
  if (!normalCheck) return { accepted: false, reason: "stale-target", state };
  const attackMidiNumbers = [...input.attempt.attackMidiNumbers].filter((pitch) => classifyPiecePracticePitch(piece, target, pitch) !== "optional");
  if (!attackMidiNumbers.length) return { accepted: false, reason: "optional-context", state };
  const heldMidiNumbers = [...(input.attempt.heldMidiNumbers ?? [])].filter((pitch) => classifyPiecePracticePitch(piece, target, pitch) !== "optional");
  const atMs = input.atMs ?? state.activeSinceMs;
  const attempted = armPiecePracticeFirstTarget(piece, state, atMs);
  const grade = gradePiecePracticeTarget({ ...target, ...normalCheck, checks: target.checks }, { ...input.attempt, attackMidiNumbers, heldMidiNumbers });
  if (!grade.correct) {
    return {
      accepted: true,
      grade,
      state: appendMistakeEvidence(attempted, {
        kind: "normal-attempt",
        measureIndex: target.measureIndex,
        sourceMeasureId: target.sourceMeasureId,
        targetId: target.id,
        checkId: normalCheck.id,
        expectedPitches: snapshotPiecePracticePitches(normalCheck.attackedPitches),
        receivedMidiNumbers: grade.receivedMidiNumbers,
        missingMidiNumbers: grade.missingMidiNumbers,
        extraMidiNumbers: grade.extraMidiNumbers,
        unexpectedHeldMidiNumbers: grade.unexpectedHeldMidiNumbers,
        ...(input.predecessorPitches?.length ? { predecessorPitches: input.predecessorPitches } : {}),
      }, atMs),
    };
  }

  const currentCheckProgress = attempted.currentCheckProgress.map((progress) => progress.checkId === normalCheck.id ? { ...progress, completed: true } : progress);
  if (!currentCheckProgress.every(({ completed }) => completed)) return { accepted: true, grade, state: snapshotClock({ ...attempted, currentCheckProgress }, atMs) };
  return { accepted: true, grade, state: advanceCompletedTarget(piece, { ...attempted, currentCheckProgress }, atMs) };
}

/** Invalidate target-bound acoustic events even when a restart revisits the same target ID. */
export function resetPiecePracticeAcousticInput(state: PiecePracticeSessionState): PiecePracticeSessionState {
  if (state.inputConfiguration?.mode !== "microphone") return state;
  return { ...state, acousticInputEpoch: (state.acousticInputEpoch ?? 0) + 1, acousticLastAttack: undefined };
}

/** Dedicated acoustic grading. Never routes through physical MIDI recording or chord collection. */
export function submitPiecePracticeAcousticAttack(piece: PiecePracticePiece, state: PiecePracticeSessionState, input: Readonly<{
  targetId: string; inputEpoch: number; attack: AcousticAttack;
}>): Readonly<{ submitted: boolean; state: PiecePracticeSessionState; evidence: PiecePracticeAcousticEvidence | null }> {
  const reject = () => ({ submitted: false, state, evidence: null });
  const config = state.inputConfiguration ?? DEFAULT_PIECE_PRACTICE_INPUT;
  const target = getCurrentPiecePracticeTarget(piece, state);
  const { attack } = input;
  if (config.mode !== "microphone" || state.clockPaused || !target || target.id !== input.targetId
    || input.inputEpoch !== (state.acousticInputEpoch ?? 0) || !acousticTargetEligible(target)) return reject();
  if (attack.source !== "microphone" || !Number.isInteger(attack.captureGeneration) || attack.captureGeneration < 0
    || !Number.isInteger(attack.sequence) || attack.sequence < 0
    || !Number.isFinite(attack.confirmedAtMs) || !Number.isFinite(attack.onsetObservedAtMs)
    || attack.onsetObservedAtMs < 0 || attack.confirmedAtMs < attack.onsetObservedAtMs
    || attack.confirmedAtMs < state.activeSinceMs) return reject();
  const last = state.acousticLastAttack;
  if (last && (attack.captureGeneration < last.captureGeneration
    || attack.captureGeneration === last.captureGeneration && attack.sequence <= last.sequence)) return reject();
  const grade = gradeAcousticPitch(attack.frequencyHz, target.expectedMidiNumbers[0], config.pitchToleranceCents);
  if (!grade || grade.nearestSemitone !== attack.nearestSemitone) return reject();
  const atMs = attack.confirmedAtMs;
  const attempted = armPiecePracticeFirstTarget(piece, state, atMs);
  const normal = target.checks.find((check) => check.kind === "normal")!;
  const evidence: PiecePracticeAcousticEvidence = {
    ...grade, source: "microphone", sequence: state.acousticEvidence?.length ?? 0,
    measureIndex: target.measureIndex, sourceMeasureId: target.sourceMeasureId, targetId: target.id, checkId: normal.id,
    expectedPitches: snapshotPiecePracticePitches(normal.attackedPitches), occurredAtActiveMs: activeElapsedAt(attempted, atMs),
    articulation: attack.articulation, confirmationDelayMs: attack.confirmedAtMs - attack.onsetObservedAtMs,
  };
  const recorded = { ...attempted, acousticEvidence: [...(state.acousticEvidence ?? []), evidence],
    acousticLastAttack: { captureGeneration: attack.captureGeneration, sequence: attack.sequence } };
  if (!grade.accepted) return { submitted: true, evidence, state: appendMistakeEvidence(recorded, {
    kind: "acoustic-attempt", measureIndex: target.measureIndex, sourceMeasureId: target.sourceMeasureId,
    targetId: target.id, checkId: normal.id, expectedPitches: evidence.expectedPitches, acousticSequence: evidence.sequence,
    frequencyHz: grade.frequencyHz, nearestSemitone: grade.nearestSemitone, centsFromExpected: grade.centsFromExpected,
    pitchToleranceCents: grade.pitchToleranceCents, rejection: grade.rejection!,
  }, atMs) };
  return { submitted: true, evidence, state: advanceCompletedTarget(piece, {
    ...recorded, currentCheckProgress: recorded.currentCheckProgress.map((progress) => ({ ...progress, completed: true })),
  }, atMs) };
}

export type SubmitPiecePracticePitchResult = Readonly<{
  accepted: boolean;
  matched: boolean;
  incorrect: boolean;
  state: PiecePracticeSessionState;
}>;

function recordTargetTiming(piece: PiecePracticePiece, state: PiecePracticeSessionState, target: PiecePracticeTarget, atMs: number, outcome: "completed" | "skipped"): PiecePracticeSessionState {
  const current = snapshotClock(state, atMs);
  const activatedAtActiveMs = current.currentTargetActivatedAtActiveMs ?? (current.firstTargetTimingPending ? null : current.activeElapsedMs);
  const responseDurationMs = activatedAtActiveMs === null ? null : Math.max(0, current.activeElapsedMs - activatedAtActiveMs);
  const timingBasis = current.firstTargetTimingPending
    ? activatedAtActiveMs === null ? "unarmed-skip" : "first-attempt"
    : "target-activation";
  const expectedWindowMs = getPiecePracticeTargetExpectedWindowMs(piece, target);
  const hesitationThresholdMs = getPiecePracticeHesitationThresholdMs(expectedWindowMs);
  return {
    ...current,
    targetTimings: [...current.targetTimings, {
      sequence: current.targetTimings.length,
      measureIndex: target.measureIndex,
      sourceMeasureId: target.sourceMeasureId,
      targetId: target.id,
      sourceEventIds: target.sourceEventIds,
      expectedPitches: snapshotPiecePracticePitches(target.attackedPitches),
      timingBasis,
      activatedAtActiveMs,
      completedAtActiveMs: current.activeElapsedMs,
      responseDurationMs,
      expectedWindowMs,
      hesitationThresholdMs,
      isHesitation: outcome === "completed" && responseDurationMs !== null && responseDurationMs > hesitationThresholdMs,
      outcome,
    }],
  };
}

function advanceCompletedTarget(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  const measure = piece.measures[state.currentMeasureIndex];
  if (!measure) return state;
  const target = getCurrentPiecePracticeTarget(piece, state);
  if (!target) return state;
  const timed = recordTargetTiming(piece, state, target, atMs, "completed");
  const completedBoundaryOnly = state.boundaryReattackPending && state.currentTargetIndex === -1;
  if (!completedBoundaryOnly) return advancePastAuthoredTarget(piece, timed, {
    completedTargetCount: state.completedTargetCount + 1,
    currentMeasureCompletedTargetCount: state.currentMeasureCompletedTargetCount + 1,
  }, atMs);
  const nextTargetIndex = 0;
  const withoutBoundary = { ...timed, boundaryReattackPending: false, firstTargetTimingPending: false };
  return nextTargetIndex < measure.targets.length
    ? { ...withoutBoundary, currentTargetIndex: nextTargetIndex, currentTargetActivatedAtActiveMs: withoutBoundary.activeElapsedMs, currentCheckProgress: progressForTarget(measure.targets[nextTargetIndex]) }
    : completeCurrentMeasure(piece, withoutBoundary, atMs);
}

function advancePastAuthoredTarget(
  piece: PiecePracticePiece,
  state: PiecePracticeSessionState,
  counters: Partial<Pick<PiecePracticeSessionState, "completedTargetCount" | "skippedTargetCount" | "currentMeasureCompletedTargetCount">>,
  atMs: number,
): PiecePracticeSessionState {
  const measure = piece.measures[state.currentMeasureIndex];
  if (!measure || state.currentTargetIndex === null || state.currentTargetIndex < 0) return state;
  const nextTargetIndex = state.currentTargetIndex + 1;
  const advanced = { ...state, ...counters, boundaryReattackPending: false, firstTargetTimingPending: false };
  return nextTargetIndex < measure.targets.length
    ? { ...advanced, currentTargetIndex: nextTargetIndex, currentTargetActivatedAtActiveMs: advanced.activeElapsedMs, currentCheckProgress: progressForTarget(measure.targets[nextTargetIndex]) }
    : completeCurrentMeasure(piece, advanced, atMs);
}

export function skipCurrentPiecePracticeTarget(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs = state.activeSinceMs): SkipPiecePracticeTargetResult {
  const measure = piece.measures[state.currentMeasureIndex];
  if (state.status !== "practicing" || state.currentTargetIndex === null || state.currentTargetIndex < 0 || !measure?.targets[state.currentTargetIndex]) {
    return { skipped: false, reason: "no-authored-target", state };
  }
  const target = measure.targets[state.currentTargetIndex];
  const timed = recordTargetTiming(piece, state, target, atMs, "skipped");
  const skipped = { ...timed, skipEvidence: [...timed.skipEvidence, { sequence: timed.skipEvidence.length, measureIndex: target.measureIndex, sourceMeasureId: target.sourceMeasureId, targetId: target.id, occurredAtActiveMs: timed.activeElapsedMs }] };
  return {
    skipped: true,
    state: resetPiecePracticeAcousticInput(advancePastAuthoredTarget(piece, skipped, { skippedTargetCount: state.skippedTargetCount + 1 }, atMs)),
  };
}

export function submitPiecePracticePitch(piece: PiecePracticePiece, state: PiecePracticeSessionState, input: Readonly<{
  targetId: string;
  midiNumber: number;
  atMs: number;
  completeSingleNormalCheck?: boolean;
}>): SubmitPiecePracticePitchResult {
  requireTimestamp(input.atMs);
  const currentTarget = getCurrentPiecePracticeTarget(piece, state);
  if (currentTarget?.id === input.targetId && classifyPiecePracticePitch(piece, currentTarget, input.midiNumber) === "optional") {
    return { accepted: false, matched: false, incorrect: false, state };
  }
  const expiredState = expirePiecePracticeRolledChecks(piece, state, input.atMs);
  const target = getCurrentPiecePracticeTarget(piece, expiredState);
  if (!target || target.id !== input.targetId) return { accepted: false, matched: false, incorrect: false, state: expiredState };
  const currentState = armPiecePracticeFirstTarget(piece, expiredState, input.atMs);
  const pendingChecks = target.checks.filter((check) => !currentState.currentCheckProgress.find(({ checkId }) => checkId === check.id)?.completed);
  const matchingRolled = pendingChecks.filter((check): check is Extract<PiecePracticeCheck, { kind: "rolled-chord" }> => check.kind === "rolled-chord" && check.expectedMidiNumbers.includes(input.midiNumber));
  const matchingNormal = pendingChecks.find((check) => check.kind === "normal" && check.expectedMidiNumbers.includes(input.midiNumber));
  const matchingSingleNormal = input.completeSingleNormalCheck !== false && matchingNormal?.expectedMidiNumbers.length === 1 ? matchingNormal : undefined;
  const matched = matchingRolled.length > 0 || Boolean(matchingSingleNormal);
  if (!matched) {
    const incorrect = !matchingNormal && pendingChecks.some(({ kind }) => kind === "rolled-chord");
    if (!incorrect) return { accepted: true, matched: false, incorrect: false, state: currentState };
    const rolled = pendingChecks.find((check): check is Extract<PiecePracticeCheck, { kind: "rolled-chord" }> => check.kind === "rolled-chord")!;
    const progress = currentState.currentCheckProgress.find(({ checkId }) => checkId === rolled.id);
    return { accepted: true, matched: false, incorrect: true, state: appendMistakeEvidence(currentState, {
      kind: "rolled-unexpected-pitch",
      measureIndex: target.measureIndex,
      sourceMeasureId: target.sourceMeasureId,
      targetId: target.id,
      checkId: rolled.id,
      expectedPitches: snapshotPiecePracticePitches(rolled.attackedPitches),
      receivedMidiNumber: input.midiNumber,
      accumulatedMidiNumbers: progress?.accumulatedMidiNumbers ?? [],
    }, input.atMs) };
  }

  const currentCheckProgress = currentState.currentCheckProgress.map((progress) => {
    const check = target.checks.find(({ id }) => id === progress.checkId);
    if (!check || progress.completed) return progress;
    if (check.kind === "normal") return check.id === matchingSingleNormal?.id ? { ...progress, completed: true } : progress;
    if (!matchingRolled.some(({ id }) => id === check.id)) return progress;
    const accumulatedMidiNumbers = [...new Set([...progress.accumulatedMidiNumbers, input.midiNumber])].sort((left, right) => left - right);
    return {
      ...progress,
      accumulatedMidiNumbers,
      startedAtMs: progress.startedAtMs ?? input.atMs,
      completed: check.expectedMidiNumbers.every((midiNumber) => accumulatedMidiNumbers.includes(midiNumber)),
    };
  });
  const next = { ...currentState, currentCheckProgress };
  return {
    accepted: true,
    matched: true,
    incorrect: false,
    state: currentCheckProgress.every(({ completed }) => completed)
      ? advanceCompletedTarget(piece, next, input.atMs)
      : snapshotClock(next, input.atMs),
  };
}

export function expirePiecePracticeRolledChecks(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  requireTimestamp(atMs);
  const target = getCurrentPiecePracticeTarget(piece, state);
  if (!target) return state;
  const windowMs = getPiecePracticeRolledWindowMs(piece.tempoBpm);
  const expired: Array<{ check: Extract<PiecePracticeCheck, { kind: "rolled-chord" }>; accumulatedMidiNumbers: readonly number[] }> = [];
  const currentCheckProgress = state.currentCheckProgress.map((progress) => {
    const check = target.checks.find(({ id }) => id === progress.checkId);
    if (check?.kind !== "rolled-chord" || progress.completed || progress.startedAtMs === null || atMs < progress.startedAtMs + windowMs) return progress;
    expired.push({ check, accumulatedMidiNumbers: progress.accumulatedMidiNumbers });
    return { ...progress, accumulatedMidiNumbers: [], startedAtMs: null };
  });
  if (expired.length === 0) return state;
  return expired.reduce<PiecePracticeSessionState>((current, { check, accumulatedMidiNumbers }) => appendMistakeEvidence(current, {
    kind: "rolled-timeout",
    measureIndex: target.measureIndex,
    sourceMeasureId: target.sourceMeasureId,
    targetId: target.id,
    checkId: check.id,
    expectedPitches: snapshotPiecePracticePitches(check.attackedPitches),
    accumulatedMidiNumbers,
    missingMidiNumbers: check.expectedMidiNumbers.filter((midiNumber) => !accumulatedMidiNumbers.includes(midiNumber)),
    windowMs,
  }, atMs), { ...state, currentCheckProgress });
}

/** Switching grading sources discards partial rolls, retaining due timeouts and completed checks. */
export function resetPiecePracticeIncompleteRolledChecks(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  const current = expirePiecePracticeRolledChecks(piece, state, atMs);
  const target = getCurrentPiecePracticeTarget(piece, current);
  if (!target) return current;
  let changed = false;
  const currentCheckProgress = current.currentCheckProgress.map((progress) => {
    const check = target.checks.find(({ id }) => id === progress.checkId);
    if (progress.completed || check?.kind !== "rolled-chord" || (progress.startedAtMs === null && progress.accumulatedMidiNumbers.length === 0)) return progress;
    changed = true;
    return { ...progress, accumulatedMidiNumbers: [], startedAtMs: null };
  });
  return changed ? { ...current, currentCheckProgress } : current;
}

export function advancePiecePracticeNoAttackMeasure(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs = state.activeSinceMs): AdvancePiecePracticeMeasureResult {
  const measure = piece.measures[state.currentMeasureIndex];
  if (state.status !== "awaiting-explicit-measure-advance" || !measure || measure.targets.length !== 0) {
    return { advanced: false, reason: "not-awaiting-explicit-advance", state };
  }
  return { advanced: true, state: completeCurrentMeasure(piece, state, atMs) };
}

export function restartCurrentPiecePracticeMeasure(piece: PiecePracticePiece, state: PiecePracticeSessionState, atMs = state.activeSinceMs): PiecePracticeSessionState {
  const measure = piece.measures[state.currentMeasureIndex];
  if (!measure) return state;
  const wasCompleted = state.completedMeasureIndexes.includes(state.currentMeasureIndex);
  const completedMeasureIndexes = wasCompleted
    ? state.completedMeasureIndexes.filter((measureIndex) => measureIndex !== state.currentMeasureIndex)
    : state.completedMeasureIndexes;
  const completedTargetCount = Math.max(0, state.completedTargetCount - state.currentMeasureCompletedTargetCount);
  const current = snapshotClock(state, atMs);
  const restarted = stateForMeasure(piece, {
    ...current,
    restartEvidence: [...current.restartEvidence, { sequence: current.restartEvidence.length, measureIndex: measure.measureIndex, sourceMeasureId: measure.sourceMeasureId, occurredAtActiveMs: current.activeElapsedMs }],
    firstTargetTimingPending: true,
    completedTargetCount,
    completedMeasureCount: completedMeasureIndexes.length,
    completedMeasureIndexes,
  }, measure, true);
  return {
    ...resetPiecePracticeAcousticInput(restarted),
    currentMeasureEnteredAtActiveMs: wasCompleted ? current.activeElapsedMs : state.currentMeasureEnteredAtActiveMs,
  };
}

export function restartPiecePractice(piece: PiecePracticePiece, state: PiecePracticeSessionState, startedAtMs: number): PiecePracticeSessionState {
  requireTimestamp(startedAtMs);
  const measure = piece.measures[state.startMeasureIndex];
  if (!measure) return state;
  return stateForMeasure(piece, {
    ...(state.inputConfiguration ? { inputConfiguration: state.inputConfiguration } : {}),
    assessmentFocus: state.assessmentFocus,
    startMeasureIndex: state.startMeasureIndex,
    endMeasureIndex: state.endMeasureIndex,
    completedTargetCount: 0,
    skippedTargetCount: 0,
    completedMeasureCount: 0,
    completedMeasureIndexes: [],
      mistakeEvidence: [],
      skipEvidence: [],
      restartEvidence: [],
      targetTimings: [],
      measureTimings: state.measureTimings.map((result) => ({ ...result, activeDurationMs: 0 })),
      activeElapsedMs: 0,
      firstTargetTimingPending: true,
      activeSinceMs: startedAtMs,
      clockPaused: state.inputConfiguration?.mode === "microphone",
      completedAtActiveMs: null,
    startedAtMs,
  }, measure, true);
}

export function getPiecePracticeElapsedMs(state: PiecePracticeSessionState, nowMs: number): number {
  requireTimestamp(nowMs);
  return state.completedAtActiveMs ?? activeElapsedAt(state, nowMs);
}

export function pausePiecePracticeClock(state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  if (state.clockPaused || hasPiecePracticeResults(state.status)) return state;
  return { ...resetPiecePracticeAcousticInput(snapshotClock(state, atMs)), clockPaused: true };
}

export function resumePiecePracticeClock(state: PiecePracticeSessionState, atMs: number): PiecePracticeSessionState {
  requireTimestamp(atMs);
  if (!state.clockPaused || hasPiecePracticeResults(state.status)) return state;
  const pausedDurationMs = Math.max(0, atMs - state.activeSinceMs);
  return {
    ...state,
    clockPaused: false,
    activeSinceMs: atMs,
    currentCheckProgress: state.currentCheckProgress.map((progress) => progress.startedAtMs === null
      ? progress
      : { ...progress, startedAtMs: progress.startedAtMs + pausedDurationMs }),
  };
}

export function getPiecePracticeProgress(piece: PiecePracticePiece, state: PiecePracticeSessionState, nowMs: number): PiecePracticeProgress {
  return {
    currentMeasureNumber: state.currentMeasureIndex + 1,
    totalPieceMeasures: piece.measures.length,
    practiceMeasureCount: effectiveEndMeasureIndex(piece, state) - state.startMeasureIndex + 1,
    practicedMeasureCount: state.completedMeasureCount,
    completedTargetCount: state.completedTargetCount,
    skippedTargetCount: state.skippedTargetCount,
    incorrectAttemptCount: state.mistakeEvidence.length,
    elapsedMs: getPiecePracticeElapsedMs(state, nowMs),
    status: state.status,
  };
}

export function getPiecePracticeMeasureResults(state: PiecePracticeSessionState): readonly PiecePracticeMeasureResult[] {
  if (state.status !== "ended-early") return derivePiecePracticeMeasureDiagnostics(state);
  const measureTimings = state.measureTimings.filter(({ measureIndex }) => measureIndex <= state.currentMeasureIndex);
  return derivePiecePracticeMeasureDiagnostics({ ...state, measureTimings })
    .map((result) => result.measureIndex === state.currentMeasureIndex ? { ...result, completedWithoutMistakes: false } : result);
}
