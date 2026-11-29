import { describe, expect, it } from "vitest";
import { decodeImprovMessage, IMPROV_PROJECTION_LIMIT_MS, projectImprovTiming, summarizeImprovTake } from "./improv-performance";
import { pausePerformanceFixture, pauseSteps, performanceFixture } from "./improv-test-fixture";

describe("separate Improv timing projection", () => {
  it("uses receipt time from Start and retains leading/trailing gaps and delivery order", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 200 }, { receivedAtMs: 200 }, { receivedAtMs: 450 }], { end: 1000 });
    expect(projectImprovTiming(loaded)).toMatchObject({ durationMs: 900, knownEnd: true,
      events: [{ sequence: 1, atMs: 100, source: "receipt" }, { sequence: 2, atMs: 100 }, { sequence: 3, atMs: 350 }] });
    expect(loaded.chunks[0].events.map((e) => e.raw.receivedAtMs)).toEqual([200, 200, 450]);
  });
  it("flags regressing source/receipt clocks while holding projected delivery order", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 300, sourceTimeStampMs: 290 }, { receivedAtMs: 250, sourceTimeStampMs: 240 }]);
    const timing = projectImprovTiming(loaded);
    expect(timing.events.map((e) => e.atMs)).toEqual([200, 200]);
    expect(timing.issues.map((i) => i.reason)).toContain("position-held-in-delivery-order");
    expect(timing.issues.map((i) => i.reason)).toContain("regressing-browser-timestamp");
    expect(loaded.chunks[0].events[1].raw.receivedAtMs).toBe(250);
  });
  it("uses explicitly uncertain browser fallback, then previous position for unusable times", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: NaN, sourceTimeStampMs: 200 }, { receivedAtMs: Infinity, sourceTimeStampMs: null },
      { receivedAtMs: -1, sourceTimeStampMs: -Infinity }, { receivedAtMs: IMPROV_PROJECTION_LIMIT_MS + 101 }]);
    const result = projectImprovTiming(loaded);
    expect(result.events.map((e) => e.atMs)).toEqual([100, 100, 100, 100]);
    expect(result.events[0].source).toBe("unverified-browser-fallback");
    expect(result.issues.map((i) => i.reason)).toContain("browser-clock-unverified");
  });
  it("projects before-Start evidence explicitly without discarding it", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 50 }]);
    expect(projectImprovTiming(loaded).events[0].atMs).toBe(0);
    expect(loaded.chunks[0].events[0].raw.receivedAtMs).toBe(50);
  });
  it("does not truncate delivered evidence beyond a terminal observation", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 700 }], { end: 500 });
    expect(projectImprovTiming(loaded)).toMatchObject({ durationMs: 600, issues: [{ sequence: null, reason: "delivered-events-after-observed-end" }] });
  });
  it.each(["incomplete", "recording"] as const)("ends %s projection at the durable prefix without claiming a Stop", async (mode) => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 200 }, { receivedAtMs: 800 }], { mode, committedCount: 1 });
    expect(projectImprovTiming(loaded)).toMatchObject({ knownEnd: false, durationMs: 100 });
    expect(loaded.record.capture.terminal).toBeNull();
  });
  it("ignores invalid/mismatched terminal clock domains", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 200 }], { end: NaN });
    expect(projectImprovTiming(loaded)).toMatchObject({ knownEnd: false, durationMs: 100 });
  });
  it("keeps empty completed take duration", async () => {
    expect(projectImprovTiming((await performanceFixture([], { end: 2000 })).loaded)).toMatchObject({ events: [], durationMs: 1900, knownEnd: true });
  });
  it("a terminal from another owner/clock cannot supply a trusted end", async () => {
    const { loaded } = await performanceFixture([{ receivedAtMs: 200 }]); const changed = structuredClone(loaded);
    const terminal = changed.record.capture.terminal!;
    Reflect.set(terminal.boundary, "contextMatchesStart", false);
    Reflect.set(terminal.boundary.observation.context, "clockId", "different-document");
    expect(projectImprovTiming(changed)).toMatchObject({ knownEnd: false, durationMs: 100 });
  });
});

describe("raw-compatible message interpretation", () => {
  it.each([[0x91, 60, 0], [0x81, 60, 30], [0xb9, 64, 45], [0xc2, 12], [0xd3, 100], [0xe4, 0, 64]])("preserves channel bytes %j", (...bytes) => {
    const result = decodeImprovMessage({ bytes, dataStatus: "available" }); expect(result.kind).toBe("channel"); expect(result.bytes).toEqual(bytes); expect(result.channel).toBe(bytes[0] & 15);
  });
  it.each([[], [0x90, 60], [0x90, 60, 128], [0xc0, 1, 2], [NaN], [0x90, -1, 1], [0xf0, 1]])("identifies malformed bytes %j", (...bytes) => {
    expect(decodeImprovMessage({ bytes, dataStatus: "available" }).kind).toBe("malformed");
  });
  it("distinguishes complete SysEx, reset, missing and unreadable data", () => {
    expect(decodeImprovMessage({ bytes: [0xf0, 0x7d, 1, 0xf7], dataStatus: "available" }).kind).toBe("sysex");
    expect(decodeImprovMessage({ bytes: [0xff], dataStatus: "available" }).kind).toBe("unsupported");
    expect(decodeImprovMessage({ bytes: null, dataStatus: "unreadable" }).kind).toBe("missing");
  });
});

