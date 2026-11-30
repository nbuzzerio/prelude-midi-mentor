import { useCallback, useEffect, useRef, useState } from "react";
import { ImprovLibraryError, type ImprovArchiveLibrary, type ImprovCollection, type ImprovLibraryMetadata } from "../improv-library";

export function improvErrorMessage(error: unknown): string {
  if (!(error instanceof ImprovLibraryError)) return error instanceof Error ? error.message : "The operation failed. Your existing evidence has not been replaced.";
  const messages: Record<ImprovLibraryError["reason"], string> = {
    unavailable: "Local storage is unavailable. Check browser permissions or private browsing settings.", blocked: "Another Prelude tab is blocking local storage. Close it and retry.",
    closed: "This library session has closed. Reopen Improv.", "write-failed": "Local save failed. Pending evidence remains in this tab; retry before leaving.",
    quota: "Browser storage is full. Pending evidence remains in this tab. Make room and retry; Prelude will not delete older takes.",
    corrupt: "This evidence is invalid or corrupt. It was not imported or replaced.", unsupported: "This file or stored format is not supported by this version of Prelude.",
    "not-found": "That collection or take has been deleted. Refresh the library.", collision: "The destination identity already exists. Nothing was overwritten; retry to create a separate history.",
    limit: "The file or library exceeds a supported size limit. Nothing was silently removed.", stale: "Another tab changed this item. Refresh and retry.",
    owned: "Another capture owns this take. End that capture or return later to recover its saved prefix.", "lease-expired": "Capture ownership expired. This take cannot resume; recover its saved prefix.",
    "clock-regressed": "The system clock changed. Capture has stopped; retry saving the retained evidence.", "confirmation-required": "Explicit deletion confirmation is required.",
  };
  return messages[error.reason];
}

export type ImprovTakeHistory =
  | { status: "unloaded" | "loading" | "failed" | "stale" }
  | { status: "empty" | "populated"; collection: ImprovCollection; takes: ImprovLibraryMetadata["takes"]; signal: AbortSignal };

export function useImprovLibrary(library: ImprovArchiveLibrary) {
  const [collections, setCollections] = useState<ImprovLibraryMetadata["collections"]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [history, setHistory] = useState<ImprovTakeHistory>({ status: "unloaded" });
  // Keep the last successful identity and revoke its actions as soon as verification restarts.
  const lastVerified = useRef<{ id: string; owner: AbortController } | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false), [writing, setWriting] = useState(false);
  const reader = useRef<AbortController | null>(null), writer = useRef<symbol | null>(null);
  const selectedRef = useRef(""), selectionVersion = useRef(0), mounted = useRef(false);

  const refresh = useCallback(async (wanted = selectedRef.current) => {
    if (!mounted.current) return;
    reader.current?.abort();
    lastVerified.current?.owner.abort();
    const controller = new AbortController();
    reader.current = controller; setReading(true);
    setHistory({ status: wanted ? "loading" : "unloaded" });
    setError("");
    try {
      const snapshot = await library.readMetadata(wanted, controller.signal);
      if (controller.signal.aborted) return;
      const collection = snapshot.selectedId ? snapshot.collections.find(item => item.collectionId === snapshot.selectedId) : null;
      if (snapshot.selectedId && (snapshot.selectedId !== wanted || !collection)) throw new ImprovLibraryError("corrupt");
      lastVerified.current = collection ? { id: collection.collectionId, owner: controller } : null;
      selectedRef.current = snapshot.selectedId;
      setCollections(snapshot.collections); setSelectedId(snapshot.selectedId);
      setHistory(collection ? { status: snapshot.takes.length ? "populated" : "empty", collection, takes: snapshot.takes, signal: controller.signal }
        : { status: "unloaded" });
    } catch (failure) {
      if (!controller.signal.aborted) {
        setHistory({ status: wanted === lastVerified.current?.id ? "stale" : "failed" });
        setError(failure instanceof ImprovLibraryError && failure.reason === "write-failed"
          ? "The library could not be read. Use Refresh library to try again." : improvErrorMessage(failure));
      }
    } finally {
      if (reader.current === controller) { reader.current = null; setReading(false); }
    }
  }, [library]);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    queueMicrotask(() => { if (active) { setWriting(false); void refresh(); } });
    return () => {
      active = false; mounted.current = false; writer.current = null;
      reader.current?.abort(); reader.current = null;
      lastVerified.current?.owner.abort(); lastVerified.current = null;
    };
  }, [refresh]);
  const select = (id: string) => {
    selectionVersion.current++; selectedRef.current = id; setSelectedId(id); void refresh(id);
  };
  const invalidateHistory = useCallback(() => {
    lastVerified.current?.owner.abort();
    const id = selectedRef.current;
    setHistory({ status: !id ? "unloaded" : id === lastVerified.current?.id ? "stale" : "failed" });
  }, []);
  async function act<T>(operation: () => Promise<T>, selectAfter?: (result: T) => string) {
    if (writer.current || !mounted.current) return;
    const token = Symbol(), selection = selectionVersion.current;
    writer.current = token; setWriting(true);
    if (reader.current) {
      reader.current.abort(); reader.current = null; setReading(false); invalidateHistory();
    }
    try {
      const result = await operation();
      if (writer.current !== token) return;
      if (selectAfter && selection === selectionVersion.current) {
        selectedRef.current = selectAfter(result); setSelectedId(selectedRef.current);
      }
      // A commit can land after a prior read's snapshot. Re-read the current selection.
      await refresh();
    } catch (failure) {
      if (writer.current === token) {
        if (selection === selectionVersion.current && failure instanceof ImprovLibraryError
          && (failure.reason === "stale" || failure.reason === "not-found")) invalidateHistory();
        setError(improvErrorMessage(failure));
      }
    }
    finally { if (writer.current === token) { writer.current = null; setWriting(false); } }
  }
  const create = (title: string, activity: ImprovCollection["activity"]) => act(
    () => library.createCollection(crypto.randomUUID(), title.trim() || (activity === "free-improvisation" ? "Untitled improvisation" : "Untitled piece"), activity),
    item => item.collectionId);
  return { collections, selectedId, selected: collections.find(c => c.collectionId === selectedId) ?? null,
    history, error, busy: reading || writing, writing, refresh, select, act, create, invalidateHistory };
}
