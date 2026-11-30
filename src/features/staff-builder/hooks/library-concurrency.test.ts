import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as locks from "@/lib/storage/library-database";
import { STAFF_BUILDER_STORAGE_KEYS as keys, readStaffBuilderLibrary } from "../persistence/staff-builder-storage";
import { listDraftCopies, readPrimaryDraft } from "../persistence/staff-builder-draft-copies";
import { createStaffBuilderScore } from "../staff-builder-score";
import { DEFAULT_STAFF_BUILDER_CAPTURE_STATE } from "../staff-builder-capture";
import type { StaffBuilderScore } from "../staff-builder-types";
import { useStaffBuilderLibrary } from "./use-staff-builder-library";

const editor = { editorPass: "capture" as const, captureState: DEFAULT_STAFF_BUILDER_CAPTURE_STATE, rhythmState: { measureIndex: 0, selectedEventId: null } };
const score = (title: string) => createStaffBuilderScore({ title, initialKeySignatureId: "c-major", initialTimeSignature: "4/4", tempoBpm: 100 });
const mount = () => renderHook(() => useStaffBuilderLibrary(localStorage));
const rows = () => { const saved = readStaffBuilderLibrary(localStorage); if (!saved.ok) throw Error(saved.message); return saved.value; };
function seed(...pieces: StaffBuilderScore[]) { localStorage.setItem(keys.library, JSON.stringify({ schemaVersion: 4, pieces, practiceMetadataByPieceId: {} })); }
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Staff Builder library writers", () => {
  it("retains independent additions, rebases a delayed import, and retries its exact destination once", async () => {
    const a = mount(), b = mount();
    const one = score("First"), two = score("Second");
    await act(async () => { await a.result.current.importPiece(one); });
    await act(async () => { await b.result.current.importPiece(two); });
    const request: { destination?: StaffBuilderScore } = {};
    await act(async () => { await b.result.current.importPiece(one, undefined, request); });
    await act(async () => { await a.result.current.importPiece(one, undefined, request); });
    expect(rows().pieces.map(p => p.id)).toEqual([one.id, two.id, request.destination!.id]);
  });
  it("abandons a file selection canceled while waiting for a library write", async () => {
    const a = mount(), controller = new AbortController();
    let grant!: () => void;
    vi.spyOn(locks, "runLibraryTransaction").mockImplementation(<T,>(bytes: locks.LegacyStorage, work: (unit: locks.LibraryCommand) => T) =>
      new Promise<T>((resolve, reject) => { grant = () => { try { resolve(work({ bytes: bytes as Storage, writable: true, committed: effect => effect() })); } catch (e) { reject(e); } }; }));
    let operation!: ReturnType<typeof a.result.current.importPiece>;
    act(() => { operation = a.result.current.importPiece(score("Canceled"), undefined, { signal: controller.signal }); });
    expect(a.result.current.pending).toBe(true);
    act(() => controller.abort());
    expect(a.result.current.isPending()).toBe(false);
    await act(async () => { grant(); await expect(operation).rejects.toMatchObject({ name: "AbortError" }); });
    expect(a.result.current.pending).toBe(false);
    expect(rows().pieces).toEqual([]);
  });
  it("preserves unrelated renames, scores and wire metadata during recency updates", async () => {
    const first = score("First"), second = score("Second");
    const at = "2026-11-30T10:00:00.000Z";
    localStorage.setItem(keys.library, JSON.stringify({ schemaVersion: 4, pieces: [first, { ...second, sourceInfo: "original" }],
      practiceMetadataByPieceId: { [first.id]: { lastPracticedAt: at, importedTag: "kept" } } }));
    const a = mount(), b = mount(), stale = mount();
    act(() => a.result.current.renamePiece(first.id, "First edit"));
    act(() => b.result.current.renamePiece(second.id, "Second edit"));
    await act(async () => { await stale.result.current.recordPiecePractice(first.id, "2026-11-30T11:00:00.000Z"); });
    await act(async () => { await a.result.current.recordPiecePractice(first.id, at); });
    expect(rows().pieces.map(p => p.title)).toEqual(["First edit", "Second edit"]);
    expect(JSON.parse(localStorage.getItem(keys.library)!).practiceMetadataByPieceId[first.id]).toEqual({ lastPracticedAt: "2026-11-30T11:00:00.000Z", importedTag: "kept" });
  });
  it.each(["rename", "delete"] as const)("fences a stale %s after a musical edit and keeps the winning row", action => {
    const original = score("Study");
    seed(original);
    const a = mount(), b = mount();
    act(() => a.result.current.openPiece(original.id));
    const changed = { ...original, tempoBpm: 84 };
    act(() => a.result.current.updateActiveDraft(changed, editor));
    act(() => { if (action === "delete") b.result.current.deletePiece(original.id); else b.result.current.renamePiece(original.id, "Renamed in B"); });
    expect(rows().pieces).toEqual([changed]);
    expect(b.result.current.issues.some(issue => issue.message.includes("changed elsewhere"))).toBe(true);
    if (action === "delete") {
      const fresh = mount();
      act(() => fresh.result.current.deletePiece(original.id));
      expect(rows().pieces).toEqual([]);
    }
  });
  it("keeps an obsolete editor draft recoverable after deletion and a full remount", () => {
    const original = score("Deleted study");
    seed(original);
    const a = mount(), b = mount();
    act(() => b.result.current.openPiece(original.id));
    act(() => a.result.current.deletePiece(original.id));
    const local = { ...original, title: "Local version" };
    act(() => b.result.current.updateActiveDraft(local, editor));
    expect(rows().pieces).toEqual([]);
    expect(b.result.current.activeScore).toEqual(local);
    a.unmount(); b.unmount();
    const recovered = mount();
    expect(recovered.result.current.recoveryDraft?.score).toEqual(local);
    act(() => recovered.result.current.restoreDraft());
    act(() => recovered.result.current.updateActiveDraft({ ...local, tempoBpm: 90 }, editor));
    expect(rows().pieces).toEqual([]);
    expect(recovered.result.current.issues.some(issue => issue.message.includes("changed elsewhere"))).toBe(true);
  });
  it("retains both draft owners, rejects a stale discard, and accepts an independent recovery after termination", () => {
    const original = score("Same score");
    seed(original);
    const a = mount(), b = mount();
    act(() => a.result.current.openPiece(original.id));
    act(() => b.result.current.openPiece(original.id));
    const winner = { ...original, title: "Winner" }, local = { ...original, title: "Local version" };
    act(() => a.result.current.updateActiveDraft(winner, editor));
    act(() => b.result.current.updateActiveDraft(local, editor));
    const [copy] = listDraftCopies(localStorage);
    expect(readPrimaryDraft(localStorage)?.draft.score).toEqual(winner);
    expect(copy.draft.score).toEqual(local);
    const later = { ...local, tempoBpm: 72 };
    act(() => b.result.current.updateActiveDraft(later, editor));
    act(() => a.result.current.discardCopy(copy));
    expect(listDraftCopies(localStorage)[0].draft.score).toEqual(later);
    a.unmount(); b.unmount();
    const fresh = mount();
    act(() => fresh.result.current.restoreCopy(fresh.result.current.draftCopies[0]));
    expect(fresh.result.current.activeScore).toEqual(later);
    expect(rows().pieces).toEqual([winner]);
  });
  it.each(["primary", "copy"])("keeps the losing %s draft through close, another piece and reopening saved work until explicit discard", slot => {
    const original = score("Contested"), other = score("Other");
    seed(original, other);
    const loser = mount(), winner = mount();
    const editors = slot === "primary" ? [loser, winner] : [winner, loser];
    for (const tab of editors) act(() => tab.result.current.openPiece(original.id));
    const saved = { ...original, tempoBpm: 84 };
    act(() => winner.result.current.updateActiveDraft(saved, editor));
    const losing = { ...original, tempoBpm: 62 };
    act(() => loser.result.current.updateActiveDraft({ ...original, tempoBpm: 60 }, editor));
    act(() => loser.result.current.updateActiveDraft(losing, editor));
    expect(loser.result.current.library.pieces.find(row => row.id === original.id)).toEqual(losing);
    act(() => loser.result.current.closePiece());
    expect(loser.result.current.activeScore).toBeNull();
    act(() => loser.result.current.openPiece(other.id));
    act(() => loser.result.current.reopenSavedLibrary());
    const draft = loser.result.current.draftCopies.find(copy => copy.draft.score.tempoBpm === 62);
    expect(draft?.base).toEqual(original);
    expect(rows().pieces).toEqual([saved, other]);
    act(() => loser.result.current.restoreCopy(draft!));
    expect(loser.result.current.activeScore).toEqual(losing);
    expect(loser.result.current.lastValidatedSavedSnapshot).toBeNull();
    act(() => loser.result.current.closePiece());
    act(() => loser.result.current.discardCopy(draft!));
    expect([readPrimaryDraft(localStorage), ...listDraftCopies(localStorage)].some(copy => copy?.draft.score.tempoBpm === 62)).toBe(false);
    expect(rows().pieces).toEqual([saved, other]);
  });

  it("can close an in-memory editor without database access or changing stored drafts", () => {
    const original = score("No locks"); seed(original);
    const a = mount();
    act(() => a.result.current.openPiece(original.id));
    const before = localStorage.getItem(keys.draft);
    vi.spyOn(locks, "runLibraryTransaction").mockImplementation((bytes, work) => Promise.resolve(work({ bytes: bytes as Storage, writable: false, committed: effect => effect() })));
    act(() => a.result.current.updateActiveDraft({ ...original, tempoBpm: 65 }, editor));
    expect(a.result.current.libraryWriteFailed).toBe(true);
    act(() => a.result.current.closePiece());
    expect(a.result.current.activeScore).toBeNull();
    expect(localStorage.getItem(keys.draft)).toBe(before);
    expect(rows().pieces).toEqual([original]);
  });

  it("keeps a local edit during quota failure and leaves the former library intact", () => {
    const original = score("Study");
    seed(original);
    const a = mount();
    act(() => a.result.current.openPiece(original.id));
    const put = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
      if (key === keys.library) throw new DOMException("Full", "QuotaExceededError");
      put.call(this, key, value);
    });
    const edited = { ...original, title: "Memory" };
    act(() => a.result.current.updateActiveDraft(edited, editor));
    expect(rows().pieces).toEqual([original]);
    expect(readPrimaryDraft(localStorage)?.draft.score).toEqual(edited);
    expect(a.result.current.libraryWriteFailed).toBe(true);
  });
  it("keeps corrupt or unsupported entries and fences stale clear confirmations", () => {
    for (const raw of ["corrupt", '{"schemaVersion":29}']) {
      localStorage.setItem(keys.library, raw);
      const a = mount();
      act(() => a.result.current.createPiece({ title: "Local", keyId: "c-major", timeSignature: "4/4", tempoBpm: 80 }));
      expect(localStorage.getItem(keys.library)).toBe(raw);
      const repaired = score("Repaired elsewhere");
      seed(repaired);
      act(() => a.result.current.clearCorruptArea("library"));
      expect(rows().pieces).toEqual([repaired]);
      a.unmount();
    }
  });
  it("keeps the original editor predecessor after an unrelated refresh and reopening a failed local edit", async () => {
    const one = score("One"), two = score("Two"); seed(one, two);
    const a = mount(), b = mount();
    act(() => b.result.current.openPiece(one.id));
    const oldEdit = { ...one, title: "My version" };
    act(() => a.result.current.renamePiece(one.id, "Authoritative"));
    act(() => b.result.current.updateActiveDraft(oldEdit, editor));
    await act(async () => { await b.result.current.recordPiecePractice(two.id); });
    act(() => b.result.current.openPiece(one.id));
    act(() => b.result.current.updateActiveDraft({ ...oldEdit, tempoBpm: 55 }, editor));
    expect(rows().pieces[0].title).toBe("Authoritative");
    expect(b.result.current.activeScore?.tempoBpm).toBe(55);
  });
  it("leaves an unsupported draft collection intact and keeps the current score available", () => {
    const key = "prelude-staff-builder-draft-copies-v1";
    const raw = '{"schemaVersion":77,"entries":{}}';
    localStorage.setItem(key, raw);
    const a = mount();
    act(() => a.result.current.createPiece({ title: "New score", keyId: "c-major", timeSignature: "4/4", tempoBpm: 80 }));
    expect(localStorage.getItem(key)).toBe(raw);
    expect(a.result.current.activeScore?.title).toBe("New score");
    expect(a.result.current.issues.some(i => i.area === "draft")).toBe(true);
  });
  it("fails closed when IndexedDB is unavailable and after an interrupted open", async () => {
    const native = await vi.importActual<typeof import("@/lib/storage/library-database")>("@/lib/storage/library-database");
    for (const factory of [undefined, { open() { throw new Error("interrupted"); } }]) {
      vi.stubGlobal("indexedDB", factory);
      try {
        const session = await native.openLibrarySession(localStorage);
        expect(session.error).toBeTruthy();
        expect(await session.command(unit => unit.writable)).toBe(false);
        expect(localStorage.length).toBe(0);
      } finally { vi.unstubAllGlobals(); }
    }
  });
});
