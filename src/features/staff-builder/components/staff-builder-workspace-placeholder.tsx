import { StaffBuilderGuideHelp } from "./staff-builder-guide-dialog";
import { StaffBuilderClefControls } from "./staff-builder-clef-controls";
import { StaffBuilderCopyScore } from "./staff-builder-copy-score";
import { shouldSustainPedalLock, type StaffBuilderCaptureState } from "../staff-builder-capture";
import { useCallback, useEffect, useRef, useState } from "react";
import { ALL_STAFF_BUILDER_ANNOTATION_LAYERS, type StaffBuilderAnnotationLayer } from "../staff-builder-annotation-layers";
import { useStaffBuilderEditor, type StaffBuilderEditorPass, type StaffBuilderPersistedEditorState } from "../hooks/use-staff-builder-editor";
import { useStaffBuilderInput } from "../hooks/use-staff-builder-input";
import { useStaffBuilderMobilePresentation } from "../hooks/use-staff-builder-mobile-presentation";
import { useStaffBuilderPlayback } from "../hooks/use-staff-builder-playback";
import { describeStaffBuilderSelectedEvent, type StaffBuilderRhythmState } from "../staff-builder-rhythm";
import type { StaffBuilderScore } from "../staff-builder-types";
import { getStaffBuilderEditorPracticeReadiness, type StaffBuilderValidatedSavedSnapshot } from "../staff-builder-practice-readiness";
import { StaffBuilderCaptureControls } from "./staff-builder-capture-controls";
import { StaffBuilderAnnotationsPanel } from "./staff-builder-annotations-panel";
import { StaffBuilderCaptureStrip } from "./staff-builder-capture-strip";
import { StaffBuilderHistoryControls } from "./staff-builder-history-controls";
import { StaffBuilderMeasureContextControls } from "./staff-builder-measure-context-controls";
import { StaffBuilderMobileKeyboardSheet } from "./staff-builder-mobile-keyboard-sheet";
import { getStaffBuilderPlaybackAvailability } from "./staff-builder-playback-availability";
import { StaffBuilderPlaybackControls } from "./staff-builder-playback-controls";
import { StaffBuilderQuickPlaybackControls } from "./staff-builder-quick-playback-controls";
import { StaffBuilderRhythmControls } from "./staff-builder-rhythm-controls";
import { StaffBuilderScoreDetails, StaffBuilderScoreView } from "./staff-builder-score-view";
import { StaffBuilderScoreToolbar } from "./staff-builder-score-toolbar";
import { StaffBuilderTempoControl } from "./staff-builder-tempo-control";
import { StaffBuilderValidationPanel } from "./staff-builder-validation-panel";
import { StaffBuilderLyricCuesPass } from "./staff-builder-lyric-cues-pass";

import { RecoverableStudyView } from "./recoverable-study-view";

