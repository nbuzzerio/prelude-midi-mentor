import { FeatureBoundary } from "@/components/feature-boundary";
import { useLibrarySession } from "@/lib/storage/use-library-session";
import { sameLibraryValue } from "@/lib/storage/library-mutations";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { PiecePracticeSession } from "@/features/piece-practice/components/piece-practice-session";
import { projectStaffBuilderPieceForPractice } from "@/features/piece-practice/piece-practice-projection";
import type { PiecePracticePiece } from "@/features/piece-practice/piece-practice-types";
import { piecePracticeAssessmentLabel } from "@/features/piece-practice/piece-practice-assessment";
import { PiecePracticeRunConflict, piecePracticeRunStore, selectPiecePracticeRecovery, type PiecePracticeRunRecordV2 } from "@/features/piece-practice/persistence/piece-practice-runs";
import { StaffBuilderIntroduction } from "./staff-builder-introduction";
import { StaffBuilderLibrary, type LibraryFilters } from "./staff-builder-library";
import { StaffBuilderPieceSetup } from "./staff-builder-piece-setup";
import { StaffBuilderWorkspacePlaceholder } from "./staff-builder-workspace-placeholder";
import { StaffBuilderPrintFlow } from "./staff-builder-print-flow";
import { ALL_STAFF_BUILDER_ANNOTATION_LAYERS, type StaffBuilderAnnotationLayer } from "../staff-builder-annotation-layers";
import { useStaffBuilderLibrary } from "../hooks/use-staff-builder-library";
import type { StaffBuilderScore } from "../staff-builder-types";
import { readStaffBuilderSustainPedalLocksInput, writeStaffBuilderValue, type StaffBuilderStorage } from "../persistence/staff-builder-storage";
import { createStaffBuilderPieceDownload, readStaffBuilderPieceFile } from "../persistence/staff-builder-piece-file-browser";
import { DownloadDialog } from "@/components/download-dialog";
import type { DownloadSnapshot } from "@/lib/files/browser-download";
import { RolodexLibrary } from "@/features/piece-practice/rolodex/rolodex-library";
import { createEntry } from "@/features/piece-practice/rolodex/rolodex-model";
import type { RolodexEntry } from "@/features/piece-practice/rolodex/rolodex-types";

import { RecoverableStudyView } from "./recoverable-study-view";

const unavailableStorage: StaffBuilderStorage = {
  getItem: () => { throw new Error("unavailable"); },
  setItem: () => { throw new Error("unavailable"); },
  removeItem: () => { throw new Error("unavailable"); },
};

function browserStorage(): StaffBuilderStorage {
  try { return window.localStorage; } catch { return unavailableStorage; }
}

export type ScoreDestination = "staff-builder" | "piece-library" | "piano-rolodex";
type SessionProps = Readonly<{ storage?: StaffBuilderStorage; microphoneAvailable?: boolean; destination?: ScoreDestination; visit?: number;
  passageDraft?: RolodexEntry; onNavigate?: (destination: ScoreDestination, draft?: RolodexEntry) => void; onAudioGuardChange?: (guard: ((proceed?: () => void, leavingScores?: boolean) => boolean) | null) => void }>;

export default function StaffBuilderSession(props: SessionProps) {
  const { session, warning } = useLibrarySession(props.storage ?? browserStorage());
  if (!session) return <p role="status">Opening score library…</p>;
  return <>{warning && <p role="alert">{warning}</p>}<StaffBuilderEditorSession {...props} storage={session} /></>;
}

