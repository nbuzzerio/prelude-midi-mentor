import { FeatureBoundary } from "@/components/feature-boundary";
import { useLibrarySession } from "@/lib/storage/use-library-session";
import { runLibraryTransaction } from "@/lib/storage/library-database";
import { DownloadDialog } from "@/components/download-dialog";
import type { DownloadSnapshot } from "@/lib/files/browser-download";
import { LibraryConflict, mergeLibraryRecords } from "@/lib/storage/library-mutations";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  addPracticeSessionPreset, createPracticeSessionPreset, EMPTY_PRACTICE_SESSION_LIBRARY,
  loadPracticeSessionLibrary, savePracticeSessionLibrary, setLastUsedPracticeSessionPreset, type PracticeSessionStorage,
} from "../practice-session-library";
import { createPracticeSessionRunSnapshot, practiceSessionRunReducer } from "../practice-session-runtime";
import type { PracticeSessionIdFactory, PracticeSessionLibrary, PracticeSessionPreset } from "../practice-session-types";
import { MidiHostVisible } from "@/components/midi/midi-context";
import { PracticeSessionRuntime, PracticeSessionSummary } from "./practice-session-runtime";
import PracticeSessionPresetEditor from "./practice-session-preset-editor";
import WeeklyPracticeImportDialog from "./weekly-practice-import-dialog";
import WeeklyPracticeGuideDialog from "./weekly-practice-guide-dialog";
import PracticeProgramLibrary from "./practice-program-library";

const unavailableStorage: PracticeSessionStorage = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } };
const browserStorage = () => { try { return window.localStorage; } catch { return unavailableStorage; } };
const defaultCreateId: PracticeSessionIdFactory = () => crypto.randomUUID();

type LoadBlock = Readonly<{ raw?: string; reason: "unavailable" | "corrupt" | "unsupported"; message: string }>;

type BuilderProps = Readonly<{ active?: boolean; onActiveRunChange?: (active: boolean) => void; storage?: PracticeSessionStorage; createId?: PracticeSessionIdFactory; createRunId?: () => string; createExerciseToken?: () => string; now?: () => number }>;

export default function PracticeSessionBuilder(props: BuilderProps) {
  const { session, warning } = useLibrarySession(props.storage ?? browserStorage());
  if (!session) return <p role="status">Opening practice libraries…</p>;
  return <>{warning && <p role="alert">{warning}</p>}<PracticeSessionEditor {...props} storage={session} localOnly={Boolean(session.error)} /></>;
}

