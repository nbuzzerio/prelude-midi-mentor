import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CONTINUOUS_INPUT_PREFERENCE_KEY, loadPianoPreference, savePianoPreference } from "@/lib/midi/piano-preference";
import { usePiano } from "./use-piano";

const a = { id: "A", name: "Keys" }, b = { id: "B", name: "Keys" };
const connect = async () => {};
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });

it("allows port enumeration to settle, then persists the only eligible identity", () => {
  const { result, rerender } = renderHook(inputs => usePiano(inputs, connect), { initialProps: [a] });
  act(() => vi.advanceTimersByTime(200));
  rerender([a, b]);
  act(() => vi.advanceTimersByTime(500));
  expect(result.current.input).toBeNull();
  expect(loadPianoPreference().input).toBeNull();
  rerender([{ id: " ", name: "No ID" }, b]);
  act(() => vi.advanceTimersByTime(300));
  expect(loadPianoPreference().input).toEqual(b);
  rerender([a]);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.input).toBeNull();
  expect(loadPianoPreference().input).toEqual(b);
  rerender([a, b]);
  expect(result.current.input).toBe(b);
});

it("defers a peer choice through restart, ignores stale unlocks and refuses local swaps", async () => {
  savePianoPreference(b);
  const { result } = renderHook(() => usePiano([a, b], connect));
  let unlock!: () => void, release!: () => void;
  act(() => { unlock = result.current.freeze(); });
  act(() => result.current.choose(a));
  expect(loadPianoPreference().input).toEqual(b);
  act(() => {
    savePianoPreference(a);
    window.dispatchEvent(new StorageEvent("storage", { key: CONTINUOUS_INPUT_PREFERENCE_KEY,
      newValue: localStorage.getItem(CONTINUOUS_INPUT_PREFERENCE_KEY), storageArea: localStorage }));
  });
  expect(result.current.input).toBe(b);
  act(() => { unlock(); release = result.current.freeze(); });
  await act(async () => { unlock(); await Promise.resolve(); });
  expect(result.current.locked).toBe(true);
  expect(result.current.input).toBe(b);
  await act(async () => { release(); await Promise.resolve(); });
  expect(result.current.input).toBe(a);
});

it("keeps a future record intact while using a single input for this tab", () => {
  const future = JSON.stringify({ version: 99, input: b });
  localStorage.setItem(CONTINUOUS_INPUT_PREFERENCE_KEY, future);
  const { result } = renderHook(() => usePiano([a], connect));
  act(() => vi.advanceTimersByTime(300));
  expect(result.current.input).toBe(a);
  expect(result.current.preference.message).toContain("this tab");
  expect(localStorage.getItem(CONTINUOUS_INPUT_PREFERENCE_KEY)).toBe(future);
});
