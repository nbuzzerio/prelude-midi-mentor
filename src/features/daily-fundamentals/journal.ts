import { emptyJournal, type Journal } from "./session";
import { isClosingDraft, isJournal, sameJournal, type ClosingDraft } from "./journal-validation";

const dbName = "prelude-daily-fundamentals-v1";
const recoveryKey = dbName + "-closing-tab";
class JournalConflict extends Error {}

async function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("journal");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("journal", mode);
        let result: T;
        tx.oncomplete = () => { db.close(); resolve(result); };
        tx.onabort = () => { db.close(); reject(tx.error ?? Error("Journal transaction aborted.")); };
        work(tx.objectStore("journal"), value => { result = value; });
      } catch (error) { db.close(); reject(error); }
    };
  });
}

export const journalStorage = {
  read: () => transaction<unknown>("readonly", (store, done) => {
    const get = store.get("sessions");
    get.onsuccess = () => done(get.result === undefined ? emptyJournal() : get.result);
  }),
  write: async (next: Journal, expected: Journal) => {
    const accepted = await transaction<boolean>("readwrite", (store, done) => {
      const get = store.get("sessions");
      get.onsuccess = () => {
        const current = get.result === undefined ? emptyJournal() : get.result;
        if (!isJournal(current) || !sameJournal(current, expected)) { done(false); return; }
        store.put(next, "sessions"); done(true);
      };
    });
    if (!accepted) throw new JournalConflict();
  },
};

type View = { data: Journal | null; error: string | null; pending: boolean; recoveryCopy: string | null; conflict: boolean };
export class JournalWriter {
  private durable = emptyJournal();
  private writing: Promise<void> | null = null;
  private inFlight: Journal | null = null;
  private loading: Promise<void> | null = null;
  private closingCopy: string | null = null;
  private listeners = new Set<() => void>();
  private view: View = { data: null, error: null, pending: false, recoveryCopy: null, conflict: false };
  constructor(private storage = journalStorage, private recovery?: Pick<Storage, "getItem" | "setItem" | "removeItem">) {}
  snapshot = () => this.view;
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  private publish(next: Partial<View>) {
    this.view = { ...this.view, ...next };
    this.listeners.forEach(f => f());
  }
  load = () => {
    if (this.view.data || this.loading) return this.loading;
    this.loading = this.storage.read().then(data => {
      if (!isJournal(data)) throw Error("Unsupported or damaged journal");
      this.durable = data;
      const encoded = this.recovery?.getItem(recoveryKey);
      if (encoded != null) {
        this.closingCopy = encoded;
        let draft: unknown;
        try { draft = JSON.parse(encoded); } catch { /* Keep the original bytes available for download. */ }
        if (isClosingDraft(draft)) {
          if (sameJournal(data, draft.latest)) {
            this.publish({ data, error: this.clearSavedCopy() });
            return;
          }
          // Early preview drafts have no predecessor snapshot. Only the empty origin is known.
          const predecessor = draft.predecessor ?? (draft.base === 0 ? emptyJournal() : null);
          if (sameJournal(data, predecessor) || sameJournal(data, draft.writing)) {
            this.publish({ data: draft.latest, error: null, pending: true });
            void this.flush().catch(() => {});
            return;
          }
        }
        this.publish({ data, recoveryCopy: encoded, error: null });
        return;
      }
      this.publish({ data, error: null });
    }).catch(() => this.publish({ error: "Session history could not be opened. Check local storage and other practice tabs, then retry." }))
      .finally(() => { this.loading = null; });
    return this.loading;
  };
  private clearSavedCopy() {
    if (this.closingCopy === null) return null;
    try {
      this.recovery?.removeItem(recoveryKey);
      this.closingCopy = null;
      return null;
    } catch { return "Progress is saved. The browser could not clear this tab’s earlier recovery copy. Retry save to clear it."; }
  }
  discardRecovery = () => {
    if (this.view.recoveryCopy === null) return;
    try {
      this.recovery?.removeItem(recoveryKey);
      this.closingCopy = null;
      this.publish({ recoveryCopy: null, error: null });
    } catch { this.publish({ error: "The recovery copy could not be discarded. You can try again." }); }
  };
  checkpointForReload = () => {
    if (!this.view.pending || !this.view.data || this.view.data === this.durable || this.view.recoveryCopy !== null) return;
    const draft: ClosingDraft = { base: this.durable.revision, predecessor: this.durable, writing: this.inFlight, latest: this.view.data };
    try {
      const encoded = JSON.stringify(draft);
      this.recovery?.setItem(recoveryKey, encoded);
      this.closingCopy = encoded;
    }
    catch { this.publish({ error: "The closing tab could not save its recovery copy. Keep this tab open and retry saving." }); }
  };
  change = (fn: (data: Journal) => Journal) => {
    const current = this.view.data;
    if (!current || this.view.recoveryCopy !== null) return;
    const next = fn(current);
    if (next === current) return;
    const autoSave = !this.view.error || !this.view.pending;
    this.publish({ data: { ...next, revision: current.revision + 1 }, pending: true });
    if (autoSave) void this.flush().catch(() => {});
  };
  flush = (): Promise<void> => {
    if (this.view.recoveryCopy !== null) return Promise.reject(Error("Recovery copy awaiting a decision."));
    if (this.writing) return this.writing;
    if (!this.view.pending && this.closingCopy === null) return Promise.resolve();
    this.writing = Promise.resolve().then(() => this.save());
    return this.writing;
  };
  private async save() {
    try {
      while (this.view.data && this.view.data !== this.durable) {
        const data = this.view.data;
        this.inFlight = data;
        await this.storage.write(data, this.durable);
        this.durable = data;
        this.inFlight = null;
      }
      const cleanupError = this.clearSavedCopy();
      this.writing = null;
      this.publish({ pending: false, conflict: false, error: cleanupError });
    } catch (error) {
      const conflict = error instanceof JournalConflict;
      this.inFlight = null;
      this.writing = null;
      this.publish({ conflict, error: conflict
        ? "Another tab saved different progress. Reopen the saved journal to review it and keep a separate recovery copy of this attempt."
        : "Progress is only in this tab. Check available storage, then retry saving. Reloading can lose unsaved progress." });
      this.checkpointForReload();
      throw error;
    }
  }
}

export const dailyJournal = new JournalWriter(journalStorage, {
  getItem: key => window.sessionStorage.getItem(key),
  setItem: (key, value) => window.sessionStorage.setItem(key, value),
  removeItem: key => window.sessionStorage.removeItem(key),
});
window.addEventListener("pagehide", dailyJournal.checkpointForReload);
window.addEventListener("beforeunload", dailyJournal.checkpointForReload);
