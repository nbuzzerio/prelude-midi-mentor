import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeImprovIndexedDb } from "@/features/improv/persistence/improv-indexeddb-fake";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { focusPiecePracticeProjection, projectStaffBuilderPieceForPractice } from "../piece-practice-projection";
import { armPiecePracticeFirstTarget, createPiecePracticeSession, endPiecePracticeEarly, getCurrentPiecePracticeTarget, pausePiecePracticeClock, recordPiecePracticeMidiAttack, recordPiecePracticeMidiRelease, restartCurrentPiecePracticeMeasure, resumePiecePracticeClock, skipCurrentPiecePracticeTarget, submitPiecePracticeAttempt, submitPiecePracticePitch } from "../piece-practice-session";
import { formatPiecePracticeReport } from "../piece-practice-report";
import { submitPiecePracticeAcousticAttack, restartPiecePractice } from "../piece-practice-session";
import { equalTemperedFrequency } from "@/lib/audio/monophonic/pitch-math";
import { createPiecePracticeRun, hydratePiecePracticeRun, IndexedDbPiecePracticeRunStore, parsePiecePracticeRun, PIECE_PRACTICE_DB_NAME, PIECE_PRACTICE_STORE_NAME, PiecePracticeRunWriteCoordinator, revisePiecePracticeRun, selectPiecePracticeRecovery, type PiecePracticeRunRecordV2 } from "./piece-practice-runs";

const DATE = "2026-09-30T12:00:00.000Z";
const score: StaffBuilderScore = {
  schemaVersion: 4, id: "score-1", title: "Original score", createdAt: DATE, updatedAt: DATE,
  tempoBpm: 120, initialKeySignatureId: "c-major", initialTimeSignature: "4/4", annotations: [], ties: [],
  measures: [{ id: "m1", events: [
    { id: "upper", kind: "notes", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "whole" }, pitches: [{ id: "c4", midiNumber: 60, letter: "C", accidental: "natural", octave: 4 }] },
    { id: "lower", kind: "notes", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "whole" }, pitches: [{ id: "c3", midiNumber: 48, letter: "C", accidental: "natural", octave: 3 }] },
  ] }],
};

function setup(assessmentFocus: "both" | "upper" | "lower" = "both") {
  const projected = projectStaffBuilderPieceForPractice(score);
  if (!projected.ok) throw new Error("Test score must project.");
  const piece = focusPiecePracticeProjection(projected.piece, assessmentFocus);
  const created = createPiecePracticeSession(piece, { startMeasureIndex: 0, startedAtMs: 100 });
  if (!created.ok) throw new Error("Test session must start.");
  return { piece, state: created.state };
}

describe("Piece Practice V2 acoustic recovery", () => {
  function acoustic(instrument: "violin" | "ocarina" = "violin", cents = 31) {
    const { piece } = setup("upper");
    const created = createPiecePracticeSession(piece, { startMeasureIndex: 0, startedAtMs: 0,
      inputConfiguration: { mode: "microphone", instrument, pitchToleranceCents: 25 } });
    if (!created.ok) throw Error();
    const state = resumePiecePracticeClock(created.state, 100);
    const attempted = submitPiecePracticeAcousticAttack(piece, state, { targetId: getCurrentPiecePracticeTarget(piece, state)!.id, inputEpoch: 0,
      attack: { source: "microphone", captureGeneration: 1, sequence: 0, frequencyHz: equalTemperedFrequency(60) * 2 ** (cents / 1200),
        nearestSemitone: Math.round(60 + cents / 100), onsetObservedAtMs: 120, confirmedAtMs: 200, articulation: "initial-acquisition" } });
    return { piece, state: attempted.state, record: createPiecePracticeRun(score, attempted.state, 200, new Date(DATE)) };
  }
  it.each(["violin", "ocarina"] as const)("round-trips %s settings and scalar evidence with the microphone off", (instrument) => {
    const { piece, record } = acoustic(instrument);
    expect(record.schemaVersion).toBe(2);
    expect(record.checkpoint).not.toHaveProperty("acousticInputEpoch");
    expect(record.checkpoint).not.toHaveProperty("acousticLastAttack");
    const parsed = parsePiecePracticeRun(record); expect(parsed.ok).toBe(true); if (!parsed.ok) throw Error();
    const restored = hydratePiecePracticeRun(parsed.record, 10_000);
    expect(restored).toMatchObject({ clockPaused: true, inputConfiguration: { mode: "microphone", instrument, pitchToleranceCents: 25 } });
    expect(restored.acousticEvidence).toEqual(record.checkpoint.acousticEvidence);
    expect(restored.mistakeEvidence).toHaveLength(1);
    expect(restartPiecePractice(piece, restored, 11_000).inputConfiguration).toEqual(restored.inputConfiguration);
    expect(restored.attackEvidence).toBeUndefined();
  });
  it("normalizes genuine V1 keyboard records without mutating their source or inventing provenance", () => {
    const { state } = setup(); const current = createPiecePracticeRun(score, state, 150);
    const legacy = { ...current, schemaVersion: 1, configuration: { ...current.configuration, inputConfiguration: undefined }, checkpoint: { ...current.checkpoint, inputConfiguration: undefined } };
    const before = structuredClone(legacy); const parsed = parsePiecePracticeRun(legacy);
    expect(parsed.ok).toBe(true); if (!parsed.ok) throw Error();
    expect(parsed.record.configuration.inputConfiguration).toEqual({ mode: "keyboard" });
    expect(parsed.record.checkpoint.attackEvidence).toBeUndefined(); expect(legacy).toEqual(before);
  });
  it.each([0, 50, 1.5, NaN, "25"])("rejects malformed microphone tolerance %s", (pitchToleranceCents) => {
    const { record } = acoustic();
    const inputConfiguration = { mode: "microphone", instrument: "violin", pitchToleranceCents };
    expect(parsePiecePracticeRun({ ...record, configuration: { ...record.configuration, inputConfiguration }, checkpoint: { ...record.checkpoint, inputConfiguration } }).ok).toBe(false);
  });
  it("rejects altered cents, acceptance, target links, duplicated mistakes and physical MIDI evidence", () => {
    const { record } = acoustic(); const attack = record.checkpoint.acousticEvidence![0];
    for (const patch of [{ centsFromExpected: 0 }, { accepted: true }, { frequencyHz: NaN }, { nearestSemitone: 72 }, { targetId: "missing" }, { pitchToleranceCents: 40 }]) {
      expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, acousticEvidence: [{ ...attack, ...patch }] } }).ok).toBe(false);
    }
    expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, mistakeEvidence: [] } }).ok).toBe(false);
    expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, mistakeEvidence: [...record.checkpoint.mistakeEvidence, { ...record.checkpoint.mistakeEvidence[0], sequence: 1 }] } }).ok).toBe(false);
    expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, acousticInputEpoch: 1 } }).ok).toBe(false);
  });
  it("round-trips accepted sharp evidence and an ended result", () => {
    const { record } = acoustic("ocarina", 18); const parsed = parsePiecePracticeRun(record);
    expect(parsed.ok).toBe(true); expect(record.status).toBe("completed"); expect(record.checkpoint.mistakeEvidence).toHaveLength(0);
  });
});

