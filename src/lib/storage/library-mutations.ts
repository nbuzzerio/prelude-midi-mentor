import { runLibraryTransaction, type LegacyStorage, type LibraryCommand } from "./library-database";
import { useCallback, useEffect, useRef, useState } from "react";

/** Library records are JSON data. Object member order has no storage meaning. */
export function sameLibraryValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left).filter(key => left[key] !== undefined);
  return keys.length === Object.keys(right).filter(key => right[key] !== undefined).length
    && keys.every(key => Object.hasOwn(right, key) && sameLibraryValue(left[key], right[key]));
}

export class LibraryConflict extends Error {
  constructor() { super("The saved library changed elsewhere. Your local version is still available. Export it before reopening the saved version."); }
}

/** Apply only this editor's changed records. The caller compares and writes within one transaction. */
export function mergeLibraryRecords<T extends { id: string }>(base: readonly T[], wanted: readonly T[], current: readonly T[]): T[] {
  const previous = new Map(base.map(item => [item.id, item]));
  const desired = new Map(wanted.map(item => [item.id, item]));
  const result = new Map(current.map(item => [item.id, item]));
  for (const id of new Set([...previous.keys(), ...desired.keys()])) {
    const from = previous.get(id), to = desired.get(id), saved = result.get(id);
    if (sameLibraryValue(from, to) || sameLibraryValue(saved, to)) continue;
    if (!sameLibraryValue(saved, from)) throw new LibraryConflict();
    if (to) result.set(id, to);
    else result.delete(id);
  }
  return [...result.values()];
}

export function useLibraryWrites(storage: LegacyStorage) {
  const count = useRef(0);
  const [pending, setPending] = useState(false);
  const isPending = useCallback(() => count.current > 0, []);
  const run = useCallback(<T,>(work: (unit: LibraryCommand) => T, signal?: AbortSignal) => {
    count.current++;
    setPending(true);
    let pendingRequest = true;
    const finish = () => {
      if (!pendingRequest) return;
      pendingRequest = false;
      signal?.removeEventListener("abort", finish);
      if (--count.current === 0) setPending(false);
    };
    signal?.addEventListener("abort", finish, { once: true });
    return runLibraryTransaction(storage, unit => {
      signal?.throwIfAborted();
      const result = work(unit);
      unit.committed(finish);
      return result;
    }, signal).finally(finish);
  }, [storage]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (count.current) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  return { run, pending, isPending };
}
