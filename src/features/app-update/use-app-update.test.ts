import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PwaUpdateController, PwaUpdateSnapshot } from "@/lib/pwa/register-service-worker";
import { APP_UPDATES } from "./app-updates";
import { useAppUpdate } from "./use-app-update";

afterEach(cleanup);
const newest = APP_UPDATES.at(-1)!;

describe("app update presentation state", () => {
  it("takes one startup snapshot and acknowledges it only when requested", () => {
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
    const { result, rerender } = renderHook(() => useAppUpdate(undefined, APP_UPDATES, storage));
    expect(result.current.displayed).toEqual([newest]);
    expect(storage.setItem).not.toHaveBeenCalled();
    act(() => result.current.acknowledge());
    expect(result.current.displayed).toEqual([]);
    rerender();
    expect(result.current.displayed).toEqual([]);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });
  it("dismisses notes for this visit after a failed write but offers them on a fresh visit", () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error("Unavailable"); } };
    const first = renderHook(() => useAppUpdate(undefined, APP_UPDATES, storage));
    act(() => first.result.current.acknowledge());
    expect(first.result.current.displayed).toEqual([]);
    expect(first.result.current.acknowledgmentFailed).toBe(true);
    first.unmount();
    const second = renderHook(() => useAppUpdate(undefined, APP_UPDATES, storage));
    expect(second.result.current.displayed).toEqual([newest]);
  });
  it("retries a failed current-release acknowledgement on the next visit and suppresses notes after storage recovers", () => {
    const previous = APP_UPDATES.at(-2)!;
    let value = JSON.stringify({ id: previous.id, sequence: previous.sequence });
    let failing = true;
    const storage = { getItem: () => value, setItem: (_key: string, next: string) => {
      if (failing) throw new Error("Storage unavailable");
      value = next;
    } };
    const first = renderHook(() => useAppUpdate(undefined, APP_UPDATES, storage));
    expect(first.result.current.displayed).toEqual([newest]);
    act(() => first.result.current.acknowledge());
    expect(first.result.current.displayed).toEqual([]);
    first.unmount();
    failing = false;
    const retry = renderHook(() => useAppUpdate(undefined, APP_UPDATES, storage));
    expect(retry.result.current.displayed).toEqual([newest]);
    act(() => retry.result.current.acknowledge());
    expect(retry.result.current.acknowledgmentFailed).toBe(false);
    retry.unmount();
    const reload = renderHook(() => useAppUpdate(undefined, APP_UPDATES, storage));
    expect(reload.result.current.displayed).toEqual([]);
    reload.unmount();
    const rollback = renderHook(() => useAppUpdate(undefined, APP_UPDATES.slice(0, -1), storage));
    expect(rollback.result.current.displayed).toEqual([]);
  });
  it("shows all newer curated entries after an earlier product update was acknowledged", () => {
    const previous = APP_UPDATES[0]!;
    const { result } = renderHook(() => useAppUpdate(undefined, APP_UPDATES, {
      getItem: () => JSON.stringify({ id: previous.id, sequence: previous.sequence }), setItem: vi.fn(),
    }));
    expect(result.current.displayed).toEqual([...APP_UPDATES].filter((update) => update.sequence > previous.sequence).reverse());
  });
  it("does not open notes already acknowledged or newer than this build", () => {
    for (const marker of [{ id: newest.id, sequence: newest.sequence }, { id: "future", sequence: newest.sequence + 1 }]) {
      const { result, unmount } = renderHook(() => useAppUpdate(undefined, APP_UPDATES, { getItem: () => JSON.stringify(marker), setItem: vi.fn() }));
      expect(result.current.displayed).toEqual([]); unmount();
    }
  });
  it("keeps Later for duplicate/external activation of the same update and cleans up subscriptions", () => {
    let state: PwaUpdateSnapshot = { updateId: 1, available: true, activated: false, updating: false, error: null };
    const listeners = new Set<() => void>();
    const reload = vi.fn(async () => {});
    const controller: PwaUpdateController = { getSnapshot: () => state, subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, requestReload: reload, checkForUpdates: vi.fn(async () => {}), dispose: vi.fn() };
    const { result, unmount } = renderHook(() => useAppUpdate(controller, [], null));
    act(() => result.current.defer());
    expect(result.current.deferred).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    act(() => { state = { ...state, activated: true }; listeners.forEach((listener) => listener()); });
    expect(result.current.deferred).toBe(true);
    expect(result.current.displayed).toEqual([]);
    act(() => { state = { ...state, updateId: 2 }; listeners.forEach((listener) => listener()); });
    expect(result.current.deferred).toBe(false);
    unmount(); expect(listeners.size).toBe(0);
  });
});
