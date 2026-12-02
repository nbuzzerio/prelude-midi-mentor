import type { LibraryCommand } from "@/lib/storage/library-database";
import { useMemo, useRef, useState } from "react";
import { LibraryConflict, sameLibraryValue, useLibraryWrites } from "@/lib/storage/library-mutations";
import { listDraftCopies, readPrimaryDraft, StaffBuilderDraftWriter, type DraftCopy } from "../persistence/staff-builder-draft-copies";
import { createStaffBuilderScore, renameStaffBuilderScore, type StaffBuilderFactories } from "../staff-builder-score";
import { duplicateStaffBuilderScore, type StaffBuilderDuplicationMode } from "../staff-builder-duplication";
import type { StaffBuilderScore } from "../staff-builder-types";
import type { StaffBuilderTimeSignature } from "../staff-builder-time";
import type { MusicKeyId } from "@/lib/music/keys";
import type { StaffBuilderDraft, StaffBuilderLibrary } from "../persistence/staff-builder-schema";
import { DEFAULT_STAFF_BUILDER_CAPTURE_STATE, type StaffBuilderCaptureState } from "../staff-builder-capture";
import type { StaffBuilderRhythmState } from "../staff-builder-rhythm";
import { staffBuilderPitchIssues, validateStaffBuilderScore } from "../staff-builder-validation";
import type { StaffBuilderPersistedEditorState } from "./use-staff-builder-editor";
import type { StaffBuilderValidatedSavedSnapshot } from "../staff-builder-practice-readiness";
import { normalizeImportedStaffBuilderPiece, type StaffBuilderImportFactories } from "../persistence/staff-builder-piece-file";
import {
  STAFF_BUILDER_STORAGE_KEYS,
  readStaffBuilderDraft,
  readStaffBuilderIntroductionDismissed,
  readStaffBuilderLibrary,
  readStaffBuilderString,
  removeStaffBuilderValue,
  writeStaffBuilderValue,
  writeStaffBuilderLibraryMutation,
  type StaffBuilderStorage,
} from "../persistence/staff-builder-storage";

export type StaffBuilderStorageIssue = Readonly<{
  area: "library" | "draft" | "lastPieceId" | "introductionDismissed";
  message: string;
  clearable: boolean;
}>;

type InitialState = Readonly<{
  library: StaffBuilderLibrary;
  draft: StaffBuilderDraft | null;
  activeScore: StaffBuilderScore | null;
  activeCaptureState: StaffBuilderCaptureState;
  activeEditorPass: StaffBuilderDraft["editorPass"];
  activeRhythmState: StaffBuilderRhythmState;
  activeSavedPieceId: string | null;
  lastValidatedSavedSnapshot: StaffBuilderValidatedSavedSnapshot | null;
  recoveryDraft: StaffBuilderDraft | null;
  introductionOpen: boolean;
  issues: readonly StaffBuilderStorageIssue[];
  blockedAreas: ReadonlySet<"library" | "draft">;
}>;

