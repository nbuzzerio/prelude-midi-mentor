/** The four original wire documents are copied verbatim, including unsupported data. */
export const LIBRARY_KEYS = {
  pieces: "prelude-staff-builder-library-v1",
  primary: "prelude-staff-builder-draft-v1",
  copies: "prelude-staff-builder-draft-copies-v1",
  presets: "prelude-practice-session-library-v1",
} as const;
const keys = Object.values(LIBRARY_KEYS);
const storeName = "documents";
const receiptKey = "migration-v1";
type Documents = Record<string, string | null>;
export type LibraryBytes = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type LegacyStorage = Pick<Storage, "getItem" | "setItem"> & Partial<Pick<Storage, "removeItem">>;
export type LibraryCommand = {
  bytes: LibraryBytes;
  writable: boolean;
  failure?: "unavailable" | "write-failed";
  error?: string;
  committed: (effect: () => void) => void;
};
const migrated = (key: string) => keys.some(k => k === key);
const unavailable = "Library storage is unavailable. Download your local work before leaving.";

/** Queue requests synchronously, run the comparison in the last IDB success event, resolve on complete. */
function transaction<T>(db: IDBDatabase, mode: IDBTransactionMode, names: readonly string[],
  plan: (values: unknown[], store: IDBObjectStore) => T, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const tx = db.transaction(storeName, mode, { durability: "strict" });
    const store = tx.objectStore(storeName);
    let result: T, error: unknown;
    const abort = () => { try { tx.abort(); } catch { /* already completed */ } };
    signal?.addEventListener("abort", abort, { once: true });
    tx.onabort = () => {
      signal?.removeEventListener("abort", abort);
      reject(signal?.reason ?? error ?? tx.error ?? new Error("Library transaction aborted."));
    };
    tx.oncomplete = () => {
      signal?.removeEventListener("abort", abort);
      resolve(result);
    };
    const values: unknown[] = [];
    let remaining = names.length;
    names.forEach((key, index) => {
      const request = store.get(key);
      request.onsuccess = () => {
        values[index] = request.result;
        if (--remaining) return;
        try { result = plan(values, store); }
        catch (cause) { error = cause; abort(); }
      };
    });
  });
}

function readDocuments(values: unknown[]): Documents {
  if (values.length !== keys.length || !values.every(v => v === null || typeof v === "string"))
    throw Error("The migrated library documents are incomplete or unsupported.");
  return Object.fromEntries(keys.map((key, i) => [key, values[i] as string | null]));
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open("prelude-libraries", 1);
    let blocked = false;
    open.onupgradeneeded = () => open.result.createObjectStore(storeName);
    open.onblocked = () => { blocked = true; reject(Error("Close other Prelude tabs and reload to open library storage.")); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

export class LibrarySession implements LibraryBytes {
  constructor(private legacy: LegacyStorage, private db: IDBDatabase | null, private documents: Documents | null,
    private original: Documents | null, readonly error = "") {}
  close() { this.db?.close(); }
  legacyChanged() {
    if (!this.original) return false;
    try { return keys.some(key => this.legacy.getItem(key) !== this.original![key]); }
    catch { return null; }
  }
  getItem(key: string) {
    if (!migrated(key)) return this.legacy.getItem(key);
    if (!this.documents) throw Error(this.error || unavailable);
    return this.documents[key];
  }
  setItem(key: string, value: string) {
    if (migrated(key)) throw Error("Library documents require a transaction.");
    this.legacy.setItem(key, value);
  }
  removeItem(key: string) {
    if (migrated(key)) throw Error("Library documents require a transaction.");
    if (!this.legacy.removeItem) throw Error("Removing this preference is unavailable.");
    this.legacy.removeItem(key);
  }
  private tail = Promise.resolve();
  command<T>(work: (unit: LibraryCommand) => T, signal?: AbortSignal): Promise<T> {
    const execute = async () => {
      signal?.throwIfAborted();
      const effects: (() => void)[] = [];
      let commandThrew = false;
      let committed: { result: T; next: Documents };
      try {
        if (!this.db) throw Error(this.error || unavailable);
        committed = await transaction(this.db, "readwrite", keys, (values, store) => {
          const previous = readDocuments(values), next = { ...previous };
          const bytes: LibraryBytes = {
            getItem: key => migrated(key) ? next[key] : this.getItem(key),
            setItem: (key, value) => {
              if (!migrated(key)) throw Error("Unexpected library document key.");
              next[key] = value;
            },
            removeItem: key => {
              if (!migrated(key)) throw Error("Unexpected library document key.");
              next[key] = null;
            },
          };
          let result: T;
          try { result = work({ bytes, writable: true, committed: effect => effects.push(effect) }); }
          catch (cause) { commandThrew = true; throw cause; }
          for (const key of keys) if (next[key] !== previous[key]) store.put(next[key], key);
          return { result, next };
        }, signal);
      } catch (cause) {
        if (commandThrew || signal?.aborted) throw cause;
        // Publish only the memory-only outcome; discard all effects prepared by the aborted transaction.
        const name = cause && typeof cause === "object" && "name" in cause && typeof cause.name === "string" ? cause.name : "";
        const inaccessible = !this.db || ["SecurityError", "InvalidStateError", "NotAllowedError"].includes(name);
        const error = name === "QuotaExceededError" ? "Browser storage is full. Download your local work before freeing space."
          : inaccessible ? unavailable : "The library transaction failed. Your local changes are still available.";
        return work({ bytes: this, writable: false, failure: inaccessible ? "unavailable" : "write-failed", error,
          committed: effect => effect() });
      }
      this.documents = committed.next;
      for (const effect of effects) effect();
      return committed.result;
    };
    const result = this.tail.then(execute);
    this.tail = result.then(() => {}, () => {});
    return result;
  }
}

export async function openLibrarySession(legacy: LegacyStorage): Promise<LibrarySession> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDatabase(window.indexedDB);
    const { documents, original } = await transaction(db, "readwrite", [receiptKey, ...keys], ([receipt, ...values], store) => {
      if (receipt !== undefined) {
        if (!receipt || typeof receipt !== "object" || !("original" in receipt) || !receipt.original || typeof receipt.original !== "object")
          throw Error("Unsupported library migration receipt.");
        const original = readDocuments(keys.map(key => (receipt.original as Documents)[key]));
        return { documents: readDocuments(values), original };
      }
      if (values.some(value => value !== undefined)) throw Error("Library documents are missing their migration receipt.");
      const original = Object.fromEntries(keys.map(key => [key, legacy.getItem(key)]));
      for (const key of keys) store.add(original[key], key);
      store.add({ original }, receiptKey);
      return { documents: original, original };
    });
    return new LibrarySession(legacy, db, documents, original);
  } catch (cause) {
    db?.close();
    return new LibrarySession(legacy, null, null, null, cause instanceof Error && cause.message ? cause.message : unavailable);
  }
}

export function runLibraryTransaction<T>(session: LegacyStorage, work: (unit: LibraryCommand) => T, signal?: AbortSignal): Promise<T> {
  if (!(session instanceof LibrarySession)) return Promise.reject(Error("The library has not been opened."));
  return session.command(work, signal);
}
