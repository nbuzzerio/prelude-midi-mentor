import type { StaffBuilderClef } from "../staff-builder-clefs";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  commitStaffBuilderPendingCapture,
  commitStaffBuilderCaptureRest,
  formatStaffBuilderCapturePosition,
  moveStaffBuilderCaptureBackward,
  moveStaffBuilderCaptureForward,
  type StaffBuilderCaptureState,
  type StaffBuilderCaptureInputMode,
  type StaffBuilderPendingCapture,
  routeStaffBuilderCapturePitch,
} from "../staff-builder-capture";
import { deleteStaffBuilderMeasure, insertStaffBuilderMeasure, resolveStaffBuilderMeasureContext, setStaffBuilderMeasureClef, setStaffBuilderMeasureKeySignature, setStaffBuilderMeasureTimeSignature, updateStaffBuilderTempo } from "../staff-builder-score";
import { reconcileStaffBuilderAnnotations } from "../staff-builder-annotations";
import { correctStaffBuilderPitch, deleteStaffBuilderEvent, getInitialStaffBuilderRhythmSelection, reconcileStaffBuilderEventSelection, setStaffBuilderEventDuration, type StaffBuilderEventSelection, type StaffBuilderRhythmState } from "../staff-builder-rhythm";
import type { StaffBuilderScore, StaffBuilderStaff } from "../staff-builder-types";
import { stepDurationToTicks, type StaffBuilderDuration, type StaffBuilderStepDuration, type StaffBuilderTimeSignature } from "../staff-builder-time";
import type { MusicKeyId } from "@/lib/music/keys";
import { createStaffBuilderTies, fillAllStaffBuilderGapsWithRests, fillStaffBuilderGapWithRests, removeStaffBuilderTie, setStaffBuilderInitialKey, setStaffBuilderInitialTime, splitStaffBuilderEventAcrossBarline } from "../staff-builder-corrections";
import { validateStaffBuilderScore, type StaffBuilderIssue } from "../staff-builder-validation";
import { useStaffBuilderHistory } from "./use-staff-builder-history";
import { useStaffBuilderRhythmEditor } from "./use-staff-builder-rhythm-editor";
import { commitStaffBuilderLyricCue, resolveStaffBuilderLyricTarget } from "../staff-builder-lyric-authoring";

export type StaffBuilderEditorPass = "capture" | "rhythm" | "lyrics";
export type StaffBuilderPersistedEditorState = Readonly<{ editorPass: StaffBuilderEditorPass; captureState: StaffBuilderCaptureState; rhythmState: StaffBuilderRhythmState }>;

const EMPTY_PENDING: StaffBuilderPendingCapture = { treble: [], bass: [] };
export const STAFF_BUILDER_TIED_BOUNDARY_INSERT_MESSAGE = "A tie crosses this measure boundary. Remove or resolve the tie before inserting a measure here.";

function hasPending(pending: StaffBuilderPendingCapture): boolean {
  return pending.treble.length > 0 || pending.bass.length > 0;
}

function hasValidPending(pending: StaffBuilderPendingCapture): boolean {
  return hasPending(pending) && [...pending.treble, ...pending.bass].every((midiNumber) => Number.isInteger(midiNumber) && midiNumber >= 0 && midiNumber <= 127);
}

function hasInvalidPending(pending: StaffBuilderPendingCapture): boolean {
  return [...pending.treble, ...pending.bass].some((midiNumber) => !Number.isInteger(midiNumber) || midiNumber < 0 || midiNumber > 127);
}

function toggleSorted(values: readonly number[], midiNumber: number): readonly number[] {
  if (values.includes(midiNumber)) return values.filter((value) => value !== midiNumber);
  return [...values, midiNumber].sort((a, b) => a - b);
}

function scoreFingerprint(score: StaffBuilderScore): string {
  return JSON.stringify(score);
}

