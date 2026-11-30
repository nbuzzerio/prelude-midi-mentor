import { parseStaffBuilderScore } from "@/features/staff-builder/persistence/staff-builder-schema";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { focusPiecePracticeProjection, projectStaffBuilderPieceForPractice } from "../piece-practice-projection";
import { getPiecePracticeCursorTarget, getPiecePracticeElapsedMs, resolvePiecePracticeEmptyRolledChecks, type PiecePracticeSessionState } from "../piece-practice-session";
import { DEFAULT_PIECE_PRACTICE_INPUT, samePiecePracticeInputConfiguration, type PiecePracticeInputConfiguration } from "../piece-practice-acoustic-types";
import { gradeAcousticPitch, validPiecePracticeInputConfiguration } from "../piece-practice-acoustic-validation";
import { getAcousticEligibility } from "../piece-practice-acoustic-eligibility";
import { getPiecePracticeBoundaryReattackPitches } from "../piece-practice-input";
import type { PiecePracticePiece } from "../piece-practice-types";

export const PIECE_PRACTICE_DB_NAME = "prelude-piece-practice";
export const PIECE_PRACTICE_DB_VERSION = 1;
export const PIECE_PRACTICE_STORE_NAME = "piece-practice-runs";
const TERMINAL_LIMIT = 8;

export type PiecePracticeRunStatus = "active" | "completed" | "ended-incomplete" | "ended-early";
export type PiecePracticeCheckpoint = Omit<PiecePracticeSessionState, "activeSinceMs" | "startedAtMs" | "restartEvidence" | "acousticInputEpoch" | "acousticLastAttack"> & Readonly<{ restartEvidence?: PiecePracticeSessionState["restartEvidence"] }>;
export type PiecePracticeRunRecordV2 = Readonly<{
  schemaVersion: 2;
  runId: string;
  revision: number;
  status: PiecePracticeRunStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  sourceScoreId: string;
  sourceScoreUpdatedAt: string;
  sourceScore: StaffBuilderScore;
  configuration: Readonly<{ startMeasureIndex: number; endMeasureIndex: number | null; assessmentFocus: "both" | "upper" | "lower"; inputConfiguration: PiecePracticeInputConfiguration }>;
  checkpoint: PiecePracticeCheckpoint;
}>;

/** Historical wire shape. V1 reads normalize to V2 without fabricating input provenance. */
export type PiecePracticeRunRecordV1 = Omit<PiecePracticeRunRecordV2, "schemaVersion" | "configuration"> & Readonly<{
  schemaVersion: 1;
  configuration: Omit<PiecePracticeRunRecordV2["configuration"], "inputConfiguration">;
}>;

export type ParsedPiecePracticeRun =
  | Readonly<{ ok: true; record: PiecePracticeRunRecordV2; piece: PiecePracticePiece }>
  | Readonly<{ ok: false; reason: "corrupt" | "unsupported" }>;

export type UnrecoverablePiecePracticeRun = Readonly<{ value: unknown; reason: "corrupt" | "unsupported"; runId: string | null; status: string | null; updatedAt: string | null }>;