function tiedRolledScore(fullyTied = true): StaffBuilderScore {
  const pitches = [
    { id: "c4", midiNumber: 60, letter: "C" as const, accidental: "natural" as const, octave: 4 },
    { id: "e4", midiNumber: 64, letter: "E" as const, accidental: "natural" as const, octave: 4 },
  ];
  return { ...score, measures: [
    { id: "m1", events: [
      { ...score.measures[0].events[0], id: "origin", kind: "notes", pitches, arpeggiation: "up" },
      { id: "rest", kind: "rest", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "whole" } },
    ] },
    { id: "m2", events: [
      { ...score.measures[0].events[0], id: "continuation", kind: "notes", pitches, arpeggiation: "up" },
      { ...score.measures[0].events[1], id: "parallel" },
    ] },
  ], ties: pitches.filter(({ id }) => fullyTied || id === "c4").map(({ id }) => ({
    id: `${id}-tie`, fromEventId: "origin", fromPitchId: id, toEventId: "continuation", toPitchId: id,
  })) };
}

describe("Piece Practice durable run V1", () => {
  it.each([1, 2, 3])("hydrates a validated V1 run containing a legacy schema-%s score snapshot", (schemaVersion) => {
    const { state } = setup();
    const current = createPiecePracticeRun(score, state, 120);
    const legacy = { ...current, schemaVersion: 1, configuration: { ...current.configuration, inputConfiguration: undefined }, checkpoint: { ...current.checkpoint, inputConfiguration: undefined }, sourceScore: { ...current.sourceScore, schemaVersion,
      ...(schemaVersion === 1 ? { annotations: undefined } : {}),
    } };
    const parsed = parsePiecePracticeRun(legacy);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(hydratePiecePracticeRun(parsed.record, 10_000)).toMatchObject({
      clockPaused: true, activeElapsedMs: 20, currentCheckProgress: current.checkpoint.currentCheckProgress,
    });
  });

  it.each([false, true])("recovers a legacy empty roll with parallelCompleted=%s without changing check IDs/counts", (parallelCompleted) => {
    const source = tiedRolledScore();
    const projected = projectStaffBuilderPieceForPractice(source);
    if (!projected.ok) throw new Error("Expected tied roll projection.");
    const piece = projected.piece;
    const created = createPiecePracticeSession(piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!created.ok) throw new Error(created.reason);
    let state = created.state;
    for (const midiNumber of [60, 64]) {
      const target = getCurrentPiecePracticeTarget(piece, state)!;
      state = recordPiecePracticeMidiAttack(piece, state, midiNumber, 75, 10);
      state = submitPiecePracticePitch(piece, state, { targetId: target.id, midiNumber, atMs: 10 }).state;
    }
    const target = getCurrentPiecePracticeTarget(piece, state)!;
    expect(target.checks).toMatchObject([{ kind: "normal" }, { kind: "rolled-chord", expectedMidiNumbers: [] }]);
    if (parallelCompleted) state = recordPiecePracticeMidiAttack(piece, state, 48, 88, 30, 123);
    // V1 records from before this correction kept the empty check incomplete.
    const legacy = { ...state, currentCheckProgress: state.currentCheckProgress.map((progress) => ({
      ...progress, completed: progress.checkId === target.checks[0].id && parallelCompleted,
    })) };
    const record = createPiecePracticeRun(source, legacy, 40);
    const before = structuredClone(record);
    const parsed = parsePiecePracticeRun(record);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.piece.measures[1].targets[0].checks.map(({ id }) => id)).toEqual(record.checkpoint.currentCheckProgress.map(({ checkId }) => checkId));
    let restored = hydratePiecePracticeRun(parsed.record, 10_000);
    expect(restored).toMatchObject({ clockPaused: true, activeElapsedMs: 40, mistakeEvidence: [] });
    expect(restored.attackEvidence).toEqual(record.checkpoint.attackEvidence);
    expect(record).toEqual(before);
    if (!parallelCompleted) {
      expect(restored.currentCheckProgress).toMatchObject([{ completed: false }, { completed: true }]);
      restored = resumePiecePracticeClock(restored, 10_000);
      restored = submitPiecePracticeAttempt(piece, restored, {
        targetId: target.id, attempt: { attackMidiNumbers: [48], heldMidiNumbers: [60, 64], allowedHeldMidiNumbers: [60, 64] }, atMs: 10_010,
      }).state;
    }
    expect(restored).toMatchObject({ status: "piece-complete", completedTargetCount: 2, mistakeEvidence: [] });
    expect(formatPiecePracticeReport({ title: source.title, rangeText: "1-2", state: restored, piece, includeAttackStrength: true })).toContain("Mistakes: 0");
    expect(parsePiecePracticeRun(revisePiecePracticeRun(record, restored, 10_010)).ok).toBe(true);
    expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, currentCheckProgress: record.checkpoint.currentCheckProgress.slice(0, 1) } }).ok).toBe(false);
    expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, currentCheckProgress: record.checkpoint.currentCheckProgress.map((progress) => ({ ...progress, checkId: "unknown" })) } }).ok).toBe(false);
  });

  it("freezes a partial rolled chord with its attacks and releases; ordinary recovery still retries the roll", () => {
    const source = tiedRolledScore(false);
    const projected = projectStaffBuilderPieceForPractice(source);
    if (!projected.ok) throw Error("Invalid score");
    const piece = projected.piece;
    const start = createPiecePracticeSession(piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!start.ok) throw Error("Invalid start");
    let state = recordPiecePracticeMidiAttack(piece, start.state, 60, 75, 10);
    state = submitPiecePracticePitch(piece, state, { targetId: piece.measures[0].targets[0].id, midiNumber: 60, atMs: 10 }).state;
    state = recordPiecePracticeMidiRelease(state, { midiNumber: 60, encoding: "note-off", releaseVelocity: 30 }, 40);
    const active = createPiecePracticeRun(source, state, 50);
    const paused = pausePiecePracticeClock(state, 60);
    const ended = revisePiecePracticeRun(active, endPiecePracticeEarly(paused, 8000), 8010);
    expect(active.checkpoint.currentCheckProgress[0].accumulatedMidiNumbers).toEqual([]);
    expect(ended.checkpoint.currentCheckProgress[0]).toMatchObject({ accumulatedMidiNumbers: [60], startedAtMs: null, startedAtActiveMs: 10, completed: false });
    const parsed = parsePiecePracticeRun(structuredClone(ended));
    if (!parsed.ok) throw Error(parsed.reason);
    const restored = hydratePiecePracticeRun(parsed.record, 10_000);
    expect(restored).toMatchObject({ currentMeasureIndex: 0, completedAtActiveMs: 60, activeElapsedMs: 60, attackEvidence: state.attackEvidence, releaseEvidence: state.releaseEvidence });
    const copied = formatPiecePracticeReport({ title: source.title, rangeText: "1–2", state: restored, piece });
    expect(copied).toContain("Unfinished target, pitches collected: C4.");
    expect(copied).toContain("0.010s of active practice.");
    expect(copied).toContain("Unattempted targets in the selected range: 1 (ungraded).");
    expect(parsePiecePracticeRun({ ...ended, status: "ended-incomplete" }).ok).toBe(false);
    expect(parsePiecePracticeRun({ ...ended, status: "completed", completedAt: DATE }).ok).toBe(false);
    expect(parsePiecePracticeRun({ ...ended, checkpoint: { ...ended.checkpoint, currentMeasureIndex: 40 } }).ok).toBe(false);
  });

  it("keeps a partially tied roll incomplete across V1 recovery until its untied pitch is attacked", () => {
    const source = tiedRolledScore(false);
    const projected = projectStaffBuilderPieceForPractice(source);
    if (!projected.ok) throw new Error("Expected partial tie projection.");
    const piece = projected.piece;
    const created = createPiecePracticeSession(piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!created.ok) throw new Error(created.reason);
    let state = created.state;
    for (const midiNumber of [60, 64]) state = submitPiecePracticePitch(piece, state, { targetId: piece.measures[0].targets[0].id, midiNumber, atMs: 10 }).state;
    const record = createPiecePracticeRun(source, state, 40);
    expect(parsePiecePracticeRun(record).ok).toBe(true);
    state = resumePiecePracticeClock(hydratePiecePracticeRun(record, 10_000), 10_000);
    const target = getCurrentPiecePracticeTarget(piece, state)!;
    expect(target.checks[1]).toMatchObject({ expectedMidiNumbers: [64] });
    state = submitPiecePracticeAttempt(piece, state, { targetId: target.id, attempt: { attackMidiNumbers: [48] }, atMs: 10_010 }).state;
    expect(state.currentCheckProgress).toMatchObject([{ completed: true }, { completed: false }]);
    state = submitPiecePracticePitch(piece, state, { targetId: target.id, midiNumber: 64, atMs: 10_020 }).state;
    expect(state).toMatchObject({ status: "piece-complete", mistakeEvidence: [] });
  });

  it("creates an active versioned snapshot before the first note and preserves focus", () => {
    const { state } = setup("lower");
    const record = createPiecePracticeRun(score, state, 100);
    expect(record.schemaVersion).toBe(2);
    expect(record.status).toBe("active");
    expect(record.revision).toBe(1);
    expect(record.runId).toBeTruthy();
    expect(record.sourceScore).toEqual(score);
    expect(record.sourceScore).not.toBe(score);
    expect(record.configuration.assessmentFocus).toBe("lower");
    expect(record.checkpoint.firstTargetTimingPending).toBe(true);
    expect(record.checkpoint.currentTargetActivatedAtActiveMs).toBeNull();
    expect("activeSinceMs" in record.checkpoint).toBe(false);
    expect("startedAtMs" in record.checkpoint).toBe(false);
    expect(parsePiecePracticeRun(record).ok).toBe(true);
  });

  it("rebuilds grading and original notation from the score snapshot", () => {
    for (const assessmentFocus of ["both", "upper", "lower"] as const) {
      const { state } = setup(assessmentFocus);
      const record = createPiecePracticeRun(score, state, 100);
      const parsed = parsePiecePracticeRun(structuredClone(record));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.piece.assessmentFocus).toBe(assessmentFocus);
      expect(parsed.piece.measures[0].sourceEvents).toHaveLength(2);
      expect(parsed.piece.measures[0].targets[0].expectedMidiNumbers).toEqual(
        assessmentFocus === "both" ? [48, 60] : assessmentFocus === "upper" ? [60] : [48],
      );
      expect(parsed.record.sourceScore.title).toBe("Original score");
    }
  });

  it("increments revision within one run and persists armed and unarmed timing", () => {
    const { piece, state } = setup();
    const initial = createPiecePracticeRun(score, state, 100);
    const armed = armPiecePracticeFirstTarget(piece, state, 180);
    const next = revisePiecePracticeRun(initial, armed, 200);
    expect(next.runId).toBe(initial.runId);
    expect(next.revision).toBe(2);
    expect(next.checkpoint.currentTargetActivatedAtActiveMs).toBe(80);
    expect(next.checkpoint.firstTargetTimingPending).toBe(true);
    const restored = hydratePiecePracticeRun(next, 50_000);
    expect(restored.clockPaused).toBe(true);
    expect(restored.activeElapsedMs).toBe(100);
    expect(restored.currentTargetActivatedAtActiveMs).toBe(80);
    expect(hydratePiecePracticeRun(initial, 50_000).currentTargetActivatedAtActiveMs).toBeNull();
  });

  it("excludes browser downtime and resets incomplete rolled timing without synthetic releases", () => {
    const { state } = setup();
    const withPartial = { ...state, currentCheckProgress: state.currentCheckProgress.map((progress) => ({ ...progress, accumulatedMidiNumbers: [48], startedAtMs: 130 })) };
    const record = createPiecePracticeRun(score, withPartial, 150);
    const restored = hydratePiecePracticeRun(record, 1_000_000);
    expect(restored.activeElapsedMs).toBe(50);
    expect(restored.currentCheckProgress[0].accumulatedMidiNumbers).toEqual([]);
    expect(restored.currentCheckProgress[0].startedAtMs).toBeNull();
    expect(restored.releaseEvidence).toBeUndefined();
  });

  it("preserves completed check progress while resetting incomplete assembly", () => {
    const rolledScore: StaffBuilderScore = { ...score, measures: [{ ...score.measures[0], events: score.measures[0].events.map((event) =>
      event.kind === "notes" && event.id === "lower" ? { ...event, arpeggiation: "up" as const,
        pitches: [...event.pitches, { id: "e3", midiNumber: 52, letter: "E" as const, accidental: "natural" as const, octave: 3 }] } : event) }] };
    const projected = projectStaffBuilderPieceForPractice(rolledScore);
    if (!projected.ok) throw new Error("Expected roll projection.");
    const created = createPiecePracticeSession(projected.piece, { startMeasureIndex: 0, startedAtMs: 100 });
    if (!created.ok) throw new Error("Expected session.");
    const targetId = projected.piece.measures[0].targets[0].id;
    const normal = submitPiecePracticeAttempt(projected.piece, created.state, { targetId,
      attempt: { attackMidiNumbers: [60], heldMidiNumbers: [] }, atMs: 120 });
    if (!normal.accepted) throw new Error("Expected normal check.");
    const rolled = submitPiecePracticePitch(projected.piece, normal.state, { targetId, midiNumber: 48, atMs: 130 });
    if (!rolled.accepted) throw new Error("Expected rolled check.");
    const restored = hydratePiecePracticeRun(createPiecePracticeRun(rolledScore, rolled.state, 140), 10_000);
    expect(restored.currentCheckProgress.find((progress) => progress.completed)?.completed).toBe(true);
    expect(restored.currentCheckProgress.find((progress) => !progress.completed)).toMatchObject({ accumulatedMidiNumbers: [], startedAtMs: null });
  });

  it("round trips physical attack velocity, release, and source timestamps", () => {
    const { piece, state } = setup();
    const attack = recordPiecePracticeMidiAttack(piece, state, 60, 103, 120, 4_000);
    const released = recordPiecePracticeMidiRelease(attack, { midiNumber: 60, encoding: "note-off", releaseVelocity: 45, sourceTimeStampMs: 4_100 }, 140);
    const record = createPiecePracticeRun(score, released, 140);
    const parsed = parsePiecePracticeRun(record);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.record.checkpoint.attackEvidence?.[0]).toMatchObject({ attackVelocity: 103, sourceTimeStampMs: 4_000 });
    expect(parsed.record.checkpoint.releaseEvidence?.[0]).toMatchObject({ releaseVelocity: 45, sourceTimeStampMs: 4_100 });
  });

  it("round trips mistakes, skips, target timings, and completed progress", () => {
    const { piece, state } = setup("upper");
    const target = piece.measures[0].targets[0];
    const wrong = submitPiecePracticeAttempt(piece, state, { targetId: target.id, attempt: { attackMidiNumbers: [61], heldMidiNumbers: [] }, atMs: 200 });
    expect(wrong.accepted).toBe(true);
    if (!wrong.accepted) return;
    const skipped = skipCurrentPiecePracticeTarget(piece, wrong.state, 300);
    expect(skipped.skipped).toBe(true);
    if (!skipped.skipped) return;
    const parsed = parsePiecePracticeRun(createPiecePracticeRun(score, skipped.state, 300));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.record.checkpoint.mistakeEvidence).toHaveLength(1);
    expect(parsed.record.checkpoint.skipEvidence).toHaveLength(1);
    expect(parsed.record.checkpoint.targetTimings).toHaveLength(1);
    expect(parsed.record.checkpoint.completedMeasureIndexes).toEqual([0]);
    expect(parsed.record.status).toBe("completed");
  });

  it("persists paused time and terminal status", () => {
    const { state } = setup();
    const paused = pausePiecePracticeClock(state, 250);
    const first = createPiecePracticeRun(score, paused, 10_000);
    expect(first.checkpoint.activeElapsedMs).toBe(150);
    expect(first.checkpoint.clockPaused).toBe(true);
    const ended = revisePiecePracticeRun(first, paused, 10_000, "ended-incomplete");
    expect(ended.status).toBe("ended-incomplete");
    expect(ended.completedAt).toBeNull();
  });

  it("retains a physical release observed after completion without moving completion time", () => {
    const { piece, state } = setup("upper");
    const finished = skipCurrentPiecePracticeTarget(piece, state, 200);
    if (!finished.skipped) throw new Error("Expected completion.");
    const completed = createPiecePracticeRun(score, finished.state, 200, new Date(DATE));
    const released = recordPiecePracticeMidiRelease(finished.state, { midiNumber: 60, encoding: "note-off", releaseVelocity: 30 }, 250);
    const revised = revisePiecePracticeRun(completed, released, 250, "completed", new Date(Date.parse(DATE) + 1000));
    expect(revised.completedAt).toBe(completed.completedAt);
    expect(revised.checkpoint.releaseEvidence).toHaveLength(1);
    expect(revised.revision).toBe(completed.revision + 1);
  });

  it("rejects corrupt, missing snapshot, and future records without mutating them", () => {
    const record = createPiecePracticeRun(score, setup().state, 100);
    for (const candidate of [
      { ...record, sourceScore: null },
      { ...record, checkpoint: { ...record.checkpoint, currentMeasureIndex: 99 } },
      { ...record, schemaVersion: 3 },
    ]) {
      const before = structuredClone(candidate);
      expect(parsePiecePracticeRun(candidate).ok).toBe(false);
      expect(candidate).toEqual(before);
    }
  });

  it("regenerates the same detailed report after a snapshot-only round trip", () => {
    const { piece, state } = setup("upper");
    const attacked = recordPiecePracticeMidiAttack(piece, state, 60, 97, 150, 4_000);
    const target = piece.measures[0].targets[0];
    const finished = submitPiecePracticeAttempt(piece, attacked, { targetId: target.id,
      attempt: { attackMidiNumbers: [60], heldMidiNumbers: [] }, atMs: 160 });
    if (!finished.accepted) throw new Error("Expected valid attempt.");
    const record = createPiecePracticeRun(score, finished.state, 160);
    const parsed = parsePiecePracticeRun(structuredClone(record));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const options = { title: score.title, rangeText: "Measure 1", includeAttackStrength: true, showMidiDetails: true };
    expect(formatPiecePracticeReport({ ...options, piece: parsed.piece, state: hydratePiecePracticeRun(parsed.record, 100_000) }))
      .toBe(formatPiecePracticeReport({ ...options, piece, state: finished.state }));
    expect(parsed.record.checkpoint.attackEvidence?.[0].attackVelocity).toBe(97);
    expect(parsed.record.sourceScore.title).toBe("Original score");
  });
});