function PracticeSessionEditor({ localOnly, active = true, onActiveRunChange, storage = browserStorage(), createId = defaultCreateId, createRunId = defaultCreateId, createExerciseToken = defaultCreateId, now = Date.now }: BuilderProps & { localOnly: boolean }) {
  const initial = useMemo(() => loadPracticeSessionLibrary(storage), [storage]);
  const [workingLibrary, showWorkingLibrary] = useState<PracticeSessionLibrary>(initial.ok ? initial.value : EMPTY_PRACTICE_SESSION_LIBRARY);
  const currentWork = useRef(workingLibrary);
  const setWorkingLibrary = (next: PracticeSessionLibrary) => { currentWork.current = next; showWorkingLibrary(next); };
  const [savedLibrary, setSavedLibrary] = useState<PracticeSessionLibrary | null>(initial.ok ? initial.value : null);
  const [loadBlock, setLoadBlock] = useState<LoadBlock | null>(initial.ok || localOnly ? null : initial);
  const [replacementAuthorized, setReplacementAuthorized] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(initial.ok ? initial.value.presets[0]?.id ?? null : null);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const guideButtonRef = useRef<HTMLButtonElement>(null);
  const [run, dispatchRun] = useReducer(practiceSessionRunReducer, null);
  const [exerciseFailed, setExerciseFailed] = useState(false);
  const runActive = run?.status === "active" && !exerciseFailed;
  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const [weeklyInputActive, setWeeklyInputActive] = useState(false);
  // A hidden active host still owns its engine. Report only this fact; do not alter the run.
  useLayoutEffect(() => { onActiveRunChange?.(runActive || weeklyInputActive); }, [onActiveRunChange, runActive, weeklyInputActive]);
  const dirty = replacementAuthorized || JSON.stringify(workingLibrary) !== JSON.stringify(savedLibrary ?? EMPTY_PRACTICE_SESSION_LIBRARY);
  const localStatus = dirty ? "Unsaved local presets" : "Local working copy";
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [localDownload, setLocalDownload] = useState<DownloadSnapshot | null>(null);
  const [editorVisit, setEditorVisit] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  const replacement = useRef<string | undefined>(undefined);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (dirty || pending.current) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  const retry = () => {
    if (pending.current) return;
    pending.current = true; setSaving(true);
    void runLibraryTransaction(storage, unit => {
      const result = loadPracticeSessionLibrary(unit.bytes);
      unit.committed(() => {
        pending.current = false; setSaving(false);
        if (!unit.writable) { setStatus("Could not reopen the stored presets. Your local working copy is still available."); return; }
        if (result.ok) {
          setEditorVisit(v => v + 1); setConflict(false); setSaveFailed(false); replacement.current = undefined;
          setWorkingLibrary(result.value); setSavedLibrary(result.value); setLoadBlock(null); setReplacementAuthorized(false);
          setSelectedPresetId(result.value.presets[0]?.id ?? null); setStatus("");
        } else setLoadBlock(result);
      });
    }).catch(() => {
      pending.current = false; setSaving(false);
      setStatus("Could not reopen the stored presets. Your local working copy is still available.");
    });
  };
  const startFresh = () => {
    if (!window.confirm("Start a new Practice Session library? Your existing stored data will be replaced only when you choose Save.")) return;
    replacement.current = loadBlock?.raw;
    setConflict(false); setSaveFailed(false);
    setWorkingLibrary({ schemaVersion: 2, presets: [], curricula: [], lastUsedPresetId: null }); setSavedLibrary(null); setLoadBlock(null); setReplacementAuthorized(true); setSelectedPresetId(null); setSelectedExerciseId(null); setStatus("Existing stored data is unchanged until you save.");
  };
  const persist = (desired: PracticeSessionLibrary, starting = false) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    void savePracticeSessionLibrary(storage, desired, savedLibrary ?? EMPTY_PRACTICE_SESSION_LIBRARY, replacement.current).then(result => {
      if (result.ok) {
        const latest = currentWork.current;
        try {
          const remaining = latest === desired ? result.value : {
            ...result.value,
            presets: mergeLibraryRecords(desired.presets, latest.presets, result.value.presets),
            curricula: mergeLibraryRecords(desired.curricula, latest.curricula, result.value.curricula),
            lastUsedPresetId: latest.lastUsedPresetId === desired.lastUsedPresetId ? result.value.lastUsedPresetId : latest.lastUsedPresetId,
          };
          setWorkingLibrary(remaining);
          setSavedLibrary(result.value); setReplacementAuthorized(false);
          replacement.current = undefined; setConflict(false); setSaveFailed(false);
          setStatus(starting ? "" : remaining === result.value ? "Practice Sessions saved." : "Earlier changes saved. Your newer edits are still in this tab.");
        } catch (error) {
          setConflict(true); setSaveFailed(true); setStatus(error instanceof LibraryConflict ? error.message : "Newer local edits are still in this tab.");
        }
      } else {
        setSaveFailed(true); setConflict(result.reason === "conflict");
        setStatus((starting ? "Practice started, but the last-used preference could not be saved. " : "") + result.message + " Your unsaved changes remain in this tab.");
      }
    }).catch(() => {
      setSaveFailed(true);
      setStatus("Prelude could not confirm that your presets were saved. Your local working copy is available to download.");
    }).finally(() => { pending.current = false; setSaving(false); });
  };
  const save = () => persist(workingLibrary);
  const createPreset = () => {
    const preset = createPracticeSessionPreset("New Practice Session", createId);
    if (!preset.ok) return;
    const result = addPracticeSessionPreset(workingLibrary, preset.value);
    if (result.ok) { setEditorVisit(v => v + 1); setWorkingLibrary(result.value); setSelectedPresetId(preset.value.id); setSelectedExerciseId(null); setStatus(conflict || localOnly ? "Added a preset to your local working copy." : "Created a new preset. Save when you are ready."); }
  };
  const startPractice = (preset: PracticeSessionPreset) => {
    if (weeklyBusy) return;
    const cleanBeforeStart = savedLibrary !== null && JSON.stringify(workingLibrary) === JSON.stringify(savedLibrary);
    const updated = setLastUsedPracticeSessionPreset(workingLibrary, preset.id);
    if (!updated.ok) return;
    const nextWorkingLibrary = updated.value;
    setWorkingLibrary(nextWorkingLibrary);
    if (cleanBeforeStart) persist(nextWorkingLibrary, true);
    dispatchRun({ type: "START_RUN", runId: createRunId(), startedAt: now(), firstExerciseToken: createExerciseToken(), snapshot: createPracticeSessionRunSnapshot(preset), foreground: document.visibilityState !== "hidden" });
  };
  const closeImport = () => { setImportOpen(false); window.setTimeout(() => importButtonRef.current?.focus()); };
  const closeGuide = () => { setGuideOpen(false); window.setTimeout(() => guideButtonRef.current?.focus()); };
  const returnToEditor = () => { setExerciseFailed(false); dispatchRun({ type: "CLEAR_RUN" }); };
  if (run?.status === "active") return <><FeatureBoundary name="Practice exercise" active={active} allowRetry={false} onFailure={() => setExerciseFailed(true)} exitLabel="Return to preset editor" onExit={returnToEditor}
    recovery="This exercise stopped. Return to your preset to start a new practice session. Progress in this run may be lost.">
    <MidiHostVisible.Provider value={active}><PracticeSessionRuntime createExerciseToken={createExerciseToken} dispatch={dispatchRun} now={now} run={run} /></MidiHostVisible.Provider>
  </FeatureBoundary>{active && status && <p aria-live="polite" className="mx-auto mt-4 w-full max-w-7xl text-sm text-zinc-300" role="status">{status}</p>}</>;
  if (run?.status === "summary") return <FeatureBoundary name="Practice summary" active={active} exitLabel="Return to preset editor" onExit={returnToEditor}
    recovery="Retry to view this session’s results. Returning to the editor closes the summary."><PracticeSessionSummary onBack={returnToEditor} run={run} /></FeatureBoundary>;
  return <section aria-labelledby="practice-sessions-title" className="mx-auto w-full max-w-7xl text-white">
    <FeatureBoundary name="Practice libraries" active={active} recovery="Your working presets are still in this tab. Retry to return to the libraries.">
    <PracticeProgramLibrary active={active} onBusyChange={setWeeklyBusy} onInputChange={setWeeklyInputActive}>
    {saving && <p role="status">Saving Practice Sessions…</p>}
    <div inert={weeklyBusy || saving || undefined} hidden={weeklyBusy}>
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4">
      <div className="mr-auto"><h1 className="text-2xl font-bold" id="practice-sessions-title">Practice Sessions</h1><p className="mt-1 text-sm text-zinc-400">Build and save practice-session presets.</p></div>
      {!loadBlock && <><span className={localOnly || dirty || saveFailed || saving ? "text-amber-300" : "text-emerald-300"}>{localOnly ? localStatus : saving ? "Saving…" : dirty ? "Unsaved changes" : saveFailed ? "Save unavailable" : "Saved"}</span><button className="min-h-11 rounded bg-sky-500 px-4 font-semibold disabled:opacity-40" disabled={localOnly || !dirty || saving || conflict} onClick={save} type="button">Save</button><button className="min-h-11 rounded bg-zinc-800 px-4" onClick={createPreset} type="button">New Preset</button><div className="flex items-center gap-1"><button className="min-h-11 rounded border border-zinc-600 px-4" onClick={() => setImportOpen(true)} ref={importButtonRef} type="button">Import Weekly Plan</button><button aria-label="How to generate a Weekly Practice plan with AI" className="min-h-11 min-w-11 rounded border border-zinc-600 px-3 text-lg font-semibold" onClick={() => setGuideOpen(true)} ref={guideButtonRef} title="How to generate a Weekly Practice plan with AI" type="button">?</button></div></>}
    </div>
    {(saveFailed || (localOnly && dirty)) && <section aria-label="Recover unsaved practice presets">
      {conflict && <strong>The preset library changed elsewhere. Your local changes are still available.</strong>}
      <p>{localOnly ? "Download or copy your local presets before closing or reloading this tab. When site storage is available, use the JSON as a reference to recreate and save your presets." : "Download or copy your local library JSON before reopening the saved presets."}</p>
      <textarea aria-label="Local practice library JSON" readOnly value={JSON.stringify(workingLibrary, null, 2)} />
      <button type="button" onClick={() => setLocalDownload({ blob: new Blob([JSON.stringify(workingLibrary, null, 2)], { type: "application/json" }),
        name: "Local practice presets", fallback: "practice_presets", extension: "json", format: "Practice Session library JSON" })}>Download local preset library</button>
      {conflict && <button type="button" onClick={() => { if (window.confirm("Reopen saved presets and discard this local working copy?")) retry(); }}>Reopen saved presets</button>}
    </section>}
    {loadBlock ? <section aria-label="Practice Session storage problem" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-5"><h2 className="font-semibold">Saved Practice Session data could not be loaded.</h2><p className="mt-2">{loadBlock.message} Your stored data has not been changed.</p><div className="mt-4 flex gap-2"><button className="min-h-11 rounded bg-zinc-800 px-4" onClick={retry} type="button">Retry</button>{loadBlock.reason !== "unavailable" && <button className="min-h-11 rounded border border-red-400/40 px-4 text-red-100" onClick={startFresh} type="button">Start Fresh</button>}</div></section> : <PracticeSessionPresetEditor key={editorVisit} localOnly={localOnly} announce={(message) => { if (active) setStatus(message); }} createId={createId} library={workingLibrary} onLibraryChange={setWorkingLibrary} onSelectExercise={setSelectedExerciseId} onSelectPreset={setSelectedPresetId} onStartPractice={startPractice} selectedExerciseId={selectedExerciseId} selectedPresetId={selectedPresetId} />}
    {active && status && <p aria-live="polite" className="mt-4 text-sm text-zinc-300" role="status">{status}</p>}
    {importOpen && <WeeklyPracticeImportDialog createId={createId} library={workingLibrary} onCancel={closeImport} onImport={(library, firstPresetId, title) => { setWorkingLibrary(library); if (firstPresetId) setSelectedPresetId(firstPresetId); setSelectedExerciseId(null); setStatus(`Imported “${title}”. Changes are not saved yet.`); closeImport(); }} />}
    {localDownload && <DownloadDialog snapshot={localDownload} onCancel={() => setLocalDownload(null)} onSaved={name => {
      setLocalDownload(null); setStatus(`Saved local backup: ${name}.`);
    }} onRequested={name => { setLocalDownload(null); setStatus(`Download requested: ${name}.`); }} />}
    {guideOpen && <WeeklyPracticeGuideDialog onClose={closeGuide} />}
    </div>
    </PracticeProgramLibrary>
    </FeatureBoundary>
  </section>;
}