function loadInitialState(storage: StaffBuilderStorage): InitialState {
  const libraryResult = readStaffBuilderLibrary(storage);
  const draftResult = readStaffBuilderDraft(storage);
  const introResult = readStaffBuilderIntroductionDismissed(storage);
  const lastPieceResult = readStaffBuilderString(storage, "lastPieceId");
  const issues: StaffBuilderStorageIssue[] = [];
  const blockedAreas = new Set<"library" | "draft">();
  if (!libraryResult.ok) {
    issues.push({ area: "library", message: libraryResult.message, clearable: libraryResult.reason === "corrupt" || libraryResult.reason === "unsupported" });
    blockedAreas.add("library");
  }
  if (!draftResult.ok) {
    issues.push({ area: "draft", message: draftResult.message, clearable: draftResult.reason === "corrupt" || draftResult.reason === "unsupported" });
    blockedAreas.add("draft");
  }
  if (!introResult.ok) issues.push({ area: "introductionDismissed", message: introResult.message, clearable: false });
  if (!lastPieceResult.ok) issues.push({ area: "lastPieceId", message: lastPieceResult.message, clearable: false });
  const library = libraryResult.ok ? libraryResult.value : { schemaVersion: 4 as const, pieces: [], practiceMetadataByPieceId: {} };
  const draft = draftResult.ok ? draftResult.value : null;
  const savedPiece = draft?.savedPieceId ? library.pieces.find(({ id }) => id === draft.savedPieceId) : undefined;
  const draftMatchesSaved = Boolean(draft && savedPiece && JSON.stringify(draft.score) === JSON.stringify(savedPiece));
  const draftIsNewer = draft && (!savedPiece || (Date.parse(draft.updatedAt) > Date.parse(savedPiece.updatedAt) && !draftMatchesSaved));
  const lastPiece = lastPieceResult.ok && lastPieceResult.value
    ? library.pieces.find(({ id }) => id === lastPieceResult.value) ?? null
    : null;
  const activeSavedPiece = draft?.savedPieceId && savedPiece ? savedPiece : lastPiece;
  const activeScore = draftIsNewer ? null : draftMatchesSaved ? draft?.score ?? activeSavedPiece : activeSavedPiece;
  const activeSavedPieceId = draftIsNewer ? null : activeSavedPiece?.id ?? null;
  return {
    library,
    draft,
    activeScore,
    activeCaptureState: draftMatchesSaved ? draft?.captureState ?? DEFAULT_STAFF_BUILDER_CAPTURE_STATE : DEFAULT_STAFF_BUILDER_CAPTURE_STATE,
    activeEditorPass: draftMatchesSaved ? draft?.editorPass ?? "capture" : "capture",
    activeRhythmState: draftMatchesSaved ? draft?.rhythmState ?? { measureIndex: 0, selectedEventId: null } : { measureIndex: 0, selectedEventId: null },
    activeSavedPieceId,
    lastValidatedSavedSnapshot: !draftIsNewer && activeSavedPiece && validateStaffBuilderScore(activeSavedPiece).length === 0
      ? { pieceId: activeSavedPiece.id, score: activeSavedPiece }
      : null,
    recoveryDraft: draftIsNewer ? draft : null,
    introductionOpen: !(introResult.ok && introResult.value),
    issues,
    blockedAreas,
  };
}

