import { describe, expect, it } from "vitest";
import { generateMelodyExercise } from "./melody-generator";
import { createMelodyPerformanceRecorder, MELODY_MAX_CAPTURED_ATTACKS } from "./melody-performance";
import { evaluateMelodyAttempt } from "./melody-scoring";
import { DEFAULT_MELODY_SETTINGS } from "./melody-types";

function setup() {
  const exercise = generateMelodyExercise(DEFAULT_MELODY_SETTINGS, "capture");
  let now = 9;
  const recorder = createMelodyPerformanceRecorder(exercise, {
    performanceStartedAtSeconds: 10,
    evaluationEndsAtSeconds: 14.5,
    nowSeconds: () => now,
  });
  return { exercise, recorder, setNow: (value: number) => { now = value; } };
}

describe("Melody performance recorder", () => {
  it("ignores preparatory lead-in input without claiming a source", () => {
    const { exercise, recorder } = setup();
    expect(recorder.recordAttack(60, "midi")).toBeNull();
    expect(recorder.getLockedSource()).toBeNull();
    expect(recorder.getAttacks()).toEqual([]);
    expect(evaluateMelodyAttempt(exercise, recorder.getAttacks()).extras).toEqual([]);
  });

  it("ignores every preparatory attack, even within the former early window, without claiming a source", () => {
    const { recorder, setNow } = setup();
    for (const time of [9.25, 9.5, 9.999999]) {
      setNow(time);
      expect(recorder.recordAttack(60, "midi")).toBeNull();
    }
    expect(recorder.getLockedSource()).toBeNull();
    expect(recorder.getAttacks()).toEqual([]);
    setNow(10);
    expect(recorder.recordAttack(60, "virtual")?.relativeTimeMs).toBe(0);
  });

  it("ignores a first-note pitch before the valid early window", () => {
    const { exercise, recorder, setNow } = setup();
    setNow(9.249);

    expect(recorder.recordAttack(exercise.expectedAttacks[0]!.midiNumber, "virtual")).toBeNull();
    expect(recorder.getLockedSource()).toBeNull();
    const result = evaluateMelodyAttempt(exercise, recorder.getAttacks());
    expect(result.attacks[0]?.status).toBe("missing");
    expect(result.extraAttackCount).toBe(0);
  });

  it("evaluates a wrong pitch inside the first-note window instead of discarding it", () => {
    const { exercise, recorder, setNow } = setup();
    setNow(10);
    const attack = recorder.recordAttack(exercise.expectedAttacks[0]!.midiNumber + 1, "virtual");

    expect(recorder.getLockedSource()).toBe("virtual");
    expect(evaluateMelodyAttempt(exercise, recorder.getAttacks()).attacks[0]).toMatchObject({
      status: "wrong-pitch",
      performedAttack: attack,
    });
  });

  it("accepts the performance origin and evaluation tail but excludes the evaluation end", () => {
    const { recorder, setNow } = setup();
    setNow(10);
    expect(recorder.recordAttack(60, "midi")?.relativeTimeMs).toBe(0);
    setNow(14.499);
    expect(recorder.recordAttack(62, "midi")?.relativeTimeMs).toBeCloseTo(4499);
    setNow(14.5);
    expect(recorder.recordAttack(64, "midi")).toBeNull();
  });

  it("locks to the first valid source and never merges the other source", () => {
    const { recorder, setNow } = setup();
    setNow(10.1);
    expect(recorder.recordAttack(60, "virtual")).not.toBeNull();
    expect(recorder.getLockedSource()).toBe("virtual");
    expect(recorder.recordAttack(62, "midi")).toBeNull();
    expect(recorder.getAttacks().map(({ midiNumber }) => midiNumber)).toEqual([60]);
  });

  it("creates deterministic sequence identities and immutable snapshots", () => {
    const { exercise, recorder, setNow } = setup();
    setNow(10.25);
    const first = recorder.recordAttack(60, "midi")!;
    setNow(10.5);
    const second = recorder.recordAttack(62, "midi")!;
    expect([first.id, second.id]).toEqual([`${exercise.id}-performed-0`, `${exercise.id}-performed-1`]);
    expect([first.sequenceIndex, second.sequenceIndex]).toEqual([0, 1]);
    expect(first.audioTimeSeconds).toBe(10.25);
    expect(first.relativeTimeMs).toBe(250);
    const snapshot = recorder.getAttacks();
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
  });

  it("reset clears attacks, identity sequence, and source lock", () => {
    const { exercise, recorder, setNow } = setup();
    setNow(10);
    recorder.recordAttack(60, "midi");
    recorder.reset();
    expect(recorder.getAttacks()).toEqual([]);
    expect(recorder.getLockedSource()).toBeNull();
    expect(recorder.recordAttack(64, "virtual")?.id).toBe(`${exercise.id}-performed-0`);
  });

  it("preserves simultaneous and repeated attacks, velocity, order and independent snapshots at capacity", () => {
    const { exercise, recorder, setNow } = setup();
    const evidence = Array.from({ length: MELODY_MAX_CAPTURED_ATTACKS }, (_, sequenceIndex) => {
      const audioTimeSeconds = 10 + Math.floor(sequenceIndex / 4) / 2000;
      return { sequenceIndex, id: `${exercise.id}-performed-${sequenceIndex}`, source: "midi" as const,
        audioTimeSeconds, relativeTimeMs: (audioTimeSeconds - 10) * 1000,
        midiNumber: 60 + sequenceIndex % 3, attackVelocity: 1 + sequenceIndex % 127 };
    });
    setNow(10);
    recorder.recordAttack(60, "midi", 1);
    const firstOnly = recorder.getAttacks();
    for (const note of evidence.slice(1)) {
      setNow(note.audioTimeSeconds);
      recorder.recordAttack(note.midiNumber, "midi", note.attackVelocity);
    }
    expect(firstOnly).toEqual(evidence.slice(0, 1));
    expect(recorder.recordAttack(70, "virtual")).toBeNull();
    setNow(14.5);
    expect(recorder.recordAttack(70, "midi")).toBeNull();
    expect(recorder.exceededLimit).toBe(false);
    setNow(14.49);
    expect(recorder.recordAttack(70, "midi")).toBeNull();
    expect(recorder.exceededLimit).toBe(true);
    const sealed = recorder.finish();
    expect(sealed).toEqual(evidence);
    expect(Object.isFrozen(sealed)).toBe(true);
    expect(sealed.every(Object.isFrozen)).toBe(true);
    expect(recorder.recordAttack(84, "midi")).toBeNull();
    expect(recorder.finish()).toBe(sealed);
    recorder.reset();
    expect(recorder.exceededLimit).toBe(false);
    expect(recorder.recordAttack(84, "virtual")).toMatchObject({ sequenceIndex: 0, source: "virtual" });
    expect(sealed).toHaveLength(MELODY_MAX_CAPTURED_ATTACKS);
  });
});
