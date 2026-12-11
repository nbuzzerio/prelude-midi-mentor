import { describe, expect, it, vi } from "vitest";
import { projectContinuousPassage } from "@/features/piece-practice/continuous/continuous-projection";
import type { ContinuousAttempt } from "@/features/piece-practice/continuous/continuous-types";
import { lessonV1 } from "./curriculum-v1";
import { JournalWriter } from "./journal";
import { begin, emptyJournal, exerciseToken, gradeTarget, leaveExercise, recordReading, repeat, updateResult } from "./session";

const today = "2026-12-10T12:00:00.000Z", later = "2027-02-18T12:00:00.000Z";
const fresh = () => begin(emptyJournal(), "first", today);
describe("Daily Fundamentals session lifecycle", () => {
  it("preserves all four outcomes and unattempted material without penalizing it", () => {
    let state = fresh();
    const first = lessonV1(0).assignments[0];
    for (const [i, t] of first.targets.entries()) state = gradeTarget(state, "first/0", first, i, new Set(t.notes.map(n => n.midiNumber)));
    state = leaveExercise(state, "first/0", false, today);
    const second = lessonV1(0).assignments[1];
    state = gradeTarget(state, "first/1", second, 0, new Set([60]));
    state = updateResult(state, "first/1", r => ({ ...r, elapsedMs: 120000 }));
    state = leaveExercise(state, "first/1", false, today);
    state = leaveExercise(state, "first/2", true, later);
    expect(state.position).toBe(0);
    const attempt = state.history[0];
    expect(attempt.results.map(r => r.outcome)).toEqual(["Completed", "Moved on", "Interrupted", "Not attempted"]);
    expect(attempt.results.map(r => r.earned)).toEqual([15,1,0,0]);
    expect(attempt.results[3].elapsedMs).toBe(0);
    state = begin(state, "another", later);
    expect(state.history[0]).toEqual(attempt);
    expect(state.active?.results[0].earned).toBe(0);
  });
  it("checks the precise allowance boundary and accepts MIDI after unlimited extra time", () => {
    let state = updateResult(fresh(), "first/0", r => ({ ...r, elapsedMs: 119999 }));
    expect(leaveExercise(state, "first/0", false, today)).toBe(state);
    state = updateResult(state, "first/0", r => ({ ...r, elapsedMs: 120000 }));
    expect(leaveExercise(state, "first/0", false, today).active?.index).toBe(1);
    state = updateResult(state, "first/0", r => ({ ...r, elapsedMs: 3_600_000 }));
    state = gradeTarget(state, "first/0", lessonV1(0).assignments[0], 0, new Set([60]));
    expect(state.active?.results[0]).toMatchObject({ earned: 1, outcome: "Active", elapsedMs: 3_600_000 });
  });
  it("rejects stale callbacks, repeated answers and duplicate transitions", () => {
    let state = fresh();
    const a = lessonV1(0).assignments[0];
    state = gradeTarget(state, "first/0", a, 0, new Set([60]));
    expect(gradeTarget(state, "first/0", a, 0, new Set([60]))).toBe(state);
    expect(begin(state, "again", later)).toBe(state);
    state = updateResult(state, "first/0", r => ({ ...r, elapsedMs: 120000 }));
    state = leaveExercise(state, "first/0", false, today);
    expect(leaveExercise(state, "first/0", false, today)).toBe(state);
    expect(gradeTarget(state, "first/0", a, 1, new Set([62]))).toBe(state);
    state = leaveExercise(state, "first/1", true, today);
    expect(leaveExercise(state, "first/1", true, today)).toBe(state);
  });
  it("advances across every week, handles gaps between visits and explicitly repeats with intact history", () => {
    let state = emptyJournal();
    for (let i = 0; i < 28; i++) {
      state = begin(state, String(i), i % 2 ? today : later);
      expect(state.active?.position).toBe(i);
      for (let e = 0; e < 4; e++) {
        const token = exerciseToken(state.active!);
        state = updateResult(state, token, r => ({ ...r, elapsedMs: 240000 }));
        state = leaveExercise(state, token, false, later);
      }
      expect(state.active).toBeNull();
      expect(state.history[i].results.every(r => r.outcome === "Moved on" && r.earned === 0)).toBe(true);
    }
    expect(begin(state, "29", later)).toBe(state);
    const repeated = begin(repeat(state), "new-cycle", later);
    expect(repeated.active).toMatchObject({ position: 0, cycle: 2 });
    expect(repeated.history).toEqual(state.history);
  });
  it("retains interrupted reading evidence, deduplicates checkpoints, and requires two played readings", () => {
    const a = lessonV1(0).assignments[3], score = a.score!;
    const passage = projectContinuousPassage(score, 0, 1, 60);
    let state = fresh();
    for (let i = 0; i < 3; i++) {
      state = updateResult(state, "first/" + i, r => ({ ...r, elapsedMs: 120000 }));
      state = leaveExercise(state, "first/" + i, false, today);
    }
    const input = { id: "keys", name: "Piano" };
    const base: ContinuousAttempt = { version: 1, passage, id: "reading", revision: 0, status: "started", startedAt: today, endedAt: null,
      input, performanceStartedAt: today, observedThroughMs: 1250, reason: null, terminalSaveAttempts: 0, assessment: null,
      attacks: [{ id: 1, midi: 60, channel: 0, velocity: 88, timeMs: 0, sourceTimeStampMs: 0, receivedAtMs: 0, audioTimeSeconds: 0, uncertaintyMs: 5, input, source: "physical-midi" }] };
    state = recordReading(state, "first/3", a, base);
    expect(state.active!.results[3].readings[0]).toMatchObject({ matched: 1, onTime: 1, finished: false });
    state = recordReading(state, "first/3", a, { ...base, status: "interrupted", revision: 1 });
    expect(recordReading(state, "first/3", a, base)).toBe(state);
    state = recordReading(state, "first/3", a, { ...base, id: "silent", status: "completed", attacks: [] });
    expect(state.active!.results[3].earned).toBe(0);
    for (const id of ["played-1","played-2"]) state = recordReading(state, "first/3", a, { ...base, id, status: "completed", observedThroughMs: passage.durationMs });
    expect(state.active!.results[3]).toMatchObject({ earned: 2, outcome: "Completed" });
    expect(state.active!.results[3].readings).toHaveLength(4);
    expect(leaveExercise(state, "first/3", false, today).position).toBe(1);
  });
});

