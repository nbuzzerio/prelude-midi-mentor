import { FeatureBoundary } from "@/components/feature-boundary";
import { usePracticePreference, useRememberChanges } from "@/hooks/use-practice-preference";
import { parsePieceSetup, usePassagePreference } from "../piece-practice-preferences";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import MidiStatus from "@/components/midi/midi-status";
import PianoKeyboard from "@/components/notation/piano-keyboard";
import { StaffBuilderScoreView, type StaffBuilderEventHighlight } from "@/features/staff-builder/components/staff-builder-score-view";
import { useMobilePlay } from "@/hooks/use-mobile-play";
import { playIncorrectFeedback, playSuccessChirp } from "@/lib/audio/feedback";
import { usePiecePracticeAcousticInput } from "../hooks/use-piece-practice-acoustic-input";
import { PiecePracticeAcousticControls, PiecePracticeAcousticSetup } from "./piece-practice-acoustic-controls";
import { AcousticAnalysisExportControls } from "@/features/acoustic-analysis/components/acoustic-analysis-export-controls";
import { PiecePracticeRecordingAction, PiecePracticeRecordingControls, PiecePracticeRecordingNotice } from "./piece-practice-recording-controls";
import { usePiecePracticeKeyboardRecording } from "../hooks/use-piece-practice-keyboard-recording";
import { usePiecePracticeRecordingGuard } from "../hooks/use-piece-practice-recording-guard";
import { getInstrumentLiveContext, type InstrumentPitchContext } from "@/features/instrument-learning/instrument-pitch-context";
import { VIOLIN_FIRST_POSITION_PITCHES } from "@/features/instrument-learning/violin-first-position";
import { ViolinFingerboard } from "@/features/instrument-learning/components/violin-fingerboard";
import { OCARINA_PITCHES } from "@/features/instrument-learning/ocarina-fingering";
import { OcarinaFingeringGuide } from "@/features/instrument-learning/components/ocarina-fingering";
import { DEFAULT_PIECE_PRACTICE_INPUT, type PiecePracticeInputConfiguration } from "../piece-practice-acoustic-types";
import { validPiecePracticeInputConfiguration } from "../piece-practice-acoustic-validation";
import { getAcousticEligibility } from "../piece-practice-acoustic-eligibility";
import { usePiecePracticeInput, type PiecePracticeInputFeedback } from "../hooks/use-piece-practice-input";
import { createPiecePracticeDisplayScore } from "../piece-practice-display-score";
import {
  advancePiecePracticeNoAttackMeasure,
  createPiecePracticeSession,
  endPiecePracticeEarly,
  hasPiecePracticeResults,
  getCurrentPiecePracticeTarget,
  getPiecePracticeProgress,
  pausePiecePracticeClock,
  restartCurrentPiecePracticeMeasure,
  restartPiecePractice,
  resumePiecePracticeClock,
  type PiecePracticeSessionState,
} from "../piece-practice-session";
import type { PiecePracticeAttackedPitch, PiecePracticePiece } from "../piece-practice-types";
import { stopPiecePracticeRecordingPlayback } from "../piece-practice-recording-playback";
import { PiecePracticeResults } from "./piece-practice-results";
import { PostPracticeRecommendations } from "../rolodex/post-practice-recommendations";
import { PiecePracticeTargetedPractice, PiecePracticeTargetedPracticeComparisonView } from "./piece-practice-targeted-practice";
import { comparePiecePracticeTargetedPractice, selectPiecePracticeTargetedPractice } from "../piece-practice-targeted-practice";
import { formatPiecePracticeMidiPitch } from "../piece-practice-evidence";
import { piecePracticeAssessmentLabel, type PiecePracticeAssessmentFocus } from "../piece-practice-assessment";
import { focusPiecePracticeProjection } from "../piece-practice-projection";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { staffBuilderPitchIssues } from "@/features/staff-builder/staff-builder-validation";
import { createPiecePracticeRun, hydratePiecePracticeRun, PiecePracticeRunConflict, piecePracticeRunStore, revisePiecePracticeRun, type PiecePracticeRunRecordV2, type PiecePracticeRunStore } from "../persistence/piece-practice-runs";
import { ContinuousWorkspace } from "../continuous/continuous-workspace";

function writtenPitchName(pitch: PiecePracticeAttackedPitch): string {
  return formatPiecePracticeMidiPitch(pitch.midiNumber, { expectedPitches: [pitch] });
}

