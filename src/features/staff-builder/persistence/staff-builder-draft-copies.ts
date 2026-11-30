import { LIBRARY_KEYS } from "@/lib/storage/library-database";
import { LibraryConflict, sameLibraryValue } from "@/lib/storage/library-mutations";
import { parseStaffBuilderDraft, parseStaffBuilderScore, type StaffBuilderDraft } from "./staff-builder-schema";
import type { StaffBuilderScore } from "../staff-builder-types";
import { STAFF_BUILDER_STORAGE_KEYS, type StaffBuilderStorage } from "./staff-builder-storage";

const primary = STAFF_BUILDER_STORAGE_KEYS.draft;
const copies = LIBRARY_KEYS.copies;
export type DraftCopy = { slot: string; raw: string; draft: StaffBuilderDraft; base?: StaffBuilderScore | null };

function parseCopy(slot: string, raw: string): DraftCopy {
  const value = JSON.parse(raw);
  const draft = parseStaffBuilderDraft(value);
  if (!draft.ok) throw Error(draft.message);
  const base = value.savedPredecessor;
  if (base == null) return { slot, raw, draft: draft.value, base };
  const parsed = parseStaffBuilderScore(base);
  if (!parsed.ok || parsed.value.id !== draft.value.savedPieceId) throw Error("The draft's saved predecessor could not be read.");
  return { slot, raw, draft: draft.value, base: parsed.value };
}

function readCopies(storage: StaffBuilderStorage, validate = false): Record<string, string> {
  const raw = storage.getItem(copies);
  if (raw === null) return {};
  const data = JSON.parse(raw);
  if (data?.schemaVersion !== 1 || !data.entries || typeof data.entries !== "object" || Array.isArray(data.entries)
    || !Object.values(data.entries).every(v => typeof v === "string")) throw Error("The saved draft collection is unreadable or unsupported.");
  const entries: Record<string, string> = data.entries;
  if (validate) for (const [slot, bytes] of Object.entries(entries)) parseCopy(slot, bytes);
  return entries;
}

export function listDraftCopies(storage: StaffBuilderStorage): DraftCopy[] {
  return Object.entries(readCopies(storage)).map(([slot, raw]) => parseCopy(slot, raw));
}

export function readPrimaryDraft(storage: StaffBuilderStorage): DraftCopy | null {
  const raw = storage.getItem(primary);
  return raw === null ? null : parseCopy(primary, raw);
}

/** Calls that mutate either slot run inside the library transaction. */
export class StaffBuilderDraftWriter {
  private owner: string;
  private selected: DraftCopy | null;
  constructor(private storage: StaffBuilderStorage, initial: DraftCopy | null, owner = crypto.randomUUID() as string) { this.selected = initial; this.owner = owner; }
  forTransaction(storage: StaffBuilderStorage) { return new StaffBuilderDraftWriter(storage, this.selected, this.owner); }
  get selectedCopy() { return this.selected; }
  select(copy: DraftCopy | null) { this.selected = copy; }

  save(draft: StaffBuilderDraft, base: StaffBuilderScore | null) {
    const current = readPrimaryDraft(this.storage);
    const raw = JSON.stringify(sameLibraryValue(draft.score, base) ? draft : { ...draft, savedPredecessor: base });
    const previous = this.selected;
    const ownsSlot = previous?.draft.score.id === draft.score.id;
    const entries = readCopies(this.storage, true);
    if (ownsSlot && previous.slot !== primary && entries[previous.slot] === previous.raw) {
      this.storeCopy(entries, previous.slot, raw);
    } else if (!current || (ownsSlot && previous.slot === primary && current.raw === previous.raw)) {
      this.storage.setItem(primary, raw);
      this.selected = parseCopy(primary, raw);
    } else {
      const slot = this.owner + "/" + draft.score.id;
      // A recovered copy may now be open in another editor. Fork when its bytes changed.
      const destination = entries[slot] && entries[slot] !== previous?.raw ? crypto.randomUUID() : slot;
      this.storeCopy(entries, destination, raw);
    }
  }

  private storeCopy(entries: Record<string, string>, slot: string, raw: string) {
    this.storage.setItem(copies, JSON.stringify({ schemaVersion: 1, entries: { ...entries, [slot]: raw } }));
    this.selected = parseCopy(slot, raw);
  }

  discard(copy = this.selected) {
    if (!copy) return;
    if (copy.slot === primary) {
      if (this.storage.getItem(primary) !== copy.raw) throw new LibraryConflict();
      this.storage.removeItem(primary);
    } else {
      const entries = readCopies(this.storage, true);
      if (entries[copy.slot] !== copy.raw) throw new LibraryConflict();
      delete entries[copy.slot];
      this.storage.setItem(copies, JSON.stringify({ schemaVersion: 1, entries }));
    }
    if (this.selected?.slot === copy.slot) this.selected = null;
  }

  /** A legacy divergent draft cannot prove it descended from the currently saved score. */
  predecessor(copy: DraftCopy, saved: StaffBuilderScore | undefined) {
    if (copy.base !== undefined) return copy.base;
    return sameLibraryValue(copy.draft.score, saved) ? saved ?? null : copy.draft.savedPieceId ? copy.draft.score : null;
  }
}
