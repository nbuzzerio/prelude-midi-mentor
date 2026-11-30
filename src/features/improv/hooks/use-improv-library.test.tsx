import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useImprovLibrary } from "./use-improv-library";
import type { ImprovLibraryMetadata } from "../improv-library";
import { IndexedDbImprovLibrary } from "../persistence/improv-indexeddb";
import { FakeImprovIndexedDb } from "../persistence/improv-indexeddb-fake";

afterEach(cleanup);

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
}
async function setup() {
  const fake = new FakeImprovIndexedDb(), library = new IndexedDbImprovLibrary({ factory: fake.factory });
  await library.createCollection("a", "First", "first-take-sight-reading");
  await library.createCollection("b", "Second", "first-take-sight-reading");
  const hook = renderHook(() => useImprovLibrary(library));
  await waitFor(() => expect(hook.result.current.collections).toHaveLength(2));
  return { ...hook, fake, library };
}

it("abandons repeated refreshes, rapid selection and pending work at unmount", async () => {
  const f = await setup();
  const first = deferred<ImprovLibraryMetadata>(), second = deferred<ImprovLibraryMetadata>();
  const stale = await f.library.readMetadata("a");
  const read = vi.spyOn(f.library, "readMetadata").mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  act(() => f.result.current.select("a"));
  act(() => { void f.result.current.refresh(); });
  act(() => f.result.current.select("b"));
  expect(read.mock.calls.slice(0, 2).every(([, signal]) => signal?.aborted)).toBe(true);
  await waitFor(() => expect(f.result.current.busy).toBe(false));
  await act(async () => { first.resolve(stale); second.reject(Error("obsolete failure")); });
  expect(f.result.current.selected?.collectionId).toBe("b");
  expect(f.result.current.error).toBe("");
  const last = deferred<ImprovLibraryMetadata>(); read.mockReturnValueOnce(last.promise);
  act(() => { void f.result.current.refresh(); });
  f.unmount(); expect(read.mock.lastCall?.[1]?.aborted).toBe(true);
  await act(async () => last.resolve(stale));
});

it("retains the last successful listing on a failed refresh and retries from storage", async () => {
  const f = await setup();
  act(() => f.result.current.select("b"));
  await waitFor(() => expect(f.result.current.busy).toBe(false));
  f.fake.requestError = { store: "takes", method: "getAll", name: "UnknownError" };
  await act(() => f.result.current.refresh());
  expect(f.result.current.error).toContain("Use Refresh library");
  expect(f.result.current.collections.map(c => c.collectionId)).toEqual(["a", "b"]);
  await f.library.renameCollection("b", "Renamed elsewhere", 1);
  await act(() => f.result.current.refresh());
  expect(f.result.current.selected?.title).toBe("Renamed elsewhere");
  expect(f.result.current.error).toBe("");
});

it("refreshes after commit without overriding newer selection or letting an obsolete read hide the write", async () => {
  const f = await setup();
  const pending = deferred<ImprovLibraryMetadata>(), stale = await f.library.readMetadata();
  const read = vi.spyOn(f.library, "readMetadata").mockReturnValueOnce(pending.promise);
  act(() => { void f.result.current.refresh(); });
  const hold = f.fake.holdNextCommit();
  let created!: Promise<void>;
  act(() => { created = f.result.current.create("New book", "first-take-sight-reading"); });
  await waitFor(() => expect(hold.ready()).toBe(true));
  expect(read.mock.calls[0][1]?.aborted).toBe(true);
  act(() => f.result.current.select("b"));
  await act(async () => { hold.release(); await created; pending.resolve(stale); });
  expect(f.result.current.selected?.collectionId).toBe("b");
  expect(f.result.current.collections.map(c => c.title)).toContain("New book");
  expect(f.result.current.busy).toBe(false);
});
