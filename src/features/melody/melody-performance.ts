import type { MelodyPerformanceClock } from "./melody-clock";
import type { MelodyExercise } from "./melody-types";

export type MelodyInputSource = "midi" | "virtual";
// At most 12 expected attacks in the supported two-measure generator. Bound both
// the retained input and the alignment matrix (13 × 20,001 cells).
export const MELODY_MAX_CAPTURED_ATTACKS = 20_000;

export type MelodyPerformedAttack = Readonly<{
  id: string;
  midiNumber: number;
  attackVelocity?: number;
  source: MelodyInputSource;
  audioTimeSeconds: number;
  relativeTimeMs: number;
  sequenceIndex: number;
}>;

export type MelodyPerformanceRecorder = Readonly<{
  exercise: MelodyExercise;
  recordAttack: (midiNumber: number, source: MelodyInputSource, attackVelocity?: number) => MelodyPerformedAttack | null;
  getAttacks: () => readonly MelodyPerformedAttack[];
  finish: () => readonly MelodyPerformedAttack[];
  readonly exceededLimit: boolean;
  getLockedSource: () => MelodyInputSource | null;
  reset: () => void;
}>;

type MelodyCaptureClock = Pick<
  MelodyPerformanceClock,
  "performanceStartedAtSeconds" | "evaluationEndsAtSeconds" | "nowSeconds"
>;

export function createMelodyPerformanceRecorder(
  exercise: MelodyExercise,
  clock: MelodyCaptureClock,
): MelodyPerformanceRecorder {
  let attacks: MelodyPerformedAttack[] = [];
  let finished = false;
  let exceededLimit = false;
  let lockedSource: MelodyInputSource | null = null;
  // Preparation is visual/audio guidance only, never a performed attack.
  const captureStartsAtSeconds = clock.performanceStartedAtSeconds;

  const finish = () => {
    if (!finished) {
      Object.freeze(attacks);
      finished = true;
    }
    return attacks;
  };
  return Object.freeze({
    exercise,
    recordAttack(midiNumber, source, attackVelocity) {
      if (finished) return null;
      const audioTimeSeconds = clock.nowSeconds();
      if (audioTimeSeconds < captureStartsAtSeconds || audioTimeSeconds >= clock.evaluationEndsAtSeconds) return null;
      if (lockedSource !== null && lockedSource !== source) return null;
      if (attacks.length === MELODY_MAX_CAPTURED_ATTACKS) {
        exceededLimit = true;
        finish();
        return null;
      }
      if (lockedSource === null) lockedSource = source;
      const sequenceIndex = attacks.length;
      const attack = Object.freeze({
        id: `${exercise.id}-performed-${sequenceIndex}`,
        midiNumber,
        ...(attackVelocity === undefined ? {} : { attackVelocity }),
        source,
        audioTimeSeconds,
        relativeTimeMs: (audioTimeSeconds - clock.performanceStartedAtSeconds) * 1000,
        sequenceIndex,
      });
      attacks.push(attack);
      return attack;
    },
    getAttacks: () => finished ? attacks : Object.freeze([...attacks]),
    finish,
    get exceededLimit() { return exceededLimit; },
    getLockedSource: () => lockedSource,
    reset() {
      attacks = [];
      finished = false;
      exceededLimit = false;
      lockedSource = null;
    },
  });
}