export function selectPiecePracticeRecovery(records: readonly unknown[]): Readonly<{
  active: readonly Extract<ParsedPiecePracticeRun, { ok: true }>[];
  earlyStops: readonly Extract<ParsedPiecePracticeRun, { ok: true }>[];
  latestCompleted: Extract<ParsedPiecePracticeRun, { ok: true }> | null;
  unrecoverable: readonly UnrecoverablePiecePracticeRun[];
}> {
  const valid: Extract<ParsedPiecePracticeRun, { ok: true }>[] = [];
  const unrecoverable: UnrecoverablePiecePracticeRun[] = [];
  for (const value of records) {
    const parsed = parsePiecePracticeRun(value);
    if (parsed.ok) valid.push(parsed);
    else unrecoverable.push({ value, reason: parsed.reason,
      runId: object(value) && typeof value.runId === "string" ? value.runId : null,
      status: object(value) && typeof value.status === "string" ? value.status : null,
      updatedAt: object(value) && timestamp(value.updatedAt) ? value.updatedAt : null });
  }
  const compare = (left: Extract<ParsedPiecePracticeRun, { ok: true }>, right: Extract<ParsedPiecePracticeRun, { ok: true }>, field: "updatedAt" | "completedAt") =>
    String(right.record[field] ?? "").localeCompare(String(left.record[field] ?? "")) || right.record.runId.localeCompare(left.record.runId);
  return {
    active: valid.filter(({ record }) => record.status === "active").sort((left, right) => compare(left, right, "updatedAt")),
    earlyStops: valid.filter(({ record }) => record.status === "ended-early").sort((left, right) => compare(left, right, "updatedAt")),
    latestCompleted: valid.filter(({ record }) => record.status === "completed").sort((left, right) => compare(left, right, "completedAt"))[0] ?? null,
    unrecoverable,
  };
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const nonnegative = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => nonnegative(value) && Number.isInteger(value);
const timestamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const numbers = (value: unknown): value is number[] => Array.isArray(value) && value.every(nonnegative);
const focus = (value: unknown): value is "both" | "upper" | "lower" => value === "both" || value === "upper" || value === "lower";
const midiNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every((item) => integer(item) && item <= 127);
function pitchSnapshot(value: unknown, piece: PiecePracticePiece): boolean {
  if (!object(value)) return false;
  const event = piece.measures.flatMap((measure) => measure.sourceEvents)
    .find((candidate) => candidate.sourceEventId === value.sourceEventId);
  const pitch = event?.kind === "notes" ? event.pitches.find((candidate) => candidate.sourcePitchId === value.sourcePitchId) : undefined;
  return Boolean(pitch && event?.staff === value.staff && pitch.midiNumber === value.midiNumber
    && pitch.letter === value.letter && pitch.accidental === value.accidental && pitch.octave === value.octave);
}
const pitchSnapshots = (value: unknown, piece: PiecePracticePiece): boolean => Array.isArray(value) && value.every((item) => pitchSnapshot(item, piece));

function validEvidenceLocation(value: unknown, piece: PiecePracticePiece): value is Record<string, unknown> {
  if (!object(value) || !integer(value.sequence) || !integer(value.measureIndex) || !piece.measures[value.measureIndex]
    || value.sourceMeasureId !== piece.measures[value.measureIndex].sourceMeasureId || !nonnegative(value.occurredAtActiveMs)
    || typeof value.targetId !== "string" || !value.targetId) return false;
  return true;
}

function validMistake(value: unknown, piece: PiecePracticePiece): boolean {
  if (!validEvidenceLocation(value, piece) || typeof value.checkId !== "string" || !pitchSnapshots(value.expectedPitches, piece)) return false;
  if (value.kind === "acoustic-attempt") return integer(value.acousticSequence)
    && typeof value.frequencyHz === "number" && Number.isFinite(value.frequencyHz) && value.frequencyHz > 0
    && integer(value.nearestSemitone) && value.nearestSemitone <= 127
    && typeof value.centsFromExpected === "number" && Number.isFinite(value.centsFromExpected)
    && ["wrong-pitch", "outside-tolerance"].includes(String(value.rejection));
  if (value.kind === "normal-attempt") return midiNumbers(value.receivedMidiNumbers) && midiNumbers(value.missingMidiNumbers)
    && midiNumbers(value.extraMidiNumbers) && midiNumbers(value.unexpectedHeldMidiNumbers)
    && (value.predecessorPitches === undefined || pitchSnapshots(value.predecessorPitches, piece));
  if (value.kind === "rolled-unexpected-pitch") return integer(value.receivedMidiNumber) && value.receivedMidiNumber <= 127 && midiNumbers(value.accumulatedMidiNumbers);
  if (value.kind === "rolled-timeout") return midiNumbers(value.accumulatedMidiNumbers) && midiNumbers(value.missingMidiNumbers) && nonnegative(value.windowMs);
  return false;
}

function validTargetTiming(value: unknown, piece: PiecePracticePiece): boolean {
  return object(value) && integer(value.sequence) && integer(value.measureIndex) && Boolean(piece.measures[value.measureIndex])
    && value.sourceMeasureId === piece.measures[value.measureIndex].sourceMeasureId && typeof value.targetId === "string"
    && strings(value.sourceEventIds) && pitchSnapshots(value.expectedPitches, piece)
    && ["first-attempt", "target-activation", "unarmed-skip"].includes(String(value.timingBasis))
    && (value.activatedAtActiveMs === null || nonnegative(value.activatedAtActiveMs))
    && (value.responseDurationMs === null || nonnegative(value.responseDurationMs))
    && nonnegative(value.completedAtActiveMs) && nonnegative(value.expectedWindowMs)
    && nonnegative(value.hesitationThresholdMs) && typeof value.isHesitation === "boolean"
    && ["completed", "skipped"].includes(String(value.outcome));
}

function validAcousticEvidence(state: PiecePracticeCheckpoint, piece: PiecePracticePiece, config: PiecePracticeInputConfiguration): boolean {
  const attacks = state.acousticEvidence ?? [];
  const mistakes = state.mistakeEvidence.filter((item) => item.kind === "acoustic-attempt");
  if (config.mode === "keyboard") return attacks.length === 0 && mistakes.length === 0;
  if (state.attackEvidence?.length || state.releaseEvidence?.length || state.mistakeEvidence.some((item) => item.kind !== "acoustic-attempt")) return false;
  for (const [index, item] of attacks.entries()) {
    if (!validEvidenceLocation(item, piece) || item.sequence !== index || item.source !== "microphone"
      || typeof item.checkId !== "string" || !pitchSnapshots(item.expectedPitches, piece) || !item.expectedPitches.length
      || !nonnegative(item.confirmationDelayMs) || item.occurredAtActiveMs > state.activeElapsedMs
      || !["initial-acquisition", "after-quiet", "pitch-change", "reattack"].includes(item.articulation)
      || item.pitchToleranceCents !== config.pitchToleranceCents) return false;
    const measure = piece.measures[item.measureIndex];
    const target = measure.targets.find((candidate) => candidate.id === item.targetId);
    const boundary = item.targetId === `${measure.sourceMeasureId}:boundary-target`;
    const expected = boundary ? [...getPiecePracticeBoundaryReattackPitches(piece, item.measureIndex),
      ...(measure.targets[0]?.startTick === 0 ? measure.targets[0].attackedPitches : [])] : target?.attackedPitches;
    if (!expected?.length || new Set(expected.map((pitch) => pitch.midiNumber)).size !== 1
      || item.expectedSemitone !== expected[0].midiNumber
      || item.expectedPitches.some((pitch) => !expected.some((p) => p.sourceEventId === pitch.sourceEventId && p.sourcePitchId === pitch.sourcePitchId))
      || expected.some((pitch) => !item.expectedPitches.some((p) => p.sourceEventId === pitch.sourceEventId && p.sourcePitchId === pitch.sourcePitchId))
      || (boundary ? item.checkId !== `${measure.sourceMeasureId}:boundary-attack` : !target?.checks.some((check) => check.id === item.checkId))) return false;
    const grade = gradeAcousticPitch(item.frequencyHz, item.expectedSemitone, item.pitchToleranceCents);
    if (!grade || grade.accepted !== item.accepted || grade.nearestSemitone !== item.nearestSemitone
      || grade.rejection !== item.rejection || !Number.isFinite(item.centsFromExpected)
      || Math.abs(grade.centsFromExpected - item.centsFromExpected) > 1e-8) return false;
    const failures = mistakes.filter((mistake) => mistake.acousticSequence === index);
    if (item.accepted ? failures.length !== 0 : failures.length !== 1) return false;
    if (failures.some((mistake) => mistake.targetId !== item.targetId || mistake.checkId !== item.checkId
      || mistake.measureIndex !== item.measureIndex || mistake.occurredAtActiveMs !== item.occurredAtActiveMs
      || mistake.frequencyHz !== item.frequencyHz || mistake.nearestSemitone !== item.nearestSemitone
      || mistake.centsFromExpected !== item.centsFromExpected || mistake.pitchToleranceCents !== item.pitchToleranceCents
      || mistake.rejection !== item.rejection || JSON.stringify(mistake.expectedPitches) !== JSON.stringify(item.expectedPitches))) return false;
  }
  return mistakes.every((mistake) => Boolean(attacks[mistake.acousticSequence]));
}

function validCheckpoint(value: unknown, piece: PiecePracticePiece, config: PiecePracticeRunRecordV2["configuration"], status: PiecePracticeRunStatus): value is PiecePracticeCheckpoint {
  if (!object(value) || !validPiecePracticeInputConfiguration(value.inputConfiguration)
    || !samePiecePracticeInputConfiguration(value.inputConfiguration, config.inputConfiguration)
    || value.acousticInputEpoch !== undefined || value.acousticLastAttack !== undefined
    || (value.acousticEvidence !== undefined && !Array.isArray(value.acousticEvidence))
    || value.assessmentFocus !== config.assessmentFocus || value.startMeasureIndex !== config.startMeasureIndex
    || value.endMeasureIndex !== config.endMeasureIndex || !integer(value.currentMeasureIndex)
    || value.currentMeasureIndex < config.startMeasureIndex || value.currentMeasureIndex > (config.endMeasureIndex ?? piece.measures.length - 1)
    || !["practicing", "awaiting-explicit-measure-advance", "piece-complete", "ended-early"].includes(String(value.status))
    || (status === "completed") !== (value.status === "piece-complete")
    || (status === "ended-early") !== (value.status === "ended-early")
    || (value.pendingChordMidiNumbers !== undefined && (status !== "ended-early" || !midiNumbers(value.pendingChordMidiNumbers)))
    || (status === "ended-early" && (value.clockPaused !== true || value.completedAtActiveMs !== value.activeElapsedMs))
    || !integer(value.completedTargetCount) || !integer(value.skippedTargetCount)
    || !integer(value.completedMeasureCount) || !integer(value.currentMeasureCompletedTargetCount)
    || !numbers(value.completedMeasureIndexes) || value.completedMeasureCount !== value.completedMeasureIndexes.length
    || new Set(value.completedMeasureIndexes).size !== value.completedMeasureIndexes.length
    || value.completedMeasureIndexes.some((index) => index < config.startMeasureIndex || index > (config.endMeasureIndex ?? piece.measures.length - 1))
    || !nonnegative(value.activeElapsedMs) || !nonnegative(value.currentMeasureEnteredAtActiveMs)
    || (value.currentTargetActivatedAtActiveMs !== null && !nonnegative(value.currentTargetActivatedAtActiveMs))
    || (value.completedAtActiveMs !== null && !nonnegative(value.completedAtActiveMs))
    || typeof value.clockPaused !== "boolean" || typeof value.firstTargetTimingPending !== "boolean"
    || typeof value.boundaryReattackPending !== "boolean"
    || !Array.isArray(value.currentCheckProgress) || !Array.isArray(value.mistakeEvidence)
    || !Array.isArray(value.skipEvidence) || !Array.isArray(value.targetTimings)
    || (value.restartEvidence !== undefined && !Array.isArray(value.restartEvidence))
    || !Array.isArray(value.measureTimings)
    || (value.attackEvidence !== undefined && !Array.isArray(value.attackEvidence))
    || (value.releaseEvidence !== undefined && !Array.isArray(value.releaseEvidence))) return false;
  if (value.currentTargetIndex !== null && (!Number.isInteger(value.currentTargetIndex) || (value.currentTargetIndex as number) < -1)) return false;
  const state = value as PiecePracticeCheckpoint;
  const target = state.status === "practicing" || status === "ended-early" ? getPiecePracticeCursorTarget(piece, state) : null;
  if (state.status === "practicing" && !target) return false;
  if (status === "ended-early" && (state.completedMeasureIndexes.some((index) => index >= state.currentMeasureIndex)
    || (state.currentTargetIndex !== null && !target)
    || (state.currentTargetIndex === null && piece.measures[state.currentMeasureIndex].targets.length > 0))) return false;
  if (state.currentCheckProgress.length !== (target?.checks.length ?? 0) || state.currentCheckProgress.some((progress) =>
    !object(progress) || !target?.checks.some((check) => check.id === progress.checkId) || typeof progress.completed !== "boolean"
    || (progress.startedAtActiveMs !== undefined && (status !== "ended-early" || !nonnegative(progress.startedAtActiveMs) || progress.startedAtActiveMs > state.activeElapsedMs))
    || !numbers(progress.accumulatedMidiNumbers) || (progress.startedAtMs !== null && !nonnegative(progress.startedAtMs)))) return false;
  if (state.mistakeEvidence.some((item, index) => !validMistake(item, piece) || item.sequence !== index)) return false;
  if (!validAcousticEvidence(state, piece, config.inputConfiguration)) return false;
  if (state.skipEvidence.some((item, index) => !validEvidenceLocation(item, piece) || item.sequence !== index)) return false;
  if (state.restartEvidence?.some((item, index) => !object(item) || item.sequence !== index || !integer(item.measureIndex)
    || piece.measures[item.measureIndex]?.sourceMeasureId !== item.sourceMeasureId || !nonnegative(item.occurredAtActiveMs))) return false;
  if (state.targetTimings.some((item, index) => !validTargetTiming(item, piece) || item.sequence !== index)) return false;
  if (state.measureTimings.some((item) => !object(item) || !integer(item.measureIndex) || !nonnegative(item.activeDurationMs)
    || piece.measures[item.measureIndex]?.sourceMeasureId !== item.sourceMeasureId)) return false;
  if (state.attackEvidence?.some((item, index) => !object(item) || item.sequence !== index || !integer(item.measureIndex)
    || piece.measures[item.measureIndex]?.sourceMeasureId !== item.sourceMeasureId || typeof item.targetId !== "string"
    || !integer(item.midiNumber) || !integer(item.attackVelocity) || item.attackVelocity < 1 || item.attackVelocity > 127
    || !nonnegative(item.occurredAtActiveMs) || (item.sourceTimeStampMs !== undefined && !nonnegative(item.sourceTimeStampMs)))) return false;
  if (state.releaseEvidence?.some((item, index) => !object(item) || item.sequence !== index || !integer(item.midiNumber)
    || item.midiNumber > 127 || !["note-off", "note-on-zero"].includes(String(item.encoding))
    || (item.releaseVelocity !== undefined && (!integer(item.releaseVelocity) || item.releaseVelocity > 127))
    || (item.sourceTimeStampMs !== undefined && !nonnegative(item.sourceTimeStampMs))
    || !nonnegative(item.occurredAtActiveMs))) return false;
  return true;
}

/** Future run migrations dispatch here; unknown versions remain untouched. */
export function parsePiecePracticeRun(value: unknown): ParsedPiecePracticeRun {
  if (!object(value)) return { ok: false, reason: "corrupt" };
  if (value.schemaVersion === 1) {
    if (!object(value.configuration) || !object(value.checkpoint)
      || value.configuration.inputConfiguration !== undefined || value.checkpoint.inputConfiguration !== undefined
      || value.checkpoint.acousticEvidence !== undefined || value.status === "ended-early") return { ok: false, reason: "corrupt" };
    return parsePiecePracticeRun({ ...value, schemaVersion: 2,
      configuration: { ...value.configuration, inputConfiguration: DEFAULT_PIECE_PRACTICE_INPUT },
      checkpoint: { ...value.checkpoint, inputConfiguration: DEFAULT_PIECE_PRACTICE_INPUT } });
  }
  if (value.schemaVersion !== 2) return { ok: false, reason: typeof value.schemaVersion === "number" && value.schemaVersion > 2 ? "unsupported" : "corrupt" };
  const score = parseStaffBuilderScore(value.sourceScore);
  if (!score.ok || typeof value.runId !== "string" || !value.runId || !integer(value.revision) || value.revision < 1
    || !["active", "completed", "ended-incomplete", "ended-early"].includes(String(value.status))
    || !timestamp(value.createdAt) || !timestamp(value.updatedAt)
    || (value.completedAt !== null && !timestamp(value.completedAt))
    || (value.status === "completed") !== (value.completedAt !== null)
    || value.sourceScoreId !== score.value.id || value.sourceScoreUpdatedAt !== score.value.updatedAt
    || !object(value.configuration) || !integer(value.configuration.startMeasureIndex)
    || (value.configuration.endMeasureIndex !== null && !integer(value.configuration.endMeasureIndex))
    || !focus(value.configuration.assessmentFocus) || !validPiecePracticeInputConfiguration(value.configuration.inputConfiguration)) return { ok: false, reason: "corrupt" };
  const projected = projectStaffBuilderPieceForPractice(score.value);
  if (!projected.ok) return { ok: false, reason: "corrupt" };
  const piece = focusPiecePracticeProjection(projected.piece, value.configuration.assessmentFocus);
  if (!piece.measures[value.configuration.startMeasureIndex]
    || (value.configuration.endMeasureIndex !== null && (!piece.measures[value.configuration.endMeasureIndex]
      || value.configuration.endMeasureIndex < value.configuration.startMeasureIndex))
    || (value.configuration.inputConfiguration.mode === "microphone"
      && !getAcousticEligibility(piece, value.configuration.startMeasureIndex, value.configuration.endMeasureIndex as number | null).eligible)
    || !validCheckpoint(value.checkpoint, piece, value.configuration as PiecePracticeRunRecordV2["configuration"], value.status as PiecePracticeRunStatus)) return { ok: false, reason: "corrupt" };
  return { ok: true, record: value as PiecePracticeRunRecordV2, piece };
}

/** Browser clock origins are never written. An incomplete roll retries from its first pitch. */
export function checkpointPiecePractice(state: PiecePracticeSessionState, atMs: number): PiecePracticeCheckpoint {
  const { activeSinceMs: _activeSinceMs, startedAtMs: _startedAtMs, acousticInputEpoch: _epoch, acousticLastAttack: _lastAttack, ...rest } = state;
  void _activeSinceMs; void _startedAtMs; void _epoch; void _lastAttack;
  return {
    ...rest,
    inputConfiguration: state.inputConfiguration ?? DEFAULT_PIECE_PRACTICE_INPUT,
    activeElapsedMs: getPiecePracticeElapsedMs(state, atMs),
    currentCheckProgress: state.currentCheckProgress.map((progress) => ({
      ...progress,
      accumulatedMidiNumbers: progress.completed || state.status === "ended-early" ? progress.accumulatedMidiNumbers : [],
      startedAtMs: null,
    })),
  };
}

export function hydratePiecePracticeRun(record: PiecePracticeRunRecordV2, atMs: number): PiecePracticeSessionState {
  const score = parseStaffBuilderScore(record.sourceScore);
  if (!score.ok) throw new Error("Cannot hydrate an invalid Piece Practice score snapshot.");
  const projected = projectStaffBuilderPieceForPractice(score.value);
  if (!projected.ok) throw new Error("Cannot hydrate an invalid Piece Practice score snapshot.");
  const piece = focusPiecePracticeProjection(projected.piece, record.configuration.assessmentFocus);
  const state = { ...record.checkpoint, restartEvidence: record.checkpoint.restartEvidence ?? [], clockPaused: true, activeSinceMs: atMs, startedAtMs: atMs };
  return resolvePiecePracticeEmptyRolledChecks(piece, state, atMs);
}

function runStatus(state: PiecePracticeSessionState): PiecePracticeRunStatus {
  if (state.status === "ended-early") return "ended-early";
  return state.status === "piece-complete" ? "completed" : "active";
}

export function createPiecePracticeRun(score: StaffBuilderScore, state: PiecePracticeSessionState, atMs: number, wallClock = new Date()): PiecePracticeRunRecordV2 {
  const timestamp = wallClock.toISOString();
  return {
    schemaVersion: 2, runId: crypto.randomUUID(), revision: 1, status: runStatus(state),
    createdAt: timestamp, updatedAt: timestamp, completedAt: state.status === "piece-complete" ? timestamp : null,
    sourceScoreId: score.id, sourceScoreUpdatedAt: score.updatedAt, sourceScore: structuredClone(score),
    configuration: { startMeasureIndex: state.startMeasureIndex, endMeasureIndex: state.endMeasureIndex, assessmentFocus: state.assessmentFocus, inputConfiguration: state.inputConfiguration ?? DEFAULT_PIECE_PRACTICE_INPUT },
    checkpoint: checkpointPiecePractice(state, atMs),
  };
}

export function revisePiecePracticeRun(record: PiecePracticeRunRecordV2, state: PiecePracticeSessionState, atMs: number, status: PiecePracticeRunStatus = runStatus(state), wallClock = new Date()): PiecePracticeRunRecordV2 {
  const timestamp = wallClock.toISOString();
  return { ...record, revision: record.revision + 1, status, updatedAt: timestamp,
    completedAt: status === "completed" ? record.completedAt ?? timestamp : record.completedAt,
    checkpoint: checkpointPiecePractice(state, atMs) };
}

export class PiecePracticeRunConflict extends Error {
  override name = "PiecePracticeRunConflict";
  constructor() { super("This practice run changed elsewhere."); }
}

type Predecessor = PiecePracticeRunRecordV2 | null;

// Checkpoints are structured-cloned data. Compare keys independently of insertion order.
function sameSnapshot(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  } else if (!object(left) || !object(right) || Object.prototype.toString.call(left) !== "[object Object]"
    || Object.prototype.toString.call(right) !== "[object Object]") return false;
  // Compare own keys for arrays too. Array.every skips holes left by a removed event.
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key =>
    Object.hasOwn(right, key) && sameSnapshot(Reflect.get(left, key), Reflect.get(right, key)));
}