function StaffBuilderEditorSession({ storage = browserStorage(), destination = "staff-builder", visit = 0, onAudioGuardChange, ...props }: SessionProps) {
  const state = useStaffBuilderLibrary(storage);
  const [filters, setFilters] = useState<LibraryFilters>({ search: "", sort: "recently-played" });
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importNotice, setImportNotice] = useState<{ message: string; failed: boolean } | null>(null);
  const finishImport = useEffectEvent(async (result: Awaited<ReturnType<typeof readStaffBuilderPieceFile>>, signal: AbortSignal) => {
    if (!result.ok) throw new Error(result.message);
    const imported = await state.importPiece(result.score, undefined, { signal });
    if (signal.aborted) return;
    setImportNotice({ failed: !imported.persisted, message: imported.persisted
      ? `Imported "${imported.score.title}".`
      : `Imported "${imported.score.title}" in memory, but it could not be saved in this browser.` });
  });
  useLayoutEffect(() => {
    if (!importFile) return;
    const controller = new AbortController();
    async function read(file: File) {
      try {
        const result = await readStaffBuilderPieceFile(file);
        if (!controller.signal.aborted) await finishImport(result, controller.signal);
      } catch (error) {
        if (!controller.signal.aborted) setImportNotice({ failed: true, message: error instanceof Error ? error.message : "Prelude could not import that piece. Try selecting the file again." });
      } finally {
        if (!controller.signal.aborted) setImportFile(null);
      }
    }
    void read(importFile);
    return () => controller.abort();
  }, [importFile]);
  const editFromLibraryRef = useRef<string | null>(null);
  const viewGuard = useRef<((proceed?: () => void) => boolean) | null>(null);
  const registerGuard = useCallback((guard: typeof viewGuard.current) => { viewGuard.current = guard; }, []);
  const isPending = state.isPending;
  const memoryOnly = state.libraryWriteFailed || Boolean(state.activeScore && state.issues.some(issue => issue.area === "draft"));
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (memoryOnly) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    onAudioGuardChange?.((proceed, leavingScores) => {
      if (isPending() || (leavingScores && importFile)) return false;
      if (leavingScores && memoryOnly && !window.confirm("Some changes have not been saved to the piece library. Download any local work you need before leaving. Leave the score workspaces?")) return false;
      return viewGuard.current?.(proceed) ?? true;
    });
    return () => { window.removeEventListener("beforeunload", warn); onAudioGuardChange?.(null); };
  }, [onAudioGuardChange, memoryOnly, importFile, isPending]);
  return <>
    {state.recencyWarning && <p role="status">{state.recencyWarning}</p>}
    {state.pending && <p role="status">Saving library changes…</p>}
    {importFile && <div className="staff-builder-storage-notice"><span role="status">Reading {importFile.name}. Cancel the import to leave the score workspaces now.</span>{" "}
      <button type="button" className="staff-builder-secondary-button" onClick={() => setImportFile(null)}>Cancel import</button></div>}
    {importNotice && <div className="staff-builder-storage-notice"><span role={importNotice.failed ? "alert" : "status"}>{importNotice.message}</span>{" "}
      <button type="button" className="staff-builder-secondary-button" aria-label="Dismiss import message" onClick={() => setImportNotice(null)}>Dismiss</button></div>}
    <FeatureBoundary key={`${destination}-${visit}`} name={destination === "staff-builder" ? "Staff Builder" : destination === "piece-library" ? "Piece Library" : "Piano Rolodex"}
      recovery="You can retry this workspace and check the library for saved drafts or practice checkpoints. Unsaved practice and temporary recordings in the failed view may be lost.">
      <ScoreWorkspace importPending={!!importFile} onImportFile={file => { setImportNotice(null); setImportFile(file); }} {...props} onAudioGuardChange={registerGuard} allowViewExit={() => !state.isPending() && (viewGuard.current?.() ?? true)} storage={storage} destination={destination} state={state} filters={filters} onFiltersChange={setFilters} editFromLibraryRef={editFromLibraryRef} />
    </FeatureBoundary>
  </>;
}