function memoryBackend(initial: readonly PiecePracticeRunRecordV2[] = []) {
  const records = new Map<string, PiecePracticeRunRecordV2>(initial.map((record) => [record.runId, record]));
  return {
    records,
    async list(): Promise<unknown[]> { return [...records.values()]; },
    async put(record: PiecePracticeRunRecordV2) {
      if ((records.get(record.runId)?.revision ?? 0) < record.revision) records.set(record.runId, record);
    },
    async discard(runId: string) { records.delete(runId); },
  };
}

describe("Piece Practice write coordination", () => {
  it("coalesces active revisions 2 through 100 while revision 1 is in flight", async () => {
    const { state } = setup();
    const backend = memoryBackend();
    const puts: number[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const writer = new PiecePracticeRunWriteCoordinator({ ...backend, put: async (record) => {
      puts.push(record.revision);
      if (record.revision === 1) await gate;
      await backend.put(record);
    } });
    let record = createPiecePracticeRun(score, state, 100);
    const pending = [writer.save(record)];
    for (let revision = 2; revision <= 100; revision += 1) {
      const predecessor = record;
      record = revisePiecePracticeRun(record, state, 100 + revision);
      pending.push(writer.save(record, predecessor));
    }
    expect(puts).toEqual([1]);
    release();
    await Promise.all(pending);
    expect(puts).toEqual([1, 100]);
    expect(backend.records.get(record.runId)?.revision).toBe(100);
  });

  it("replaces pending active checkpoints with completion but never drops the terminal write", async () => {
    const { piece, state } = setup("upper");
    const finished = skipCurrentPiecePracticeTarget(piece, state, 200);
    if (!finished.skipped) throw new Error("Expected completion.");
    const backend = memoryBackend();
    const puts: Array<{ revision: number; status: string }> = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const writer = new PiecePracticeRunWriteCoordinator({ ...backend, put: async (record) => {
      puts.push({ revision: record.revision, status: record.status });
      if (record.revision === 1) await gate;
      await backend.put(record);
    } });
    let record = createPiecePracticeRun(score, state, 100);
    const pending = [writer.save(record)];
    for (let revision = 2; revision <= 5; revision += 1) {
      const predecessor = record;
      record = revisePiecePracticeRun(record, state, 100 + revision);
      pending.push(writer.save(record, predecessor));
    }
    const completed = revisePiecePracticeRun(record, finished.state, 200, "completed");
    pending.push(writer.save(completed, record));
    release();
    await Promise.all(pending);
    expect(puts).toEqual([{ revision: 1, status: "active" }, { revision: 6, status: "completed" }]);
    expect(backend.records.get(record.runId)?.status).toBe("completed");
  });

  it.each(["before", "after"])("keeps terminalization %s a replacement in submission order", async (order) => {
    const { state } = setup();
    const backend = memoryBackend();
    const puts: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const writer = new PiecePracticeRunWriteCoordinator({ ...backend, put: async (record) => {
      puts.push(`${record.runId}:${record.status}:${record.revision}`);
      if (puts.length === 1) await gate;
      await backend.put(record);
    } });
    const oldRun = createPiecePracticeRun(score, state, 100);
    const newerActive = revisePiecePracticeRun(oldRun, state, 120);
    const ended = revisePiecePracticeRun(newerActive, state, 130, "ended-incomplete");
    const newRun = createPiecePracticeRun(score, state, 140);
    const pending = [writer.save(oldRun), writer.save(newerActive, oldRun)];
    pending.push(...(order === "before" ? [writer.save(ended, newerActive), writer.save(newRun)] : [writer.save(newRun), writer.save(ended, newerActive)]));
    release();
    await Promise.all(pending);
    expect(puts).toEqual(order === "before" ? [
      `${oldRun.runId}:active:1`, `${oldRun.runId}:ended-incomplete:3`, `${newRun.runId}:active:1`,
    ] : [
      `${oldRun.runId}:active:1`, `${oldRun.runId}:active:2`, `${newRun.runId}:active:1`, `${oldRun.runId}:ended-incomplete:3`,
    ]);
    expect(backend.records.get(oldRun.runId)?.status).toBe("ended-incomplete");
    expect(backend.records.get(newRun.runId)?.status).toBe("active");
  });

  it("keeps list and discard ordered between scheduled saves", async () => {
    const { state } = setup();
    const backend = memoryBackend();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const writer = new PiecePracticeRunWriteCoordinator({ ...backend, put: async (record) => {
      if (record.revision === 1) await gate;
      await backend.put(record);
    } });
    const first = createPiecePracticeRun(score, state, 100);
    const second = revisePiecePracticeRun(first, state, 120);
    const writingFirst = writer.save(first);
    const writingSecond = writer.save(second, first);
    const listing = writer.list();
    const discarding = writer.discard(first.runId, first);
    release();
    await Promise.all([writingFirst, writingSecond]);
    expect((await listing as PiecePracticeRunRecordV2[])[0].revision).toBe(2);
    await discarding;
    expect(backend.records.has(first.runId)).toBe(false);
  });

  it("serializes the first checkpoint before its successor", async () => {
    const { state } = setup();
    const first = createPiecePracticeRun(score, state, 100);
    const second = revisePiecePracticeRun(first, state, 200);
    const backend = memoryBackend();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const put = backend.put.bind(backend);
    const writer = new PiecePracticeRunWriteCoordinator({ ...backend, put: async (record) => {
      if (record.revision === 1) await gate;
      await put(record);
    } });
    const firstWrite = writer.save(first);
    const secondWrite = writer.save(second, first);
    release();
    await Promise.all([firstWrite, secondWrite]);
    expect(backend.records.get(first.runId)?.revision).toBe(2);
  });

  it("rejects a failed write without cleanup or implicit retry and continues with the next save", async () => {
    const { piece, state } = setup("upper");
    const finished = skipCurrentPiecePracticeTarget(piece, state, 200);
    if (!finished.skipped) throw new Error("Expected completion.");
    const history = createPiecePracticeRun(score, finished.state, 200);
    const active = createPiecePracticeRun(score, state, 100);
    const next = revisePiecePracticeRun(active, state, 150);
    const backend = memoryBackend([history, active]);
    const put = vi.fn(backend.put).mockRejectedValueOnce(new DOMException("Rejected", "UnknownError"));
    const discard = vi.fn(backend.discard);
    const writer = new PiecePracticeRunWriteCoordinator({ ...backend, put, discard });

    await expect(writer.save(next, active)).rejects.toMatchObject({ name: "UnknownError" });
    expect(put).toHaveBeenCalledTimes(1);
    expect(discard).not.toHaveBeenCalled();
    expect([...backend.records.values()]).toEqual([history, active]);
    expect(state.status).toBe("practicing");
    await writer.save(next, active);
    expect([...backend.records.values()]).toEqual([history, next]);
  });

  it("does not silently delete corrupt terminal data and discards only the chosen run", async () => {
    const { piece, state } = setup("upper");
    const finished = skipCurrentPiecePracticeTarget(piece, state, 200);
    if (!finished.skipped) throw new Error("Expected completion.");
    const first = createPiecePracticeRun(score, finished.state, 200);
    const second = createPiecePracticeRun(score, finished.state, 200);
    const backend = memoryBackend([first, second]);
    backend.records.set("corrupt", { ...first, runId: "corrupt", sourceScore: null as unknown as StaffBuilderScore });
    const writer = new PiecePracticeRunWriteCoordinator(backend);
    await writer.discard(first.runId, first);
    expect(backend.records.has(first.runId)).toBe(false);
    expect(backend.records.has(second.runId)).toBe(true);
    expect(backend.records.has("corrupt")).toBe(true);
  });

  it("chooses the newest active record deterministically and leaves others available", () => {
    const { state } = setup();
    const older = createPiecePracticeRun(score, state, 100, new Date(DATE));
    const newer = createPiecePracticeRun(score, state, 100, new Date(Date.parse(DATE) + 1_000));
    const selected = selectPiecePracticeRecovery([older, newer]);
    expect(selected.active.map(({ record }) => record)).toEqual([newer, older]);
    expect(selected.latestCompleted).toBeNull();
  });

  it("selects valid active and completed runs before invalid newer records without deleting them", () => {
    const { state, piece } = setup("upper");
    const older = createPiecePracticeRun(score, state, 100, new Date(DATE));
    const newerValid = createPiecePracticeRun(score, state, 100, new Date(Date.parse(DATE) + 1_000));
    const complete = submitPiecePracticeAttempt(piece, state, { targetId: piece.measures[0]!.targets[0]!.id, attempt: { attackMidiNumbers: [60] }, atMs: 120 });
    if (!complete.accepted) throw new Error("Expected completion.");
    const completed = createPiecePracticeRun(score, complete.state, 120, new Date(Date.parse(DATE) + 2_000));
    const corruptCompleted = { ...completed, runId: "broken-report", sourceScore: null, completedAt: new Date(Date.parse(DATE) + 9_000).toISOString() };
    const corruptActive = { ...older, runId: "broken-active", sourceScore: null, updatedAt: new Date(Date.parse(DATE) + 8_000).toISOString() };
    const futureActive = { ...older, runId: "future-active", schemaVersion: 3, updatedAt: new Date(Date.parse(DATE) + 7_000).toISOString() };
    const selected = selectPiecePracticeRecovery([corruptCompleted, corruptActive, futureActive, older, completed, newerValid]);
    expect(selected.active.map(({ record }) => record.runId)).toEqual([newerValid.runId, older.runId]);
    expect(selected.latestCompleted?.record.runId).toBe(completed.runId);
    expect(selected.unrecoverable.map(({ runId, reason }) => ({ runId, reason }))).toEqual([
      { runId: "broken-report", reason: "corrupt" }, { runId: "broken-active", reason: "corrupt" }, { runId: "future-active", reason: "unsupported" },
    ]);
  });

  it("round trips measure restart evidence and accepts older V1 checkpoints without it", () => {
    const { state, piece } = setup("upper");
    const restarted = restartCurrentPiecePracticeMeasure(piece, restartCurrentPiecePracticeMeasure(piece, state, 150), 200);
    const record = createPiecePracticeRun(score, restarted, 200);
    const parsed = parsePiecePracticeRun(structuredClone(record));
    expect(parsed.ok).toBe(true);
    expect(hydratePiecePracticeRun(record, 500).restartEvidence).toEqual([
      { sequence: 0, measureIndex: 0, sourceMeasureId: "m1", occurredAtActiveMs: 50 },
      { sequence: 1, measureIndex: 0, sourceMeasureId: "m1", occurredAtActiveMs: 100 },
    ]);
    const legacy = { ...record, checkpoint: { ...record.checkpoint, restartEvidence: undefined } };
    expect(parsePiecePracticeRun(legacy).ok).toBe(true);
    expect(hydratePiecePracticeRun(legacy, 500).restartEvidence).toEqual([]);
    const completed = submitPiecePracticeAttempt(piece, restarted, { targetId: piece.measures[0]!.targets[0]!.id, attempt: { attackMidiNumbers: [60] }, atMs: 250 });
    if (!completed.accepted) throw new Error("Expected completed report.");
    const historical = parsePiecePracticeRun(structuredClone(createPiecePracticeRun(score, completed.state, 250)));
    expect(historical.ok).toBe(true);
    if (historical.ok) expect(formatPiecePracticeReport({ title: "Study", rangeText: "Measure 1", state: hydratePiecePracticeRun(historical.record, 1_000) })).toContain("Restarts: 2");
    expect(parsePiecePracticeRun({ ...record, checkpoint: { ...record.checkpoint, restartEvidence: [{ ...restarted.restartEvidence[0], sequence: 9 }] } }).ok).toBe(false);
  });
});

describe("Piece Practice IndexedDB save and retention", () => {
  afterEach(() => vi.unstubAllGlobals());

  async function savedHistory() {
    const fake = new FakeImprovIndexedDb();
    vi.stubGlobal("indexedDB", fake.factory);
    const writer = new IndexedDbPiecePracticeRunStore();
    const { piece, state } = setup("upper");
    const finished = skipCurrentPiecePracticeTarget(piece, state, 200);
    if (!finished.skipped) throw new Error("Expected completion.");
    const completedAt = (seconds: number) => new Date(Date.parse(DATE) + seconds * 1_000);
    const history = Array.from({ length: 8 }, (_, index) => createPiecePracticeRun(score, finished.state, 200, completedAt(index)));
    const active = createPiecePracticeRun(score, state, 100, completedAt(8));
    const replacement = revisePiecePracticeRun(active, finished.state, 200, "completed", completedAt(9));
    for (const record of [...history, active]) await writer.save(record);
    const reopen = () => new IndexedDbPiecePracticeRunStore().list();
    return { fake, writer, history, active, replacement, reopen };
  }

  it("retains the newest eight terminal runs after successive saves without evicting active runs", async () => {
    const { writer, history, active, reopen } = await savedHistory();
    const added = [9, 10].map((seconds) => ({ ...history[0], runId: crypto.randomUUID(),
      completedAt: new Date(Date.parse(DATE) + seconds * 1_000).toISOString() }));
    for (const record of added) await writer.save(record);
    const records = await reopen();
    expect(records).toHaveLength(9);
    expect(records).toEqual(expect.arrayContaining([...history.slice(2), ...added, active]));
  });

  it("keeps prior history visible until the replacement and retention transaction commits", async () => {
    const { fake, writer, history, active, replacement, reopen } = await savedHistory();
    const hold = fake.holdNextCommit();
    let acknowledged = false;
    const saving = writer.save(replacement, active).then(() => { acknowledged = true; });
    await vi.waitFor(() => expect(hold.ready()).toBe(true));
    expect(acknowledged).toBe(false);
    expect(fake.get(PIECE_PRACTICE_STORE_NAME, history[0].runId, PIECE_PRACTICE_DB_NAME)).toEqual(history[0]);
    expect(fake.get(PIECE_PRACTICE_STORE_NAME, active.runId, PIECE_PRACTICE_DB_NAME)).toEqual(active);
    hold.release();
    await saving;
    expect(acknowledged).toBe(true);
    const records = await reopen();
    expect(records).toHaveLength(8);
    expect(records).toEqual(expect.arrayContaining([...history.slice(1), replacement]));
  });

  it.each(["get", "getAll"])("rolls back a terminal save when its %s request fails", async (method) => {
    const { fake, writer, history, active, replacement, reopen } = await savedHistory();
    fake.requestError = { store: PIECE_PRACTICE_STORE_NAME, method, name: "UnknownError" };
    await expect(writer.save(replacement, active)).rejects.toMatchObject({ name: "UnknownError" });
    const records = await reopen();
    expect(records).toHaveLength(9);
    expect(records).toEqual(expect.arrayContaining([...history, active]));
  });

  it("preserves completed history and the last resumable revision after repeated rejected puts", async () => {
    const { fake, writer, history, active, replacement, reopen } = await savedHistory();
    const checkpoint = { ...active, revision: active.revision + 1 };
    for (const [record, name] of [[checkpoint, "UnknownError"], [replacement, "QuotaExceededError"]] as const) {
      fake.requestError = { store: PIECE_PRACTICE_STORE_NAME, method: "put", name };
      await expect(writer.save(record, active)).rejects.toMatchObject({ name });
    }
    const records = await reopen();
    expect(records).toHaveLength(9);
    expect(records).toEqual(expect.arrayContaining([...history, active]));
    const recovered = selectPiecePracticeRecovery(records);
    expect(recovered.active.map(({ record }) => record)).toEqual([active]);
    expect(recovered.latestCompleted?.record).toEqual(history.at(-1));
  });

  it.each(["commit", "delete"])("rolls back a replacement and its retention deletions on %s failure, then commits both on retry", async (failure) => {
    const { fake, writer, history, active, replacement, reopen } = await savedHistory();
    const { state } = setup();
    const otherActive = createPiecePracticeRun(score, state, 100);
    await writer.save(otherActive);
    const future = { ...history[0], runId: "future-terminal", schemaVersion: 3 };
    fake.set(PIECE_PRACTICE_STORE_NAME, future.runId, future, PIECE_PRACTICE_DB_NAME);
    if (failure === "commit") fake.commitError = "QuotaExceededError";
    else fake.requestError = { store: PIECE_PRACTICE_STORE_NAME, method: "delete", name: "QuotaExceededError" };
    await expect(writer.save(replacement, active)).rejects.toMatchObject({ name: "QuotaExceededError" });
    expect(await reopen()).toEqual(expect.arrayContaining([...history, active, otherActive, future]));

    await writer.save(replacement, active);
    const recovered = await reopen();
    expect(recovered).toHaveLength(10);
    expect(recovered).toEqual(expect.arrayContaining([...history.slice(1), replacement, otherActive, future]));
  });

  it("rejects an out-of-retention terminal write and leaves the active checkpoint recoverable", async () => {
    const { writer, history, active, replacement, reopen } = await savedHistory();
    const older = new Date(Date.parse(DATE) - 1_000).toISOString();
    await expect(writer.save({ ...replacement, completedAt: older }, active)).rejects.toThrow(/recoverable/);
    const records = await reopen();
    expect(records).toHaveLength(9);
    expect(records).toEqual(expect.arrayContaining([...history, active]));
  });
});

describe("competing Piece Practice writers", () => {
  afterEach(() => vi.unstubAllGlobals());
  async function twoTabs() {
    const fake = new FakeImprovIndexedDb();
    vi.stubGlobal("indexedDB", fake.factory);
    const { state, piece } = setup("upper");
    const a = new IndexedDbPiecePracticeRunStore();
    const b = new IndexedDbPiecePracticeRunStore();
    const initial = createPiecePracticeRun(score, state, 100);
    await a.save(initial);
    const load = async (store: IndexedDbPiecePracticeRunStore) => selectPiecePracticeRecovery(await store.list()).active[0].record;
    const [left, right] = await Promise.all([load(a), load(b)]);
    const completed = revisePiecePracticeRun(left, skipCurrentPiecePracticeTarget(piece, state, 160).state, 160);
    const early = revisePiecePracticeRun(left, endPiecePracticeEarly(state, 160), 160);
    const active = revisePiecePracticeRun(right, restartCurrentPiecePracticeMeasure(piece, state, 150), 150);
    return { a, b, left, right, completed, early, active, fake };
  }

  it("rejects conflicting equal revisions instead of acknowledging both tabs", async () => {
    const { a, b, left, right, completed, active } = await twoTabs();
    await a.save(completed, left);
    await expect(b.save(active, right)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await b.list()).toEqual([completed]);
  });

  it.each(["completed", "early"] as const)("preserves %s history against a stale higher active revision", async terminal => {
    const tabs = await twoTabs();
    await tabs.a.save(tabs[terminal], tabs.left);
    const higher = { ...tabs.active, revision: tabs.active.revision + 1 };
    await expect(tabs.b.save(higher, tabs.active)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await tabs.b.list()).toEqual([tabs[terminal]]);
  });

  it.each(["completed", "early"] as const)("commits exactly one of concurrent %s and active checkpoints", async terminal => {
    const tabs = await twoTabs();
    const writes = [tabs.a.save(tabs[terminal], tabs.left), tabs.b.save(tabs.active, tabs.right)];
    const outcomes = await Promise.allSettled(writes);
    expect(outcomes.filter(outcome => outcome.status === "rejected")).toMatchObject([{ reason: { name: "PiecePracticeRunConflict" } }]);
    const winner = outcomes[0].status === "fulfilled" ? tabs[terminal] : tabs.active;
    expect(await tabs.b.list()).toEqual([winner]);
  });
  it("acknowledges exact checkpoint and terminal retries without another write or retention pass", async () => {
    const { a, b, left, right, active, fake } = await twoTabs();
    const { state } = setup("upper");
    await a.save(active, left);
    fake.requestError = { store: PIECE_PRACTICE_STORE_NAME, method: "put", name: "UnknownError" };
    // A delayed retry of the old creation must not fence a later exact retry of the winner.
    await expect(a.save(left)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    await a.save(active, left);
    await b.save(structuredClone(active), right);
    expect(fake.requestError).not.toBeNull();
    fake.requestError = null;
    const ended = revisePiecePracticeRun(active, endPiecePracticeEarly(state, 200), 200);
    await b.save(ended, active);
    fake.requestError = { store: PIECE_PRACTICE_STORE_NAME, method: "getAll", name: "UnknownError" };
    await a.save(structuredClone(ended), active);
    expect(fake.requestError).not.toBeNull();
    fake.requestError = null;
    expect(await b.list()).toEqual([ended]);
  });

  it("compares the actual evidence even when a stale predecessor has the current revision number", async () => {
    const { a, b, left, active } = await twoTabs();
    await a.save(active, left);
    const other = { ...active, checkpoint: left.checkpoint };
    await expect(b.save({ ...other, revision: 3 }, other)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    await expect(b.save(left)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await b.list()).toEqual([active]);
  });

  it("rejects a queued sibling instead of coalescing its success with the winning branch", async () => {
    const { a, left, active, early } = await twoTabs();
    const outcomes = await Promise.allSettled([a.list(), a.save(active, left), a.save(early, left)]);
    expect(outcomes.map(result => result.status)).toEqual(["fulfilled", "fulfilled", "rejected"]);
    expect(await a.list()).toEqual([active]);
  });

  it("preserves a changed recovery card on stale discard and fences updates after intentional discard", async () => {
    const { a, b, left, right, active, completed } = await twoTabs();
    await a.save(active, left);
    await expect(b.discard(right.runId, right)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await b.list()).toEqual([active]);
    await a.discard(active.runId, active);
    await expect(b.save(completed, right)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await b.list()).toEqual([]);
  });

  it("resumes a V1 checkpoint from another handle after the first writer disappears", async () => {
    const fake = new FakeImprovIndexedDb();
    vi.stubGlobal("indexedDB", fake.factory);
    const old = new IndexedDbPiecePracticeRunStore();
    await old.list();
    const initial = createPiecePracticeRun(score, setup("upper").state, 120);
    const legacy = { ...initial, schemaVersion: 1, configuration: { ...initial.configuration, inputConfiguration: undefined },
      checkpoint: { ...initial.checkpoint, inputConfiguration: undefined } };
    fake.set(PIECE_PRACTICE_STORE_NAME, legacy.runId, legacy, PIECE_PRACTICE_DB_NAME);
    const fresh = new IndexedDbPiecePracticeRunStore();
    const [{ record }] = selectPiecePracticeRecovery(await fresh.list()).active;
    const paused = hydratePiecePracticeRun(record, 10_000);
    expect(paused.clockPaused).toBe(true);
    const next = revisePiecePracticeRun(record, resumePiecePracticeClock(paused, 11_000), 11_000);
    await fresh.save(next, record);
    expect(await old.list()).toEqual([next]);
    expect(next).toMatchObject({ schemaVersion: 2, runId: initial.runId, sourceScore: initial.sourceScore });
  });

  describe.each([1, 2])("historical V%s predecessor comparison", schemaVersion => {
    it.each(["absent", "undefined", "populated"])("resumes and retries a parsed snapshot with %s optional fields", async shape => {
      const { fake, a, b, left } = await twoTabs();
      const { inputConfiguration, ...legacyConfig } = left.configuration;
      const checkpoint = { ...left.checkpoint };
      delete checkpoint.attackEvidence;
      delete checkpoint.releaseEvidence;
      delete checkpoint.restartEvidence;
      if (schemaVersion === 1) delete checkpoint.inputConfiguration;
      if (shape === "undefined") Object.assign(checkpoint, { restartEvidence: undefined, attackEvidence: undefined, releaseEvidence: undefined });
      if (shape === "populated") {
        const { piece, state } = setup("upper");
        const attacked = recordPiecePracticeMidiAttack(piece, state, 60, 94, 110, 800);
        const released = recordPiecePracticeMidiRelease(attacked, { midiNumber: 60, encoding: "note-off", releaseVelocity: 24, sourceTimeStampMs: 810 }, 120);
        Object.assign(checkpoint, { attackEvidence: released.attackEvidence, releaseEvidence: released.releaseEvidence, restartEvidence: [] });
      }
      const { annotations: _annotations, ...oldScore } = left.sourceScore;
      void _annotations;
      const raw = { ...left, schemaVersion, checkpoint, configuration: schemaVersion === 1 ? legacyConfig : left.configuration,
        sourceScore: { ...oldScore, schemaVersion: 1 }, importedWith: { originalTitle: left.sourceScore.title } };
      fake.set(PIECE_PRACTICE_STORE_NAME, raw.runId, raw, PIECE_PRACTICE_DB_NAME);
      const [{ record }] = selectPiecePracticeRecovery(await b.list()).active;
      expect(record.schemaVersion).toBe(2);
      expect(record.configuration.inputConfiguration).toEqual(inputConfiguration);
      expect(record.sourceScore).toStrictEqual(raw.sourceScore);
      expect(await a.list()).toStrictEqual([raw]);
      const resumed = resumePiecePracticeClock(hydratePiecePracticeRun(record, 200), 220);
      expect(resumed.restartEvidence).toEqual([]);
      const next = revisePiecePracticeRun(record, resumed, 240);
      // A plausible same-revision predecessor with different evidence must still lose.
      const wrongCheckpoint = { ...record.checkpoint };
      if (shape === "absent") wrongCheckpoint.restartEvidence = undefined;
      else if (shape === "undefined") delete wrongCheckpoint.restartEvidence;
      else wrongCheckpoint.releaseEvidence = wrongCheckpoint.releaseEvidence!.map(item => ({ ...item, releaseVelocity: 25 }));
      const wrongBase = { ...record, checkpoint: wrongCheckpoint };
      expect(parsePiecePracticeRun(wrongBase).ok).toBe(true);
      await expect(b.save(next, wrongBase)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
      expect(await a.list()).toStrictEqual([raw]);
      await b.save(next, record);
      await a.save(structuredClone(next), structuredClone(record));
      expect(await a.list()).toStrictEqual([next]);
      expect(next.sourceScore).toStrictEqual(raw.sourceScore);
      expect(next.checkpoint.attackEvidence).toStrictEqual(checkpoint.attackEvidence);
      expect(next.checkpoint.releaseEvidence).toStrictEqual(checkpoint.releaseEvidence);
    });
  });

  it("keeps every completed performance field and the existing MIDI release prefix immutable", async () => {
    const { a, b, left } = await twoTabs();
    const { piece, state } = setup("upper");
    const attacked = recordPiecePracticeMidiAttack(piece, state, 60, 95, 120, 1000);
    const completed = skipCurrentPiecePracticeTarget(piece, attacked, 160).state;
    const withRelease = recordPiecePracticeMidiRelease(completed, { midiNumber: 60, encoding: "note-off", releaseVelocity: 16 }, 175);
    const stored = { ...revisePiecePracticeRun(left, withRelease, 175), sourceLabel: "original keyboard" };
    await a.save(stored, left);
    const last = recordPiecePracticeMidiRelease(withRelease, { midiNumber: 67, encoding: "note-on-zero", sourceTimeStampMs: 1060 }, 190);
    const append = revisePiecePracticeRun(stored, last, 190);
    const releases = append.checkpoint.releaseEvidence!;
    const attack = append.checkpoint.attackEvidence![0];
    const missingAttack = [...append.checkpoint.attackEvidence!];
    delete missingAttack[0];
    const corruptions = [
      { ...append, checkpoint: { ...append.checkpoint, attackEvidence: missingAttack } },
      { ...append, sourceLabel: "different keyboard" },
      { ...append, completedAt: new Date(0).toISOString() },
      { ...append, sourceScore: { ...append.sourceScore, title: "Changed score" } },
      { ...append, checkpoint: { ...append.checkpoint, attackEvidence: [{ ...attack, attackVelocity: 96 }] } },
      { ...append, checkpoint: { ...append.checkpoint, skipEvidence: [] } },
      { ...append, checkpoint: { ...append.checkpoint, targetTimings: [] } },
      { ...append, checkpoint: { ...append.checkpoint, activeElapsedMs: append.checkpoint.activeElapsedMs + 1 } },
      { ...append, checkpoint: { ...append.checkpoint, releaseEvidence: [{ ...releases[0], releaseVelocity: 18 }, releases[1]] } },
    ];
    for (const candidate of corruptions) {
      expect(parsePiecePracticeRun(candidate).ok).toBe(true);
      await expect(b.save(candidate, stored)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    }
    const hole = [...releases];
    delete hole[1];
    await expect(b.save({ ...append, checkpoint: { ...append.checkpoint, releaseEvidence: hole } }, stored))
      .rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await b.list()).toStrictEqual([stored]);
    await a.save(append, stored);
    await b.save(structuredClone(append), stored);
    expect(await b.list()).toStrictEqual([append]);
  });

  it("permits a genuine final MIDI release but rejects rewritten or reopened terminal evidence", async () => {
    const { a, left, completed, active } = await twoTabs();
    await a.save(completed, left);
    const { state, piece } = setup("upper");
    const finished = skipCurrentPiecePracticeTarget(piece, state, 160).state;
    const release = recordPiecePracticeMidiRelease(finished, { midiNumber: 60, encoding: "note-off", releaseVelocity: 32 }, 170);
    const final = revisePiecePracticeRun(completed, release, 170);
    await a.save(final, completed);
    await expect(a.save({ ...active, revision: 4 }, final)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    await expect(a.save({ ...completed, revision: 4 }, final)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    expect(await a.list()).toEqual([final]);
  });

  it.each([false, true])("checks the original durable base after quota failure, competing update=%s", async competing => {
    const fake = new FakeImprovIndexedDb();
    vi.stubGlobal("indexedDB", fake.factory);
    const a = new IndexedDbPiecePracticeRunStore();
    const b = new IndexedDbPiecePracticeRunStore();
    const { state, piece } = setup("upper");
    const base = createPiecePracticeRun(score, state, 100);
    const history = createPiecePracticeRun(score, endPiecePracticeEarly(state, 110), 110);
    await a.save(history);
    await a.save(base);
    const failed = revisePiecePracticeRun(base, state, 125);
    fake.commitError = "QuotaExceededError";
    await expect(a.save(failed, base)).rejects.toMatchObject({ name: "QuotaExceededError" });
    const winner = revisePiecePracticeRun(base, restartCurrentPiecePracticeMeasure(piece, state, 150), 150);
    if (competing) await b.save(winner, base);
    const latest = revisePiecePracticeRun(failed, endPiecePracticeEarly(state, 200), 200);
    if (competing) await expect(a.save(latest, failed)).rejects.toMatchObject({ name: "PiecePracticeRunConflict" });
    else await a.save(latest, failed);
    const rows = await b.list();
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining([history, competing ? winner : latest]));
  });

});