function comparableSnapshot(value: unknown): unknown {
  if (object(value) && value.schemaVersion === 1) {
    const parsed = parsePiecePracticeRun(value);
    if (parsed.ok) return parsed.record;
  }
  return value;
}

/** A completed keyboard run may still collect physical releases for its final chord. */
function permitsSuccessor(base: PiecePracticeRunRecordV2, next: PiecePracticeRunRecordV2): boolean {
  if (next.revision <= base.revision) return false;
  if (base.status === "active") {
    return base.runId === next.runId && base.createdAt === next.createdAt && base.sourceScoreId === next.sourceScoreId
      && base.sourceScoreUpdatedAt === next.sourceScoreUpdatedAt && sameSnapshot(base.sourceScore, next.sourceScore)
      && sameSnapshot(base.configuration, next.configuration);
  }
  if (base.status !== "completed" || base.configuration.inputConfiguration.mode !== "keyboard") return false;
  const before = base.checkpoint.releaseEvidence ?? [];
  const after = next.checkpoint.releaseEvidence;
  if (!Array.isArray(after) || after.length <= before.length) return false;
  for (const [index, release] of after.entries()) {
    if (!release || release.sequence !== index || (index < before.length && !sameSnapshot(before[index], release))) return false;
  }
  // Allowlist the three changed fields. Preserve even fields from historical snapshots
  // that the current report does not display. The terminal parser validates the new releases.
  return sameSnapshot(next, { ...base, revision: next.revision, updatedAt: next.updatedAt,
    checkpoint: { ...base.checkpoint, releaseEvidence: after } });
}