export function useStaffBuilderEditor({ score: initialScore, initialCaptureState, initialEditorPass = "capture", initialRhythmState = { measureIndex: 0, selectedEventId: null }, onDraftChange, onValidatedSave, confirmDiscardPending = () => window.confirm("Discard pending pitches and switch editor passes?") }: Readonly<{
  score: StaffBuilderScore;
  initialCaptureState: StaffBuilderCaptureState;
  initialEditorPass?: StaffBuilderEditorPass;
  initialRhythmState?: StaffBuilderRhythmState;
  onDraftChange: (score: StaffBuilderScore, editorState: StaffBuilderPersistedEditorState) => unknown;
  onValidatedSave?: (score: StaffBuilderScore, editorState: StaffBuilderPersistedEditorState) => Readonly<{ ok: boolean; draftSynchronized?: boolean }> | Promise<Readonly<{ ok: boolean; draftSynchronized?: boolean }>>;
  confirmDiscardPending?: () => boolean;
}>) {
  const [score, setScore] = useState(initialScore);
  const [editingLocked, setEditingLocked] = useState(false);
  const commandAccess = useRef({ mounted: false, locked: false, score: initialScore, pending: EMPTY_PENDING });
  useLayoutEffect(() => {
    const access = commandAccess.current;
    access.mounted = true;
    return () => { access.mounted = false; };
  }, []);
  const canEdit = useCallback(() => commandAccess.current.mounted && !commandAccess.current.locked, []);
  const toggleEditingLock = useCallback(() => {
    if (!commandAccess.current.mounted) return;
    // Fence MIDI and retained command callbacks before React updates the controls.
    commandAccess.current.locked = !commandAccess.current.locked;
    setEditingLocked(commandAccess.current.locked);
  }, []);
  const initialScoreFingerprint = scoreFingerprint(initialScore);
  const [sourceFingerprint, setSourceFingerprint] = useState(initialScoreFingerprint);
  const [externalScoreGeneration, setExternalScoreGeneration] = useState(0);
  const [captureState, setCaptureState] = useState(initialCaptureState);
  const [editorPass, setEditorPass] = useState<StaffBuilderEditorPass>(initialEditorPass);
  const [rhythmState, setRhythmState] = useState<StaffBuilderRhythmState>(initialRhythmState);
  const [pending, setPending] = useState<StaffBuilderPendingCapture>(EMPTY_PENDING);
  useLayoutEffect(() => {
    commandAccess.current.score = score;
    commandAccess.current.pending = pending;
  }, [score, pending]);
  const [validationActive, setValidationActive] = useState(false);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);
  const [captureStatus, setCaptureStatus] = useState<string | null>(null);
  if (initialScoreFingerprint !== sourceFingerprint) {
    setSourceFingerprint(initialScoreFingerprint);
    if (initialScoreFingerprint !== scoreFingerprint(score)) {
      setExternalScoreGeneration((generation) => generation + 1);
      setScore(initialScore);
    }
  }
  const history = useStaffBuilderHistory(50, externalScoreGeneration);

  const persist = useCallback((nextScore: StaffBuilderScore, nextCaptureState: StaffBuilderCaptureState, nextEditorPass = editorPass, nextRhythmState = rhythmState) => {
    if (!commandAccess.current.mounted || (commandAccess.current.locked && nextScore !== commandAccess.current.score)) return;
    const reconciledScore = commandAccess.current.locked ? nextScore : reconcileStaffBuilderAnnotations(nextScore);
    commandAccess.current.score = reconciledScore;
    setScore(reconciledScore);
    setCaptureState(nextCaptureState);
    setEditorPass(nextEditorPass);
    setRhythmState(nextRhythmState);
    if (!commandAccess.current.locked) onDraftChange(reconciledScore, { editorPass: nextEditorPass, captureState: nextCaptureState, rhythmState: nextRhythmState });
  }, [editorPass, onDraftChange, rhythmState]);

  const persistOutsideRhythmHistory = useCallback((nextScore: StaffBuilderScore, nextCaptureState: StaffBuilderCaptureState) => {
    if (!canEdit()) return false;
    if (nextScore !== score) history.clear();
    persist(nextScore, nextCaptureState);
  }, [canEdit, history, persist, score]);

  const selectionToState = useCallback((selection: StaffBuilderEventSelection | null, fallback = rhythmState): StaffBuilderRhythmState => ({
    measureIndex: selection?.measureIndex ?? fallback.measureIndex,
    selectedEventId: selection?.eventId ?? null,
  }), [rhythmState]);

  const handleRhythmSelectionChange = useCallback((selection: StaffBuilderEventSelection | null) => {
    persist(score, captureState, "rhythm", selectionToState(selection));
  }, [captureState, persist, score, selectionToState]);

  const handleRhythmMutation = useCallback((nextScore: StaffBuilderScore, selection: StaffBuilderEventSelection | null) => {
    if (!canEdit()) return false;
    history.record(score);
    persist(nextScore, captureState, "rhythm", selectionToState(selection));
  }, [canEdit, captureState, history, persist, score, selectionToState]);

  const rhythm = useStaffBuilderRhythmEditor({ score, initialState: initialRhythmState, canMutate: canEdit, onMutation: handleRhythmMutation, onSelectionChange: handleRhythmSelectionChange });
  const issues = useMemo(() => validateStaffBuilderScore(score), [score]);
  const foundIssueIndex = activeIssueId === null ? -1 : issues.findIndex(({ id }) => id === activeIssueId);
  const activeIssueIndex = validationActive && activeIssueId !== null && issues.length > 0 ? Math.max(0, foundIssueIndex) : -1;
  const activeIssue = activeIssueIndex >= 0 ? issues[activeIssueIndex] ?? null : null;

  const selectIssue = useCallback((next: StaffBuilderIssue | null) => {
    setActiveIssueId(next?.id ?? null);
    if (next?.target.eventId) rhythm.setSelection({ measureIndex: next.target.measureIndex, eventId: next.target.eventId });
  }, [rhythm]);

  const reconcileIssueAfterMutation = useCallback((previous: StaffBuilderIssue | null, nextScore: StaffBuilderScore) => {
    const nextIssues = validateStaffBuilderScore(nextScore);
    if (nextIssues.length === 0) { setActiveIssueId(null); setValidationStatus("All issues are corrected. Ready to save."); return; }
    const retained = previous ? nextIssues.find(({ id }) => id === previous.id) : null;
    const next = retained ?? nextIssues.find((candidate) => !previous || candidate.target.measureIndex > previous.target.measureIndex
      || (candidate.target.measureIndex === previous.target.measureIndex && (candidate.target.positionTicks ?? 0) >= (previous.target.positionTicks ?? 0))) ?? nextIssues[0] ?? null;
    setActiveIssueId(next?.id ?? null);
    if (next?.target.eventId) rhythm.setSelection({ measureIndex: next.target.measureIndex, eventId: next.target.eventId });
  }, [rhythm]);

  const applyHistoryMutation = useCallback((nextScore: StaffBuilderScore, selection: StaffBuilderEventSelection | null = rhythm.selection) => {
    if (!canEdit()) return false;
    if (nextScore === score) return false;
    history.record(score);
    const nextSelection = reconcileStaffBuilderEventSelection(nextScore, selection);
    persist(nextScore, captureState, editorPass, selectionToState(nextSelection));
    reconcileIssueAfterMutation(activeIssue, nextScore);
    return true;
  }, [canEdit, activeIssue, captureState, editorPass, history, persist, reconcileIssueAfterMutation, rhythm.selection, score, selectionToState]);

  const setInputMode = useCallback((inputMode: StaffBuilderCaptureInputMode) => {
    if (!canEdit()) return false;
    if (inputMode === captureState.inputMode) return;
    const next = { ...captureState, inputMode };
    persist(score, next);
  }, [canEdit, captureState, persist, score]);

  const setStepDuration = useCallback((stepDuration: StaffBuilderStepDuration) => {
    if (!canEdit()) return false;
    if (stepDuration === captureState.stepDuration) return;
    const stepTicks = stepDurationToTicks(stepDuration);
    const offsetTicks = Math.floor(captureState.cursor.offsetTicks / stepTicks) * stepTicks;
    const cursorMoves = offsetTicks !== captureState.cursor.offsetTicks;
    if (cursorMoves && hasPending(pending) && !confirmDiscardPending()) return;
    if (cursorMoves) setPending(EMPTY_PENDING);
    const next = { ...captureState, stepDuration, cursor: { ...captureState.cursor, offsetTicks } };
    persist(score, next);
  }, [canEdit, captureState, confirmDiscardPending, pending, persist, score]);

  const setCapturePosition = useCallback((position: Readonly<{ measureIndex: number; offsetTicks: number }>) => {
    if (!canEdit()) return false;
    if (validationActive || (editorPass !== "capture" && editorPass !== "lyrics") || position.measureIndex !== captureState.cursor.measureIndex) return false;
    const capacity = resolveStaffBuilderMeasureContext(score, position.measureIndex).capacityTicks;
    if (!Number.isInteger(position.offsetTicks) || position.offsetTicks < 0 || position.offsetTicks >= capacity || position.offsetTicks % 120 !== 0) return false;
    if (position.offsetTicks === captureState.cursor.offsetTicks) return false;
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    const nextCaptureState = { ...captureState, cursor: position };
    setPending(EMPTY_PENDING);
    persist(score, nextCaptureState);
    return true;
  }, [canEdit, captureState, confirmDiscardPending, editorPass, pending, persist, score, validationActive]);

  const addMidiPitch = useCallback((midiNumber: number) => {
    if (!canEdit()) return false;
    if (!Number.isInteger(midiNumber) || midiNumber < 0 || midiNumber > 127) return;
    setPending((current) => {
      if (!canEdit()) return current;
      const staff = routeStaffBuilderCapturePitch(captureState.inputMode, midiNumber);
      if (current[staff].includes(midiNumber)) return current;
      return { ...current, [staff]: [...current[staff], midiNumber].sort((a, b) => a - b) };
    });
  }, [canEdit, captureState.inputMode]);

  const toggleVirtualPitch = useCallback((midiNumber: number) => {
    if (!canEdit()) return false;
    setPending((current) => {
      if (!canEdit()) return current;
      const staff = routeStaffBuilderCapturePitch(captureState.inputMode, midiNumber);
      return { ...current, [staff]: toggleSorted(current[staff], midiNumber) };
    });
  }, [canEdit, captureState.inputMode]);

  const navigate = useCallback((direction: "forward" | "backward") => {
    if (!canEdit()) return false;
    if (direction === "backward") {
      const cursor = moveStaffBuilderCaptureBackward(score, captureState.cursor, captureState.stepDuration);
      if (cursor === captureState.cursor) return false;
      if (hasPending(pending) && !confirmDiscardPending()) return false;
      setPending(EMPTY_PENDING);
      persistOutsideRhythmHistory(score, { ...captureState, cursor });
      return true;
    }
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    const moved = moveStaffBuilderCaptureForward(score, captureState.cursor, captureState.stepDuration);
    setPending(EMPTY_PENDING);
    persistOutsideRhythmHistory(moved.score, { ...captureState, cursor: moved.cursor });
    return true;
  }, [canEdit, captureState, confirmDiscardPending, pending, persistOutsideRhythmHistory, score]);

  const lockAndContinue = useCallback(() => {
    if (!canEdit()) return false;
    if (hasInvalidPending(pending)) return false;
    const committed = commitStaffBuilderPendingCapture(score, captureState.cursor, pending);
    const moved = moveStaffBuilderCaptureForward(committed, captureState.cursor, captureState.stepDuration);
    setPending(EMPTY_PENDING);
    persistOutsideRhythmHistory(moved.score, { ...captureState, cursor: moved.cursor });
    return true;
  }, [canEdit, captureState, pending, persistOutsideRhythmHistory, score]);

  const addRestAndContinue = useCallback(() => {
    if (!canEdit()) return false;
    const committed = commitStaffBuilderCaptureRest(score, captureState);
    if (!committed.ok) {
      setCaptureStatus("This position is tied. Remove the tie before replacing it with a rest.");
      return false;
    }
    const moved = moveStaffBuilderCaptureForward(committed.score, captureState.cursor, captureState.stepDuration);
    setPending(EMPTY_PENDING);
    setCaptureStatus(`${captureState.stepDuration === "quarter" ? "Quarter" : captureState.stepDuration === "eighth" ? "Eighth" : "Sixteenth"} rest added to ${committed.staves.length === 2 ? "treble and bass" : committed.staves[0]}.`);
    persistOutsideRhythmHistory(moved.score, { ...captureState, cursor: moved.cursor });
    return true;
  }, [canEdit, captureState, persistOutsideRhythmHistory, score]);

  const goToMeasure = useCallback((measureIndex: number) => {
    if (!commandAccess.current.mounted || (commandAccess.current.locked && hasPending(commandAccess.current.pending))) return false;
    if (validationActive || !Number.isInteger(measureIndex) || measureIndex < 0 || measureIndex >= score.measures.length) return false;
    if (editorPass === "capture" || editorPass === "lyrics") {
      if (measureIndex === captureState.cursor.measureIndex && captureState.cursor.offsetTicks === 0) return false;
      if (hasPending(pending) && !confirmDiscardPending()) return false;
      const nextCaptureState = { ...captureState, cursor: { measureIndex, offsetTicks: 0 } };
      setPending(EMPTY_PENDING);
      persist(score, nextCaptureState);
      return true;
    }
    if (measureIndex === rhythm.measureIndex) return false;
    const selection = rhythm.goToMeasure(measureIndex);
    persist(score, captureState, "rhythm", { measureIndex, selectedEventId: selection?.eventId ?? null });
    return true;
  }, [captureState, confirmDiscardPending, editorPass, pending, persist, rhythm, score, validationActive]);

  const insertMeasure = useCallback((insertionIndex: number) => {
    if (!canEdit()) return false;
    if (validationActive) return false;
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    const inserted = insertStaffBuilderMeasure(score, insertionIndex);
    if (!inserted.ok) {
      if (inserted.error === "tie-crosses-boundary") setCaptureStatus(STAFF_BUILDER_TIED_BOUNDARY_INSERT_MESSAGE);
      return false;
    }
    const nextCaptureState = { ...captureState, cursor: { measureIndex: inserted.measureIndex, offsetTicks: 0 } };
    const nextRhythmState = { measureIndex: inserted.measureIndex, selectedEventId: null };
    history.record(score);
    setPending(EMPTY_PENDING);
    setCaptureStatus(`Inserted empty Measure ${inserted.measureIndex + 1}.`);
    rhythm.goToMeasure(inserted.measureIndex);
    persist(inserted.score, nextCaptureState, editorPass, nextRhythmState);
    return true;
  }, [canEdit, captureState, confirmDiscardPending, editorPass, history, pending, persist, rhythm, score, validationActive]);

  const deleteMeasure = useCallback((measureIndex: number) => {
    if (!canEdit()) return false;
    if (validationActive || hasPending(pending) && !confirmDiscardPending()) return false;
    const deleted = deleteStaffBuilderMeasure(score, measureIndex);
    if (!deleted.ok) return false;
    const capacity = resolveStaffBuilderMeasureContext(deleted.score, deleted.measureIndex).capacityTicks;
    const stepTicks = stepDurationToTicks(captureState.stepDuration);
    const maximumOffset = Math.max(0, Math.floor((capacity - 1) / stepTicks) * stepTicks);
    const nextCaptureState = { ...captureState, cursor: { measureIndex: deleted.measureIndex, offsetTicks: Math.min(captureState.cursor.offsetTicks, maximumOffset) } };
    const selectedSurvives = rhythm.selection && deleted.score.measures.some((measure) => measure.events.some(({ id }) => id === rhythm.selection?.eventId));
    const nextRhythmState = { measureIndex: deleted.measureIndex, selectedEventId: selectedSurvives ? rhythm.selection!.eventId : null };
    history.record(score);
    setPending(EMPTY_PENDING);
    setCaptureStatus(`Deleted Measure ${measureIndex + 1}.`);
    if (selectedSurvives) rhythm.setSelection({ measureIndex: deleted.score.measures.findIndex((measure) => measure.events.some(({ id }) => id === rhythm.selection!.eventId)), eventId: rhythm.selection!.eventId });
    else rhythm.goToMeasure(deleted.measureIndex);
    persist(deleted.score, nextCaptureState, editorPass, nextRhythmState);
    return true;
  }, [canEdit, captureState, confirmDiscardPending, editorPass, history, pending, persist, rhythm, score, validationActive]);

  const switchToRhythm = useCallback(() => {
    if (!canEdit()) return false;
    if (!getInitialStaffBuilderRhythmSelection(score)) return false;
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    const measureIndex = captureState.cursor.measureIndex;
    const events = [...(score.measures[measureIndex]?.events ?? [])].sort((left, right) =>
      Math.abs(left.startTick - captureState.cursor.offsetTicks) - Math.abs(right.startTick - captureState.cursor.offsetTicks)
      || left.startTick - right.startTick
      || (left.staff === right.staff ? 0 : left.staff === "treble" ? -1 : 1)
      || left.id.localeCompare(right.id));
    const selection = events[0] ? { measureIndex, eventId: events[0].id } : null;
    const nextRhythmState = { measureIndex, selectedEventId: selection?.eventId ?? null };
    setPending(EMPTY_PENDING);
    if (selection) rhythm.setSelection(selection);
    else rhythm.goToMeasure(measureIndex);
    persist(score, captureState, "rhythm", nextRhythmState);
    return true;
  }, [canEdit, captureState, confirmDiscardPending, pending, persist, rhythm, score]);

  const selectRhythmEventFromScore = useCallback((selection: StaffBuilderEventSelection) => {
    if (validationActive || !score.measures[selection.measureIndex]?.events.some(({ id }) => id === selection.eventId)) return false;
    if (!commandAccess.current.mounted) return false;
    if (commandAccess.current.locked) {
      rhythm.setSelection(selection);
      persist(score, captureState, editorPass, selectionToState(selection));
      return true;
    }
    if (editorPass === "capture" && hasPending(pending) && !confirmDiscardPending()) return false;
    const nextRhythmState = selectionToState(selection);
    setPending(EMPTY_PENDING);
    rhythm.setSelection(selection);
    persist(score, captureState, editorPass === "lyrics" ? "lyrics" : "rhythm", nextRhythmState);
    return true;
  }, [captureState, confirmDiscardPending, editorPass, pending, persist, rhythm, score, selectionToState, validationActive]);

  const switchToCapture = useCallback(() => {
    if (!canEdit()) return false;
    const selected = rhythm.selectedEvent;
    const nextCursor = selected && rhythm.selection
      ? { measureIndex: rhythm.selection.measureIndex, offsetTicks: selected.startTick }
      : { measureIndex: rhythm.measureIndex, offsetTicks: rhythm.measureIndex === captureState.cursor.measureIndex ? captureState.cursor.offsetTicks : 0 };
    persist(score, { ...captureState, cursor: nextCursor }, "capture", { measureIndex: rhythm.measureIndex, selectedEventId: rhythm.selection?.eventId ?? null });
  }, [canEdit, captureState, persist, rhythm.measureIndex, rhythm.selectedEvent, rhythm.selection, score]);

  const switchToLyrics = useCallback(() => {
    if (!canEdit()) return false;
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    setPending(EMPTY_PENDING);
    persist(score, captureState, "lyrics", rhythmState);
    return true;
  }, [canEdit, captureState, confirmDiscardPending, pending, persist, rhythmState, score]);

  const commitLyricAndContinue = useCallback((text: string, eventId: string | null) => {
    if (!canEdit()) return false;
    if (editorPass !== "lyrics" || validationActive) return false;
    const resolution = resolveStaffBuilderLyricTarget(score, captureState.cursor.measureIndex, captureState.cursor.offsetTicks, eventId);
    if (resolution.ambiguous) {
      setCaptureStatus("Choose which treble event should receive this lyric cue.");
      return false;
    }
    const nextScore = resolution.target ? commitStaffBuilderLyricCue(score, resolution.target.id, text) : score;
    const moved = moveStaffBuilderCaptureForward(nextScore, captureState.cursor, captureState.stepDuration);
    if (moved.appendedMeasure) {
      if (nextScore !== score) {
        history.record(score);
        persist(nextScore, captureState, "lyrics", rhythmState);
        setCaptureStatus("Lyric cue saved at the end of the piece. No measure was added.");
        return true;
      }
      setCaptureStatus("End of piece. No measure was added.");
      return false;
    }
    if (nextScore !== score) history.record(score);
    setCaptureStatus(nextScore === score ? "Advanced without changing a lyric cue." : "Lyric cue saved.");
    persist(nextScore, { ...captureState, cursor: moved.cursor }, "lyrics", rhythmState);
    return true;
  }, [canEdit, captureState, editorPass, history, persist, rhythmState, score, validationActive]);

  const captureRestAsNote = useCallback((selection: StaffBuilderEventSelection) => {
    if (!canEdit()) return false;
    const event = score.measures[selection.measureIndex]?.events.find(({ id }) => id === selection.eventId);
    if (!event || event.kind !== "rest") return false;
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    const supportedStep = event.rhythm.status === "final" && (["quarter", "eighth", "sixteenth"] as const).includes(event.rhythm.duration as StaffBuilderStepDuration)
      ? event.rhythm.duration as StaffBuilderStepDuration
      : captureState.stepDuration;
    const nextCaptureState = { ...captureState, cursor: { measureIndex: selection.measureIndex, offsetTicks: event.startTick }, stepDuration: supportedStep, inputMode: event.staff };
    setPending(EMPTY_PENDING);
    setCaptureStatus("Enter replacement pitches, then choose Lock.");
    rhythm.setSelection(selection);
    persist(score, nextCaptureState, "capture", selectionToState(selection));
    return true;
  }, [canEdit, captureState, confirmDiscardPending, pending, persist, rhythm, score, selectionToState]);

  const undo = useCallback(() => {
    if (!canEdit()) return false;
    const restored = history.undo(score);
    if (!restored) return false;
    const selection = reconcileStaffBuilderEventSelection(restored, rhythm.selection);
    rhythm.setSelection(selection);
    persist(restored, captureState, editorPass, selectionToState(selection));
    reconcileIssueAfterMutation(activeIssue, restored);
    return true;
  }, [canEdit, activeIssue, captureState, editorPass, history, persist, reconcileIssueAfterMutation, rhythm, score, selectionToState]);

  const redo = useCallback(() => {
    if (!canEdit()) return false;
    const restored = history.redo(score);
    if (!restored) return false;
    const selection = reconcileStaffBuilderEventSelection(restored, rhythm.selection);
    rhythm.setSelection(selection);
    persist(restored, captureState, editorPass, selectionToState(selection));
    reconcileIssueAfterMutation(activeIssue, restored);
    return true;
  }, [canEdit, activeIssue, captureState, editorPass, history, persist, reconcileIssueAfterMutation, rhythm, score, selectionToState]);

  const activateValidation = useCallback(() => {
    if (!canEdit()) return false;
    if (hasPending(pending) && !confirmDiscardPending()) return false;
    setPending(EMPTY_PENDING);
    if (issues.length === 0) {
      const result = onValidatedSave?.(score, { editorPass, captureState, rhythmState });
      const savedMessage = (saved?: Readonly<{ ok: boolean; draftSynchronized?: boolean }>) => !saved?.ok
        ? "The validated reference could not be saved. Your changes remain in this tab."
        : saved.draftSynchronized === false ? "Score saved. The editor position could not be saved." : "Saved and ready for playback.";
      if (result instanceof Promise) {
        setValidationStatus("Saving validated reference…");
        void result.then(saved => {
          if (commandAccess.current.mounted && commandAccess.current.score === score)
            setValidationStatus(savedMessage(saved));
        });
      } else setValidationStatus(savedMessage(result));
      setValidationActive(false);
      selectIssue(null);
      return result instanceof Promise ? false : result?.ok ?? false;
    }
    setValidationActive(true);
    setValidationStatus(null);
    selectIssue(issues[0] ?? null);
    return true;
  }, [canEdit, captureState, confirmDiscardPending, editorPass, issues, onValidatedSave, pending, rhythmState, score, selectIssue]);

  const applyIssueCorrection = useCallback((correction: StaffBuilderIssue["corrections"][number]) => {
    if (!canEdit()) return false;
    let result;
    if (correction.kind === "keep-written" || correction.kind === "keep-midi") {
      const changed = correctStaffBuilderPitch(score, correction, correction.pitchId, correction.kind);
      return changed.ok && applyHistoryMutation(changed.score, correction);
    }
    if (correction.kind === "set-duration") {
      const measureIndex = score.measures.findIndex((measure) => measure.events.some(({ id }) => id === correction.eventId));
      if (measureIndex < 0) return false;
      const selection = { measureIndex, eventId: correction.eventId };
      const changed = setStaffBuilderEventDuration(score, selection, correction.duration);
      if (!changed.ok) return false;
      setValidationStatus(`Changed the event to ${correction.duration.replace("-", " ")} so it ends at the barline.`);
      return applyHistoryMutation(changed.score, selection);
    }
    if (correction.kind === "assign-duration" || correction.kind === "shorten-duration") {
      const measureIndex = score.measures.findIndex((measure) => measure.events.some(({ id }) => id === correction.eventId));
      if (measureIndex < 0) return false;
      const selection = { measureIndex, eventId: correction.eventId };
      const nextRhythmState = selectionToState(selection);
      setValidationActive(false);
      setValidationStatus(correction.kind === "assign-duration" ? "Assign a final duration to correct this issue." : "Shorten this event to correct the overflow.");
      rhythm.setSelection(selection);
      persist(score, captureState, "rhythm", nextRhythmState);
      return true;
    }
    if (correction.kind === "fill-gap-with-rests") result = fillStaffBuilderGapWithRests(score, { measureIndex: activeIssue?.target.measureIndex ?? 0, staff: correction.staff, startTick: correction.startTick, endTick: correction.endTick });
    else if (correction.kind === "remove-tie") result = removeStaffBuilderTie(score, correction.tieId);
    else if (correction.kind === "delete-event") {
      const located = score.measures.findIndex((measure) => measure.events.some(({ id }) => id === correction.eventId));
      if (located < 0) return false;
      const deleted = deleteStaffBuilderEvent(score, { measureIndex: located, eventId: correction.eventId });
      if (!deleted.result.ok) { setValidationStatus("Remove the event's ties before deleting it."); return false; }
      return applyHistoryMutation(deleted.result.score, deleted.selection);
    } else return false;
    if (!result.ok) { setValidationStatus(`Correction could not be applied (${result.error}).`); return false; }
    setValidationStatus(correction.kind === "fill-gap-with-rests" ? "Added rest for the selected empty beats." : null);
    return applyHistoryMutation(result.score);
  }, [canEdit, activeIssue?.target.measureIndex, applyHistoryMutation, captureState, persist, rhythm, score, selectionToState]);

  const fillAllGaps = useCallback(() => {
    if (!canEdit()) return false;
    const gaps = issues.flatMap((currentIssue) => currentIssue.code !== "gap" ? [] : currentIssue.corrections.flatMap((correction) => correction.kind === "fill-gap-with-rests" ? [{ measureIndex: currentIssue.target.measureIndex, staff: correction.staff, startTick: correction.startTick, endTick: correction.endTick }] : []));
    const result = fillAllStaffBuilderGapsWithRests(score, gaps);
    if (!result.ok) { setValidationStatus("Empty beats could not be filled because the score changed. No rests were added."); return false; }
    setValidationStatus("Filled all empty beats with rests.");
    return applyHistoryMutation(result.score);
  }, [canEdit, applyHistoryMutation, issues, score]);

  const setMeasureClef = useCallback((measureIndex: number, staff: StaffBuilderStaff, clef: StaffBuilderClef | null) => {
    return applyHistoryMutation(setStaffBuilderMeasureClef(score, measureIndex, staff, clef));
  }, [applyHistoryMutation, score]);
  const setMeasureKey = useCallback((measureIndex: number, keyId: MusicKeyId | null) => {
    const next = measureIndex === 0 && keyId !== null ? setStaffBuilderInitialKey(score, keyId) : setStaffBuilderMeasureKeySignature(score, measureIndex, keyId);
    return applyHistoryMutation(next);
  }, [applyHistoryMutation, score]);
  const setMeasureTime = useCallback((measureIndex: number, timeSignature: StaffBuilderTimeSignature | null) => {
    if (!canEdit()) return false;
    const next = measureIndex === 0 && timeSignature !== null ? setStaffBuilderInitialTime(score, timeSignature) : setStaffBuilderMeasureTimeSignature(score, measureIndex, timeSignature);
    if (next === score) return false;
    const capacity = resolveStaffBuilderMeasureContext(next, captureState.cursor.measureIndex).capacityTicks;
    const nextCapture = captureState.cursor.offsetTicks < capacity ? captureState : { ...captureState, cursor: { ...captureState.cursor, offsetTicks: 0 } };
    history.record(score);
    persist(next, nextCapture, editorPass, rhythmState);
    reconcileIssueAfterMutation(activeIssue, next);
    return true;
  }, [canEdit, activeIssue, captureState, editorPass, history, persist, reconcileIssueAfterMutation, rhythmState, score]);
  const setTempo = useCallback((tempoBpm: number) => {
    if (!Number.isInteger(tempoBpm) || tempoBpm < 40 || tempoBpm > 240) return false;
    return applyHistoryMutation(tempoBpm === score.tempoBpm ? score : updateStaffBuilderTempo(score, tempoBpm));
  }, [applyHistoryMutation, score]);

  return {
    score,
    editingLocked,
    toggleEditingLock,
    editorPass,
    captureState,
    positionLabel: formatStaffBuilderCapturePosition(
      resolveStaffBuilderMeasureContext(score, captureState.cursor.measureIndex).timeSignature,
      captureState.cursor.offsetTicks,
    ),
    pending,
    captureStatus,
    rhythm,
    canEnterRhythm: getInitialStaffBuilderRhythmSelection(score) !== null,
    switchToRhythm,
    selectRhythmEventFromScore,
    switchToCapture,
    switchToLyrics,
    commitLyricAndContinue,
    canUndo: !editingLocked && history.canUndo,
    canRedo: !editingLocked && history.canRedo,
    undo,
    redo,
    hasPending: hasPending(pending),
    canLockIn: hasValidPending(pending),
    setInputMode,
    setStepDuration,
    setCapturePosition,
    addMidiPitch,
    toggleVirtualPitch,
    previousPosition: () => navigate("backward"),
    nextPosition: () => navigate("forward"),
    lockAndContinue,
    addRestAndContinue,
    captureRestAsNote,
    clearCurrentEntry: () => { if (canEdit()) setPending(EMPTY_PENDING); },
    goToMeasure,
    insertMeasureBefore: (measureIndex: number) => insertMeasure(measureIndex),
    insertMeasureAfter: (measureIndex: number) => insertMeasure(measureIndex + 1),
    deleteMeasure,
    validation: {
      active: validationActive,
      issues,
      activeIssue,
      activeIssueIndex,
      status: validationStatus,
      activate: activateValidation,
      close: () => setValidationActive(false),
      previous: () => selectIssue(issues[Math.max(0, activeIssueIndex - 1)] ?? null),
      next: () => selectIssue(issues[Math.min(issues.length - 1, activeIssueIndex + 1)] ?? null),
      applyCorrection: applyIssueCorrection,
      fillAllGaps,
    },
    applyScoreMutation: applyHistoryMutation,
    setTempo,
    setMeasureClef,
    setMeasureKey,
    setMeasureTime,
    createTies: (fromEventId: string, toEventId: string, fromPitchIds: readonly string[]) => {
      const result = createStaffBuilderTies(score, { fromEventId, toEventId, fromPitchIds });
      return result.ok ? applyHistoryMutation(result.score) : false;
    },
    splitAndTie: (eventId: string, targetDuration: StaffBuilderDuration, fromPitchIds: readonly string[], useEventId?: string) => {
      const result = splitStaffBuilderEventAcrossBarline(score, { eventId, targetDuration, fromPitchIds, useEventId });
      return result.ok ? applyHistoryMutation(result.score) : false;
    },
    removeTie: (tieId: string) => {
      const result = removeStaffBuilderTie(score, tieId);
      return result.ok ? applyHistoryMutation(result.score) : false;
    },
  };
}