describe("bounded descriptive review without grading", () => {
  it("recovers reliable pairs only after the last ambiguous attack on that channel drains", async () => {
    const attacks = Array.from({ length: 300 }, () => ({ bytes: [0x90, 60, 90] }));
    const releases = Array.from({ length: 299 }, () => ({ bytes: [0x90, 60, 0] }));
    const { loaded } = await performanceFixture([...attacks, ...releases,
      { bytes: [0x91, 60, 20] }, { bytes: [0x90, 60, 80] }, { bytes: [0x81, 60, 0] },
      { bytes: [0x80, 60, 0] }, { bytes: [0x80, 60, 0] }, { bytes: [0x80, 60, 0] },
      { bytes: [0x90, 60, 40] }, { bytes: [0x80, 60, 0] }], { end: 10_000 });
    const summary = summarizeImprovTake(loaded);
    expect(summary).toMatchObject({ noteAttacks: 303, maximumKeyDownPolyphony: 300, repeatedOverlappingAttacks: 300,
      unambiguousReceiptPairedDurationsMs: [20, 10], unmatchedReleases: 1, unreleasedAttacks: 0 });
    expect(summary.projectedInterAttackGapsMs).toHaveLength(302);
  });

  it("keeps per-key FIFO duration evidence on a seeded mixed-channel stream across a pause", async () => {
    let seed = 37;
    const choose = (count: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor(seed / 2 ** 32 * count);
    };
    const messages = Array.from({ length: 600 }, (_, i) => {
      const command = [0x80, 0x90, 0x90, 0xb0][choose(4)], channel = choose(4);
      return { atMs: 110 + i * 10, bytes: [command + channel, command === 0xb0 ? 64 : 59 + choose(4), choose(128)] };
    });
    const controls = pauseSteps(3000, 3100);
    const { loaded } = await pausePerformanceFixture([...messages.slice(0, 290), ...controls.slice(0, 2),
      ...messages.slice(290, 300), ...controls.slice(2), ...messages.slice(300)]);
    const timing = projectImprovTiming(loaded);
    const queues = new Map<number, { at: number; ambiguous: boolean }[]>();
    const events = loaded.chunks.flatMap(chunk => chunk.events);
    const pairs: number[] = [], gaps: number[] = [];
    let last: number | null = null, repeated = 0, unmatched = 0, held = 0, cutoffs = 0;
    for (const step of timing.steps!) {
      if ("control" in step) {
        if (step.control.kind === "pause") { cutoffs += held; held = 0; queues.clear(); }
        continue;
      }
      if (!step.represented) continue;
      const [status, pitch, velocity] = events[step.event].raw.bytes!;
      const cmd = status & 0xf0, key = (status & 15) * 128 + pitch;
      const queue = queues.get(key) ?? [];
      if (cmd === 0x90 && velocity > 0) {
        if (queue.length) { repeated++; for (const previous of queue) previous.ambiguous = true; }
        queue.push({ at: step.atMs, ambiguous: queue.length > 0 }); queues.set(key, queue); held++;
        if (last !== null) gaps.push(step.atMs - last);
        last = step.atMs;
      } else if (cmd === 0x80 || cmd === 0x90) {
        const oldest = queue.shift();
        if (!oldest) unmatched++;
        else { held--; if (!oldest.ambiguous) pairs.push(step.atMs - oldest.at); }
      }
    }
    expect(summarizeImprovTake(loaded)).toMatchObject({ unambiguousReceiptPairedDurationsMs: pairs,
      projectedInterAttackGapsMs: gaps, repeatedOverlappingAttacks: repeated, unmatchedReleases: unmatched,
      unreleasedAttacks: held, pauseCutoffAttacks: cutoffs });
  });
  it("counts attacks, velocities, channel-aware key-down polyphony, pedal observations and valid pairs", async () => {
    const { loaded } = await performanceFixture([
      { bytes: [0x90, 60, 80], receivedAtMs: 200 }, { bytes: [0x91, 64, 100], receivedAtMs: 200 },
      { bytes: [0xb0, 64, 44], receivedAtMs: 210 }, { bytes: [0x90, 60, 0], receivedAtMs: 300 }, { bytes: [0x81, 64, 12], receivedAtMs: 350 },
    ]);
    expect(summarizeImprovTake(loaded)).toMatchObject({ noteAttacks: 2, lowestPitch: 60, highestPitch: 64,
      velocity: { minimum: 80, maximum: 100, mean: 90 }, pedalEvents: 1, maximumKeyDownPolyphony: 2,
      unambiguousReceiptPairedDurationsMs: [100, 150], projectedInterAttackGapsMs: [0], observedBoundaryDurationMs: 400, unreleasedAttacks: 0 });
    expect(summarizeImprovTake(loaded)).not.toHaveProperty("accuracy");
  });
  it("excludes ambiguous same-pitch durations, retains unmatched and repeated evidence", async () => {
    const { loaded } = await performanceFixture([{ bytes: [0x90, 60, 1] }, { bytes: [0x90, 60, 127] }, { bytes: [0x80, 60, 5] },
      { bytes: [0x80, 61, 3] }, { bytes: [0xb0, 64, 64] }, { bytes: [0xb0, 64, 64] }]);
    expect(summarizeImprovTake(loaded)).toMatchObject({ repeatedOverlappingAttacks: 1, unmatchedReleases: 1, unreleasedAttacks: 1,
      unambiguousReceiptPairedDurationsMs: [], pedalEvents: 2 });
  });
  it("uses null for unknown duration and pitch/velocity observations in empty incomplete takes", async () => {
    expect(summarizeImprovTake((await performanceFixture([], { mode: "incomplete" })).loaded)).toMatchObject({ observedBoundaryDurationMs: null, lowestPitch: null, velocity: { mean: null }, noteAttacks: 0 });
  });
});