export interface PiecePracticeRunStore {
  list(): Promise<unknown[]>;
  /** Omit the predecessor only when creating a new run. */
  save(record: PiecePracticeRunRecordV2, expected?: Predecessor): Promise<void>;
  discard(runId: string, expected: unknown): Promise<void>;
}

function request<T>(source: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { source.onsuccess = () => resolve(source.result); source.onerror = () => reject(source.error); });
}

export type PiecePracticeRunBackend = Readonly<{
  list(): Promise<unknown[]>;
  put(record: PiecePracticeRunRecordV2, expected: Predecessor): Promise<void>;
  discard(runId: string, expected: unknown): Promise<void>;
}>;

type SaveWaiter = Readonly<{ resolve: () => void; reject: (error: unknown) => void }>;
type PendingRunOperation =
  | { kind: "save"; record: PiecePracticeRunRecordV2; expected: Predecessor; waiters: SaveWaiter[] }
  | { kind: "list"; resolve: (records: unknown[]) => void; reject: (error: unknown) => void }
  | { kind: "discard"; runId: string; expected: unknown; resolve: () => void; reject: (error: unknown) => void };

/** One backend operation at a time; only pending active checkpoints may be superseded. */
export class PiecePracticeRunWriteCoordinator implements PiecePracticeRunStore {
  private readonly pending: PendingRunOperation[] = [];
  // Only a descendant of this exact in-memory checkpoint can bridge its failed transaction.
  private readonly failedBases = new WeakMap<PiecePracticeRunRecordV2, Predecessor>();
  private draining = false;
  constructor(private readonly backend: PiecePracticeRunBackend) {}

