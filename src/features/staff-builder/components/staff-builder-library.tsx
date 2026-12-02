import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { StaffBuilderPiecePracticeMetadata } from "../persistence/staff-builder-schema";
import type { StaffBuilderDuplicationMode } from "../staff-builder-duplication";
import { sortStaffBuilderLibraryPieces, type StaffBuilderLibrarySort } from "../staff-builder-library-sorting";
import type { StaffBuilderScore } from "../staff-builder-types";
import { validateStaffBuilderScore } from "../staff-builder-validation";
import { ContinuousHistory } from "@/features/piece-practice/continuous/continuous-workspace";

export type LibraryFilters = { search: string; sort: StaffBuilderLibrarySort };
export function StaffBuilderLibrary({ direct = false, importPending = false, unavailable = false, practiceAvailable = true, localPieceIds = [], filters, onFiltersChange, activePieceId, pieces, practiceMetadataByPieceId, onDelete, onDownload, onDuplicate, onImportFile, onOpen, onStudy, onPractice, onPrint, onRename, onSavePassage }: Readonly<{
  direct?: boolean; localPieceIds?: readonly string[]; importPending?: boolean; unavailable?: boolean; practiceAvailable?: boolean; filters?: LibraryFilters; onFiltersChange?: (filters: LibraryFilters) => void;
  activePieceId: string | null;
  pieces: readonly StaffBuilderScore[];
  practiceMetadataByPieceId: Readonly<Record<string, StaffBuilderPiecePracticeMetadata>>;
  onDelete: (id: string) => void;
  onDownload: (piece: StaffBuilderScore) => void;
  onDuplicate: (id: string, mode: StaffBuilderDuplicationMode) => void;
  onImportFile: (file: File) => void;
  onOpen: (id: string) => void;
  onStudy: (id: string, opener: HTMLButtonElement) => void;
  onPractice: (piece: StaffBuilderScore) => void;
  onPrint: (piece: StaffBuilderScore) => void;
  onRename: (id: string, title: string) => void;
  onSavePassage?: (piece: StaffBuilderScore) => void;
}>) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mutationOpenerRef = useRef<HTMLButtonElement | null>(null);
  const searchId = useId();
  const [localFilters, setLocalFilters] = useState<LibraryFilters>({ search: "", sort: "recently-played" });
  const { search, sort } = filters ?? localFilters;
  const updateFilters = onFiltersChange ?? setLocalFilters;
  const sortedPieces = useMemo(
    () => sortStaffBuilderLibraryPieces({ pieces, practiceMetadataByPieceId }, sort),
    [pieces, practiceMetadataByPieceId, sort],
  );
  const query = search.trim().toLowerCase();
  const visiblePieces = useMemo(
    () => query ? sortedPieces.filter((piece) => piece.title.toLowerCase().includes(query)) : sortedPieces,
    [query, sortedPieces],
  );
  useLayoutEffect(() => {
    const opener = mutationOpenerRef.current;
    mutationOpenerRef.current = null;
    if (opener && !opener.isConnected && (!document.activeElement || document.activeElement === document.body)) {
      searchInputRef.current?.focus();
    }
  });
  return (
    <section className="staff-builder-panel" aria-labelledby="staff-builder-library-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold" id="staff-builder-library-title">{direct ? "Saved pieces" : "Piece library"}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm" htmlFor="staff-builder-library-sort">Sort</label>
          <select className="rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2 text-sm" id="staff-builder-library-sort" onChange={(event) => updateFilters({ search, sort: event.target.value as StaffBuilderLibrarySort })} value={sort}>
            <option value="recently-played">Recently Played</option>
            <option value="recently-updated">Recently Updated</option>
            <option value="alphabetical">Alphabetical</option>
          </select>
          <button className="staff-builder-secondary-button" disabled={importPending} onClick={() => importInputRef.current?.click()} type="button">Import Piece</button>
        </div>
        <input disabled={importPending} accept=".prelude.json,application/json" aria-label="Choose Prelude piece file" className="sr-only" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onImportFile(file);
        }} ref={importInputRef} type="file" />
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-44 text-sm sm:max-w-xs" htmlFor={searchId}>
          Search pieces
          <input aria-describedby={`${searchId}-results`} className="mt-1 min-h-11 w-full min-w-0 rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2" id={searchId} onChange={(event) => updateFilters({ search: event.target.value, sort })} ref={searchInputRef} type="search" value={search} />
        </label>
        {search.length > 0 && <button className="staff-builder-secondary-button min-h-11" onClick={() => {
          updateFilters({ search: "", sort });
          searchInputRef.current?.focus();
        }} type="button">Clear search</button>}
      </div>
      <p aria-atomic="true" aria-live="polite" className="mt-2 text-sm text-zinc-300" id={`${searchId}-results`}>
        {unavailable && !pieces.length ? "Saved pieces are unavailable." : `${query ? `${visiblePieces.length} of ` : ""}${pieces.length} ${pieces.length === 1 ? "piece" : "pieces"}`}
      </p>
      {pieces.length === 0 ? !unavailable && <p>{direct ? "No saved pieces yet. Import a piece or create one in Staff Builder." : "No Staff Builder pieces yet."}</p> : (
        visiblePieces.length === 0 ? <p>No matching pieces. Try another title or clear the search.</p> :
        <ul className="staff-builder-library-list">
          {visiblePieces.map((piece) => {
            const localOnly = localPieceIds.includes(piece.id);
            const issues = validateStaffBuilderScore(piece);
            const practiceEligible = !localOnly && issues.length === 0;
            const pitchIssue = issues.find(issue => issue.code === "pitch-inconsistent");
            const practiceReason = localOnly ? "Save this local version before practicing it."
              : pitchIssue?.message ?? "Complete structural validation before practicing this piece.";
            const practiceReasonId = `staff-builder-practice-reason-${piece.id}`;
            const editButton = <button id={`edit-piece-${piece.id}`} aria-label={direct ? `Edit ${piece.title} in Staff Builder` : `Open ${piece.title}`} className="staff-builder-secondary-button" disabled={!practiceAvailable} onClick={() => onOpen(piece.id)} type="button">{direct ? "Edit in Staff Builder" : "Open"}</button>;
            const practiceButton = <button aria-describedby={!practiceEligible ? practiceReasonId : undefined} aria-label={`Practice ${piece.title}`} className={direct ? "staff-builder-primary-button min-h-11" : "staff-builder-secondary-button"} id={`practice-piece-${piece.id}`} disabled={!practiceEligible || !practiceAvailable} onClick={() => onPractice(piece)} title={!practiceEligible ? practiceReason : undefined} type="button">Practice</button>;
            const management = <>
                  <button aria-label={`Download ${piece.title}`} className="staff-builder-secondary-button" onClick={() => onDownload(piece)} type="button">Download</button>
                  <button aria-label={`Print / PDF ${piece.title}`} className="staff-builder-secondary-button" onClick={() => onPrint(piece)} type="button">Print / PDF</button>
                  <details>
                    <summary aria-label={`Duplicate ${piece.title}`} className="staff-builder-secondary-button cursor-pointer">Duplicate</summary>
                    <div className="mt-2 grid gap-2 rounded-md border border-zinc-600 bg-zinc-950 p-3">
                      <p className="max-w-xs text-sm text-zinc-300">Treble keeps Middle C and above. Bass keeps notes below Middle C.</p>
                      {([
                        ["full", "Duplicate full piece"],
                        ["treble", "Duplicate treble-range copy"],
                        ["bass", "Duplicate bass-range copy"],
                      ] as const).map(([mode, label]) => <button className="staff-builder-secondary-button text-left" key={mode} disabled={!practiceAvailable} onClick={() => onDuplicate(piece.id, mode)} type="button">{label}</button>)}
                    </div>
                  </details>
                  <button aria-label={`Rename ${piece.title}`} className="staff-builder-secondary-button" onClick={(event) => {
                    const title = window.prompt(`Rename ${piece.title}`, piece.title);
                    if (title?.trim()) {
                      mutationOpenerRef.current = event.currentTarget;
                      onRename(piece.id, title);
                    }
                  }} type="button">Rename</button>
                  <button aria-label={`Delete ${piece.title}`} className="staff-builder-danger-button" onClick={(event) => {
                    if (window.confirm(`Delete ${piece.title}? This cannot be undone.`)) {
                      mutationOpenerRef.current = event.currentTarget;
                      onDelete(piece.id);
                    }
                  }} type="button">Delete</button>
            </>;
            return (
              <li className="staff-builder-library-item" key={piece.id}>
                <div><strong>{piece.title}</strong>{activePieceId === piece.id && <span className="ml-2 text-sky-300">Current piece</span>}<span className={practiceEligible ? "ml-2 text-emerald-300" : "ml-2 text-amber-300"}>{localOnly ? "Local version · Unsaved" : practiceEligible ? "Validated" : "Needs validation"}</span><div className="text-sm text-zinc-400">Updated {new Date(piece.updatedAt).toLocaleString()}</div>{!practiceEligible && <div className="text-sm text-amber-200" id={practiceReasonId}>{practiceReason}</div>}</div>
                <div className="flex flex-wrap gap-2">
                  {direct ? practiceButton : editButton}
                  <button aria-label={`Study View ${piece.title}`} className="staff-builder-secondary-button min-h-11" onClick={(event) => onStudy(piece.id, event.currentTarget)} type="button">Study View</button>
                  {direct ? editButton : practiceButton}
                  {pitchIssue && <ContinuousHistory scoreId={piece.id} />}
                  {onSavePassage && <button id={`save-passage-${piece.id}`} aria-label={`Save passage from ${piece.title}`} className="staff-builder-secondary-button min-h-11" disabled={!practiceEligible} type="button" onClick={() => onSavePassage(piece)}>{direct ? "Save to Piano Rolodex" : "Save to Practice Rolodex"}</button>}
                  {direct ? <details><summary className="staff-builder-secondary-button min-h-11 cursor-pointer">Manage piece</summary>
                    <div className="mt-2 flex flex-wrap gap-2">{management}</div></details> : management}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