export function useStaffBuilderLibrary(storage: StaffBuilderStorage) {
  const initial = useMemo(() => loadInitialState(storage), [storage]);
  const initialDrafts = useMemo(() => {
    try { return { primary: readPrimaryDraft(storage), copies: listDraftCopies(storage), error: "" }; }
    catch { return { primary: null, copies: [], error: "Saved Staff Builder drafts could not be read. Their stored data was kept." }; }
  }, [storage]);
  const writes = useLibraryWrites(storage);
  const [libraryView, setLibraryState] = useState({ library: initial.library, storedLibrary: initial.library, localPieceIds: [] as string[] });
  const { library, storedLibrary, localPieceIds } = libraryView;
  const currentLibrary = useRef(initial.library);
  const lastStoredLibrary = useRef(initial.library);
  const [recencyWarning, setRecencyWarning] = useState<string | null>(null);
  const [libraryWriteFailed, setLibraryWriteFailed] = useState(false);
  const [editorVisit, setEditorVisit] = useState(0);
  const [activeScore, setActiveScore] = useState(initial.activeScore);
  const [activeCaptureState, setActiveCaptureState] = useState(initial.activeCaptureState);
  const [activeEditorPass, setActiveEditorPass] = useState(initial.activeEditorPass);
  const [activeRhythmState, setActiveRhythmState] = useState(initial.activeRhythmState);
  const [activeSavedPieceId, setActiveSavedPieceId] = useState(initial.activeSavedPieceId);
  const [lastValidatedSavedSnapshot, setLastValidatedSavedSnapshot] = useState(initial.lastValidatedSavedSnapshot);
  const [recoveryDraft, setRecoveryDraft] = useState(initial.recoveryDraft);
  const [introductionOpen, setIntroductionOpen] = useState(initial.introductionOpen);
  const [issues, setIssues] = useState<readonly StaffBuilderStorageIssue[]>(initial.issues);
  const [extraDrafts, setExtraDrafts] = useState(initialDrafts.copies);
  const primaryCopy = initialDrafts.primary;
  const olderDivergent = primaryCopy && !initial.recoveryDraft && !sameLibraryValue(primaryCopy.draft.score, initial.activeScore);
  const [olderDraft, setOlderDraft] = useState(olderDivergent ? primaryCopy : null);
  const [writer] = useState(() => new StaffBuilderDraftWriter(storage, olderDivergent ? null : primaryCopy));
  const editorBase = useRef(initial.library.pieces.find(p => p.id === initial.activeSavedPieceId) ?? null);
  const conflictedEditors = useRef(new Set<string>());
  const failedBases = useRef(new Map<string, StaffBuilderScore | null>());
  const editVersion = useRef(0);
  const unreadable = useMemo(() => {
    const result = new Map<string, string | null>();
    for (const area of initial.blockedAreas) {
      try { result.set(area, storage.getItem(STAFF_BUILDER_STORAGE_KEYS[area])); } catch { /* unavailable */ }
    }
    return result;
  }, [initial, storage]);

  function showIssue(area: StaffBuilderStorageIssue["area"], message: string) {
    setIssues(current => [...current.filter(i => i.area !== area || i.clearable), { area, message, clearable: false }]);
  }
  function clearIssue(area: StaffBuilderStorageIssue["area"]) {
    setIssues(current => current.filter(i => i.area !== area || i.clearable));
  }
  function setLibrary(next: StaffBuilderLibrary) { currentLibrary.current = next; setLibraryState({ library: next, storedLibrary: lastStoredLibrary.current, localPieceIds: [...failedBases.current.keys()] }); }
  function authoritative(bytes: StaffBuilderStorage) {
    const read = readStaffBuilderLibrary(bytes);
    if (!read.ok) throw Error(read.message);
    return read.value;
  }
  function requireWrite(unit: LibraryCommand) {
    if (!unit.writable) throw Error(unit.error || "Library storage is unavailable. Export your local work before leaving.");
  }
  function publish(stored: StaffBuilderLibrary) {
    lastStoredLibrary.current = stored;
    const localRows = new Map(currentLibrary.current.pieces.map(p => [p.id, p]));
    const pieces = new Map(stored.pieces.map(p => [p.id, sameLibraryValue(localRows.get(p.id), p) ? localRows.get(p.id)! : p]));
    for (const local of currentLibrary.current.pieces) if (failedBases.current.has(local.id)) pieces.set(local.id, local);
    setLibrary({ ...stored, pieces: [...pieces.values()] });
    setLibraryWriteFailed(failedBases.current.size > 0);
    if (!failedBases.current.size) clearIssue("library");
  }
  function showLocalPiece(score: StaffBuilderScore) {
    const local = currentLibrary.current;
    const pieces = new Map(local.pieces.map(piece => [piece.id, piece]));
    pieces.set(score.id, score);
    setLibrary({ ...local, pieces: [...pieces.values()] });
  }
  function commitPiece(unit: LibraryCommand, expected: StaffBuilderScore | null, next: StaffBuilderScore | null) {
    const id = (next ?? expected)!.id;
    try {
      requireWrite(unit);
      let stored = authoritative(unit.bytes);
      const actual = stored.pieces.find(p => p.id === id) ?? null;
      if (!sameLibraryValue(actual, next)) {
        if (!sameLibraryValue(expected, actual)) {
          unit.committed(() => { lastStoredLibrary.current = stored; });
          throw new LibraryConflict();
        }
        const pieces = stored.pieces.filter(p => p.id !== id);
        const index = stored.pieces.findIndex(p => p.id === id);
        if (next) pieces.splice(index < 0 ? pieces.length : index, 0, next);
        const metadata = { ...stored.practiceMetadataByPieceId };
        if (!next) delete metadata[id];
        stored = { ...stored, pieces, practiceMetadataByPieceId: metadata };
        const result = writeStaffBuilderLibraryMutation(unit.bytes, stored, id);
        if (!result.ok) throw Error(result.message);
      }
      unit.committed(() => {
        failedBases.current.delete(id);
        conflictedEditors.current.delete(id);
        publish(stored);
      });
      return true;
    } catch (error) {
      unit.committed(() => {
        if (error instanceof LibraryConflict && next) conflictedEditors.current.add(id);
        if (next) {
          if (!failedBases.current.has(id)) failedBases.current.set(id, expected);
          showLocalPiece(next);
        }
        setLibraryWriteFailed(true);
        showIssue("library", error instanceof Error ? error.message : "The piece could not be saved.");
      });
      return false;
    }
  }
  function refreshDrafts() {
    try {
      const primary = readPrimaryDraft(storage);
      const saved = lastStoredLibrary.current.pieces.find(piece => piece.id === primary?.draft.savedPieceId);
      const selected = writer.selectedCopy;
      const ownsPrimary = primary && selected?.slot === primary.slot && selected.raw === primary.raw;
      setOlderDraft(primary && !ownsPrimary && !sameLibraryValue(primary.draft.score, saved) ? primary : null);
      setExtraDrafts(listDraftCopies(storage));
    } catch { showIssue("draft", "Saved drafts could not be read. Their stored data was kept."); }
  }
  function saveDraft(unit: LibraryCommand, draft: StaffBuilderDraft, base: StaffBuilderScore | null) {
    try {
      requireWrite(unit);
      if (unreadable.has("draft")) throw Error("The stored draft cannot be replaced until its storage problem is resolved.");
      const staged = writer.forTransaction(unit.bytes);
      staged.save(draft, base);
      unit.committed(() => { writer.select(staged.selectedCopy); clearIssue("draft"); refreshDrafts(); });
      return true;
    } catch (error) {
      unit.committed(() => showIssue("draft", error instanceof LibraryConflict ? error.message : "Your draft could not be saved. Download your local piece before leaving."));
      return false;
    }
  }
  function discardDraft(unit: LibraryCommand, copy: DraftCopy) {
    try {
      requireWrite(unit);
      const staged = writer.forTransaction(unit.bytes);
      staged.discard(copy);
      unit.committed(() => { writer.select(staged.selectedCopy); refreshDrafts(); });
      return true;
    } catch (error) {
      unit.committed(() => showIssue("draft", error instanceof Error ? error.message : "Could not discard the draft."));
      return false;
    }
  }
  const defaults = { editorPass: "capture" as const, captureState: DEFAULT_STAFF_BUILDER_CAPTURE_STATE, rhythmState: { measureIndex: 0, selectedEventId: null } };
  function edit(score: StaffBuilderScore | null, savedId: string | null, validated: boolean, state: StaffBuilderPersistedEditorState = defaults) {
    setEditorVisit(v => v + 1);
    setActiveScore(score); setActiveSavedPieceId(savedId); setActiveEditorPass(state.editorPass);
    setActiveCaptureState(state.captureState); setActiveRhythmState(state.rhythmState);
    setLastValidatedSavedSnapshot(validated && score && validateStaffBuilderScore(score).length === 0 ? { pieceId: score.id, score } : null);
  }
  function enter(unit: LibraryCommand, score: StaffBuilderScore, base: StaffBuilderScore | null, validated: boolean) {
    const saved = saveDraft(unit, { schemaVersion: 3, score, savedPieceId: score.id, updatedAt: score.updatedAt, editorPass: "capture" }, base);
    unit.committed(() => {
      if (!failedBases.current.has(score.id)) conflictedEditors.current.delete(score.id);
      editorBase.current = base;
      edit(score, score.id, validated);
      if (unit.writable && (saved || base)) {
        const pref = writeStaffBuilderValue(storage, "lastPieceId", score.id);
        if (pref.ok) clearIssue("lastPieceId");
        else showIssue("lastPieceId", "The last opened piece could not be remembered. Select it from the library next visit.");
      }
    });
  }
  const createPiece = (input: Readonly<{ title: string; keyId: MusicKeyId; timeSignature: StaffBuilderTimeSignature; tempoBpm: number }>) => {
    const score = createStaffBuilderScore({ title: input.title.trim(), tempoBpm: input.tempoBpm, initialKeySignatureId: input.keyId, initialTimeSignature: input.timeSignature });
    const version = editVersion.current;
    void writes.run(w => { const saved = commitPiece(w, null, score); if (version === editVersion.current) enter(w, score, saved ? score : null, false); });
  };
  const importPiece = (score: StaffBuilderScore, factories?: StaffBuilderImportFactories,
    request: { destination?: StaffBuilderScore; signal?: AbortSignal } = {}) => writes.run(w => {
    const loaded = readStaffBuilderLibrary(w.bytes);
    const stored = loaded.ok ? loaded.value : lastStoredLibrary.current;
    if (loaded.ok && failedBases.current.size && !sameLibraryValue(stored, lastStoredLibrary.current)) throw new LibraryConflict();
    const ids = new Set([...stored.pieces, ...currentLibrary.current.pieces].map(p => p.id));
    // One confirmed file selection gets one destination, including retries after a failed write.
    const imported = request.destination ??= normalizeImportedStaffBuilderPiece(score, ids, factories);
    return { score: imported, persisted: commitPiece(w, null, imported) };
  }, request.signal);
  const duplicatePiece = (id: string, mode: StaffBuilderDuplicationMode, factories?: StaffBuilderFactories, afterOpen?: () => void) => {
    const source = library.pieces.find(p => p.id === id);
    if (!source) return null;
    const copy = duplicateStaffBuilderScore(source, mode, factories);
    const version = editVersion.current;
    void writes.run(w => {
      const saved = commitPiece(w, null, copy);
      if (version === editVersion.current) enter(w, copy, saved ? copy : null, false);
    }).then(() => { if (version === editVersion.current) afterOpen?.(); });
    return copy;
  };
  const openPiece = (id: string, afterOpen?: () => void) => {
    const version = editVersion.current;
    void writes.run(unit => {
      if (version !== editVersion.current) return;
      const local = failedBases.current.has(id);
      const read = readStaffBuilderLibrary(unit.bytes);
      const score = local ? currentLibrary.current.pieces.find(p => p.id === id) : read.ok && read.value.pieces.find(p => p.id === id);
      if (!score) {
        unit.committed(() => {
          setLibraryWriteFailed(true);
          showIssue("library", read.ok ? "That saved piece is no longer available. Reopen the saved library." : read.message);
        });
        return;
      }
      const base = local ? failedBases.current.get(id)! : score;
      enter(unit, score, base, !local);
      return true;
    }).then(opened => { if (opened && version === editVersion.current) afterOpen?.(); });
  };
  const renamePiece = (id: string, title: string) => {
    const before = library.pieces.find(p => p.id === id);
    if (!before || !title.trim()) return;
    const renamed = renameStaffBuilderScore(before, title.trim());
    const local = activeScore && activeSavedPieceId === id && !sameLibraryValue(activeScore, before) ? renameStaffBuilderScore(activeScore, title.trim()) : renamed;
    if (activeSavedPieceId === id) { editVersion.current++; setActiveScore(local); }
    void writes.run(w => {
      const saved = commitPiece(w, before, renamed);
      if (activeSavedPieceId !== id) return;
      const base = saved && sameLibraryValue(editorBase.current, before) ? renamed : editorBase.current;
      w.committed(() => { editorBase.current = base; });
      saveDraft(w, { schemaVersion: 3, score: local, savedPieceId: id, updatedAt: new Date(Math.max(Date.now(), Date.parse(renamed.updatedAt) + 1)).toISOString(),
        editorPass: activeEditorPass, captureState: activeCaptureState, rhythmState: activeRhythmState }, base);
    });
  };
  function close(unit: LibraryCommand, deleted?: StaffBuilderScore) {
    const copy = writer.selectedCopy;
    if (unit.writable && copy) {
      try {
        const stored = authoritative(unit.bytes);
        unit.committed(() => { lastStoredLibrary.current = stored; });
        const saved = deleted ?? stored.pieces.find(piece => piece.id === activeSavedPieceId);
        if (sameLibraryValue(activeScore, saved) && sameLibraryValue(copy.draft.score, saved)) discardDraft(unit, copy);
      } catch (error) {
        unit.committed(() => showIssue("draft", error instanceof Error ? error.message : "The saved draft could not be checked."));
      }
    }
    unit.committed(() => {
      writer.select(null);
      refreshDrafts();
      edit(null, null, false); editorBase.current = null;
      if (unit.writable) {
        const last = readStaffBuilderString(storage, "lastPieceId");
        if (!last.ok) showIssue("lastPieceId", last.message);
        else if (last.value !== null && last.value === activeSavedPieceId) {
          const removed = removeStaffBuilderValue(storage, "lastPieceId");
          if (removed.ok) clearIssue("lastPieceId");
          else showIssue("lastPieceId", "The piece was closed for this visit. It may reopen next time because its preference could not be cleared.");
        }
      }
    });
  }
  const closePiece = () => { const version = editVersion.current; void writes.run(w => { if (version === editVersion.current) close(w); }); };
  const deletePiece = (id: string) => {
    const before = library.pieces.find(p => p.id === id);
    const version = editVersion.current;
    if (before) void writes.run(w => { if (activeSavedPieceId === id && version !== editVersion.current) return; if (commitPiece(w, before, null) && activeSavedPieceId === id) close(w, before); });
  };
  const recordPiecePractice = (id: string, at = new Date().toISOString()) => writes.run(w => {
    try {
      requireWrite(w);
      const stored = authoritative(w.bytes);
      if (!stored.pieces.some(p => p.id === id)) throw new LibraryConflict();
      w.committed(() => setRecencyWarning(null));
      const previous = stored.practiceMetadataByPieceId[id];
      if (previous && previous.lastPracticedAt >= at) return true;
      const next = { ...stored, practiceMetadataByPieceId: { ...stored.practiceMetadataByPieceId, [id]: { ...previous, lastPracticedAt: at } } };
      const result = writeStaffBuilderLibraryMutation(w.bytes, next);
      if (!result.ok) throw Error(result.message);
      w.committed(() => publish(next)); return true;
    } catch (error) {
      w.committed(() => setRecencyWarning("The practice start time could not be saved. " + (error instanceof Error ? error.message : "Browser storage is unavailable.")));
      return false;
    }
  });
  function restoreCopy(copy: DraftCopy) {
    if (writes.isPending()) return;
    const d = copy.draft;
    conflictedEditors.current.delete(d.score.id);
    writer.select(copy);
    editorBase.current = writer.predecessor(copy, lastStoredLibrary.current.pieces.find(p => p.id === d.savedPieceId));
    edit(d.score, d.savedPieceId, false, { editorPass: d.editorPass, captureState: d.captureState ?? defaults.captureState, rhythmState: d.rhythmState ?? defaults.rhythmState });
    setRecoveryDraft(null);
  }
  const restoreDraft = () => { if (primaryCopy) restoreCopy(primaryCopy); };
  function keepRecoveryDraft() {
    if (recoveryDraft && primaryCopy) {
      writer.select(null);
      setOlderDraft(primaryCopy);
      setRecoveryDraft(null);
    }
  }
  const declineDraft = () => {
    if (!primaryCopy) return;
    void writes.run(w => {
      const stored = readStaffBuilderLibrary(w.bytes);
      if (!stored.ok) { showIssue("library", stored.message); return; }
      if (!discardDraft(w, primaryCopy)) return;
      const saved = stored.value.pieces.find(p => p.id === primaryCopy.draft.savedPieceId) ?? null;
      w.committed(() => { editorBase.current = saved; edit(saved, saved?.id ?? null, true); setRecoveryDraft(null); });
    });
  };
  const closeIntroduction = (dismiss: boolean) => {
    setIntroductionOpen(false);
    if (dismiss) {
      const result = writeStaffBuilderValue(storage, "introductionDismissed", "true");
      if (result.ok) clearIssue("introductionDismissed");
      else showIssue("introductionDismissed", "The introduction was dismissed for this visit. Allow site storage to remember it.");
    }
  };
  const updateActiveDraft = (score: StaffBuilderScore, state: StaffBuilderPersistedEditorState) => {
    editVersion.current++;
    setActiveScore(score); setActiveEditorPass(state.editorPass); setActiveCaptureState(state.captureState); setActiveRhythmState(state.rhythmState);
    void writes.run(w => {
      let base = editorBase.current;
      if (activeSavedPieceId && conflictedEditors.current.has(activeSavedPieceId)) {
        w.committed(() => showLocalPiece(score));
      } else if (activeSavedPieceId && (!sameLibraryValue(base, score) || failedBases.current.has(activeSavedPieceId))
        // Keep the imported original until the owner explicitly saves the repaired draft.
        && !(base && staffBuilderPitchIssues(base).length) && commitPiece(w, base, score)) {
        base = score;
        w.committed(() => { editorBase.current = score; });
      }
      saveDraft(w, { schemaVersion: 3, savedPieceId: activeSavedPieceId, updatedAt: new Date(Math.max(Date.now(), Date.parse(score.updatedAt) + 1)).toISOString(), score, ...state }, base);
    });
  };
  const validateAndSave = (score: StaffBuilderScore, state: StaffBuilderPersistedEditorState) => writes.run(w => {
    const invalid = validateStaffBuilderScore(score);
    if (invalid.length) return { ok: false as const, reason: "invalid" as const, issues: invalid };
    const saved = activeSavedPieceId && score.id !== activeSavedPieceId ? { ...score, id: activeSavedPieceId } : score;
    if (!commitPiece(w, editorBase.current, saved)) return { ok: false as const, reason: "storage" as const, issues: [] };
    w.committed(() => {
      editorBase.current = saved; setActiveSavedPieceId(saved.id);
      setLastValidatedSavedSnapshot({ pieceId: saved.id, score: saved });
    });
    const draftSynchronized = saveDraft(w, { schemaVersion: 3, savedPieceId: saved.id, updatedAt: saved.updatedAt, score: saved, ...state }, saved);
    return { ok: true as const, score: saved, draftSynchronized };
  });
  const reopenSavedLibrary = () => {
    if (writes.isPending()) return;
    void writes.run(unit => {
      try {
        requireWrite(unit);
        const stored = authoritative(unit.bytes);
        const primary = readPrimaryDraft(unit.bytes), copies = listDraftCopies(unit.bytes);
        unit.committed(() => {
          failedBases.current.clear(); conflictedEditors.current.clear();
          publish(stored); writer.select(null);
          setRecoveryDraft(null); setExtraDrafts(copies);
          setOlderDraft(primary && !sameLibraryValue(primary.draft.score, stored.pieces.find(p => p.id === primary.draft.savedPieceId)) ? primary : null);
          const saved = stored.pieces.find(p => p.id === activeSavedPieceId) ?? null;
          editorBase.current = saved; edit(saved, saved?.id ?? null, true);
        });
      } catch (error) { showIssue("library", error instanceof Error ? error.message : "The saved library could not be reopened."); }
    });
  };
  const clearCorruptArea = (area: "library" | "draft") => { void writes.run(w => {
    try {
      requireWrite(w);
      const inspected = area === "library" ? readStaffBuilderLibrary(w.bytes) : readStaffBuilderDraft(w.bytes);
      if (inspected.ok || inspected.reason === "unavailable" || !unreadable.has(area) || w.bytes.getItem(STAFF_BUILDER_STORAGE_KEYS[area]) !== unreadable.get(area)) throw new LibraryConflict();
      const result = removeStaffBuilderValue(w.bytes, area);
      if (!result.ok) throw Error(result.message);
      w.committed(() => { unreadable.delete(area); setIssues(current => current.filter(issue => issue.area !== area)); });
    } catch (error) { showIssue(area, error instanceof Error ? error.message : "Could not clear stored data."); }
  }); };
  function readSavedLibrary(done: (result: ReturnType<typeof readStaffBuilderLibrary>) => void) {
    return writes.run(unit => {
      const result = readStaffBuilderLibrary(unit.bytes);
      unit.committed(() => done(unit.writable ? result : { ok: false, reason: "unavailable", message: "Saved pieces are unavailable." }));
    });
  }
  return { readSavedLibrary,
    library, storedLibrary, localPieceIds, libraryWriteFailed, recencyWarning, reopenSavedLibrary, editorVisit, activeScore, activeCaptureState, activeEditorPass, activeRhythmState, activeSavedPieceId, lastValidatedSavedSnapshot, recoveryDraft, introductionOpen, issues,
    createPiece, importPiece, duplicatePiece, openPiece, renamePiece, deletePiece, recordPiecePractice, closePiece, restoreDraft, declineDraft, keepRecoveryDraft, closeIntroduction, reopenIntroduction: () => setIntroductionOpen(true),
    clearCorruptArea, updateActiveDraft, validateAndSave, pending: writes.pending, isPending: writes.isPending, draftReadError: initialDrafts.error,
    draftCopies: [...(olderDraft ? [olderDraft] : []), ...extraDrafts], restoreCopy, discardCopy: (copy: DraftCopy) => { void writes.run(w => { if (discardDraft(w, copy) && copy === olderDraft) w.committed(() => setOlderDraft(null)); }); } };
}
