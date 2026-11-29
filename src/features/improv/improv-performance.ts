import { immutableCopy, type ImprovLoadedTake } from "./improv-library";
import type { RawMidiMessage } from "@/lib/midi/midi-transport";
import type { ImprovTakeControl, ImprovTakeEvent } from "./improv-take";
import { createImprovMusicalClock, createImprovPerformanceFilter } from "./improv-musical-time";

/** A bounded rendering policy, not a change to captured timing or an estimate of performed tempo. */
export const IMPROV_PROJECTION_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;
export type ImprovTimingIssue = Readonly<{ sequence: number | null; reason: string }>;
export type ImprovTimingProjection = Readonly<{
  provenance: "derived-receipt-timing";
  events: readonly Readonly<{ sequence: number; atMs: number; source: "receipt" | "unverified-browser-fallback" | "previous-position"; elapsedMs?: number; paused?: boolean; represented?: boolean }>[];
  steps?: readonly ImprovProjectionStep[];
  elapsedDurationMs?: number; pauseCount?: number;
  durationMs: number; knownEnd: boolean; issues: readonly ImprovTimingIssue[];
}>;
export type ImprovProjectionStep = Readonly<{ atMs: number; control: ImprovTakeControl }> | Readonly<{ atMs: number; event: number; paused: boolean; represented: boolean }>;

/** Shared incremental policy for live display and immutable saved review. */
export function projectImprovEventTiming(event: ImprovTakeEvent, start: number, previous: number,
  issue: (reason: string) => void = () => {}) {
  if (event.timing.sourceValidity !== "valid") issue("invalid-browser-timestamp");
  if (event.timing.sourceTimestampRegressed) issue("regressing-browser-timestamp");
  if (event.timing.receiptTimestampRegressed) issue("regressing-receipt-timestamp");
  let source: ImprovTimingProjection["events"][number]["source"] = "receipt";
  let position = event.raw.receivedAtMs - start;
  if (!Number.isFinite(event.raw.receivedAtMs) || event.raw.receivedAtMs < 0) {
    issue("invalid-receipt-timestamp"); source = "unverified-browser-fallback";
    position = event.raw.sourceTimeStampMs === null ? NaN : event.raw.sourceTimeStampMs - start;
    issue("browser-clock-unverified");
  }
  if (!Number.isFinite(position) || position < 0 || position > IMPROV_PROJECTION_LIMIT_MS) {
    issue("position-unusable-or-outside-limit"); position = previous; source = "previous-position";
  } else if (position < previous) { issue("position-held-in-delivery-order"); position = previous; }
  return { sequence: event.sequence, atMs: position, source };
}

type ProjectedEvent = ImprovTimingProjection["events"][number];
type TimingVisitor = {
  event: (event: ImprovTakeEvent, timing: ProjectedEvent) => void;
  control: (control: ImprovTakeControl, atMs: number) => void;
};

