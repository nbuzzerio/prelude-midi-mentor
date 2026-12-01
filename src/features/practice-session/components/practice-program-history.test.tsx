import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeImprovIndexedDb } from "../../improv/persistence/improv-indexeddb-fake";
import { IndexedDbPracticeAttempts, PRACTICE_ATTEMPT_DATABASE as DB } from "../persistence/practice-attempt-indexeddb";
import { PracticeAttemptOwnership } from "../persistence/practice-attempt-ownership";
import { testProgram, testAttempt, testSkip, testWallTime } from "../practice-program-test-fixtures";
import PracticeProgramHistory from "./practice-program-history";
let fake: FakeImprovIndexedDb, store: IndexedDbPracticeAttempts, original: PropertyDescriptor | undefined;
beforeEach(async () => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(testWallTime); fake = new FakeImprovIndexedDb(); original = Object.getOwnPropertyDescriptor(globalThis, "indexedDB"); Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: fake.factory }); store = new IndexedDbPracticeAttempts(fake.factory); await store.list(testProgram().programId); });
afterEach(() => { cleanup(); store.close(); vi.useRealTimers(); if (original) Object.defineProperty(globalThis, "indexedDB", original); else Reflect.deleteProperty(globalThis, "indexedDB"); });
describe("weekly saved-evidence summary", () => {
  function pendingReads() {
    const requests: { resolve: (rows: ReturnType<typeof testSkip>[]) => void; reject: (reason: Error) => void }[] = [];
    const read = vi.spyOn(PracticeAttemptOwnership.prototype, "recover").mockImplementation(() =>
      new Promise((resolve, reject) => { requests.push({ resolve, reject }); }));
    return { requests, read };
  }
  it.each(["success", "failure"])("does not reuse the old A %s when returning to A while B is pending", async outcome => {
    const a = testProgram(), b = { ...a, programId: "second-program" };
    const { requests, read } = pendingReads();
    try {
      const view = render(<PracticeProgramHistory program={a} changed={0} />);
      await act(async () => {
        if (outcome === "success") requests[0]!.resolve([testSkip()]);
        else requests[0]!.reject(Error("Old A failed"));
      });
      if (outcome === "success") expect(screen.getByText(/1 skips/)).toBeTruthy();
      else expect(screen.getByRole("alert").textContent).toBe("Old A failed");
      view.rerender(<PracticeProgramHistory program={b} changed={0} />);
      view.rerender(<PracticeProgramHistory program={a} changed={0} />);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getAllByText("Saved evidence unknown")).toHaveLength(9);
      await act(async () => requests[1]!.reject(Error("Late B failure")));
      expect(screen.queryByRole("alert")).toBeNull();
      await act(async () => requests[2]!.resolve([]));
      expect(screen.getByText(/0 distinct pool exercises attempted/)).toBeTruthy();
    } finally { read.mockRestore(); }
  });
  it("keeps only the latest acknowledgment through pending A-B-A, refresh, unmount and reopen", async () => {
    const a = testProgram(), b = { ...a, programId: "second-program" };
    const { requests, read } = pendingReads();
    try {
      const view = render(<PracticeProgramHistory program={a} changed={0} />);
      view.rerender(<PracticeProgramHistory program={b} changed={0} />);
      view.rerender(<PracticeProgramHistory program={a} changed={0} />);
      await act(async () => requests[2]!.resolve([]));
      await act(async () => { requests[0]!.resolve([testSkip()]); requests[1]!.reject(Error("Late failure")); });
      expect(screen.queryByText(/1 skips/)).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByText(/0 distinct pool exercises attempted/)).toBeTruthy();
      fireEvent.click(screen.getByText("Refresh history"));
      fireEvent.click(screen.getByText("Refresh history"));
      expect(screen.getAllByText("Saved evidence unknown")).toHaveLength(9);
      await act(async () => requests[4]!.reject(Error("Current read failed")));
      await act(async () => requests[3]!.resolve([]));
      expect(screen.getByRole("alert").textContent).toBe("Current read failed");
      fireEvent.click(screen.getByText("Refresh history"));
      view.unmount();
      render(<PracticeProgramHistory program={a} changed={0} />);
      await act(async () => requests[5]!.reject(Error("Previous mount failed")));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getAllByText("Saved evidence unknown")).toHaveLength(9);
      await act(async () => requests[6]!.resolve([testSkip()]));
      expect(screen.getByText(/1 skips/)).toBeTruthy();
    } finally { read.mockRestore(); }
  });
  it("shows unknown on selection or refresh and ignores a late failure for a departed program", async () => {
    const program = testProgram(), next = { ...program, programId: "second-program" };
    let rejectOld!: (error: Error) => void;
    const read = vi.spyOn(PracticeAttemptOwnership.prototype, "recover")
      .mockResolvedValueOnce([testSkip()])
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject; }))
      .mockResolvedValueOnce([]);
    try {
      const view = render(<PracticeProgramHistory changed={0} program={program} />);
      await screen.findByText(/1 skips/);
      fireEvent.click(screen.getByText("Refresh history"));
      expect(screen.getAllByText("Saved evidence unknown")).toHaveLength(9);
      view.rerender(<PracticeProgramHistory changed={0} program={next} />);
      await screen.findByText(/0 distinct pool exercises attempted/);
      await act(async () => rejectOld(Error("Old program failed")));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByText(/0 distinct pool exercises attempted/)).toBeTruthy();
    } finally { read.mockRestore(); }
  });
  it("uses Unknown until acknowledged reading, then keeps missing work neutral", async () => {
    render(<PracticeProgramHistory changed={0} program={testProgram()} />); expect(screen.getAllByText("Saved evidence unknown")).toHaveLength(9);
    await waitFor(() => expect(screen.getAllByText(/Not yet practiced/)).toHaveLength(9)); expect(screen.getByText(/0 distinct pool exercises attempted/)).toBeTruthy();
  });
  it("does not turn unavailable/corrupt history into zero-performance claims", async () => {
    const value = { ...testAttempt(), schemaVersion: 2 }; fake.set("records", value.recordId, value, DB);
    render(<PracticeProgramHistory changed={0} program={testProgram()} />); await screen.findByRole("alert"); expect(screen.getAllByText("Saved evidence unknown")).toHaveLength(9); expect(screen.queryByText(/Not yet practiced/)).toBeNull(); expect(fake.get("records", value.recordId, DB)).toEqual(value);
  });
  it("counts saved completions and skips separately across reloads", async () => {
    const start = testAttempt(); await store.save(start, null); await store.save({ ...start, outcome: "completed", closed: true, endedAt: start.updatedAt, prescribedUnits: 1, writeVersion: 1 }, 0); await store.save(testSkip(), null);
    render(<PracticeProgramHistory changed={1} program={testProgram()} />); await screen.findByText("1 attempts · 1 completed · 0 incomplete · 1 skips"); expect(screen.getByText(/1 distinct pool exercises attempted/)).toBeTruthy();
    cleanup(); render(<PracticeProgramHistory changed={0} program={testProgram()} />); await screen.findByText("1 attempts · 1 completed · 0 incomplete · 1 skips");
  });
});