  list(): Promise<unknown[]> {
    return new Promise((resolve, reject) => {
      this.pending.push({ kind: "list", resolve, reject });
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    while (this.pending.length) {
      const operation = this.pending.shift()!;
      try {
        if (operation.kind === "save") {
          const { expected, record } = operation;
          if (expected && this.failedBases.has(expected)) operation.expected = this.failedBases.get(expected)!;
          await this.backend.put(record, operation.expected);
          this.failedBases.delete(record);
          operation.waiters.forEach(({ resolve }) => resolve());
        } else if (operation.kind === "list") {
          operation.resolve(await this.backend.list());
        } else {
          await this.backend.discard(operation.runId, operation.expected);
          operation.resolve();
        }
      } catch (error) {
        if (operation.kind === "save") {
          if (error instanceof PiecePracticeRunConflict) this.failedBases.delete(operation.record);
          else this.failedBases.set(operation.record, operation.expected);
          operation.waiters.forEach(({ reject }) => reject(error));
        } else operation.reject(error);
      }
    }
    this.draining = false;
  }

  save(record: PiecePracticeRunRecordV2, expected: Predecessor = null): Promise<void> {
    if (expected === null && record.revision !== 1) return Promise.reject(new PiecePracticeRunConflict());
    return new Promise((resolve, reject) => {
      const last = this.pending.at(-1);
      if (last?.kind === "save" && last.record === expected && expected.runId === record.runId
        && expected.status === "active" && record.revision > expected.revision) {
        last.record = record;
        last.waiters.push({ resolve, reject });
      } else {
        this.pending.push({ kind: "save", record, expected, waiters: [{ resolve, reject }] });
      }
      void this.drain();
    });
  }

  discard(runId: string, expected: unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      this.pending.push({ kind: "discard", runId, expected, resolve, reject });
      void this.drain();
    });
  }
}