function formatElapsed(elapsedMs: number): string {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

const monotonicNow = () => performance.now();
const IDLE_KEYBOARD_FEEDBACK: PiecePracticeInputFeedback = { status: "idle", source: null, grade: null };
type AcceptedTarget = Readonly<{ identity: number; targetId: string; sequence: number; names: string }>;

type RunSaveProgress = Readonly<{ runId: string | null; requestedRevision: number; persistedRevision: number; failedRevision: number | null; conflict: boolean }>;
type LatestRunSave = Readonly<{ runId: string; revision: number; promise: Promise<void> }>;
type TargetedPracticeResult = Readonly<{ state: PiecePracticeSessionState; runId: string; revision: number; saved: boolean }>;
/** PROVISIONAL in-tab navigation only; persisted attempts use the versioned run contract. */
type TargetedPracticeReview = Readonly<{
  originalState: PiecePracticeSessionState;
  originalRun: PiecePracticeRunRecordV2;
  originalSaveProgress: RunSaveProgress;
  originalLatestSave: LatestRunSave | null;
  activeMeasureIndex: number | null;
  returnMeasureIndex: number | null;
}>;
function isRunDurable(record: PiecePracticeRunRecordV2 | null, progress: RunSaveProgress): boolean {
  return Boolean(record && progress.runId === record.runId && !progress.conflict && progress.persistedRevision >= Math.max(record.revision, progress.requestedRevision));
}

export function PiecePracticeSession({ piece, sourceScore, recoveredRun, runStore = piecePracticeRunStore, onExit, now = monotonicNow, microphoneAvailable = true, onAudioGuardChange }: Readonly<{
  piece: PiecePracticePiece;
  sourceScore?: StaffBuilderScore;
  recoveredRun?: PiecePracticeRunRecordV2;
  runStore?: PiecePracticeRunStore;
  onExit: () => void;
  now?: () => number;
  microphoneAvailable?: boolean;
  onAudioGuardChange?: (guard: ((proceed?: () => void) => boolean) | null) => void;
}>) {
  const setup = usePracticePreference("piece", parsePieceSetup, !recoveredRun);
  const measureIds = useMemo(() => piece.measures.map(measure => measure.sourceMeasureId), [piece.measures]);
  const passage = usePassagePreference("pitch-passages", piece.sourceScoreId, measureIds, !recoveredRun);
  // A projection without a source score can only show pitch-first. Keep the user's mode choice for scores that support both.
  const [practiceMode, setPracticeMode] = useState<"pitch-first" | "continuous">(setup.saved?.mode ?? "pitch-first");
  const [selectedInput, setSelectedInput] = useState<PiecePracticeInputConfiguration>(setup.saved?.input ?? DEFAULT_PIECE_PRACTICE_INPUT);
  const [tolerancePreset, setTolerancePreset] = useState(setup.saved?.preset ?? "Normal");
  const [selectedStartMeasure, setSelectedStartMeasure] = useState(passage.saved?.start ?? 0);
  const [selectedEndMeasure, setSelectedEndMeasure] = useState<number | null>(passage.saved?.end ?? null);
  const [selectedAssessmentFocus, setSelectedAssessmentFocus] = useState<PiecePracticeAssessmentFocus>(setup.saved?.focus ?? "both");
  const configuration = useMemo(() => ({
    schemaVersion: 1 as const, mode: practiceMode, focus: selectedAssessmentFocus, input: selectedInput, preset: tolerancePreset,
  }), [practiceMode, selectedAssessmentFocus, selectedInput, tolerancePreset]);
  useRememberChanges(configuration, setup.remember);
  const [sessionState, setSessionState] = useState<PiecePracticeSessionState | null>(() => recoveredRun ? hydratePiecePracticeRun(recoveredRun, now()) : null);
  const sessionRef = useRef(sessionState);
  const audioGuardRef = useRef<((afterSave?: boolean) => boolean) | null>(null);
  const registerAudioGuard = useCallback((guard: ((afterSave?: boolean) => boolean) | null) => {
    audioGuardRef.current = guard;
  }, []);
  const confirmAudioDeparture = (afterSave = false) => audioGuardRef.current?.(afterSave) ?? true;
  const [acceptedTarget, setAcceptedTarget] = useState<AcceptedTarget | null>(null);
  const acceptanceEpoch = useRef(0);
  const acceptanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearAcceptance = () => {
    acceptanceEpoch.current++;
    if (acceptanceTimer.current !== null) clearTimeout(acceptanceTimer.current);
    acceptanceTimer.current = null;
    setAcceptedTarget(null);
  };
  useEffect(() => () => {
    acceptanceEpoch.current++;
    if (acceptanceTimer.current !== null) clearTimeout(acceptanceTimer.current);
  }, []);
  const runRef = useRef<PiecePracticeRunRecordV2 | null>(recoveredRun ?? null);
  const [recommendationRun, setRecommendationRun] = useState<PiecePracticeRunRecordV2 | null>(recoveredRun ?? null);
  const [saveProgress, setSaveProgress] = useState<RunSaveProgress>(() => ({
    runId: recoveredRun?.runId ?? null,
    requestedRevision: (recoveredRun?.revision ?? 0) + (recoveredRun?.status === "active" && sessionState?.status === "piece-complete" ? 1 : 0),
    persistedRevision: recoveredRun?.revision ?? 0, failedRevision: null, conflict: false,
  }));
  const progressRef = useRef(saveProgress);
  const latestSaveRef = useRef<LatestRunSave | null>(null);
  const [failedDeparture, setFailedDeparture] = useState<{ run: PiecePracticeRunRecordV2; label: string; action: () => void } | null>(null);
  const endingActiveRef = useRef(false);
  const exitAwaitingRef = useRef(false);
  const [exitAwaitingSave, setExitAwaitingSave] = useState(false);
  const [secondaryStorageWarning, setSecondaryStorageWarning] = useState<string | null>(null);
  const [recoveredNotice, setRecoveredNotice] = useState(Boolean(recoveredRun && recoveredRun.status === "active"));
  const [targetedPracticeReview, setTargetedPracticeReview] = useState<TargetedPracticeReview | null>(null);
  const [targetedPracticeError, setTargetedPracticeError] = useState<string | null>(null);
  const [targetedPracticeResults, setTargetedPracticeResults] = useState<readonly TargetedPracticeResult[]>([]);
  const [targetedPracticeNotice, setTargetedPracticeNotice] = useState<string | null>(null);
  const displayScore = useMemo(() => createPiecePracticeDisplayScore(piece), [piece]);
  const assessedPiece = useMemo(() => focusPiecePracticeProjection(piece, sessionState?.assessmentFocus ?? selectedAssessmentFocus), [piece, selectedAssessmentFocus, sessionState?.assessmentFocus]);

  const acousticEligibility = selectedInput.mode === "microphone" ? getAcousticEligibility(assessedPiece, selectedStartMeasure, selectedEndMeasure) : { eligible: true as const };

  const updateProgress = (next: RunSaveProgress) => { progressRef.current = next; setSaveProgress(next); setRecommendationRun(runRef.current); };
  const persist = (record: PiecePracticeRunRecordV2, expected: PiecePracticeRunRecordV2 | null) => {
    setFailedDeparture(null);
    const previous = progressRef.current;
    updateProgress({ runId: record.runId, requestedRevision: record.revision, conflict: false,
      persistedRevision: previous.runId === record.runId ? previous.persistedRevision : 0, failedRevision: null });
    const saved = runStore.save(record, expected);
    latestSaveRef.current = { runId: record.runId, revision: record.revision, promise: saved };
    void saved.then(() => {
      setTargetedPracticeResults((results) => results.map((result) => result.runId === record.runId && result.revision <= record.revision
        ? { ...result, saved: true } : result));
      const current = progressRef.current;
      if (current.runId !== record.runId) return;
      const persistedRevision = Math.max(current.persistedRevision, record.revision);
      updateProgress({ ...current, persistedRevision,
        failedRevision: current.requestedRevision <= persistedRevision ? null : current.failedRevision });
    }).catch((error: unknown) => {
      const current = progressRef.current;
      if (current.runId === record.runId && current.requestedRevision === record.revision) {
        updateProgress({ ...current, failedRevision: record.revision, conflict: error instanceof PiecePracticeRunConflict });
      }
    });
    return saved;
  };
  const commitState = (next: PiecePracticeSessionState) => {
    if (endingActiveRef.current || sessionRef.current === next || sessionRef.current?.status === "ended-early") return;
    const previous = sessionRef.current;
    if (previous) {
      const reset = next.clockPaused || next.restartEvidence.length !== previous.restartEvidence.length
        || next.targetTimings.length < previous.targetTimings.length;
      if (reset) clearAcceptance();
      else {
        const accepted = next.targetTimings.slice(previous.targetTimings.length)
          .filter((timing) => timing.outcome === "completed" && timing.expectedPitches.length > 0).at(-1);
        if (accepted) {
          clearAcceptance();
          const identity = acceptanceEpoch.current;
          setAcceptedTarget({ identity, targetId: accepted.targetId, sequence: accepted.sequence,
            names: accepted.expectedPitches.map((pitch) => formatPiecePracticeMidiPitch(pitch.midiNumber, { expectedPitches: [pitch] })).join(", ") });
          acceptanceTimer.current = setTimeout(() => {
            if (acceptanceEpoch.current !== identity) return;
            acceptanceTimer.current = null;
            setAcceptedTarget(null);
          }, 1200);
        }
      }
    }
    sessionRef.current = next;
    setSessionState(next);
    if (next.inputConfiguration?.mode === "microphone" && !next.clockPaused) setRecoveredNotice(false);
    if (runRef.current?.status === "active" || runRef.current?.status === "completed") {
      const predecessor = runRef.current;
      runRef.current = revisePiecePracticeRun(predecessor, next, now(), runRef.current.status === "completed" ? "completed" : undefined);
      if (next.status === "piece-complete" && targetedPracticeReview && targetedPracticeReview.activeMeasureIndex !== null) {
        const record = runRef.current;
        setTargetedPracticeResults((results) => [...results.filter((result) => result.state.startMeasureIndex !== next.startMeasureIndex),
          { state: next, runId: record.runId, revision: record.revision, saved: false }]);
      }
      if (progressRef.current.conflict) {
        const revision = runRef.current.revision;
        updateProgress({ ...progressRef.current, requestedRevision: revision, failedRevision: revision });
      } else persist(runRef.current, predecessor);
    }
  };
  useEffect(() => {
    const record = runRef.current;
    const state = sessionRef.current;
    // Hydration can finish a legacy run blocked solely by an empty tied roll.
    if (recoveredRun?.status === "active" && record?.status === "active" && state?.status === "piece-complete") {
      runRef.current = revisePiecePracticeRun(record, state, now());
      persist(runRef.current, record);
    }
  });
  const startRun = (state: PiecePracticeSessionState, score = sourceScore ?? displayScore, prior?: { record: PiecePracticeRunRecordV2; expected: PiecePracticeRunRecordV2 }) => {
    clearAcceptance();
    const record = createPiecePracticeRun(score, state, now());
    runRef.current = record;
    sessionRef.current = state;
    setSessionState(state);
    setRecoveredNotice(false);
    void persist(record, null).then(async () => {
      if (prior) await runStore.save(prior.record, prior.expected);
    }, () => undefined).catch((error: unknown) => setSecondaryStorageWarning(error instanceof PiecePracticeRunConflict
      ? "The earlier run changed elsewhere. Its final checkpoint could not be saved. Your new run is separate."
      : "The earlier run could not be marked as ended. Check its last saved checkpoint in the recovery list."));
  };
  const endEarly = (pendingChord: readonly number[]) => {
    const current = sessionRef.current;
    if (endingActiveRef.current || !current || hasPiecePracticeResults(current.status)) return;
    stopPiecePracticeRecordingPlayback();
    setRecoveredNotice(false);
    commitState(endPiecePracticeEarly(current, now(), pendingChord));
  };
  const restartNow = () => {
    const current = sessionRef.current;
    if (!current) return;
    const priorRunToEnd = runRef.current?.status === "active" && !progressRef.current.conflict
      ? { expected: runRef.current, record: revisePiecePracticeRun(runRef.current, current, now(), "ended-incomplete") }
      : undefined;
    if (targetedPracticeReview?.activeMeasureIndex === null) { setTargetedPracticeReview(null); setTargetedPracticeResults([]); }
    setTargetedPracticeError(null);
    setTargetedPracticeNotice(null);
    const score = targetedPracticeReview && targetedPracticeReview.activeMeasureIndex !== null ? targetedPracticeReview.originalRun.sourceScore : undefined;
    startRun(restartPiecePractice(assessedPiece, current, now()), score, priorRunToEnd);
  };
  const afterResultSave = useCallback(async (action: () => void, actionLabel: string) => {
    if (exitAwaitingRef.current) return;
    exitAwaitingRef.current = true;
    setExitAwaitingSave(true);
    try {
      while (!isRunDurable(runRef.current, progressRef.current)) {
        const current = runRef.current;
        const latest = latestSaveRef.current;
        if (!current || !hasPiecePracticeResults(current.checkpoint.status) || !latest || latest.runId !== current.runId || latest.revision < current.revision) break;
        await latest.promise.catch(() => undefined);
        if (latestSaveRef.current === latest) break;
      }
      if (!isRunDurable(runRef.current, progressRef.current)
        && !window.confirm(`The ${runRef.current?.status === "ended-early" ? "early-stop" : "completed"} practice result is not safely stored. ${actionLabel} anyway?`)) return;
      action();
    } finally {
      exitAwaitingRef.current = false;
      setExitAwaitingSave(false);
    }
  }, []);
  useEffect(() => {
    if (practiceMode === "continuous") return;
    onAudioGuardChange?.(proceed => {
      if (exitAwaitingRef.current) return false;
      const run = runRef.current;
      if (run && !isRunDurable(run, progressRef.current)) {
        if (hasPiecePracticeResults(run.checkpoint.status)) {
          if (proceed) void afterResultSave(() => { if (audioGuardRef.current?.() !== false) proceed(); }, "Leave Piece Practice");
          return false;
        }
        if (!window.confirm("The latest practice checkpoint is not safely stored yet. Leave with only the saved evidence?")) return false;
      }
      return audioGuardRef.current?.() ?? true;
    });
    return () => onAudioGuardChange?.(null);
  }, [practiceMode, onAudioGuardChange, afterResultSave]);
  const confirmUnsavedDeparture = (action: string) => window.confirm(
    `The latest practice evidence is only available in this tab. ${action} and discard any unsaved changes?`);
  const canStartFromSnapshot = () => {
    const issue = recoveredRun && staffBuilderPitchIssues(recoveredRun.sourceScore)[0];
    if (issue) setTargetedPracticeError(issue.message);
    return !issue;
  };
  const restartWholePiece = (resetInput: () => void) => {
    if (exitAwaitingRef.current || !canStartFromSnapshot()) return;
    if (runRef.current?.status === "active" && !isRunDurable(runRef.current, progressRef.current)
      && !confirmUnsavedDeparture("Restart Piece")) return;
    if (runRef.current && hasPiecePracticeResults(runRef.current.checkpoint.status) && !isRunDurable(runRef.current, progressRef.current)) {
      void afterResultSave(() => { if (confirmAudioDeparture()) { resetInput(); restartNow(); } }, "Start a new run");
      return;
    }
    if (!confirmAudioDeparture()) return;
    resetInput();
    restartNow();
  };
  const leavePractice = (action: () => void, actionLabel: string) => {
    if (exitAwaitingRef.current) return;
    const current = sessionRef.current;
    if (runRef.current && hasPiecePracticeResults(runRef.current.checkpoint.status) && !isRunDurable(runRef.current, progressRef.current)) {
      void afterResultSave(() => { if (confirmAudioDeparture()) { clearAcceptance(); action(); } }, actionLabel);
      return;
    }
    const active = runRef.current;
    if (current && active?.status === "active") {
      const progress = progressRef.current;
      if (progress.conflict) {
        if (!confirmUnsavedDeparture(actionLabel) || !confirmAudioDeparture()) return;
      } else {
        if (!window.confirm("End this Piece Practice run? After saving, it will no longer be resumable.") || !confirmAudioDeparture(true)) return;
        exitAwaitingRef.current = true;
        endingActiveRef.current = true;
        setExitAwaitingSave(true);
        const ended = revisePiecePracticeRun(active, current, now(), "ended-incomplete");
        void persist(ended, active).then(() => {
          clearAcceptance();
          action();
        }, (error: unknown) => {
          if (!(error instanceof PiecePracticeRunConflict)) setFailedDeparture({ run: active, label: actionLabel, action });
        }).finally(() => {
          endingActiveRef.current = false;
          exitAwaitingRef.current = false;
          setExitAwaitingSave(false);
        });
        return;
      }
    } else if (!confirmAudioDeparture()) return;
    clearAcceptance();
    action();
  };
  const leaveWithoutSaving = failedDeparture ? () => {
    if (failedDeparture.run !== runRef.current || exitAwaitingRef.current) return;
    if (!confirmUnsavedDeparture(failedDeparture.label) || !confirmAudioDeparture()) return;
    setFailedDeparture(null);
    clearAcceptance();
    failedDeparture.action();
  } : undefined;
  const exitPractice = () => leavePractice(onExit, "Leave Piece Practice");
  const startTargetedPractice = (measureIndex: number, resetInput: () => void) => {
    if (!canStartFromSnapshot() || exitAwaitingRef.current || (targetedPracticeReview && targetedPracticeReview.activeMeasureIndex !== null)) return;
    const current = sessionRef.current;
    const recommendation = current && selectPiecePracticeTargetedPractice(current).find((item) => item.measureIndex === measureIndex);
    if (!current || !recommendation || recommendation.sourceMeasureId !== piece.measures[measureIndex]?.sourceMeasureId) {
      setTargetedPracticeError("This measure is not available in the completed run. Review the original results and choose another measure.");
      return;
    }
    const launch = () => {
      const originalRun = runRef.current;
      if (!originalRun || originalRun.status !== "completed") return;
      const created = createPiecePracticeSession(assessedPiece, { startMeasureIndex: measureIndex, endMeasureIndex: measureIndex, startedAtMs: now(), inputConfiguration: current.inputConfiguration });
      if (!created.ok) { setTargetedPracticeError("This practice range is unavailable. The original results are still available."); return; }
      if (!confirmAudioDeparture()) return;
      resetInput();
      setTargetedPracticeReview({ originalState: current, originalRun, originalSaveProgress: progressRef.current, originalLatestSave: latestSaveRef.current,
        activeMeasureIndex: measureIndex, returnMeasureIndex: null });
      setTargetedPracticeError(null);
      setTargetedPracticeNotice(null);
      startRun(created.state, originalRun.sourceScore);
    };
    if (!isRunDurable(runRef.current, progressRef.current)) void afterResultSave(launch, "Start focused practice");
    else launch();
  };
  const returnToTargetedPractice = (resetInput: () => void) => {
    if (!targetedPracticeReview || targetedPracticeReview.activeMeasureIndex === null) return;
    leavePractice(() => {
      resetInput();
      setTargetedPracticeNotice(sessionRef.current?.status === "piece-complete"
        ? "Original results restored. The latest completed focused run is shown beside the original evidence."
        : "Original results restored. Focused practice ended before completion; no completed comparison was added.");
      runRef.current = targetedPracticeReview.originalRun;
      sessionRef.current = targetedPracticeReview.originalState;
      latestSaveRef.current = targetedPracticeReview.originalLatestSave;
      updateProgress(targetedPracticeReview.originalSaveProgress);
      setSessionState(targetedPracticeReview.originalState);
      setTargetedPracticeReview({ ...targetedPracticeReview, activeMeasureIndex: null, returnMeasureIndex: targetedPracticeReview.activeMeasureIndex });
      setTargetedPracticeError(null);
    }, "Return to Targeted Practice");
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      const current = sessionRef.current;
      if (!current || recoveredNotice || current.inputConfiguration?.mode === "microphone") return;
      commitState(document.visibilityState === "hidden"
        ? pausePiecePracticeClock(current, now())
        : resumePiecePracticeClock(current, now()));
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  });

  useLayoutEffect(() => {
    if (!sessionState || (hasPiecePracticeResults(sessionState.status) && isRunDurable(runRef.current, saveProgress))) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sessionState, saveProgress]);

  if (!sessionState && practiceMode === "continuous" && sourceScore) {
    return <ContinuousWorkspace score={sourceScore} onExit={onExit} onPitchFirst={() => setPracticeMode("pitch-first")} onGuardChange={onAudioGuardChange} />;
  }
  if (!sessionState) {
    return <section aria-labelledby="piece-practice-setup-title" className="mx-auto grid w-full max-w-3xl gap-5 rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100">
      <header><h1 className="text-2xl font-bold" id="piece-practice-setup-title">Practice {piece.title}</h1><p className="mt-1 text-sm text-zinc-300">{selectedAssessmentFocus === "both" ? "Practice one measure at a time. Incorrect notes never move you forward." : "Practice one measure at a time. Supply every assessed-staff pitch to move forward."}</p></header>
      {sourceScore && <fieldset className="flex flex-wrap gap-3"><legend className="font-medium">Practice mode</legend>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name="piece-practice-mode" checked onChange={() => setPracticeMode("pitch-first")} />Pitch-first</label>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name="piece-practice-mode" checked={false} onChange={() => setPracticeMode("continuous")} />Continuous tempo</label>
      </fieldset>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid max-w-xs gap-2 font-medium" htmlFor="piece-practice-start-measure">Start Measure
          <select className="rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2" id="piece-practice-start-measure" onChange={(event) => {
            const nextStart = Number(event.target.value);
            setSelectedStartMeasure(nextStart);
            const nextEnd = selectedEndMeasure === null ? null : Math.max(nextStart, selectedEndMeasure);
            setSelectedEndMeasure(nextEnd);
            passage.remember(nextStart, nextEnd, null);
          }} value={selectedStartMeasure}>
            {piece.measures.map((_measure, index) => <option key={index} value={index}>Measure {index + 1}</option>)}
          </select>
        </label>
        <label className="grid max-w-xs gap-2 font-medium" htmlFor="piece-practice-end-measure">End Measure <span className="text-sm font-normal text-zinc-400">Optional, inclusive</span>
          <select className="rounded-md border border-zinc-600 bg-zinc-950 px-3 py-2" id="piece-practice-end-measure" onChange={(event) => {
            const end = event.target.value === "" ? null : Number(event.target.value);
            setSelectedEndMeasure(end);
            passage.remember(selectedStartMeasure, end, null);
          }} value={selectedEndMeasure ?? ""}>
            <option value="">Through end</option>
            {piece.measures.slice(selectedStartMeasure).map((_measure, offset) => {
              const index = selectedStartMeasure + offset;
              return <option key={index} value={index}>Measure {index + 1}</option>;
            })}
          </select>
        </label>
      </div>
      <fieldset className="grid gap-2"><legend className="font-medium">Assess</legend><div className="flex flex-wrap gap-3">
        {(["both", "upper", "lower"] as const).map((focus) => <label className="flex min-h-11 items-center gap-2 rounded-md border border-zinc-600 px-3" key={focus}><input checked={selectedAssessmentFocus === focus} name="piece-practice-assessment" onChange={() => setSelectedAssessmentFocus(focus)} type="radio" value={focus} />{piecePracticeAssessmentLabel(focus)}</label>)}
      </div></fieldset>
      <PiecePracticeAcousticSetup configuration={selectedInput} preset={tolerancePreset} onPreset={setTolerancePreset} onChange={(value) => { if (value.mode !== selectedInput.mode) setTolerancePreset("Normal"); setSelectedInput(value); }} />
      {!acousticEligibility.eligible && <p role="alert">{acousticEligibility.message}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={!acousticEligibility.eligible || !validPiecePracticeInputConfiguration(selectedInput)} className="rounded-lg bg-sky-600 px-4 py-2 font-semibold hover:bg-sky-500" onClick={() => {
          const result = createPiecePracticeSession(assessedPiece, { startMeasureIndex: selectedStartMeasure, endMeasureIndex: selectedEndMeasure, startedAtMs: now(), inputConfiguration: selectedInput });
          if (result.ok) startRun(result.state);
        }} type="button">Start Practice</button>
        <button className="rounded-lg border border-zinc-600 px-4 py-2 font-semibold hover:bg-zinc-800" onClick={exitPractice} type="button">Exit Piece Practice</button>
      </div>
    </section>;
  }

  return <>
    {secondaryStorageWarning && <p role="alert">{secondaryStorageWarning}</p>}
    {saveProgress.runId !== null && saveProgress.failedRevision === saveProgress.requestedRevision && !saveProgress.conflict && !failedDeparture && !hasPiecePracticeResults(sessionState.status)
      && <p role="alert">Practice is continuing in this tab. The latest checkpoint could not be saved. Reload recovery is currently unavailable for these changes.</p>}
    {recoveredNotice && <div role="status"><strong>Recovered practice session</strong>{sessionState.inputConfiguration?.mode === "microphone" ? <p>Restored from the last saved checkpoint, paused with microphone off. Press Start Listening, leave a brief quiet gap, then re-articulate.</p> : <><p>Restored from the last saved checkpoint. MIDI key state and any in-progress chord or roll were reset.</p><button onClick={() => { commitState(resumePiecePracticeClock(sessionRef.current!, now())); setRecoveredNotice(false); }} type="button">Resume Practice</button></>}</div>}
    <ActivePiecePracticeSession leaveWithoutSaving={leaveWithoutSaving} conflict={saveProgress.conflict} recommendations={sessionState.status === "piece-complete" && recommendationRun?.status === "completed" && isRunDurable(recommendationRun, saveProgress)
      ? <PostPracticeRecommendations key={`${recommendationRun.runId}:${recommendationRun.revision}`} run={recommendationRun} runStore={runStore} /> : null} acceptedTarget={acceptedTarget} microphoneAvailable={microphoneAvailable} acousticRunId={saveProgress.runId ?? "new"} registerAudioGuard={registerAudioGuard} targetedPractice={{ review: targetedPracticeReview, latestResults: targetedPracticeResults.map((result) => result.state), unsavedMeasureIndices: targetedPracticeResults.filter((result) => !result.saved).map((result) => result.state.startMeasureIndex), notice: targetedPracticeNotice, error: targetedPracticeError, onPractice: startTargetedPractice, onReturn: returnToTargetedPractice }} onEndEarly={endEarly} completionSaveState={hasPiecePracticeResults(sessionState.status)
      ? saveProgress.conflict ? null : saveProgress.runId !== null && saveProgress.persistedRevision >= saveProgress.requestedRevision ? "saved" : saveProgress.failedRevision === saveProgress.requestedRevision ? "failed" : "saving"
      : null} displayScore={displayScore} exitAwaitingSave={exitAwaitingSave} now={now} onExit={exitPractice} onRestartPiece={restartWholePiece} onSessionStateChange={commitState} piece={assessedPiece} resetHeldOnMount={Boolean(recoveredRun && recoveredRun.status === "active")} sessionState={sessionState} />
  </>;
}

type ActivePiecePracticeSessionProps = Readonly<{
  onEndEarly: (pendingChord: readonly number[]) => void;
  recommendations: ReactNode;
  acceptedTarget: AcceptedTarget | null;
  microphoneAvailable: boolean;
  acousticRunId: string;
  registerAudioGuard: (guard: ((afterSave?: boolean) => boolean) | null) => void;
  leaveWithoutSaving?: () => void;
  conflict: boolean;
  completionSaveState: "saved" | "saving" | "failed" | null;
  displayScore: ReturnType<typeof createPiecePracticeDisplayScore>;
  exitAwaitingSave: boolean;
  targetedPractice: Readonly<{
    review: TargetedPracticeReview | null;
    latestResults: readonly PiecePracticeSessionState[];
    unsavedMeasureIndices: readonly number[];
    notice: string | null;
    error: string | null;
    onPractice: (measureIndex: number, resetInput: () => void) => void;
    onReturn: (resetInput: () => void) => void;
  }>;
  now: () => number;
  onExit: () => void;
  onRestartPiece: (resetInput: () => void) => void;
  onSessionStateChange: (state: PiecePracticeSessionState) => void;
  piece: PiecePracticePiece;
  resetHeldOnMount: boolean;
  sessionState: PiecePracticeSessionState;
}>;

type SessionInput =
  | Readonly<{ kind: "keyboard"; controller: ReturnType<typeof usePiecePracticeInput>; audio: ReturnType<typeof usePiecePracticeKeyboardRecording> }>
  | Readonly<{ kind: "microphone"; controller: ReturnType<typeof usePiecePracticeAcousticInput> }>;

function ActivePiecePracticeSession(props: ActivePiecePracticeSessionProps) {
  return props.sessionState.inputConfiguration?.mode === "microphone"
    ? <AcousticPiecePracticeOwner key={props.acousticRunId} {...props} />
    : <KeyboardPiecePracticeOwner {...props} />;
}
function KeyboardPiecePracticeOwner(props: ActivePiecePracticeSessionProps) {
  const controller = usePiecePracticeInput(props);
  const audio = usePiecePracticeKeyboardRecording({ runId: props.acousticRunId, sessionState: props.sessionState,
    available: props.microphoneAvailable, now: props.now });
  usePiecePracticeRecordingGuard(audio.recording, props.registerAudioGuard);
  return <PiecePracticeSessionView {...props} input={{ kind: "keyboard", controller, audio }} />;
}
function AcousticPiecePracticeOwner(props: ActivePiecePracticeSessionProps) {
  const controller = usePiecePracticeAcousticInput({ ...props, available: props.microphoneAvailable, runId: props.acousticRunId });
  usePiecePracticeRecordingGuard(controller.recording, props.registerAudioGuard);
  return <PiecePracticeSessionView {...props} input={{ kind: "microphone", controller }} />;
}
function PiecePracticeSessionView({ conflict, leaveWithoutSaving, onEndEarly, recommendations, acceptedTarget, completionSaveState, displayScore, exitAwaitingSave, targetedPractice, now, onExit, onRestartPiece, onSessionStateChange, piece, sessionState, input, microphoneAvailable }: ActivePiecePracticeSessionProps & Readonly<{ input: SessionInput }>) {
  const { enterMobilePlay, exitMobilePlay, isMobilePlayMode } = useMobilePlay();
  const [keyboardChoice, setKeyboardChoice] = useState<boolean | null>(null);
  const showKeyboard = keyboardChoice ?? (input.kind === "keyboard" && input.controller.status !== "connected");
  const keyboardId = useId();
  const recordingId = useId();
  const completionHeadingRef = useRef<HTMLHeadingElement>(null);
  const practiceHeadingRef = useRef<HTMLHeadingElement>(null);
  const targetedPracticeMeasureIndex = targetedPractice.review?.activeMeasureIndex ?? null;
  const targetedPracticeReturnMeasure = targetedPractice.review?.returnMeasureIndex ?? null;
  const targetedPracticeComparison = targetedPractice.review && targetedPracticeMeasureIndex !== null
    ? comparePiecePracticeTargetedPractice(targetedPractice.review.originalState, sessionState, targetedPracticeMeasureIndex) : null;
  const mobilePlayEntryRef = useRef<HTMLButtonElement>(null);
  const target = getCurrentPiecePracticeTarget(piece, sessionState);
  const measure = piece.measures[sessionState.currentMeasureIndex];
  const instrument = sessionState.inputConfiguration?.mode === "microphone" ? sessionState.inputConfiguration.instrument : null;
  const instrumentContext: InstrumentPitchContext | null = input.kind === "microphone" && input.controller.phase === "practice"
    && (instrument === "violin" || instrument === "ocarina") ? {
      expected: target ? { semitone: target.expectedMidiNumbers[0], label: writtenPitchName(target.attackedPitches[0]) } : null,
      live: getInstrumentLiveContext(input.controller.status.state, input.controller.reading),
      pitchLabels: Object.fromEntries((instrument === "violin" ? VIOLIN_FIRST_POSITION_PITCHES :
        [...OCARINA_PITCHES, ...(input.controller.reading.pitch ? [input.controller.reading.pitch.semitone] : [])]).map((midi) => [midi,
        formatPiecePracticeMidiPitch(midi, { expectedPitches: target?.attackedPitches, keySignatureId: measure?.keySignatureId })])),
    } : null;
  const progress = getPiecePracticeProgress(piece, sessionState, now());
  const endedEarly = sessionState.status === "ended-early";
  const showingResults = hasPiecePracticeResults(sessionState.status);
  const recording = input.kind === "keyboard" ? input.audio.recording : input.controller.recording;
  const temporaryAudio = recording.segments.length > 0 || ["starting", "recording", "finalizing"].includes(recording.phase);
  const audioRecovery = temporaryAudio ? " Download your temporary audio from Performance Recordings before leaving." : "";
  const conflictNotice = conflict && <p role="alert">This run changed elsewhere. The latest changes could not be saved.
    {" "}Your practice evidence is still in this tab. {showingResults ? "Copy or print your report before leaving." : "Use End Practice Early to copy or print a report before leaving."}{audioRecovery}</p>;
  const remainingMeasures = Math.max(0, progress.practiceMeasureCount - progress.practicedMeasureCount);
  const measureProgress = <p aria-label="Measure progress" className="min-h-6 font-semibold tabular-nums">Measure {progress.currentMeasureNumber} of {progress.totalPieceMeasures} · {remainingMeasures} {remainingMeasures === 1 ? "measure" : "measures"} remaining in practice{sessionState.status === "piece-complete" ? " · Complete" : " (including current)"}</p>;
  const acknowledgment = <div aria-label="Accepted pitch/attack" aria-live="polite" aria-atomic="true" role="status" className="min-h-6 min-w-0 break-words font-semibold text-green-200">
    {acceptedTarget && <span key={acceptedTarget.identity} data-target-id={acceptedTarget.targetId} data-attempt-sequence={acceptedTarget.sequence}>✓ {acceptedTarget.names} accepted <span className="text-sm text-zinc-300">· pitch/attack</span></span>}
  </div>;
  const rangeText = sessionState.endMeasureIndex === null
    ? `Measure ${sessionState.startMeasureIndex + 1} through end`
    : sessionState.startMeasureIndex === sessionState.endMeasureIndex
      ? `Measure ${sessionState.startMeasureIndex + 1}`
      : `Measures ${sessionState.startMeasureIndex + 1}–${sessionState.endMeasureIndex + 1}`;
  const expectedNames = target?.attackedPitches.map(writtenPitchName) ?? [];
  const checkProgress = target?.checks.map((check) => ({
    check,
    progress: sessionState.currentCheckProgress.find(({ checkId }) => checkId === check.id),
  })) ?? [];
  const feedback = input.kind === "keyboard" ? input.controller.feedback : IDLE_KEYBOARD_FEEDBACK;
  const grade = feedback.grade;
  const eventHighlights: readonly StaffBuilderEventHighlight[] = target?.sourceEventIds.map((eventId) => ({
    eventId,
    status: feedback.status === "incorrect" ? "incorrect" : "current",
  })) ?? [];

  useEffect(() => {
    if (input.kind === "microphone") return;
    try {
      if (feedback.status === "correct") playSuccessChirp();
      else if (feedback.status === "incorrect") playIncorrectFeedback();
    } catch {
      // Feedback audio is optional and must never interrupt practice progression.
    }
  }, [feedback, input.kind]);

  useEffect(() => {
    if (showingResults && targetedPracticeReturnMeasure === null) completionHeadingRef.current?.focus();
    else if (!showingResults && targetedPracticeMeasureIndex !== null) practiceHeadingRef.current?.focus();
  }, [showingResults, targetedPracticeMeasureIndex, targetedPracticeReturnMeasure]);

  const restartMeasure = () => {
    const restarted = restartCurrentPiecePracticeMeasure(piece, sessionState, now());
    input.controller.resetInput();
    onSessionStateChange(restarted);
  };
  const restartWholePiece = () => {
    onRestartPiece(input.controller.resetInput);
  };
  const handleExitMobilePlay = () => {
    exitMobilePlay();
    window.setTimeout(() => mobilePlayEntryRef.current?.focus(), 0);
  };
  const mobilePlayEntry = <button className="practice-mobile-play-entry rounded-lg border border-sky-400/50 px-3 py-2 font-semibold text-sky-100" onClick={enterMobilePlay} ref={mobilePlayEntryRef} type="button">Mobile Play</button>;
  const mobilePlayExit = isMobilePlayMode ? <button className="mobile-play-exit rounded-lg border border-sky-400/60 bg-zinc-950/95 px-3 py-2 text-sm font-semibold text-sky-100 shadow-lg" onClick={handleExitMobilePlay} type="button">Exit Mobile Play</button> : null;
  const returnToTargetedPractice = targetedPracticeMeasureIndex !== null ? <button className="min-h-11 rounded-lg border border-sky-400/60 px-3 py-2 font-semibold disabled:opacity-50" disabled={exitAwaitingSave} onClick={() => targetedPractice.onReturn(input.controller.resetInput)} type="button">Return to Targeted Practice</button> : null;

  const statusText = sessionState.status === "piece-complete" ? "Piece complete."
    : sessionState.status === "awaiting-explicit-measure-advance" ? `Measure ${sessionState.currentMeasureIndex + 1}. No notes to play in this measure.`
      : feedback.status === "incorrect" ? `Incorrect. Try target ${(sessionState.currentTargetIndex ?? 0) + 1} again.`
        : `Measure ${sessionState.currentMeasureIndex + 1}, target ${(sessionState.currentTargetIndex ?? 0) + 1}.`;

  if (showingResults) {
    const heading = endedEarly ? `Practice ended early in measure ${progress.currentMeasureNumber}` : "Piece complete";
    const resultLabel = endedEarly ? "early-stop" : "completed";
    return <section className={isMobilePlayMode ? "piece-practice-session piece-practice-complete mobile-play-mode fixed inset-0 z-50 grid w-full overflow-y-auto border border-green-700 bg-zinc-900 text-zinc-100" : "piece-practice-session piece-practice-complete mx-auto grid w-full max-w-3xl gap-5 rounded-xl border border-green-700 bg-zinc-900 p-6 text-zinc-100"}>
      {mobilePlayExit}
      {conflictNotice}
      <div aria-live="polite" className="sr-only" role="status">{heading}.</div>
      <h1 className="text-3xl font-bold text-green-300" ref={completionHeadingRef} tabIndex={-1}>{heading}</h1>
      {acknowledgment}
      {targetedPractice.error && <p role="alert">{targetedPractice.error}</p>}
      {targetedPractice.notice && <p role="status">{targetedPractice.notice}</p>}
      {completionSaveState === "saving" && <p role="status">Saving the {resultLabel} practice result. Browser close protection remains active until it is saved.</p>}
      {completionSaveState === "saved" && <p role="status">{endedEarly ? "Early-stop result saved." : "Completed practice saved."}</p>}
      {completionSaveState === "failed" && <p role="alert">The {resultLabel} result is available here, but it is not safely stored for crash or reload recovery.</p>}
      {exitAwaitingSave && <p role="status">Waiting for the {resultLabel} result to finish saving.</p>}
      <p>{endedEarly ? "Selected range:" : "You completed"} {rangeText} for <strong>{piece.title}</strong>.</p>
      {!endedEarly && measureProgress}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div><dt className="text-sm text-zinc-400">{endedEarly ? "Completed measures" : "Measures practiced"}</dt><dd className="text-xl font-bold">{progress.practicedMeasureCount}</dd></div>
        <div><dt className="text-sm text-zinc-400">Completed targets</dt><dd className="text-xl font-bold">{progress.completedTargetCount}</dd></div>
        {endedEarly || progress.skippedTargetCount > 0 ? <div><dt className="text-sm text-zinc-400">Skipped targets</dt><dd className="text-xl font-bold">{progress.skippedTargetCount}</dd></div> : null}
        <div><dt className="text-sm text-zinc-400">Mistakes</dt><dd className="text-xl font-bold">{progress.incorrectAttemptCount}</dd></div>
        <div><dt className="text-sm text-zinc-400">Elapsed</dt><dd className="text-xl font-bold">{formatElapsed(progress.elapsedMs)}</dd></div>
      </dl>
      <FeatureBoundary name="Piece Practice report" recovery="Your practice results and recording controls are still open. Retry to view the report.">
        {recommendations}
        <PiecePracticeResults displayScore={displayScore} piece={piece} rangeText={rangeText} state={sessionState} title={piece.title} />
      </FeatureBoundary>
      {input.kind === "microphone" && <><PiecePracticeRecordingControls pieceTitle={piece.title} listening={false} recording={input.controller.recording} /><AcousticAnalysisExportControls control={input.controller.analysis} capturing={false} /></>}
      {input.kind === "keyboard" && <PiecePracticeRecordingControls pieceTitle={piece.title} listening={input.audio.capturing} recording={input.audio.recording} keyboard={input.audio} />}
      {endedEarly ? returnToTargetedPractice : targetedPracticeMeasureIndex === null
        ? <PiecePracticeTargetedPractice disabled={exitAwaitingSave} focusMeasureIndex={targetedPracticeReturnMeasure} latestResults={targetedPractice.latestResults} unsavedMeasureIndices={targetedPractice.unsavedMeasureIndices} onPractice={(measureIndex) => targetedPractice.onPractice(measureIndex, input.controller.resetInput)} score={displayScore} state={sessionState} />
        : <div className="grid gap-3"><p>Focused practice for Targeted Practice: Measure {targetedPracticeMeasureIndex + 1}. Return to the original run to review another passage.</p>{targetedPracticeComparison && <PiecePracticeTargetedPracticeComparisonView comparison={targetedPracticeComparison} focusedResultUnsaved={completionSaveState !== "saved"} />}{returnToTargetedPractice}</div>}
      <div className="flex flex-wrap gap-3"><button className="rounded-lg bg-sky-600 px-4 py-2 font-semibold" disabled={exitAwaitingSave} onClick={restartWholePiece} type="button">Practice Again</button>{!isMobilePlayMode ? mobilePlayEntry : null}<button className="rounded-lg border border-zinc-600 px-4 py-2 font-semibold" disabled={exitAwaitingSave} onClick={onExit} type="button">Exit Piece Practice</button></div>
    </section>;
  }

  const feedbackPitchName = (midiNumber: number) => formatPiecePracticeMidiPitch(midiNumber, {
    expectedPitches: grade?.expectedWrittenPitches ?? target?.attackedPitches,
    predecessorPitches: feedback.predecessorPitches,
    keySignatureId: measure?.keySignatureId,
  });
  const received = grade?.receivedMidiNumbers.map(feedbackPitchName) ?? [];
  const missing = grade?.missingMidiNumbers.map(feedbackPitchName) ?? [];
  const extra = grade?.extraMidiNumbers.map(feedbackPitchName) ?? [];
  const failedNotes = feedback.status === "incorrect" ? new Set(grade?.receivedMidiNumbers ?? []) : new Set<number>();
  const lastAnswer = feedback.status === "incorrect" && grade ? { midiNumbers: new Set(grade.receivedMidiNumbers), result: "incorrect" as const } : null;
  const activeNotes = input.kind === "keyboard" ? new Set([...input.controller.virtualSelectedMidiNumbers, ...input.controller.midiChordAttemptMidiNumbers]) : new Set<number>();

  return <section style={isMobilePlayMode && input.kind === "keyboard" && !showKeyboard ? { gridAutoRows: "max-content" } : undefined} className={isMobilePlayMode ? "piece-practice-session piece-practice-mobile-play mobile-play-mode fixed inset-0 z-50 grid w-full overflow-y-auto bg-zinc-950 text-zinc-100" : "piece-practice-session mx-auto grid w-full max-w-6xl gap-2 text-zinc-100"}>
    {mobilePlayExit}
    {targetedPractice.error && <p role="alert">{targetedPractice.error}</p>}
    {conflictNotice}
    {leaveWithoutSaving && <div>
      <p role="alert">The final practice checkpoint could not be saved. This run is still open.{audioRecovery} Choose {targetedPracticeMeasureIndex === null ? "Exit Piece Practice" : "Exit Piece Practice or Return to Targeted Practice"} to try saving again.</p>
      <button className="min-h-11 rounded-lg border border-zinc-600 px-3 py-2" type="button" onClick={leaveWithoutSaving}>Leave without saving</button>
    </div>}
    {exitAwaitingSave && <p role="status">Saving the final practice checkpoint before leaving.</p>}
    <header className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-zinc-900 p-3">
      <div className="min-w-0"><h1 className="break-words text-2xl font-bold" ref={practiceHeadingRef} tabIndex={-1}>{piece.title}</h1>{targetedPracticeMeasureIndex !== null && <p className="font-semibold text-sky-200">Targeted Practice · focused practice</p>}<div className="flex flex-wrap gap-x-3 text-sm text-zinc-300"><p>Practicing {rangeText}</p><p>Assessing: {piecePracticeAssessmentLabel(sessionState.assessmentFocus)}</p>{target ? <p>Target {(sessionState.currentTargetIndex ?? 0) + 1} of {measure?.targets.length ?? 0}</p> : null}</div></div>
      <div className="piece-practice-actions flex flex-wrap items-center gap-2">
        <button className="min-h-11 rounded-lg border border-amber-400/70 px-3 py-2 font-semibold text-amber-100 focus-visible:outline-2" type="button" onClick={() =>
          onEndEarly(input.kind === "keyboard" ? [...input.controller.virtualSelectedMidiNumbers, ...input.controller.midiChordAttemptMidiNumbers] : [])
        }>End Practice Early</button>{input.kind === "keyboard" && <MidiStatus deviceName={input.controller.deviceName} error={input.controller.error} onConnect={input.controller.connectMidi} status={input.controller.status} />}{!isMobilePlayMode ? mobilePlayEntry : null}<button className="rounded-lg border border-zinc-600 px-3 py-2" onClick={restartMeasure} type="button">Restart Measure</button><button className="rounded-lg border border-zinc-600 px-3 py-2" onClick={restartWholePiece} type="button">Restart Piece</button><button className="rounded-lg border border-zinc-600 px-3 py-2" onClick={onExit} type="button">Exit Piece Practice</button></div>
      {returnToTargetedPractice}
    </header>
    <div aria-atomic="true" aria-live="polite" className="sr-only" role="status">{statusText}</div>
    {acknowledgment}
    {input.kind === "keyboard" && <div aria-label="Practice controls" className="flex flex-wrap items-center gap-2">
      <PiecePracticeRecordingAction recording={input.audio.recording} keyboard={input.audio} />
      <a href={`#${recordingId}`} className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sky-200 underline focus-visible:outline-2" onClick={(event) => {
        event.preventDefault();
        const controls = document.getElementById(recordingId);
        controls?.focus({ preventScroll: true });
        controls?.scrollIntoView({ block: "start", behavior: "instant" });
      }}>Recording details</a>
      <button type="button" aria-pressed={showKeyboard} aria-controls={keyboardId} className="min-h-11 rounded-lg border border-zinc-600 px-3 py-2 focus-visible:outline-2" onClick={() => setKeyboardChoice(!showKeyboard)}>{showKeyboard ? "Hide Keyboard" : "Show Keyboard"}</button>
    </div>}
    <PiecePracticeRecordingNotice recording={input.kind === "keyboard" ? input.audio.recording : input.controller.recording} />
    {input.kind === "microphone" && input.controller.phase === "preflight" && <PiecePracticeAcousticControls pieceTitle={piece.title} input={input.controller} available={microphoneAvailable} target={target} measureProgress={measureProgress} />}
    <div aria-label="Active practice workspace" style={isMobilePlayMode && input.kind === "keyboard" && !showKeyboard ? { gridTemplateRows: "auto", minHeight: "min-content" } : undefined} className={`${isMobilePlayMode ? "piece-practice-stage grid min-h-0 gap-2" : "piece-practice-stage grid gap-4"}${instrumentContext ? " piece-practice-instrument-stage" : ""}`}>
      <div className="grid min-w-0 content-start gap-2">
      {input.kind === "microphone" && input.controller.phase === "practice" && <PiecePracticeAcousticControls pieceTitle={piece.title} input={input.controller} available={microphoneAvailable} target={target} measureProgress={measureProgress} presentation="playing" />}
      <section aria-labelledby="piece-practice-current-target" className="grid min-h-0 gap-3 rounded-lg bg-zinc-900 p-3">
        {input.kind === "keyboard" && measureProgress}
        <div><h2 className="font-bold" id="piece-practice-current-target">{target ? "Current target" : "Current measure"}</h2>{target ? input.kind === "keyboard" && <p className="min-h-16 break-words text-4xl font-bold sm:text-5xl">Expected: {expectedNames.join(", ")}</p> : <p>No notes to play in this measure.</p>}</div>
        {input.kind === "keyboard" && <div><p className="text-sm text-zinc-300">Actual / Played · {activeNotes.size ? "Current input" : "Last attempt"}</p><p className="min-h-16 break-words text-4xl font-bold sm:text-5xl">{(activeNotes.size ? [...activeNotes].map(feedbackPitchName) : received).join(", ") || "—"}</p></div>}
        {checkProgress.length > 1 || checkProgress.some(({ check }) => check.kind === "rolled-chord") ? <div aria-label="Current target checks" className="grid gap-1 text-sm text-zinc-300">
          {checkProgress.map(({ check, progress }) => check.kind === "normal"
            ? <p key={check.id}>Normal {check.attackedPitches.map(writtenPitchName).join(", ")} — {progress?.completed ? "complete" : "pending"}</p>
            : <div key={check.id}><p>Rolled upward:</p><ul className="flex flex-wrap gap-x-3">{check.attackedPitches.map((pitch) => <li key={pitch.sourcePitchId}>{writtenPitchName(pitch)} {progress?.accumulatedMidiNumbers.includes(pitch.midiNumber) ? "✓" : "pending"}</li>)}</ul></div>)}
        </div> : null}
        <FeatureBoundary name="Practice score" recovery="Practice input and recording controls are still active. Retry to see the score or use Exit Piece Practice.">
          <StaffBuilderScoreView eventHighlights={eventHighlights} measureIndex={sessionState.currentMeasureIndex} score={displayScore} ghostedStaff={sessionState.assessmentFocus === "upper" ? "bass" : sessionState.assessmentFocus === "lower" ? "treble" : undefined} />
        </FeatureBoundary>
        {feedback.status === "incorrect" ? <div className="grid gap-1 rounded-md border border-red-600 bg-red-950 p-3 text-red-100"><p className="font-semibold">Incorrect — try the same target again.</p><details><summary className="min-h-11 cursor-pointer py-2">Practice Details - Last played attempt</summary><p>Expected: {expectedNames.join(", ")}</p><p>Played: {received.join(", ") || "No new notes"}</p>{missing.length ? <p>Missing: {missing.join(", ")}</p> : null}{extra.length ? <p>Extra: {extra.join(", ")}</p> : null}{grade?.unexpectedHeldMidiNumbers.length ? <p>Other notes still held: {grade.unexpectedHeldMidiNumbers.map(feedbackPitchName).join(", ")}</p> : null}</details></div> : null}
        {target && sessionState.currentTargetIndex !== null && sessionState.currentTargetIndex >= 0 ? <div aria-label="Target options" className="flex justify-end border-t border-zinc-800 pt-2"><button className="min-h-11 rounded-lg px-3 py-2 text-sm text-zinc-300 underline hover:text-zinc-100 focus-visible:outline-2" disabled={sessionState.clockPaused} onClick={input.controller.skipCurrentTarget} type="button">Skip Target</button></div> : null}
        {sessionState.status === "awaiting-explicit-measure-advance" ? <button className="justify-self-start rounded-lg bg-sky-600 px-4 py-2 font-semibold" disabled={sessionState.clockPaused} onClick={() => {
          const result = advancePiecePracticeNoAttackMeasure(piece, sessionState, now());
          if (result.advanced) {
            if (input.kind === "keyboard") input.controller.resetInput();
            onSessionStateChange(result.state);
          }
        }} type="button">Next Measure</button> : null}
      </section>
      </div>
      {instrumentContext && instrument === "violin" && <ViolinFingerboard context={instrumentContext} />}
      {instrumentContext && instrument === "ocarina" && <OcarinaFingeringGuide context={instrumentContext} />}
      {input.kind === "keyboard" && <div id={keyboardId} hidden={!showKeyboard} aria-label="Practice keyboard" className={isMobilePlayMode ? "mobile-play-keyboard-region min-h-0" : "min-h-52"} data-presentation={isMobilePlayMode ? "mobile-play" : "standard"}>
        <PianoKeyboard activeMidiNumbers={activeNotes} failedMidiNumbers={failedNotes} lastAnswer={lastAnswer} onNoteToggle={input.controller.onVirtualNoteToggle} targetMidiNumbers={new Set(target?.expectedMidiNumbers ?? [])} />
      </div>}
    </div>
    {input.kind === "microphone" && input.controller.phase === "practice" && <PiecePracticeAcousticControls pieceTitle={piece.title} input={input.controller} available={microphoneAvailable} target={target} presentation="secondary" />}
    {input.kind === "keyboard" && <PiecePracticeRecordingControls id={recordingId} pieceTitle={piece.title} listening={input.audio.capturing} recording={input.audio.recording} keyboard={input.audio} />}
  </section>;
}