export function StaffBuilderWorkspacePlaceholder({ score, initialCaptureState, initialEditorPass, initialRhythmState, onDraftChange, onValidatedSave, onClose, onGuardChange, onPracticePiece, savePending = false, savingAvailable, sustainPedalLocksInput, onSustainPedalLocksInputChange, validatedSavedSnapshot }: Readonly<{
  onGuardChange?: (guard: (() => boolean) | null) => void;
  score: StaffBuilderScore;
  initialCaptureState: StaffBuilderCaptureState;
  initialEditorPass: StaffBuilderEditorPass;
  initialRhythmState: StaffBuilderRhythmState;
  onDraftChange: (score: StaffBuilderScore, editorState: StaffBuilderPersistedEditorState) => unknown;
  onValidatedSave: (score: StaffBuilderScore, editorState: StaffBuilderPersistedEditorState) => Readonly<{ ok: boolean; draftSynchronized?: boolean }> | Promise<Readonly<{ ok: boolean; draftSynchronized?: boolean }>>;
  onClose: () => void;
  onPracticePiece: (score: StaffBuilderScore) => void;
  savePending?: boolean;
  savingAvailable: boolean;
  sustainPedalLocksInput: boolean;
  onSustainPedalLocksInputChange: (enabled: boolean) => void;
  validatedSavedSnapshot: StaffBuilderValidatedSavedSnapshot | null;
}>) {
  const editor = useStaffBuilderEditor({ score, initialCaptureState, initialEditorPass, initialRhythmState, onDraftChange, onValidatedSave });
  const playback = useStaffBuilderPlayback(editor.score);
  const stopPlayback = playback.stop;
  const [studyViewOpen, setStudyViewOpen] = useState(false);
  const sustainPedalDownRef = useRef(false);
  const lyricEntryRef = useRef({ text: "", eventId: null as string | null, dirty: false });
  const annotationPendingRef = useRef(false);
  const updateAnnotationPending = useCallback((pending: boolean) => { annotationPendingRef.current = pending; }, []);
  useEffect(() => {
    onGuardChange?.(() => {
      if (annotationPendingRef.current || (editor.editorPass === "lyrics" && lyricEntryRef.current.dirty))
        return window.confirm("Leave the editor and discard unfinished edits?");
      return !editor.hasPending || window.confirm("Leave the editor and discard the pending pitches?");
    });
    return () => onGuardChange?.(null);
  }, [editor.editorPass, editor.hasPending, onGuardChange]);
  const midi = useStaffBuilderInput(
    (midiNumber) => { if (!studyViewOpen) editor.addMidiPitch(midiNumber); },
    (isDown) => {
      const isNewDownEdge = isDown && !sustainPedalDownRef.current;
      sustainPedalDownRef.current = isDown;
      if (!isNewDownEdge || !sustainPedalLocksInput || studyViewOpen || editor.validation.active) return;
      if (editor.editorPass === "capture" && shouldSustainPedalLock(editor.hasPending, editor.canLockIn)) editor.lockAndContinue();
      else if (editor.editorPass === "lyrics") editor.commitLyricAndContinue(lyricEntryRef.current.text, lyricEntryRef.current.eventId);
    },
  );
  const mobilePresentation = useStaffBuilderMobilePresentation();
  const mobileKeyboardOwnerAvailable = !editor.editingLocked && mobilePresentation && !editor.validation.active && editor.editorPass === "capture";
  const [mobileKeyboardState, setMobileKeyboardState] = useState({ ownerAvailable: mobileKeyboardOwnerAvailable, open: false });
  const [visibleAnnotationLayers, setVisibleAnnotationLayers] = useState<ReadonlySet<StaffBuilderAnnotationLayer>>(() => new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS));
  if (mobileKeyboardState.ownerAvailable !== mobileKeyboardOwnerAvailable) {
    setMobileKeyboardState({ ownerAvailable: mobileKeyboardOwnerAvailable, open: false });
  }
  const scoreRegionRef = useRef<HTMLDivElement>(null);
  const keyboardLauncherRef = useRef<HTMLButtonElement>(null);
  const studyViewButtonRef = useRef<HTMLButtonElement>(null);
  const workspaceHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStudyViewOpen = useRef(false);
  const rhythmMeasureIndex = editor.rhythm.measureIndex;
  const editorVisibleMeasureIndex = editor.validation.active
    ? editor.validation.activeIssue?.target.measureIndex ?? rhythmMeasureIndex
    : editor.editorPass === "capture" || editor.editorPass === "lyrics" ? editor.captureState.cursor.measureIndex : rhythmMeasureIndex;
  const playbackPosition = playback.state.status === "playing" ? playback.position : null;
  const playbackOwnsMeasure = playbackPosition !== null;
  const visibleMeasureIndex = playbackPosition?.measureIndex ?? editorVisibleMeasureIndex;
  const fromHerePosition = editor.editorPass === "capture" || editor.editorPass === "lyrics"
    ? editor.captureState.cursor
    : editor.rhythm.selection
      ? { measureIndex: editor.rhythm.selection.measureIndex, offsetTicks: editor.rhythm.selectedEvent?.startTick ?? 0 }
      : { measureIndex: visibleMeasureIndex, offsetTicks: 0 };
  const showMobileKeyboard = mobileKeyboardOwnerAvailable && mobileKeyboardState.ownerAvailable && mobileKeyboardState.open;
  const playbackAvailability = getStaffBuilderPlaybackAvailability(editor.editorPass, editor.validation.issues.length, editor.rhythm.selectedEvent);
  const auditionSelectedEvent = () => playback.auditionSelectedEvent(editor.rhythm.selectedEvent, editor.rhythm.selection ? { measureIndex: editor.rhythm.selection.measureIndex, offsetTicks: editor.rhythm.selectedEvent?.startTick ?? 0 } : undefined);
  const playCurrentMeasure = () => playback.playCurrentMeasure(visibleMeasureIndex);
  const playFromHere = () => playback.playFromHere(fromHerePosition);
  const rhythmSelectionId = !editor.validation.active && editor.editorPass === "rhythm" ? editor.rhythm.selection?.eventId ?? null : null;
  const selectedAnnotationEventId = rhythmSelectionId && editor.score.measures[visibleMeasureIndex]?.events.some((event) => event.id === rhythmSelectionId) ? rhythmSelectionId : null;
  const practiceReadiness = savePending ? { ready: false, reason: "Saving changes before practice." } : getStaffBuilderEditorPracticeReadiness({
    score: editor.score,
    validatedSavedSnapshot,
    issueCount: editor.validation.issues.length,
    hasPendingCapture: editor.hasPending,
    savingAvailable,
  });
  // Imported octaves are structurally unbounded. Keep the correction controls
  // usable without asking VexFlow to draw ledger lines for an impossible MIDI pitch.
  const outsideMidi = editor.validation.issues.find(issue => issue.writtenPitchOutsideMidi && issue.target.measureIndex === visibleMeasureIndex);
  const practiceReasonId = "staff-builder-editor-practice-reason";

  const closeMobileKeyboard = () => {
    setMobileKeyboardState({ ownerAvailable: mobileKeyboardOwnerAvailable, open: false });
    requestAnimationFrame(() => keyboardLauncherRef.current?.focus({ preventScroll: true }));
  };
  const playbackLifecycle = `${editor.editorPass}:${editor.validation.active}`;
  const previousPlaybackLifecycle = useRef(playbackLifecycle);
  useEffect(() => {
    if (previousPlaybackLifecycle.current === playbackLifecycle) return;
    previousPlaybackLifecycle.current = playbackLifecycle;
    if (playback.state.status === "playing") stopPlayback();
  }, [playback.state.status, stopPlayback, playbackLifecycle]);
  const openStudyView = () => {
    stopPlayback();
    setMobileKeyboardState({ ownerAvailable: mobileKeyboardOwnerAvailable, open: false });
    setStudyViewOpen(true);
  };
  const setAnnotationLayerVisibility = (layer: StaffBuilderAnnotationLayer, visible: boolean) => setVisibleAnnotationLayers((current) => { const next = new Set(current); if (visible) next.add(layer); else next.delete(layer); return next; });
  useEffect(() => {
    const exitedStudyView = previousStudyViewOpen.current && !studyViewOpen;
    previousStudyViewOpen.current = studyViewOpen;
    if (exitedStudyView) requestAnimationFrame(() => (studyViewButtonRef.current ?? workspaceHeadingRef.current)?.focus({ preventScroll: true }));
  }, [studyViewOpen]);

  if (studyViewOpen) return <RecoverableStudyView onExit={() => setStudyViewOpen(false)} onHideAllAnnotationLayers={() => setVisibleAnnotationLayers(new Set())} onLayerVisibilityChange={setAnnotationLayerVisibility} onShowAllAnnotationLayers={() => setVisibleAnnotationLayers(new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS))} score={editor.score} visibleAnnotationLayers={visibleAnnotationLayers} />;

  return <section className={`staff-builder-panel${showMobileKeyboard ? " staff-builder-mobile-keyboard-open" : ""}`} aria-labelledby="staff-builder-workspace-title">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold" id="staff-builder-workspace-title" ref={workspaceHeadingRef} tabIndex={-1}>{editor.score.title}</h2><p className={savingAvailable ? "text-sky-300" : "text-amber-300"}>{savePending ? "Saving draft…" : savingAvailable ? `${editor.validation.issues.length === 0 ? "Ready to save" : "Needs validation"} · Draft saved automatically.` : "In memory · Local saving unavailable"}</p></div><div className="flex flex-wrap items-start gap-2"><div><button aria-describedby={!practiceReadiness.ready ? practiceReasonId : undefined} className="staff-builder-primary-button" disabled={!practiceReadiness.ready} onClick={() => onPracticePiece(editor.score)} type="button">Practice Piece</button>{!practiceReadiness.ready ? <p className="mt-1 max-w-xs text-sm text-amber-200" id={practiceReasonId}>{practiceReadiness.reason}</p> : null}</div><StaffBuilderCopyScore score={editor.score} /><StaffBuilderGuideHelp /><button className="staff-builder-secondary-button" onClick={onClose} type="button">Piece Library</button></div></div>
    <StaffBuilderClefControls disabled={editor.editingLocked || editor.validation.active} measureIndex={visibleMeasureIndex} onChange={editor.setMeasureClef} score={editor.score} />
    <div className="staff-builder-primary-editor-bar">
      <div className="staff-builder-primary-editor-main">
        <fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderTempoControl onTempoChange={editor.setTempo} tempoBpm={editor.score.tempoBpm} /></fieldset>
        <div className="staff-builder-pass-switcher" aria-label="Editor pass"><button aria-label="Capture Notes" aria-pressed={!editor.validation.active && editor.editorPass === "capture"} className="staff-builder-secondary-button" disabled={editor.editingLocked || editor.validation.active} onClick={editor.switchToCapture} type="button"><span className="staff-builder-pass-label-full">Capture Notes</span><span aria-hidden="true" className="staff-builder-pass-label-compact">Capture</span></button><button aria-label="Rhythm Correction" aria-pressed={!editor.validation.active && editor.editorPass === "rhythm"} className="staff-builder-secondary-button" disabled={editor.editingLocked || editor.validation.active || !editor.canEnterRhythm} onClick={editor.switchToRhythm} type="button"><span className="staff-builder-pass-label-full">Rhythm Correction</span><span aria-hidden="true" className="staff-builder-pass-label-compact">Rhythm</span></button><button aria-label="Lyric Cues" aria-pressed={!editor.validation.active && editor.editorPass === "lyrics"} className="staff-builder-secondary-button" disabled={editor.editingLocked || editor.validation.active} onClick={editor.switchToLyrics} type="button"><span className="staff-builder-pass-label-full">Lyric Cues</span><span aria-hidden="true" className="staff-builder-pass-label-compact">Lyrics</span></button>{editor.validation.active && <button aria-label="Close Correction Mode" className="staff-builder-secondary-button" onClick={editor.validation.close} type="button">Close Correction Mode</button>}</div>
      </div>
      <div className="staff-builder-primary-editor-meta">
        <button aria-describedby="staff-builder-editing-lock-status" aria-pressed={editor.editingLocked} className="staff-builder-secondary-button staff-builder-editing-lock min-h-11" onClick={editor.toggleEditingLock} type="button">{editor.editingLocked ? "Unlock Editing" : "Lock Editing"}</button>
        <p aria-label={`${editor.validation.issues.length} structural ${editor.validation.issues.length === 1 ? "issue" : "issues"}`} aria-live="polite" className="staff-builder-issue-count" role="status">{editor.validation.issues.length} {editor.validation.issues.length === 1 ? "issue" : "issues"}</p>
        <StaffBuilderHistoryControls canRedo={editor.canRedo} canUndo={editor.canUndo} onRedo={editor.redo} onUndo={editor.undo} />
      </div>
    </div>
    <p id="staff-builder-editing-lock-status" role="status" className="staff-builder-editing-lock-status">{editor.editingLocked ? "Editing Locked. The score and pending pitches are read-only. Unlock to edit; piano input remains connected." : "Editing Unlocked"}</p>
    <div className="staff-builder-score-header">
      <StaffBuilderScoreToolbar measureIndex={visibleMeasureIndex} editingDisabled={editor.editingLocked} navigationDisabled={editor.validation.active || playbackOwnsMeasure || (editor.editingLocked && editor.hasPending)} navigationDisabledReason={editor.editingLocked && editor.hasPending ? "Unlock editing before moving pending pitches to another measure. Study View remains available." : playbackOwnsMeasure ? "Measure insertion and navigation are unavailable while playback follows the score." : editor.validation.active ? "Measure insertion and navigation are unavailable in Correction Mode." : undefined} onDeleteMeasure={() => { if (window.confirm(`Delete Measure ${visibleMeasureIndex + 1}?\n\nThis removes the measure and its contents. Later measures will move up by one. You can Undo afterward.`)) editor.deleteMeasure(visibleMeasureIndex); }} onInsertMeasureAfter={() => editor.insertMeasureAfter(visibleMeasureIndex)} onInsertMeasureBefore={() => editor.insertMeasureBefore(visibleMeasureIndex)} onNavigate={editor.goToMeasure} onOpenStudyView={openStudyView} playbackControls={<StaffBuilderQuickPlaybackControls availability={playbackAvailability} onAuditionSelectedEvent={auditionSelectedEvent} onPlayCurrentMeasure={playCurrentMeasure} onPlayEntirePiece={playback.playEntirePiece} onPlayFromHere={playFromHere} onStop={playback.stop} state={playback.state} />} score={editor.score} studyViewButtonRef={studyViewButtonRef} />
    </div>
    <div className="staff-builder-immediate-workspace" ref={scoreRegionRef}>
      {outsideMidi ? <p role="status">{outsideMidi.message} Use Save to review the correction choices.</p> : <StaffBuilderScoreView {...(!editor.validation.active && (editor.editorPass === "capture" || editor.editorPass === "lyrics") ? { cursor: { offsetTicks: editor.captureState.cursor.offsetTicks, stepDuration: editor.captureState.stepDuration }, ...(editor.editorPass === "capture" ? { onInputModeChange: editor.editingLocked ? undefined : editor.setInputMode, pendingPreview: editor.pending } : { selectedEventId: editor.rhythm.selection?.eventId }) } : { selectedEventId: editor.validation.active ? editor.validation.activeIssue?.target.eventId : editor.rhythm.selection?.eventId })} inputMode={editor.captureState.inputMode} issue={editor.validation.active ? editor.validation.activeIssue : null} measureIndex={visibleMeasureIndex} onAssignDuration={editor.editingLocked || editor.validation.active ? undefined : editor.rhythm.assignDuration} onCaptureRestAsNote={editor.editingLocked || editor.validation.active ? undefined : editor.captureRestAsNote} onConvertToRest={editor.editingLocked || editor.validation.active ? undefined : editor.rhythm.convertToRest} onDeleteEvent={editor.editingLocked || editor.validation.active ? undefined : editor.rhythm.deleteEvent} onEventSelect={editor.validation.active ? undefined : editor.selectRhythmEventFromScore} onKeyChange={editor.editingLocked || editor.validation.active ? undefined : editor.setMeasureKey} onPositionSelect={!editor.editingLocked && !editor.validation.active && (editor.editorPass === "capture" || editor.editorPass === "lyrics") ? editor.setCapturePosition : undefined} onTimeChange={editor.editingLocked || editor.validation.active ? undefined : editor.setMeasureTime} playbackPosition={playbackPosition ? { offsetTicks: playbackPosition.offsetTicks } : undefined} score={editor.score} visibleAnnotationLayers={visibleAnnotationLayers} />}
      {!editor.validation.active && editor.editorPass === "capture" && <fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderCaptureStrip captureState={editor.captureState} hasPending={editor.hasPending} keyboardLauncherRef={keyboardLauncherRef} onClear={editor.clearCurrentEntry} onLock={editor.lockAndContinue} onNext={editor.nextPosition} onOpenKeyboard={() => setMobileKeyboardState({ ownerAvailable: mobileKeyboardOwnerAvailable, open: true })} onPrevious={editor.previousPosition} onRest={editor.addRestAndContinue} onStepDurationChange={editor.setStepDuration} showKeyboardLauncher={mobilePresentation} /></fieldset>}
      {!editor.validation.active && editor.editorPass === "lyrics" && <fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderLyricCuesPass captureState={editor.captureState} onCommitAndAdvance={editor.commitLyricAndContinue} onEntryChange={(text, eventId, dirty) => { lyricEntryRef.current = { text, eventId, dirty }; }} onPrevious={editor.previousPosition} onSelectEvent={(eventId) => editor.selectRhythmEventFromScore({ measureIndex: visibleMeasureIndex, eventId })} onStepDurationChange={editor.setStepDuration} score={editor.score} selectedEventId={editor.rhythm.selection?.eventId ?? null} /></fieldset>}
      {!editor.validation.active && (editor.editorPass === "capture" || editor.editorPass === "lyrics") && <label className="flex items-center gap-2 text-sm text-zinc-200"><input checked={sustainPedalLocksInput} onChange={(event) => onSustainPedalLocksInputChange(event.currentTarget.checked)} type="checkbox" /> Sustain pedal commits and advances input</label>}
    </div>
    {!editor.validation.active && <StaffBuilderAnnotationsPanel onPendingChange={updateAnnotationPending} editingLocked={editor.editingLocked} measureIndex={visibleMeasureIndex} onLayerVisibilityChange={setAnnotationLayerVisibility} onScoreMutation={editor.applyScoreMutation} score={editor.score} selectedEventId={selectedAnnotationEventId} visibleLayers={visibleAnnotationLayers} />}
    {editor.captureStatus && <p aria-live="polite" className="staff-builder-capture-status" role="status">{editor.captureStatus}</p>}
    {!editor.canEnterRhythm && <p className="text-sm text-zinc-300">Capture at least one event before starting Rhythm Correction.</p>}
    <StaffBuilderScoreDetails measureIndex={visibleMeasureIndex} score={editor.score} />
    <details className="staff-builder-measure-settings"><summary>Measure settings</summary><fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderMeasureContextControls control="both" measureIndex={visibleMeasureIndex} onKeyChange={editor.setMeasureKey} onTimeChange={editor.setMeasureTime} score={editor.score} /></fieldset></details>
    <StaffBuilderPlaybackControls editorPass={editor.editorPass} issueCount={editor.validation.issues.length} onAuditionSelectedEvent={auditionSelectedEvent} onPlayCurrentMeasure={playCurrentMeasure} onPlayEntirePiece={playback.playEntirePiece} onPlayFromHere={playFromHere} onStop={playback.stop} selectedEvent={editor.rhythm.selectedEvent} state={playback.state} />
    {editor.validation.active
      ? <fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderValidationPanel activeIndex={editor.validation.activeIssueIndex} activeIssue={editor.validation.activeIssue} issues={editor.validation.issues} onActivate={editor.validation.activate} onClose={editor.validation.close} onCorrection={editor.validation.applyCorrection} onFillAllGaps={editor.validation.fillAllGaps} onNext={editor.validation.next} onPrevious={editor.validation.previous} showClose={false} status={editor.validation.status} /></fieldset>
      : editor.editorPass === "capture"
        ? <StaffBuilderCaptureControls editingLocked={editor.editingLocked} captureState={editor.captureState} midi={midi} onInputModeChange={editor.setInputMode} onVirtualPitchToggle={editor.toggleVirtualPitch} pending={editor.pending} positionLabel={editor.positionLabel} showVirtualKeyboard={!mobilePresentation} />
        : <fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderRhythmControls canNext={editor.rhythm.canNext} canPrevious={editor.rhythm.canPrevious} canRedo={editor.canRedo} canUndo={editor.canUndo} eventCount={editor.rhythm.eventCount} onAssignDuration={editor.rhythm.assignDuration} onSetArpeggiation={editor.rhythm.setArpeggiation} onConvertToRest={editor.rhythm.convertToRest} onCreateTies={editor.createTies} onDelete={editor.rhythm.deleteEvent} onMoveToStaff={editor.rhythm.moveToStaff} onNext={editor.rhythm.nextEvent} onPrevious={editor.rhythm.previousEvent} onRedo={editor.redo} onRemoveTie={editor.removeTie} onRespellPitch={editor.rhythm.respellPitch} onSplitAndTie={editor.splitAndTie} onUndo={editor.undo} score={editor.score} selectedDescription={describeStaffBuilderSelectedEvent(editor.score, editor.rhythm.selection)} selectedEvent={editor.rhythm.selectedEvent} selectedIndex={editor.rhythm.selectedIndex} selectedMeasureIndex={rhythmMeasureIndex} status={editor.rhythm.status} /></fieldset>}
    {!editor.validation.active && <fieldset className="staff-builder-editing-controls" disabled={editor.editingLocked}><StaffBuilderValidationPanel activeIndex={-1} activeIssue={null} issues={editor.validation.issues} onActivate={editor.validation.activate} onClose={editor.validation.close} onCorrection={editor.validation.applyCorrection} onFillAllGaps={editor.validation.fillAllGaps} onNext={editor.validation.next} onPrevious={editor.validation.previous} status={editor.validation.status} /></fieldset>}
    {showMobileKeyboard && <StaffBuilderMobileKeyboardSheet onClose={closeMobileKeyboard} onLock={editor.lockAndContinue} onVirtualPitchToggle={editor.toggleVirtualPitch} pending={editor.pending} scoreRegionRef={scoreRegionRef} />}
  </section>;
}