export class IndexedDbPiecePracticeRunStore implements PiecePracticeRunStore {
  private database: Promise<IDBDatabase> | null = null;
  private readonly coordinator = new PiecePracticeRunWriteCoordinator({
    list: () => this.listRaw(), put: (record, expected) => this.putRaw(record, expected), discard: (runId, expected) => this.discardRaw(runId, expected),
  });

  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open(PIECE_PRACTICE_DB_NAME, PIECE_PRACTICE_DB_VERSION);
      opening.onupgradeneeded = () => {
        const database = opening.result;
        const store = database.createObjectStore(PIECE_PRACTICE_STORE_NAME, { keyPath: "runId" });
        store.createIndex("status", "status");
        store.createIndex("updatedAt", "updatedAt");
        store.createIndex("completedAt", "completedAt");
      };
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
      opening.onblocked = () => reject(new Error("Piece Practice storage is blocked by another tab."));
    }).catch((error: unknown) => { this.database = null; throw error; });
    return this.database;
  }

  private async listRaw(): Promise<unknown[]> {
    const database = await this.open();
    return request(database.transaction(PIECE_PRACTICE_STORE_NAME).objectStore(PIECE_PRACTICE_STORE_NAME).getAll());
  }

  private async putRaw(record: PiecePracticeRunRecordV2, expected: Predecessor): Promise<void> {
    const database = await this.open();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(PIECE_PRACTICE_STORE_NAME, "readwrite");
      const store = transaction.objectStore(PIECE_PRACTICE_STORE_NAME);
      let abortReason: unknown;
      const abort = (error: unknown) => {
        abortReason = error;
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(abortReason ?? transaction.error ?? new DOMException("Piece Practice save was aborted.", "AbortError"));

      const existing = store.get(record.runId);
      existing.onsuccess = () => {
        try {
          const current = comparableSnapshot(existing.result);
          if (sameSnapshot(current, record)) return;
          if (expected === null ? current !== undefined : !sameSnapshot(current, expected) || !permitsSuccessor(expected, record)) {
            abort(new PiecePracticeRunConflict());
            return;
          }
          store.put(record);
          if (record.status === "active") return;

          // Read back the pending write and apply retention before this transaction commits.
          const all = store.getAll();
          all.onsuccess = () => {
            try {
              const terminals = all.result.flatMap((value) => {
                const parsed = parsePiecePracticeRun(value);
                return parsed.ok && parsed.record.status !== "active" ? [parsed.record] : [];
              }).sort((left, right) => (right.completedAt ?? right.updatedAt).localeCompare(left.completedAt ?? left.updatedAt));
              if (!terminals.slice(0, TERMINAL_LIMIT).some((terminal) => terminal.runId === record.runId)) {
                abort(new Error("The saved run would not be recoverable in Piece Practice history."));
                return;
              }
              for (const terminal of terminals.slice(TERMINAL_LIMIT)) store.delete(terminal.runId);
            } catch (error) {
              abort(error);
            }
          };
        } catch (error) {
          abort(error);
        }
      };
    });
  }

  private async discardRaw(runId: string, expected: unknown): Promise<void> {
    const database = await this.open();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(PIECE_PRACTICE_STORE_NAME, "readwrite");
      const store = transaction.objectStore(PIECE_PRACTICE_STORE_NAME);
      const read = store.get(runId);
      let conflict = false;
      read.onsuccess = () => {
        if (read.result === undefined) return;
        if (!sameSnapshot(comparableSnapshot(read.result), expected)) {
          conflict = true;
          transaction.abort();
          return;
        }
        store.delete(runId);
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(conflict ? new PiecePracticeRunConflict() : transaction.error);
    });
  }

  list(): Promise<unknown[]> { return this.coordinator.list(); }
  save(record: PiecePracticeRunRecordV2, expected: Predecessor = null): Promise<void> { return this.coordinator.save(record, expected); }
  discard(runId: string, expected: unknown): Promise<void> { return this.coordinator.discard(runId, expected); }
}

export const piecePracticeRunStore = new IndexedDbPiecePracticeRunStore();