function ScoreWorkspace({ storage, destination, state, importPending, onImportFile, filters, onFiltersChange, editFromLibraryRef, microphoneAvailable = true, onNavigate, onAudioGuardChange, allowViewExit, passageDraft }:
  SessionProps & { storage: StaffBuilderStorage; destination: ScoreDestination; state: ReturnType<typeof useStaffBuilderLibrary>;
    importPending: boolean; onImportFile: (file: File) => void; filters: LibraryFilters; onFiltersChange: (next: LibraryFilters) => void; editFromLibraryRef: React.RefObject<string | null>; allowViewExit: () => boolean }) {
  const [initialPedalPreference] = useState(() => readStaffBuilderSustainPedalLocksInput(storage));
  const [sustainPedalLocksInput, setSustainPedalLocksInput] = useState(initialPedalPreference.ok ? initialPedalPreference.value : false);
  const [preferenceError, setPreferenceError] = useState(initialPedalPreference.ok ? null : initialPedalPreference.message);
  const directLibrary = destination === "piece-library";
  const enterEditor = (pieceId: string) => {
    editFromLibraryRef.current = directLibrary ? pieceId : null;
    if (directLibrary) {
      onNavigate?.("staff-builder");
      requestAnimationFrame(() => { if (!document.querySelector("dialog[open]")) document.getElementById("staff-builder-workspace-title")?.focus(); });
    }
  };
  const allowEditorReplacement = () => {
    if (state.isPending()) return false;
    if (state.recoveryDraft) {
      if (!window.confirm("Open another piece and keep the recoverable Staff Builder draft?")) return false;
      state.keepRecoveryDraft();
    } else if (state.activeScore) {
      const saved = state.storedLibrary.pieces.find(piece => piece.id === state.activeSavedPieceId);
      const unsaved = !sameLibraryValue(saved, state.activeScore);
      if ((unsaved || state.libraryWriteFailed || state.issues.some(issue => issue.area === "draft"))
        && !window.confirm("Leave this editor? Download any unsaved work you want to keep. Recoverable drafts stay available.")) return false;
    }
    return true;
  };
  const [rolodex, setRolodex] = useState<{ draft?: RolodexEntry } | null>(null);
  const [practicePiece, setPracticePiece] = useState<PiecePracticePiece | null>(null);
  const [practiceSourceScore, setPracticeSourceScore] = useState<StaffBuilderScore | null>(null);
  const [openedRun, setOpenedRun] = useState<PiecePracticeRunRecordV2 | null>(null);
  const [availableRuns, setAvailableRuns] = useState<unknown[]>([]);
  const [discardConflict, setDiscardConflict] = useState(false);
  const [runStorageError, setRunStorageError] = useState(false);
  const [practiceLaunchError, setPracticeLaunchError] = useState<string | null>(null);
  const [pieceFileStatus, setPieceFileStatus] = useState<Readonly<{ kind: "error" | "success"; message: string }> | null>(null);
  const [printPiece, setPrintPiece] = useState<StaffBuilderScore | null>(null);
  const [download, setDownload] = useState<DownloadSnapshot | null>(null);
  const [studyPiece, setStudyPiece] = useState<StaffBuilderScore | null>(null);
  const [studyLayers, setStudyLayers] = useState<ReadonlySet<StaffBuilderAnnotationLayer>>(() => new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS));
  const studyOpenerRef = useRef<HTMLButtonElement | null>(null);
  const introductionOpenerRef = useRef<HTMLButtonElement>(null);
  const refreshRuns = () => { void piecePracticeRunStore.list().then((runs) => { setAvailableRuns(runs); setRunStorageError(false); }).catch(() => setRunStorageError(true)); };
  useEffect(() => { if (destination !== "piano-rolodex") refreshRuns(); }, [destination]);
  const returnButtonId = useRef("");
  const restoreFocus = () => requestAnimationFrame(() => (document.getElementById(returnButtonId.current) ?? document.getElementById("score-workspace-title"))?.focus());
  const { active: activeRuns, latestCompleted, earlyStops, unrecoverable } = selectPiecePracticeRecovery(availableRuns);
  const latestActive = activeRuns[0];
  const openStoredRun = (parsed: NonNullable<typeof latestCompleted>) => {
    if (!allowViewExit()) return;
    returnButtonId.current = `open-run-${parsed.record.runId}`;
    setPracticeSourceScore(parsed.record.sourceScore);
    setOpenedRun(parsed.record);
    setPracticePiece(parsed.piece);
  };
  const discardStoredRun = (value: unknown) => {
    if (typeof value !== "object" || value === null || !("runId" in value) || typeof value.runId !== "string") return;
    if (!window.confirm(`Discard saved Piece Practice run ${value.runId}? This permanently removes its practice evidence.`)) return;
    setDiscardConflict(false);
    void piecePracticeRunStore.discard(value.runId, value).then(refreshRuns).catch((error: unknown) => {
      if (error instanceof PiecePracticeRunConflict) {
        setDiscardConflict(true);
        refreshRuns();
      } else setRunStorageError(true);
    });
  };
  if (rolodex || destination === "piano-rolodex") return <RolodexLibrary direct={destination === "piano-rolodex"} practiceAvailable={microphoneAvailable}
    sourcesUnavailable={state.issues.some(issue => issue.area === "library")} sources={state.storedLibrary.pieces} initialDraft={rolodex?.draft ?? passageDraft}
    onExit={() => { if (destination === "piano-rolodex") { onNavigate?.("piece-library"); requestAnimationFrame(() => document.getElementById("score-workspace-title")?.focus()); } else if (allowViewExit()) { setRolodex(null); restoreFocus(); } }} onGuardChange={onAudioGuardChange} />;
  if (practicePiece) {
    return <PiecePracticeSession microphoneAvailable={microphoneAvailable} onAudioGuardChange={onAudioGuardChange} key={openedRun?.runId ?? practiceSourceScore?.id ?? practicePiece.sourceScoreId} onExit={() => { setPracticePiece(null); setOpenedRun(null); refreshRuns(); restoreFocus(); }} piece={practicePiece} recoveredRun={openedRun ?? undefined} sourceScore={practiceSourceScore ?? undefined} />;
  }
  const launchPiecePractice = (score: Parameters<typeof projectStaffBuilderPieceForPractice>[0]) => {
    if (!allowViewExit()) return;
    const projection = projectStaffBuilderPieceForPractice(score);
    if (!projection.ok) {
      setPracticeLaunchError("This piece could not be opened for practice because it is not structurally valid.");
      return;
    }
    setPracticeLaunchError(null);
    returnButtonId.current = `practice-piece-${score.id}`;
    state.recordPiecePractice(score.id);
    setPracticeSourceScore(score);
    setOpenedRun(null);
    setPracticePiece(projection.piece);
  };
  const openSavedStudyView = (pieceId: string, opener: HTMLButtonElement) => {
    void state.readSavedLibrary(result => {
      const piece = result.ok ? result.value.pieces.find(({ id }) => id === pieceId) : null;
      if (!piece || (!directLibrary && state.activeScore)) {
        setPieceFileStatus({ kind: "error", message: !result.ok ? result.message : !piece ? "That saved piece is no longer available. It may have been deleted." : "Return to the Piece Library before studying a saved piece." });
        return;
      }
      studyOpenerRef.current = opener;
      setStudyLayers(new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS));
      setStudyPiece(piece);
    });
  };
  const savedPieces = <StaffBuilderLibrary direct={directLibrary} unavailable={state.issues.some(issue => issue.area === "library")} practiceAvailable={microphoneAvailable} filters={filters} onFiltersChange={onFiltersChange}
    activePieceId={state.activeSavedPieceId} onSavePassage={score => {
    if (!allowViewExit()) return;
    returnButtonId.current = `save-passage-${score.id}`;
    try {
      const draft = createEntry(score);
      if (directLibrary && onNavigate) onNavigate("piano-rolodex", draft);
      else setRolodex({ draft });
    }
    catch (e) { setPieceFileStatus({ kind: "error", message: e instanceof Error ? e.message : "This passage cannot be saved." }); }
  }} onDelete={state.deletePiece} onDownload={(score) => {
    try {
      setDownload(createStaffBuilderPieceDownload(score));
    } catch {
      setPieceFileStatus({ kind: "error", message: "Prelude could not download that piece. Try again." });
    }
  }} onDuplicate={(id, mode) => { if (allowViewExit() && allowEditorReplacement()) { state.duplicatePiece(id, mode, undefined, () => enterEditor(id)); } }} importPending={importPending} onImportFile={onImportFile} onOpen={id => {
    if (!allowViewExit()) return;
    if (state.recoveryDraft?.score.id === id) state.restoreDraft();
    else if (state.activeScore?.id !== id) { if (!allowEditorReplacement()) return; state.openPiece(id, () => enterEditor(id)); return; }
    enterEditor(id);
  }} onStudy={openSavedStudyView} onPractice={launchPiecePractice} onPrint={setPrintPiece} onRename={state.renamePiece} localPieceIds={state.localPieceIds} pieces={state.library.pieces} practiceMetadataByPieceId={state.library.practiceMetadataByPieceId} />;
  return (
    <><div className="staff-builder-shell" hidden={studyPiece !== null} style={studyPiece ? { display: "none" } : undefined}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold" id="score-workspace-title" tabIndex={-1}>{directLibrary ? "Piece Library" : "Staff Builder"}</h1>{!directLibrary && <p className="text-zinc-300">Build a simplified, local practice reference.</p>}</div>
        {!directLibrary && <><button className="staff-builder-secondary-button" onClick={state.reopenIntroduction} ref={introductionOpenerRef} type="button">About Staff Builder</button>
        <button className="staff-builder-secondary-button min-h-11" id="open-practice-rolodex" onClick={() => { if (allowViewExit()) { returnButtonId.current = "open-practice-rolodex"; setRolodex({}); } }} type="button">Practice Rolodex</button></>}
      </header>

      {directLibrary && savedPieces}
      <aside className="staff-builder-storage-notice">
        <strong>Pieces are stored only in this browser and device.</strong> Clearing browser data may delete pieces. Pieces are not synced; download Prelude piece files to keep backups you can import later.
      </aside>

      {discardConflict && <p role="alert">This run changed elsewhere. Its saved evidence was kept. Review the updated recovery list.</p>}
      {runStorageError && <p role="status">Saved Piece Practice runs are unavailable in this browser. Fresh practice can continue in memory.</p>}
      {latestActive ? <section aria-label="Recovered practice session" className="staff-builder-recovery">
          <strong>Recovered practice session</strong><p>{latestActive.record.sourceScore.title} · {piecePracticeAssessmentLabel(latestActive.record.configuration.assessmentFocus)} · Measures {latestActive.record.configuration.startMeasureIndex + 1}–{(latestActive.record.configuration.endMeasureIndex ?? latestActive.piece.measures.length - 1) + 1}</p>
          <p>Last saved {new Date(latestActive.record.updatedAt).toLocaleString()}</p>
          <p>Starting fresh creates a separate run. You can resume this checkpoint later.</p>
          <button className="staff-builder-secondary-button" disabled={!microphoneAvailable} id={`open-run-${latestActive.record.runId}`} onClick={() => openStoredRun(latestActive)} type="button">Resume Practice</button>
        <button className="staff-builder-danger-button" onClick={() => discardStoredRun(latestActive.record)} type="button">Discard</button>
        {activeRuns.length > 1 && <details><summary>{activeRuns.length - 1} other active saved runs</summary><ul>{activeRuns.slice(1).map((parsed) =>
          <li key={parsed.record.runId}><span>{parsed.record.sourceScore.title} · {new Date(parsed.record.updatedAt).toLocaleString()}</span><button className="staff-builder-secondary-button" disabled={!microphoneAvailable} id={`open-run-${parsed.record.runId}`} onClick={() => openStoredRun(parsed)} type="button">Resume Practice</button><button className="staff-builder-danger-button" onClick={() => discardStoredRun(parsed.record)} type="button">Discard</button></li>
        )}</ul></details>}
      </section> : null}
      {latestCompleted ? <section aria-label="Last completed practice" className="staff-builder-recovery">
          <strong>Last completed practice</strong><p>{latestCompleted.record.sourceScore.title} · Completed {new Date(latestCompleted.record.completedAt!).toLocaleString()} · Assessment: {piecePracticeAssessmentLabel(latestCompleted.record.configuration.assessmentFocus)}</p>
          <button className="staff-builder-secondary-button" disabled={!microphoneAvailable} id={`open-run-${latestCompleted.record.runId}`} onClick={() => openStoredRun(latestCompleted)} type="button">Open Report</button>
      </section> : null}
      {earlyStops.length > 0 && <section aria-label="Early-ended practice" className="staff-builder-recovery">
        <strong>Early-ended practice</strong><ul>{earlyStops.map((run) => <li key={run.record.runId}>
          <span>{run.record.sourceScore.title} · Ended early in measure {run.record.checkpoint.currentMeasureIndex + 1} · {new Date(run.record.updatedAt).toLocaleString()}</span>
          <button className="staff-builder-secondary-button" disabled={!microphoneAvailable} id={`open-run-${run.record.runId}`} onClick={() => openStoredRun(run)} type="button">Open Report</button>
        </li>)}</ul>
      </section>}
      {unrecoverable.length > 0 && <details className="staff-builder-recovery"><summary>Unrecoverable saved runs ({unrecoverable.length})</summary><ul>{unrecoverable.map((run, index) => <li key={`${run.runId ?? "unknown"}:${index}`}><span>Run {run.runId ?? "unknown"}{run.status ? ` · ${run.status}` : ""}{run.updatedAt ? ` · ${new Date(run.updatedAt).toLocaleString()}` : ""} · {run.reason === "unsupported" ? "unsupported version" : "corrupt data"}</span>{run.runId ? <button className="staff-builder-danger-button" onClick={() => discardStoredRun(run.value)} type="button">Discard</button> : null}</li>)}</ul></details>}

      <div aria-live="polite" className="space-y-2">
        {pieceFileStatus && <div className={pieceFileStatus.kind === "error" ? "staff-builder-storage-error" : "text-emerald-300"} role={pieceFileStatus.kind === "error" ? "alert" : "status"}>{pieceFileStatus.message}</div>}
        {practiceLaunchError && <div className="staff-builder-storage-error" role="alert">{practiceLaunchError}</div>}
        {preferenceError && <div className="staff-builder-storage-error" role="alert">{preferenceError} Changes remain available in memory, but may not be saved.</div>}
        {state.issues.map((issue, index) => <div className="staff-builder-storage-error" key={`${issue.area}-${index}`}>
          <span>{issue.message} Changes remain available in memory, but may not be saved.</span>
          {issue.clearable && <button className="staff-builder-danger-button" onClick={() => {
            if (window.confirm(`Clear the ${issue.area} Staff Builder data?`)) state.clearCorruptArea(issue.area as "library" | "draft");
          }} type="button">Clear {issue.area} data</button>}
        </div>)}
      </div>

      {(state.libraryWriteFailed || state.issues.some(issue => issue.area === "draft")) && <button type="button" disabled={state.pending} onClick={() => {
        if (window.confirm("Download any local pieces you want to keep first. Reopen the saved library and replace this working view?")) state.reopenSavedLibrary();
      }}>Reopen saved library</button>}
      {state.draftReadError && <p role="alert">{state.draftReadError}</p>}
      {!directLibrary && state.draftCopies.length > 0 && <section className="staff-builder-recovery" aria-label="Recoverable draft copies">
        <h3>Recoverable drafts</h3>{state.draftCopies.map(copy => <div key={copy.slot}>
          <span>{copy.draft.score.title} · <time dateTime={copy.draft.updatedAt}>{new Date(copy.draft.updatedAt).toLocaleString()}</time> </span>
          <button type="button" disabled={state.pending} onClick={() => { if (allowViewExit() && allowEditorReplacement()) state.restoreCopy(copy); }}>Open draft</button>{" "}
          <button type="button" onClick={() => setDownload(createStaffBuilderPieceDownload(copy.draft.score))}>Download draft</button>{" "}
          <button type="button" disabled={state.pending} onClick={() => { if (window.confirm("Discard this saved draft copy?")) state.discardCopy(copy); }}>Discard draft</button>
        </div>)}</section>}
      {(state.libraryWriteFailed || state.issues.some(issue => issue.area === "draft")) && state.activeScore && <button type="button" onClick={() => setDownload(createStaffBuilderPieceDownload(state.activeScore!))}>Download local piece</button>}
      {!directLibrary && state.recoveryDraft && <section className="staff-builder-recovery" role="alert">
        <strong>A newer Staff Builder draft is available.</strong>
        <div className="flex gap-2"><button className="staff-builder-secondary-button" onClick={state.restoreDraft} type="button">Restore Draft</button><button className="staff-builder-secondary-button" onClick={state.declineDraft} type="button">Use Saved Version</button></div>
      </section>}

      {!microphoneAvailable && <p role="status">Finish the active Practice Session to edit or start standalone practice.</p>}
      {!directLibrary && state.activeScore
        ? microphoneAvailable && <div className="staff-builder-editor-layout"><StaffBuilderWorkspacePlaceholder
              initialCaptureState={state.activeCaptureState}
              initialEditorPass={state.activeEditorPass}
              initialRhythmState={state.activeRhythmState}
              key={`${state.activeScore.id}:${state.editorVisit}`}
              onClose={() => { if (state.isPending() || !allowEditorReplacement()) return; const opener = editFromLibraryRef.current;
                if (opener && onNavigate) {
                  onNavigate("piece-library");
                  requestAnimationFrame(() => {
                    if (!document.getElementById("staff-builder-workspace-title"))
                      (document.getElementById(`edit-piece-${opener}`) ?? document.getElementById("score-workspace-title"))?.focus();
                  });
                } else if (window.confirm("Return to Piece Library?")) state.closePiece(); }}
              onGuardChange={onAudioGuardChange}
              onDraftChange={state.updateActiveDraft}
              onPracticePiece={launchPiecePractice}
              onValidatedSave={state.validateAndSave}
              savePending={state.pending} savingAvailable={!state.issues.some(({ area }) => area === "library" || area === "draft")}
              score={state.activeScore}
              sustainPedalLocksInput={sustainPedalLocksInput}
              onSustainPedalLocksInputChange={(enabled) => {
                setSustainPedalLocksInput(enabled);
                const result = writeStaffBuilderValue(storage, "sustainPedalLocksInput", enabled);
                setPreferenceError(result.ok ? null : result.message);
              }}
              validatedSavedSnapshot={state.lastValidatedSavedSnapshot}
            /></div>
        : !directLibrary && <div className="staff-builder-columns">
            {savedPieces}
            {microphoneAvailable && <StaffBuilderPieceSetup onCreate={input => { if (!state.isPending() && allowEditorReplacement()) state.createPiece(input); }} onGuardChange={onAudioGuardChange} />}
          </div>}
      {!directLibrary && state.introductionOpen && <StaffBuilderIntroduction onClose={state.closeIntroduction} returnFocusRef={introductionOpenerRef} />}
      {printPiece && <StaffBuilderPrintFlow onClose={() => setPrintPiece(null)} score={printPiece} />}
      {download && <DownloadDialog snapshot={download} onCancel={() => setDownload(null)} onRequested={filename => {
        setDownload(null); setPieceFileStatus({ kind: "success", message: `Download requested: ${filename}.` });
      }} onSaved={filename => { setDownload(null); setPieceFileStatus({ kind: "success", message: `Saved: ${filename}.` }); }} />}
    </div>{studyPiece && <RecoverableStudyView score={studyPiece} visibleAnnotationLayers={studyLayers} onLayerVisibilityChange={(layer, visible) => setStudyLayers((current) => { const next = new Set(current); if (visible) next.add(layer); else next.delete(layer); return next; })} onShowAllAnnotationLayers={() => setStudyLayers(new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS))} onHideAllAnnotationLayers={() => setStudyLayers(new Set())} onExit={() => { setStudyPiece(null); requestAnimationFrame(() => studyOpenerRef.current?.focus({ preventScroll: true })); }} />}</>
  );
}
