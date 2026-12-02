import { RolodexProgressPanel, RolodexAcceptanceControl } from "./rolodex-progress-panel";
import { progressState } from "./rolodex-progress";
import type { RolodexAcceptance } from "./rolodex-progress-types";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DownloadDialog } from "@/components/download-dialog";
import type { DownloadSnapshot } from "@/lib/files/browser-download";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { piecePracticeRunStore } from "../persistence/piece-practice-runs";
import { exportBackup, parseBackup, prepareImport } from "./rolodex-backup";
import { editEntry, instruments, playability, prescriptionKey, ROLODEX_LIMITS, sourceStatus } from "./rolodex-model";
import { RolodexEditor, rolodexButton, rolodexField } from "./rolodex-editor";
import { RolodexPractice } from "./rolodex-practice";
import { rolodexStore, reactivateRolodex, savePhysicalAcceptance } from "./rolodex-store";
import { rolodexSuggestions } from "./rolodex-suggestions";
import type { RolodexEntry, RolodexStore } from "./rolodex-types";

const mutationButton = rolodexButton + " aria-disabled:opacity-40";
const statusLabel = { "needs-practice": "Needs Practice", improving: "Improving", paused: "Paused", archived: "Archived" };
export function RolodexLibrary({ sources, initialDraft, store = rolodexStore, onExit, onGuardChange, direct = false, practiceAvailable = true, sourcesUnavailable = false }: Readonly<{
  direct?: boolean; practiceAvailable?: boolean; sourcesUnavailable?: boolean;
  sources: readonly StaffBuilderScore[]; initialDraft?: RolodexEntry; store?: RolodexStore; onExit: () => void;
  onGuardChange?: (guard: (() => boolean) | null) => void;
}>) {
  const [acceptance, setAcceptance] = useState<RolodexAcceptance | null>(null);
  const [entries, setEntries] = useState<readonly RolodexEntry[]>([]);
  const [unavailable, setUnavailable] = useState(0), [loaded, setLoaded] = useState(false);
  const [editor, setEditor] = useState<{ entry: RolodexEntry; existing: boolean } | null>(initialDraft ? { entry: initialDraft, existing: false } : null);
  const [practice, setPractice] = useState<RolodexEntry | null>(null);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retryChange, setRetryChange] = useState(false);
  type Mutation = () => Promise<string | void>;
  const lock = useRef(false), pendingAction = useRef<Mutation | null>(null);
  const [staleList, setStaleList] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const lastAcknowledgment = useRef("");
  const retryOrder = useRef<string[]>([]);
  const focusAfterRefresh = useRef<{ opener: HTMLElement; ids: string[] } | null>(null);
  const [instrument, setInstrument] = useState("all"), [status, setStatus] = useState("active"), [piece, setPiece] = useState("all"), [priority, setPriority] = useState(false);
  const [download, setDownload] = useState<DownloadSnapshot | null>(null);
  const [imported, setImported] = useState<readonly RolodexEntry[] | null>(null), [remap, setRemap] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const [suggestions, setSuggestions] = useState<readonly RolodexEntry[] | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const suggestionLock = useRef(false), suggestionLoader = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const hadEditor = useRef(Boolean(initialDraft)), libraryHeading = useRef<HTMLHeadingElement>(null);
  const practiceOpener = useRef("");
  useEffect(() => {
    if (!practice && practiceOpener.current) {
      (document.getElementById(practiceOpener.current) ?? libraryHeading.current)?.focus();
      practiceOpener.current = "";
    }
  }, [practice]);
  useEffect(() => {
    if (editor) hadEditor.current = true;
    else if (hadEditor.current) {
      (returnFocus.current ? suggestionLoader.current : libraryHeading.current)?.focus();
      returnFocus.current = false; hadEditor.current = false;
    }
  }, [editor]);
  useEffect(() => {
    if (editor || practice) return;
    onGuardChange?.(() => !lock.current && (!(pendingAction.current || imported) || window.confirm("Leave without finishing the pending Rolodex change?")));
    return () => onGuardChange?.(null);
  }, [editor, practice, imported, onGuardChange]);
  useLayoutEffect(() => {
    if (busy) return;
    const intent = focusAfterRefresh.current;
    focusAfterRefresh.current = null;
    if (!intent || !list.current || list.current.closest("[hidden], [inert]") || (document.activeElement !== document.body && document.activeElement !== intent.opener)) return;
    if (document.activeElement === intent.opener && list.current.contains(intent.opener)) return;
    for (const id of intent.ids) {
      const control = document.getElementById(`manage-passage-${id}`);
      if (control && list.current.contains(control)) { control.focus(); return; }
    }
    (list.current.querySelector("summary") ?? libraryHeading.current)?.focus();
  }, [busy, entries]);
  const reload = useCallback(async () => {
    const listing = await store.list();
    if (focusAfterRefresh.current?.opener !== document.activeElement) focusAfterRefresh.current = null;
    setEntries(listing.entries); setAcceptance(listing.acceptance ?? null); setUnavailable(listing.unavailableCount); setLoaded(true); setStaleList(false);
  }, [store]);
  useEffect(() => {
    let active = true;
    void store.list().then(listing => {
      if (active) { setEntries(listing.entries); setAcceptance(listing.acceptance ?? null); setUnavailable(listing.unavailableCount); setLoaded(true); }
    }, () => { if (active) setError("Rolodex could not be read. Existing records are preserved. Retry Load."); });
    return () => { active = false; };
  }, [store]);
  const perform = async (action: Mutation | null, opener?: HTMLElement, ids: string[] = []) => {
    if (lock.current) return;
    lock.current = true; pendingAction.current = action; retryOrder.current = ids;
    focusAfterRefresh.current = opener && document.activeElement === opener ? { opener, ids } : null;
    setBusy(true); setNotice("");
    let acknowledgment = action ? "" : lastAcknowledgment.current;
    try {
      if (action) acknowledgment = await action() || "";
      lastAcknowledgment.current = acknowledgment;
      pendingAction.current = null;
      await reload();
      lastAcknowledgment.current = "";
      setRetryChange(false);
      setError("");
      if (acknowledgment) setNotice(acknowledgment);
    } catch (e) {
      focusAfterRefresh.current = null;
      setRetryChange(Boolean(pendingAction.current));
      if (pendingAction.current) setError(e instanceof Error ? e.message : "Storage failed. Retry the change or reload passages.");
      else {
        setStaleList(true);
        setError([acknowledgment, "The list could not refresh. Displayed passages may be out of date. Retry Load."].filter(Boolean).join(" "));
      }
    } finally { lock.current = false; setBusy(false); }
  };
  const mutateRow = (entry: RolodexEntry, opener: HTMLButtonElement, action: Mutation) => {
    if (lock.current || staleList) return;
    const index = filtered.findIndex(row => row.id === entry.id);
    const order = [...filtered.slice(index), ...filtered.slice(0, index).reverse()].map(row => row.id);
    void perform(action, opener, order);
  };
  const change = (entry: RolodexEntry, changes: Parameters<typeof editEntry>[1], opener: HTMLButtonElement, acknowledgment: string) => {
    const next = editEntry(entry, changes);
    mutateRow(entry, opener, async () => {
      const result = await store.save(next, entry.revision);
      return result.duplicate ? "A matching passage already exists." : acknowledgment;
    });
  };
  const backup = (selection: readonly RolodexEntry[]) => { try { setDownload(exportBackup(selection)); } catch (e) { setError(String(e)); } };
  if (practice) return <RolodexPractice entry={practice} store={store} onGuardChange={onGuardChange} onExit={() => { setPractice(null); void reload().catch(() => { setStaleList(true); setError("The list could not refresh. Displayed passages may be out of date. Retry Load."); }); }} />;
  if (editor) return <RolodexEditor key={`${editor.entry.id}:${editor.entry.revision}`} entry={editor.entry} existing={editor.existing} store={store} onGuardChange={onGuardChange}
    onCancel={() => setEditor(null)} onSaved={result => {
      setEditor(null); setStatus("all"); setInstrument("all"); setPiece("all"); setPriority(false);
      lastAcknowledgment.current = result.duplicate ? `Matching passage already saved: ${result.entry.nickname || result.entry.sourceTitle}. Use its Practice Now action below.` : "Passage saved locally.";
      void perform(null);
    }} />;
  const filtered = entries.filter(e => (instrument === "all" || e.eligibleInstruments.includes(instrument as typeof e.practiceInstrument))
    && (piece === "all" || e.sourceId === piece) && (!priority || e.priority)
    && (status === "all" || (status === "active" ? (e.status === "needs-practice" || e.status === "improving") && progressState(e, acceptance).stage !== "mastered" : status === "mastered" ? progressState(e, acceptance).stage === "mastered" : e.status === status))).sort((a, b) => Number(b.priority) - Number(a.priority) || b.updatedAt.localeCompare(a.updatedAt));
  const activeCount = entries.filter(e => (e.status === "needs-practice" || e.status === "improving") && progressState(e, acceptance).stage !== "mastered").length;
  return <section onFocusCapture={event => {
    if (focusAfterRefresh.current && event.target !== focusAfterRefresh.current.opener) focusAfterRefresh.current = null;
  }} className="mx-auto grid w-full min-w-0 max-w-6xl gap-4 rounded-xl bg-zinc-900 p-3 text-zinc-100 sm:p-5" aria-labelledby="rolodex-workspace-title">
    <header><h1 id="rolodex-workspace-title" ref={libraryHeading} tabIndex={-1} className="text-2xl font-bold">{direct ? "Piano Rolodex" : "Practice Rolodex"}</h1>{loaded && <p>{activeCount} active {activeCount === 1 ? "passage" : "passages"}</p>}</header>
    <p>Save a passage from Piece Library or Continuous Tempo range selection. Frozen music stays here if the original changes.</p>
    {sourcesUnavailable && <p role="status">The saved piece library is unavailable. Frozen Rolodex passages are still accessible.</p>}
    {!practiceAvailable && <p role="status">Finish the active Practice Session to launch standalone Rolodex practice.</p>}
    <button className={rolodexButton} type="button" disabled={busy} onClick={onExit}>{direct ? "Add passage from Piece Library" : "Return to Piece Library"}</button>
    {notice && <p role="status">{notice}</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" className={mutationButton} aria-disabled={busy} onClick={event => { void perform(pendingAction.current, event.currentTarget, retryOrder.current); }}>{retryChange ? "Retry Rolodex Change" : "Retry Load"}</button>{retryChange && <button type="button" className={mutationButton} aria-disabled={busy}
      onClick={event => { void perform(null, event.currentTarget, retryOrder.current); }}>Reload passages</button>}</div>}
    {unavailable > 0 && <p role="alert">{unavailable} corrupt or unsupported records are preserved. They are excluded from exports and cannot be overwritten. New writes/imports are blocked until the data can be recovered.</p>}
    <details onChangeCapture={() => { focusAfterRefresh.current = null; }}><summary className="min-h-11 cursor-pointer py-2">Filter passages</summary><div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1">Instrument filter<select className={rolodexField} value={instrument} onChange={e => setInstrument(e.target.value)}><option value="all">All instruments</option>{instruments.map(i => <option key={i}>{i}</option>)}</select></label>
      <label className="grid gap-1">Piece filter<select className={rolodexField} value={piece} onChange={e => setPiece(e.target.value)}><option value="all">All pieces</option>{Array.from(new Map(entries.map(e => [e.sourceId, e.sourceTitle]))).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
      <label className="grid gap-1">Status filter<select className={rolodexField} value={status} onChange={e => setStatus(e.target.value)}><option value="active">Active</option><option value="all">All statuses</option><option value="mastered">Mastered at target</option>{Object.entries(statusLabel).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={priority} onChange={e => setPriority(e.target.checked)} />Prioritized only</label>
    </div></details>
    {!loaded && !error && <p role="status">Loading saved passages…</p>}
    {loaded && !filtered.length && <p>No passages in this view.</p>}
    <ul ref={list} className="grid min-w-0 gap-4">{filtered.map(entry => {
      const reason = playability(entry);
      return <li className="grid min-w-0 gap-2 rounded-lg border border-zinc-600 p-3" key={entry.id}>
        <h2 className="break-words text-xl font-semibold">{entry.nickname || entry.sourceTitle}</h2><p className="break-words">{entry.sourceTitle} · Measures {entry.start + 1}–{entry.end + 1}</p>
        <p>Eligible: {entry.eligibleInstruments.join(", ")} · Selected: {entry.practiceInstrument} · Continuous Tempo · {entry.bpm} quarter BPM</p>
        <p>Manual organization: {statusLabel[entry.status]}{entry.priority ? " · Prioritized" : ""}</p>
        <RolodexProgressPanel entry={entry} acceptance={acceptance} />
        {entry.lastPractice && <p>Last acknowledged practice: {new Date(entry.lastPractice.endedAt).toLocaleString()} · {entry.lastPractice.outcome}{entry.lastPractice.prescriptionRevision !== entry.prescriptionRevision ? " · earlier passage settings" : ""}</p>}
        {!sourcesUnavailable && sourceStatus(entry, sources) && <p className="text-sm text-zinc-300">{sourceStatus(entry, sources)}</p>}
        {reason && <p>{reason}</p>}
        <button id={`practice-passage-${entry.id}`} className={rolodexButton} disabled={!practiceAvailable || Boolean(reason) || busy || staleList} type="button" onClick={event => { practiceOpener.current = event.currentTarget.id; setPractice(entry); }}>Practice Now</button>
        <details><summary id={`manage-passage-${entry.id}`} aria-label={`Manage passage ${entry.nickname || entry.sourceTitle}`} className="min-h-11 cursor-pointer py-2">Manage passage</summary><div className="flex flex-wrap gap-2">
          {progressState(entry, acceptance).stage === "mastered" && <button className={mutationButton} aria-disabled={busy || staleList} type="button" onClick={event => {
            const at = new Date().toISOString(); mutateRow(entry, event.currentTarget, async () => { await reactivateRolodex(entry.id, entry.revision, at); return "Reactivated with a fresh qualification cycle. Historical evidence is preserved."; });
          }}>Reactivate Target</button>}
          <button className={rolodexButton} disabled={busy || staleList} type="button" onClick={() => setEditor({ entry, existing: true })}>Edit Range / Settings</button>
          <button className={mutationButton} aria-disabled={busy || staleList} type="button" onClick={event => change(entry, { priority: !entry.priority }, event.currentTarget, entry.priority ? "Passage priority removed." : "Passage prioritized.")}>{entry.priority ? "Remove Priority" : "Prioritize"}</button>
          <button className={mutationButton} aria-disabled={busy || staleList} type="button" onClick={event => change(entry, { status: entry.status === "paused" ? "needs-practice" : "paused" }, event.currentTarget, entry.status === "paused" ? "Passage resumed." : "Passage paused. Find it under Paused.")}>{entry.status === "paused" ? "Resume" : "Pause"}</button>
          <button className={mutationButton} aria-disabled={busy || staleList} type="button" onClick={event => change(entry, { status: entry.status === "archived" ? "needs-practice" : "archived" }, event.currentTarget, entry.status === "archived" ? "Passage reactivated." : "Passage archived. Find it under Archived.")}>{entry.status === "archived" ? "Reactivate" : "Archive"}</button>
          <button className={rolodexButton} type="button" disabled={busy || staleList} onClick={() => backup([entry])}>Export Passage</button>
          <button className={mutationButton} aria-disabled={busy || staleList} type="button" onClick={event => {
            if (lock.current || staleList) return;
            if (window.confirm(`Remove "${entry.nickname || entry.sourceTitle}" from your Rolodex? Export a backup first if needed. Original pieces and A1 attempts remain unchanged.`)) {
              mutateRow(entry, event.currentTarget, async () => { await store.remove(entry.id, entry.revision); return "Passage removed."; });
            }
          }}>Remove</button>
        </div></details>
      </li>;
    })}</ul>
    <RolodexAcceptanceControl acceptance={acceptance} busy={busy || staleList} onSave={next => { const expected = acceptance?.generation ?? null; void perform(async () => { await savePhysicalAcceptance(next, expected); setNotice("Physical acceptance setting saved. Only future compatible attempts can qualify."); }); }} />
    <details><summary className="min-h-11 cursor-pointer py-2">Backup and import</summary>
      <p>Browser-local only. Up to 256 passages, 256 KiB per source, 384 KiB per entry and 64 MiB total. These are application ceilings; available browser quota may be smaller. No automatic removal.</p>
      <div className="flex flex-wrap gap-3"><button className={rolodexButton} type="button" disabled={busy || staleList || !loaded || !entries.length} onClick={() => backup(entries)}>Export Rolodex</button>
        <button className={rolodexButton} type="button" disabled={busy || staleList} onClick={() => importRef.current?.click()}>Import Rolodex Backup</button></div>
      <input ref={importRef} disabled={busy || staleList} className="sr-only" aria-label="Choose Rolodex backup" type="file" accept=".json,application/json" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = "";
        if (!file) return;
        if (file.size > ROLODEX_LIMITS.backupBytes) { setError("Backup exceeds 64 MiB."); return; }
        void file.text().then(raw => { setImported(parseBackup(raw)); setRemap(false); setError(""); }, () => setError("Backup could not be read.")).catch(e => setError(String(e)));
      }} />
      {imported && <div className="grid gap-2 border border-zinc-600 p-3">
        <p>Review import: {imported.length} validated passages. Matching musical prescriptions will be skipped. Conflicting IDs require explicit permission to create new identities. No existing entry will be replaced. Restored progress remains historical; import never enables physical acceptance or creates native A1 acknowledgements.</p>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={remap} onChange={e => setRemap(e.target.checked)} />Import conflicting identities as new passages</label>
        <button className={rolodexButton} disabled={busy || staleList || unavailable > 0} type="button" onClick={() => {
          try {
            const preview = prepareImport(imported, entries, remap);
            void perform(async () => { if (preview.entries.length) await store.importEntries(preview.entries); setImported(null); setStatus("all"); setNotice(`Import acknowledged: ${preview.entries.length} added; ${preview.skipped} matching passages skipped.`); });
          } catch (e) { setError(String(e)); }
        }}>Confirm Import</button><button className={rolodexButton} disabled={busy} type="button" onClick={() => setImported(null)}>Cancel Import</button>
      </div>}
    </details>
    <details open={suggestionsOpen} onToggle={event => setSuggestionsOpen(event.currentTarget.open)}><summary className="min-h-11 cursor-pointer py-2">Optional suggestions from saved pitch-first practice</summary>
      <p>Review and confirm each save. Dismissals last until you leave this library. Completing practice never saves a passage automatically.</p>
      <button ref={suggestionLoader} type="button" className={rolodexButton} disabled={busy || staleList || loadingSuggestions || !loaded || unavailable > 0} onClick={() => {
        if (suggestionLock.current) return;
        suggestionLock.current = true; setSuggestionsOpen(true); setLoadingSuggestions(true); setSuggestions(null);
        void Promise.all([piecePracticeRunStore.list(), store.list()]).then(([records, listing]) => {
          if (listing.unavailableCount) throw Error("Unreadable Rolodex records");
          setEntries(listing.entries); setSuggestions(rolodexSuggestions(records, listing.entries, dismissed));
        }).catch(() => setError("Saved recommendations are unavailable; manual saving is still available."))
          .finally(() => { suggestionLock.current = false; setLoadingSuggestions(false); });
      }}>Load Saved Suggestions</button>
      {loadingSuggestions && <p role="status">Loading saved suggestions…</p>}
      {suggestions?.length === 0 && <p>No retained completed-run recommendations.</p>}
      {suggestions?.filter(entry => !dismissed.has(prescriptionKey(entry)) && !entries.some(saved => prescriptionKey(saved) === prescriptionKey(entry))).map(entry => <div key={entry.id} className="my-3 rounded border border-zinc-600 p-3"><p>{entry.sourceTitle} · Measure {entry.start + 1}: {entry.evidence?.reasons}</p><button type="button" className={rolodexButton} disabled={busy || staleList || !loaded || unavailable > 0} onClick={() => { returnFocus.current = true; setEditor({ entry, existing: false }); }}>Save Suggested Passage to Rolodex</button><button type="button" className={rolodexButton} aria-label={`Dismiss suggestion for ${entry.sourceTitle}, measure ${entry.start + 1}`} onClick={() => { setDismissed(previous => new Set([...previous, prescriptionKey(entry)])); setNotice("Suggestion dismissed for this library visit. No passage was saved."); suggestionLoader.current?.focus(); }}>Dismiss Suggestion</button></div>)}
    </details>
    {download && <DownloadDialog snapshot={download} onCancel={() => setDownload(null)} onRequested={name => { setDownload(null); setNotice(`Download requested: ${name}`); }} onSaved={name => { setDownload(null); setNotice(`Backup saved: ${name}`); }} />}
  </section>;
}