describe("journal durability", () => {
  it("recovers the newest visible answer when reload interrupts an in-flight transaction", async () => {
    const stored = emptyJournal(), wait = Promise.withResolvers<void>();
    const memory = new Map<string, string>();
    const recovery = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, v: string) => { memory.set(key, v); },
      removeItem: (key: string) => { memory.delete(key); } };
    const writer = new JournalWriter({ read: async () => stored, write: () => wait.promise }, recovery);
    await writer.load();
    writer.change(s => begin(s, "closing", today));
    writer.change(s => gradeTarget(s, "closing/0", lessonV1(0).assignments[0], 0, new Set([60])));
    writer.checkpointForReload();
    const storage = { read: async () => stored, write: vi.fn(async () => {}) };
    const returned = new JournalWriter(storage, recovery); await returned.load(); await returned.flush();
    expect(returned.snapshot().data?.active?.results[0].earned).toBe(1);
    expect(storage.write).toHaveBeenCalledOnce(); expect(memory.size).toBe(0);
    wait.resolve(); await writer.flush();
  });
  it("surfaces repeated transaction failures, retains previous history and retries the newest snapshot once", async () => {
    const original = leaveExercise(fresh(), "first/0", true, today);
    let saved = original, fail = true;
    const storage = { read: async () => saved, write: vi.fn(async (next: typeof saved, expected: typeof saved) => {
      expect(expected).toEqual(saved);
      if (fail) throw Error("Quota");
      saved = next;
    }) };
    const writer = new JournalWriter(storage); await writer.load();
    writer.change(s => begin(s, "retry", later));
    await expect(writer.flush()).rejects.toThrow("Quota");
    await expect(writer.flush()).rejects.toThrow("Quota");
    expect(writer.snapshot().error).toContain("only in this tab");
    expect(saved).toBe(original);
    writer.change(s => gradeTarget(s, "retry/0", lessonV1(0).assignments[0], 0, new Set([60])));
    fail = false; await writer.flush();
    expect(saved.history).toEqual(original.history);
    expect(saved.active?.results[0].earned).toBe(1);
    expect(writer.snapshot()).toMatchObject({ pending: false, error: null });
    const restored = new JournalWriter(storage); await restored.load();
    expect(restored.snapshot().data).toEqual(saved);
  });
  it("blocks replacement of unreadable data and permits a later load retry", async () => {
    const storage = { read: vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue(emptyJournal()), write: vi.fn() };
    const writer = new JournalWriter(storage); await writer.load();
    writer.change(s => begin(s,"x",today));
    expect(storage.write).not.toHaveBeenCalled(); expect(writer.snapshot().data).toBeNull();
    await writer.load(); expect(writer.snapshot().data).toEqual(emptyJournal());
  });
});