/** Summary and projection consume the same clock/filter decisions in delivery order. */
function* walkTiming(take: ImprovLoadedTake, visitor: TimingVisitor) {
  const start = take.record.capture.start.observation.atMs;
  const issues: ImprovTimingIssue[] = [];
  let previous = 0;
  const musical = createImprovMusicalClock(), filter = createImprovPerformanceFilter();
  const controls = take.record.controls ?? []; let controlIndex = 0;
  const issue = (sequence: number | null, reason: string) => issues.push(Object.freeze({ sequence, reason }));
  const consumeControls = (after: number) => {
    while (controlIndex < controls.length && controls[controlIndex].afterEventSequence <= after) {
      const control = controls[controlIndex++];
      const relative = control.boundary.observation.atMs - start;
      if (!Number.isFinite(relative) || relative < previous || relative > IMPROV_PROJECTION_LIMIT_MS) issue(null, "control-position-held-in-order");
      else previous = relative;
      const atMs = musical.control(control, previous);
      if (control.kind === "pause") filter.pause();
      visitor.control(control, atMs);
    }
  };
  for (const chunk of take.chunks) {
    for (const event of chunk.events) {
      consumeControls(event.sequence - 1);
      const projected = projectImprovEventTiming(event, start, previous, reason => issue(event.sequence, reason));
      previous = projected.atMs;
      if (take.record.schemaVersion === 2) {
        const atMs = musical.position(previous), paused = musical.paused();
        const decoded = decodeImprovMessage(event.raw);
        const represented = decoded.kind === "channel" ? filter.accept(decoded.bytes, paused) : !paused;
        visitor.event(event, { ...projected, atMs, elapsedMs: previous, paused, represented });
      } else visitor.event(event, projected);
    }
    yield;
  }
  consumeControls(take.record.committedEventWatermark);
  const terminal = take.record.capture.terminal?.boundary;
  const fullPrefix = take.record.committedEventWatermark === take.record.capture.eventWatermark
    && take.record.connections.length === take.record.capture.connectionCount
    && (take.record.committedControlWatermark ?? 0) === (take.record.capture.controlCount ?? 0);
  const end = terminal ? terminal.observation.atMs - start : NaN;
  const knownEnd = ["completed", "interrupted"].includes(take.record.status) && fullPrefix && !!terminal
    && terminal.contextMatchesStart && terminal.validity === "valid" && end >= 0 && end <= IMPROV_PROJECTION_LIMIT_MS;
  if (!knownEnd) issue(null, "unknown-end-use-durable-prefix");
  if (knownEnd && previous > end) issue(null, "delivered-events-after-observed-end");
  const elapsedDurationMs = knownEnd ? Math.max(previous, end) : previous;
  return { durationMs: take.record.schemaVersion === 2 ? musical.position(elapsedDurationMs) : elapsedDurationMs,
    knownEnd, issues: Object.freeze(issues), elapsedDurationMs, pauseCount: controls.filter(c => c.kind === "pause").length };
}

export function finishImprovChunks<T>(chunks: Generator<void, T>): T {
  let step = chunks.next();
  while (!step.done) step = chunks.next();
  return step.value;
}

export function projectImprovTiming(take: ImprovLoadedTake): ImprovTimingProjection {
  const events: ProjectedEvent[] = [], steps: ImprovProjectionStep[] = [];
  const timing = finishImprovChunks(walkTiming(take, {
    event(event, projected) {
      events.push(projected);
      if (projected.paused !== undefined) steps.push({ atMs: projected.atMs, event: event.sequence - 1, paused: projected.paused, represented: projected.represented! });
    },
    control(control, atMs) { steps.push({ atMs, control }); },
  }));
  return immutableCopy({ provenance: "derived-receipt-timing", events, durationMs: timing.durationMs, knownEnd: timing.knownEnd,
    issues: timing.issues, ...(take.record.schemaVersion === 2 ? { steps, elapsedDurationMs: timing.elapsedDurationMs, pauseCount: timing.pauseCount } : {}) });
}

export type ImprovDecodedMessage = Readonly<{
  kind: "channel" | "sysex" | "unsupported" | "malformed" | "missing";
  bytes: readonly number[]; channel: number | null; command: number | null;
}>;
/** Interpretation is separate from the raw journal; no normalization of velocity-zero encodings. */
export function decodeImprovMessage(raw: Pick<RawMidiMessage, "bytes" | "dataStatus">): ImprovDecodedMessage {
  const bytes = raw.bytes ?? [];
  const result = (kind: ImprovDecodedMessage["kind"], channel: number | null = null, command: number | null = null) => ({ kind, bytes, channel, command });
  if (raw.dataStatus !== "available" || raw.bytes === null) return result("missing");
  if (!bytes.length || bytes.some((v) => !Number.isInteger(v) || v < 0 || v > 255) || bytes[0] < 128) return result("malformed");
  const status = bytes[0];
  if (status < 240) {
    const command = status & 0xf0;
    const length = command === 0xc0 || command === 0xd0 ? 2 : 3;
    if (bytes.length !== length || bytes.slice(1).some((v) => v > 127)) return result("malformed");
    return result("channel", status & 15, command);
  }
  if (status === 0xf0) {
    return result(bytes.length >= 2 && bytes.at(-1) === 0xf7 && bytes.slice(1, -1).every((v) => v < 128) ? "sysex" : "malformed");
  }
  // System common/realtime bytes aren't channel events or SMF meta events (0xff is reset here).
  return result("unsupported");
}

