import { createContinuousMidiCapture } from "@/features/piece-practice/continuous/continuous-midi";
import { updateInputState, type InputState, type MidiInputInfo, type RawMidiMessage } from "@/lib/midi/midi-transport";
import { maxAttacks } from "@/lib/technique/alignment";
import { assess, envelope, parameters, type Attack, type Calibration, type Prescription } from "@/lib/technique/assessment";
import { buildExercise, type Setup } from "./exercise";

export type Evidence = {
  bytes: readonly number[];
  sequence: number;
  received: number;
  source: number | null;
  at: number;
  reliable: boolean;
};
export type Reason = "Finished" | "Stopped" | "Restarted" | "Input disconnected" | "Left practice" | "Audio interrupted" | "Evidence limit";
export const eventLimit = 2048;

// All times are in ms relative to the start of playing. The metronome supplies
// audio time. Without a clock, use the provider's monotonic receipt timestamp.
export function recorder(input: MidiInputInfo, cutoff: number, held: ReadonlySet<number>, pedals: ReadonlySet<number> = new Set()) {
  const capture = createContinuousMidiCapture(input);
  const evidence: Evidence[] = [];
  const attacks: Attack[] = [];
  const keys = new Map<number, Attack[]>();
  const preparation = { held: new Set(held), pedals: new Set(pedals) };
  let prior: Set<number> | undefined;
  let sequence = -1;
  let unmatched = 0;
  let pedal = false;
  let lastAt = -Infinity;
  function receive(raw: RawMidiMessage, audioMs?: number) {
    const bytes = raw.bytes;
    const source = raw.sourceTimeStampMs;
    if (raw.input.id !== input.id || raw.sequence <= sequence || !Number.isFinite(raw.receivedAtMs) || raw.receivedAtMs < cutoff ||
        (source !== null && source < cutoff) || !bytes || bytes.length !== 3 || raw.dataStatus !== "available" ||
        bytes.some((v, i) => !Number.isInteger(v) || v < 0 || v > (i ? 127 : 255))) return;
    sequence = raw.sequence;
    const kind = bytes[0] >> 4;
    if (kind !== 8 && kind !== 9 && !(kind === 11 && bytes[1] === 64)) return;
    const time = audioMs ?? raw.receivedAtMs - cutoff;
    if (!Number.isFinite(time)) return;
    const age = source === null ? NaN : raw.receivedAtMs - source;
    const trustworthy = age >= -1 && age <= 50;
    // Use one boundary for attacks, releases and CC64. Even a late delivery
    // from the count-in must not turn into a new attack on the downbeat.
    const elapsed = time - (Number.isFinite(age) ? Math.max(0, age) : 0);
    if (audioMs !== undefined && elapsed < -50) {
      if (!prior) updateInputState(preparation, bytes);
      return;
    }
    prior ??= new Set(preparation.held);
    const at = trustworthy ? elapsed : time;
    const note = capture(raw, time / 1000, 0);
    if (evidence.length >= eventLimit || (note && attacks.length >= maxAttacks)) return "full";
    const reliable = trustworthy && at >= lastAt && (!note || at > (attacks.at(-1)?.at ?? -Infinity));
    lastAt = Math.max(lastAt, at);
    evidence.push({ sequence, bytes, source: Number.isFinite(source) ? source : null, received: raw.receivedAtMs, at, reliable });
    if (kind === 11) {
      pedal ||= bytes[2] >= 64;
      return "pedal";
    }
    const id = (bytes[0] & 15) * 128 + bytes[1];
    const queue = keys.get(id) ?? [];
    if (note) {
      const attack: Attack = { midi: note.midi, velocity: note.velocity, at, reliable };
      if (queue.length || prior.has(id)) {
        for (const pending of queue) pending.ambiguous = true;
        attack.ambiguous = true;
      }
      queue.push(attack);
      keys.set(id, queue);
      attacks.push(attack);
      return "attack";
    }
    if (prior.delete(id)) return "release";
    const released = queue.shift();
    if (!released) unmatched++;
    else if (reliable && !released.ambiguous && at > released.at) released.release = at;
    else released.ambiguous = true;
    return "release";
  }
  return { receive, attacks, evidence, details: () => ({
    unmatched, pedal, pedalDown: preparation.pedals.size > 0, held: Array.from(preparation.held),
  }) };
}

export function prepare(setup: Setup, input: MidiInputInfo, calibration: Calibration | null,
  state: InputState, cutoff: number, audioStart: number | null) {
  const exercise = buildExercise(setup);
  if (exercise.error || !input.id || (calibration && input.id !== calibration.input)) throw Error("Check exercise or input");
  const prescription: Prescription = {
    pitches: exercise.targets.map(t => t.midiNumber),
    targets: envelope(setup, exercise.targets.map(t => t.position), calibration),
    calibration, objectives: setup, assessed: setup.feedback !== "off",
    intervalMs: setup.guided ? 60000 / setup.bpm / setup.subdivision : null,
  };
  const capture = recorder(input, cutoff, state.held, state.pedals);
  const started = Date.now();
  const id = crypto.randomUUID();
  function report() { return assess(prescription, capture.attacks); }
  function finish(reason: Reason) {
    const result = report();
    const completed = reason === "Finished" && result.end === exercise.targets.length;
    return {
      id, started, ended: Date.now(), cutoff, audioStart, input, reason, completed, prescription, setup,
      parameters, exercise, result, ...capture.details(),
      attacks: capture.attacks, evidence: capture.evidence,
    };
  }
  return { input, setup, exercise, prescription, report, finish, capture };
}
export type Take = ReturnType<typeof prepare>;
export type PerformanceRecord = ReturnType<Take["finish"]>;
