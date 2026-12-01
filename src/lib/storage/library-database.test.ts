import { describe, expect, it, vi } from "vitest";
import { LIBRARY_KEYS, LibrarySession, openLibrarySession, type LibraryBytes } from "./library-database";
import { loadPracticeSessionLibrary } from "@/features/practice-session/practice-session-library";
import { readStaffBuilderDraft, readStaffBuilderLibrary } from "@/features/staff-builder/persistence/staff-builder-storage";

// A controlled IDB transaction delivers reads first; the test then commits or aborts the staged writes.
function controlledDatabase(initial: Record<string, string | null>) {
  const persisted = { ...initial };
  let reads!: () => void, finish!: (error?: DOMException) => void;
  const database = {
    transaction() {
      const requests: (() => void)[] = [], writes = new Map<string, string | null>();
      const store = {
        get(key: string) {
          const request = { result: persisted[key], onsuccess: () => {} };
          requests.push(() => request.onsuccess());
          return request;
        },
        put(value: string | null, key: string) { writes.set(key, value); },
      };
      const tx = { objectStore: () => store, oncomplete: () => {}, onabort: () => {}, error: null as DOMException | null,
        abort() { tx.onabort(); } };
      reads = () => requests.forEach(run => run());
      finish = error => {
        if (error) { tx.error = error; tx.onabort(); }
        else { for (const [key, value] of writes) persisted[key] = value; tx.oncomplete(); }
      };
      return tx;
    },
  };
  return { persisted, database: database as unknown as IDBDatabase, read: () => reads(), finish: (error?: DOMException) => finish(error) };
}

describe("library transaction acknowledgments", () => {
  const initial = Object.fromEntries(Object.values(LIBRARY_KEYS).map(key => [key, null]));
  const legacy: LibraryBytes = { getItem: () => null, setItem: () => { throw Error("unexpected legacy write"); }, removeItem: () => { throw Error("unexpected legacy delete"); } };
  it("reports unreadable authoritative documents without reading or writing the legacy snapshots", async () => {
    vi.stubGlobal("indexedDB", { open() { throw new DOMException("Denied", "SecurityError"); } });
    const storage = { getItem: vi.fn(() => "retained bytes"), setItem: vi.fn() };
    try {
      const session = await openLibrarySession(storage);
      expect(session.error).toBeTruthy();
      for (const result of [readStaffBuilderLibrary(session), readStaffBuilderDraft(session), loadPracticeSessionLibrary(session)])
        expect(result).toMatchObject({ ok: false, reason: "unavailable" });
      expect(() => session.getItem(LIBRARY_KEYS.copies)).toThrow();
      expect(await session.command(unit => unit.failure)).toBe("unavailable");
      expect(storage.getItem).not.toHaveBeenCalled();
      expect(storage.setItem).not.toHaveBeenCalled();
      expect(() => session.removeItem("a-feature-preference")).toThrow();
    } finally { vi.unstubAllGlobals(); }
  });
  it.each(["commit", "quota", "abort"] as const)("publishes only a completed score and draft transaction (%s)", async outcome => {
    const db = controlledDatabase(initial);
    const session = new LibrarySession(legacy, db.database, initial, initial);
    const acknowledged = vi.fn();
    const result = session.command(unit => {
      if (!unit.writable) {
        expect(unit.failure).toBe("write-failed");
        expect(unit.error).toContain(outcome === "quota" ? "storage is full" : "transaction failed");
        return false;
      }
      unit.bytes.setItem(LIBRARY_KEYS.pieces, "score");
      unit.bytes.setItem(LIBRARY_KEYS.primary, "draft");
      unit.committed(acknowledged);
      return true;
    });
    await Promise.resolve(); db.read();
    expect(acknowledged).not.toHaveBeenCalled();
    expect(session.getItem(LIBRARY_KEYS.pieces)).toBeNull();
    db.finish(outcome === "commit" ? undefined : new DOMException("interrupted", outcome === "quota" ? "QuotaExceededError" : "AbortError"));
    expect(await result).toBe(outcome === "commit");
    expect(acknowledged).toHaveBeenCalledTimes(outcome === "commit" ? 1 : 0);
    expect(db.persisted[LIBRARY_KEYS.primary]).toBe(outcome === "commit" ? "draft" : null);
    expect(session.getItem(LIBRARY_KEYS.pieces)).toBe(outcome === "commit" ? "score" : null);
  });
  it("distinguishes a changed legacy snapshot from an unreadable one", () => {
    const db = controlledDatabase(initial);
    const getItem = vi.fn<LibraryBytes["getItem"]>(() => null);
    const session = new LibrarySession({ ...legacy, getItem }, db.database, initial, initial);
    expect(session.legacyChanged()).toBe(false);
    getItem.mockReturnValue("older client edit");
    expect(session.legacyChanged()).toBe(true);
    getItem.mockImplementation(() => { throw new Error("denied"); });
    expect(session.legacyChanged()).toBeNull();
  });
  it("cancels a queued operation before its mutation and keeps the preceding commit", async () => {
    const db = controlledDatabase(initial), session = new LibrarySession(legacy, db.database, initial, initial);
    const controller = new AbortController(), canceled = vi.fn();
    const first = session.command(unit => unit.bytes.setItem(LIBRARY_KEYS.primary, "first"));
    const second = session.command(canceled, controller.signal);
    controller.abort();
    await Promise.resolve(); db.read(); db.finish(); await first;
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    expect(canceled).not.toHaveBeenCalled();
    expect(db.persisted[LIBRARY_KEYS.primary]).toBe("first");
  });
});