/** Each yield ends a durable event chunk. Review can build its staff from the same traversal. */
export function* summarizeImprovChunks(take: ImprovLoadedTake, staff?: {
  append: (event: ImprovTakeEvent) => void;
  control: (control: ImprovTakeControl) => void;
}) {
  const held = new Map<number, { count: number; onset: number | null }>();
  const pairs: number[] = [], gaps: number[] = [];
  let observedEvents = 0, attacks = 0, pedalEvents = 0, repeatedOverlappingAttacks = 0;
  let unmatchedReleases = 0, keyDown = 0, maximumKeyDownPolyphony = 0, pauseCutoffAttacks = 0;
  let lowestPitch = 127, highestPitch = 0, minVelocity = 127, maxVelocity = 0, velocitySum = 0;
  let previousAttack: number | null = null;
  const timing = yield* walkTiming(take, {
    control(control) {
      staff?.control(control);
      if (control.kind === "pause") { pauseCutoffAttacks += keyDown; held.clear(); keyDown = 0; }
    },
    event(event, projected) {
      observedEvents++;
      staff?.append(event);
      if (projected.represented === false) return;
      const decoded = decodeImprovMessage(event.raw);
      if (decoded.kind !== "channel") return;
      const [, pitch, velocity] = decoded.bytes;
      if (decoded.command === 0xb0 && pitch === 64) pedalEvents++;
      const key = decoded.channel! * 128 + pitch;
      const at = take.record.schemaVersion === 2 ? projected.atMs : event.raw.receivedAtMs;
      const valid = event.timing.receiptValidity === "valid" && !event.timing.receiptTimestampRegressed;
      if (decoded.command === 0x90 && velocity > 0) {
        attacks++;
        lowestPitch = Math.min(lowestPitch, pitch); highestPitch = Math.max(highestPitch, pitch);
        minVelocity = Math.min(minVelocity, velocity); maxVelocity = Math.max(maxVelocity, velocity); velocitySum += velocity;
        if (previousAttack !== null) gaps.push(projected.atMs - previousAttack);
        previousAttack = projected.atMs;
        const group = held.get(key);
        // Once attacks overlap, every remaining FIFO pairing is ambiguous until the key drains.
        if (group) { repeatedOverlappingAttacks++; group.count++; group.onset = null; }
        else held.set(key, { count: 1, onset: valid ? at : null });
        keyDown++; maximumKeyDownPolyphony = Math.max(maximumKeyDownPolyphony, keyDown);
      } else if (decoded.command === 0x80 || (decoded.command === 0x90 && velocity === 0)) {
        const group = held.get(key);
        if (!group) { unmatchedReleases++; return; }
        keyDown--;
        if (group.onset !== null && valid && at >= group.onset) pairs.push(at - group.onset);
        if (--group.count === 0) held.delete(key);
      }
    },
  });
  return Object.freeze({ provenance: "derived-descriptive-summary", observedEvents,
    observedBoundaryDurationMs: timing.knownEnd ? take.record.capture.terminal!.boundary.observation.atMs - take.record.capture.start.observation.atMs : null,
    projectedDurationMs: timing.durationMs, pauseCount: timing.pauseCount, noteAttacks: attacks,
    lowestPitch: attacks ? lowestPitch : null, highestPitch: attacks ? highestPitch : null,
    velocity: Object.freeze({ minimum: attacks ? minVelocity : null, maximum: attacks ? maxVelocity : null, mean: attacks ? velocitySum / attacks : null }),
    pedalEvents, repeatedOverlappingAttacks, maximumKeyDownPolyphony, unmatchedReleases, unreleasedAttacks: keyDown, pauseCutoffAttacks,
    unambiguousReceiptPairedDurationsMs: Object.freeze(pairs), projectedInterAttackGapsMs: Object.freeze(gaps), timingIssues: timing.issues });
}

export function summarizeImprovTake(take: ImprovLoadedTake) {
  return finishImprovChunks(summarizeImprovChunks(take));
}
