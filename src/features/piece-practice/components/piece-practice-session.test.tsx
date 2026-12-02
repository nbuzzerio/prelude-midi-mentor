import { StandalonePreferences } from "@/hooks/use-practice-preference";
import { resetPracticePreferences } from "@/lib/practice-preferences";
import { resolveStaffBuilderMeasureContext } from "@/features/staff-builder/staff-builder-score";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Profiler, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeImprovIndexedDb } from "@/features/improv/persistence/improv-indexeddb-fake";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { focusPiecePracticeProjection, projectStaffBuilderPieceForPractice, projectStoredPieceSnapshot } from "../piece-practice-projection";
import { createPiecePracticeSession, getCurrentPiecePracticeTarget, restartCurrentPiecePracticeMeasure, skipCurrentPiecePracticeTarget, submitPiecePracticeAttempt, submitPiecePracticePitch } from "../piece-practice-session";
import { createPiecePracticeRun, IndexedDbPiecePracticeRunStore, PiecePracticeRunConflict, parsePiecePracticeRun, PIECE_PRACTICE_DB_NAME, PIECE_PRACTICE_STORE_NAME, selectPiecePracticeRecovery, type PiecePracticeRunRecordV2, type PiecePracticeRunStore } from "../persistence/piece-practice-runs";
import type { PiecePracticeInputFeedback } from "../hooks/use-piece-practice-input";
import type { PiecePracticePiece, PiecePracticeTarget } from "../piece-practice-types";
import { PiecePracticeSession } from "./piece-practice-session";
import { PiecePracticeResults } from "./piece-practice-results";
import type { PiecePracticeSessionState } from "../piece-practice-session";
import type { CaptureOptions, CaptureStreamLease } from "@/lib/audio/monophonic/microphone-capture";
import { createPitchStabilizer } from "@/lib/audio/monophonic/pitch-stabilizer";
import type { PitchSnapshot } from "@/lib/audio/monophonic/pitch-analysis-types";
import * as analysisBrowser from "@/features/acoustic-analysis/acoustic-analysis-browser";
import { rolodexStore } from "../rolodex/rolodex-store";

const mocks = vi.hoisted(() => ({
  midiStatus: "connected" as "connected" | "disconnected",
  feedback: { status: "idle", source: null, grade: null } as PiecePracticeInputFeedback,
  resetInput: vi.fn(),
  inputMounts: 0,
  inputUnmounts: 0,
  useInputCalls: 0,
  inputOptions: null as null | { piece: PiecePracticePiece; sessionState: import("../piece-practice-session").PiecePracticeSessionState; onSessionStateChange: (state: import("../piece-practice-session").PiecePracticeSessionState) => void },
  scoreProps: null as null | Record<string, unknown>,
  keyboardProps: null as null | Record<string, unknown>,
  success: vi.fn(), incorrect: vi.fn(),
}));
const microphone = vi.hoisted(() => ({ sessions: [] as { options: CaptureOptions; epoch: number; lease: CaptureStreamLease | null; reading: PitchSnapshot;
  start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; emitReady: (stream: MediaStream) => void }[] }));
vi.mock("@/lib/audio/monophonic/microphone-capture", () => ({ createMicrophoneCapture: (options: CaptureOptions) => {
  const capture = { options, epoch: 0, lease: null as CaptureStreamLease | null, reading: { state: "listening", pitch: null, fresh: false, ageMs: null } as PitchSnapshot, start: vi.fn(), stop: vi.fn(),
    emitReady(stream: MediaStream) {
      capture.lease = { stream, generation: capture.epoch, atMs: 0 };
      options.onStreamReady?.(capture.lease);
    } };
  capture.start.mockImplementation(async () => { capture.epoch++; if (options.eligible()) options.onStatus({ state: "listening", message: "Listening" }); });
  capture.stop.mockImplementation(() => {
    if (capture.lease) {
      options.onStreamEnding?.({ ...capture.lease, atMs: 1 });
      capture.lease.stream.getTracks().forEach((track) => track.stop());
      capture.lease = null;
    }
    capture.epoch++; options.onStatus({ state: "idle", message: "Off" });
  });
  microphone.sessions.push(capture);
  return { ...capture, generation: () => capture.epoch, snapshot: () => capture.reading };
} }));

vi.mock("@/features/staff-builder/components/staff-builder-score-view", () => ({
  StaffBuilderScoreView: (props: Record<string, unknown>) => {
    mocks.scoreProps = props;
    const highlights = (props.eventHighlights ?? []) as readonly { eventId: string; status: string }[];
    return <div aria-label="Read-only authored score" data-highlights={highlights.map(({ eventId }) => eventId).join(",")} data-testid="score-view" />;
  },
}));
vi.mock("@/hooks/use-mobile-play", () => ({
  useMobilePlay: () => {
    const [isMobilePlayMode, setIsMobilePlayMode] = useState(false);
    return { enterMobilePlay: () => setIsMobilePlayMode(true), exitMobilePlay: () => setIsMobilePlayMode(false), isMobilePlayMode };
  },
}));
vi.mock("@/lib/audio/feedback", () => ({ playSuccessChirp: mocks.success, playIncorrectFeedback: mocks.incorrect }));
vi.mock("../hooks/use-piece-practice-input", () => ({
  usePiecePracticeInput: (options: NonNullable<typeof mocks.inputOptions>) => {
    mocks.useInputCalls += 1;
    mocks.inputOptions = options;
    useEffect(() => {
      mocks.inputMounts += 1;
      return () => { mocks.inputUnmounts += 1; };
    }, []);
    return {
      connectMidi: vi.fn(), deviceName: "Test Piano", error: null, status: mocks.midiStatus,
      feedback: mocks.feedback, midiChordAttemptMidiNumbers: new Set<number>(), midiHeldNotes: new Set<number>(),
      virtualSelectedMidiNumbers: new Set<number>(), onVirtualNoteToggle: (midiNumber: number) => submit([midiNumber]), resetInput: mocks.resetInput,
      skipCurrentTarget: () => {
        const result = skipCurrentPiecePracticeTarget(options.piece, options.sessionState);
        if (!result.skipped) return false;
        mocks.feedback = { status: "idle", source: null, grade: null };
        mocks.resetInput();
        options.onSessionStateChange(result.state);
        return true;
      },
    };
  },
}));
vi.mock("@/components/notation/piano-keyboard", () => ({ default: (props: { onNoteToggle: (midi: number) => void }) => {
  mocks.keyboardProps = props;
  return <div data-testid="piano-keyboard"><button onClick={() => props.onNoteToggle(60)} type="button">Virtual C4</button></div>;
} }));

function pitch(sourceEventId: string, sourcePitchId: string, midiNumber: number, letter: "C" | "E" | "G" | "A", staff: "treble" | "bass" = "treble") {
  return { sourceEventId, sourcePitchId, staff, midiNumber, letter, accidental: "natural" as const, octave: 4, duration: "quarter" as const, durationTicks: 480, incomingTieIds: [], outgoingTieIds: [] };
}

function target(id: string, measureIndex: number, startTick: number, pitches: ReturnType<typeof pitch>[]): PiecePracticeTarget {
  const base = { id, measureIndex, sourceMeasureId: `m${measureIndex + 1}`, startTick, absoluteStartTick: measureIndex * 1920 + startTick, sourceEventIds: [...new Set(pitches.map(({ sourceEventId }) => sourceEventId))].sort(), expectedMidiNumbers: [...new Set(pitches.map(({ midiNumber }) => midiNumber))].sort(), attackedPitches: pitches };
  return { ...base, checks: [{ id: `${id}:normal`, kind: "normal", sourceEventIds: base.sourceEventIds, expectedMidiNumbers: base.expectedMidiNumbers, attackedPitches: pitches }] };
}

function piece(): PiecePracticePiece {
  const first = target("m1:attack:0", 0, 0, [pitch("treble-event", "c", 60, "C"), pitch("bass-event", "e", 64, "E", "bass")]);
  const second = target("m1:attack:480", 0, 480, [pitch("polyphonic-event", "g", 67, "G")]);
  const last = target("m3:attack:0", 2, 0, [pitch("last-event", "a", 69, "A")]);
  return {
    sourceScoreId: "score", sourceScoreUpdatedAt: "2026-08-10T12:00:00.000Z", title: "Hallelujah", tempoBpm: 90,
    measures: [
      { measureIndex: 0, sourceMeasureId: "m1", absoluteStartTick: 0, capacityTicks: 1920, keySignatureId: "c-major", timeSignature: "4/4", clefs: { treble: "treble", bass: "bass" }, restEventIds: [], targets: [first, second], sourceEvents: [
        { sourceEventId: "treble-event", kind: "notes", staff: "treble", startTick: 0, absoluteStartTick: 0, duration: "quarter", durationTicks: 480, pitches: [{ sourcePitchId: "c", midiNumber: 60, letter: "C", accidental: "natural", octave: 4, incomingTieIds: [], outgoingTieIds: [], requiresAttack: true }] },
        { sourceEventId: "bass-event", kind: "notes", staff: "bass", startTick: 0, absoluteStartTick: 0, duration: "half", durationTicks: 960, pitches: [{ sourcePitchId: "e", midiNumber: 64, letter: "E", accidental: "natural", octave: 4, incomingTieIds: [], outgoingTieIds: [], requiresAttack: true }] },
        { sourceEventId: "polyphonic-event", kind: "notes", staff: "treble", startTick: 480, absoluteStartTick: 480, duration: "quarter", durationTicks: 480, pitches: [{ sourcePitchId: "g", midiNumber: 67, letter: "G", accidental: "natural", octave: 4, incomingTieIds: [], outgoingTieIds: [], requiresAttack: true }] },
      ] },
      { measureIndex: 1, sourceMeasureId: "m2", absoluteStartTick: 1920, capacityTicks: 1920, keySignatureId: "c-major", timeSignature: "4/4", clefs: { treble: "treble", bass: "bass" }, restEventIds: ["rest"], targets: [], sourceEvents: [{ sourceEventId: "rest", kind: "rest", staff: "treble", startTick: 0, absoluteStartTick: 1920, duration: "whole", durationTicks: 1920 }] },
      { measureIndex: 2, sourceMeasureId: "m3", absoluteStartTick: 3840, capacityTicks: 1920, keySignatureId: "c-major", timeSignature: "4/4", clefs: { treble: "treble", bass: "bass" }, restEventIds: [], targets: [last], sourceEvents: [{ sourceEventId: "last-event", kind: "notes", staff: "treble", startTick: 0, absoluteStartTick: 3840, duration: "whole", durationTicks: 1920, pitches: [{ sourcePitchId: "a", midiNumber: 69, letter: "A", accidental: "natural", octave: 4, incomingTieIds: [], outgoingTieIds: [], requiresAttack: true }] }] },
    ],
  };
}

function realisticPolyphonicScore(): StaffBuilderScore {
  const note = (id: string, staff: "treble" | "bass", startTick: number, duration: "dotted-half" | "dotted-quarter" | "quarter" | "eighth", pitches: readonly { id: string; midiNumber: number; letter: "A" | "C" | "D" | "E" | "F" | "G"; octave: number }[]) => ({
    id, kind: "notes" as const, staff, startTick, rhythm: { status: "final" as const, duration },
    pitches: pitches.map((source) => ({ ...source, accidental: "natural" as const })),
  });
  return {
    schemaVersion: 4, annotations: [], id: "realistic-6-8", title: "Six-Eight Practice Study", createdAt: "2026-08-10T12:00:00.000Z", updatedAt: "2026-08-10T12:00:00.000Z",
    tempoBpm: 72, initialKeySignatureId: "c-major", initialTimeSignature: "6/8",
    measures: [
      { id: "measure-1", events: [
        note("sustained-e", "treble", 0, "dotted-quarter", [{ id: "e4", midiNumber: 64, letter: "E", octave: 4 }]),
        note("later-c", "treble", 480, "eighth", [{ id: "c4", midiNumber: 60, letter: "C", octave: 4 }]),
        note("later-d", "treble", 720, "eighth", [{ id: "d4", midiNumber: 62, letter: "D", octave: 4 }]),
        note("tie-source", "treble", 960, "quarter", [{ id: "source-f4", midiNumber: 65, letter: "F", octave: 4 }]),
        note("bass-chord", "bass", 0, "dotted-quarter", [{ id: "c3", midiNumber: 48, letter: "C", octave: 3 }, { id: "g3", midiNumber: 55, letter: "G", octave: 3 }]),
        { id: "bass-rest", kind: "rest", staff: "bass", startTick: 720, rhythm: { status: "final", duration: "dotted-quarter" } },
      ] },
      { id: "measure-2", events: [
        note("tie-destination-chord", "treble", 0, "dotted-half", [{ id: "destination-f4", midiNumber: 65, letter: "F", octave: 4 }, { id: "new-a4", midiNumber: 69, letter: "A", octave: 4 }]),
        note("bass-e", "bass", 0, "dotted-half", [{ id: "e3", midiNumber: 52, letter: "E", octave: 3 }]),
      ] },
    ],
    ties: [{ id: "cross-measure-f", fromEventId: "tie-source", fromPitchId: "source-f4", toEventId: "tie-destination-chord", toPitchId: "destination-f4" }],
  };
}

function submit(midiNumbers: readonly number[]) {
  const options = mocks.inputOptions;
  if (!options) throw new Error("Input hook is not mounted.");
  const currentTarget = options.piece.measures[options.sessionState.currentMeasureIndex]?.targets[options.sessionState.currentTargetIndex ?? -1];
  if (!currentTarget) return;
  const result = submitPiecePracticeAttempt(options.piece, options.sessionState, { targetId: currentTarget.id, attempt: { attackMidiNumbers: midiNumbers } });
  if (!result.accepted) return;
  mocks.feedback = { status: result.grade.correct ? "correct" : "incorrect", source: "virtual", grade: result.grade };
  options.onSessionStateChange(result.state);
}

function runStore(): PiecePracticeRunStore & { records: PiecePracticeRunRecordV2[] } {
  const records: PiecePracticeRunRecordV2[] = [];
  return { records, async list() { return [...records]; }, async save(record) { records.push(record); }, async discard() {} };
}

function heldCompletionStore() {
  let resolveCompletion!: () => void;
  let rejectCompletion!: (error: Error) => void;
  const completion = new Promise<void>((resolve, reject) => { resolveCompletion = resolve; rejectCompletion = reject; });
  const store: PiecePracticeRunStore & { records: PiecePracticeRunRecordV2[] } = {
    records: [], async list() { return [...this.records]; },
    save(record) {
      if (record.status === "completed") return completion.then(() => { this.records.push(record); });
      this.records.push(record);
      return Promise.resolve();
    },
    async discard() {},
  };
  return { store, resolveCompletion, rejectCompletion };
}

function heldFocusedCompletionStore() {
  let release!: () => void;
  const completion = new Promise<void>((resolve) => { release = resolve; });
  let completedWrites = 0;
  const records: PiecePracticeRunRecordV2[] = [];
  const store: PiecePracticeRunStore & { records: PiecePracticeRunRecordV2[] } = {
    records, async list() { return [...records]; },
    save(record) {
      if (record.status === "completed" && ++completedWrites === 2) return completion.then(() => { records.push(record); });
      records.push(record);
      return Promise.resolve();
    },
    async discard() {},
  };
  return { store, release };
}

function unloadIsProtected() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function controlledRunStore() {
  const writes: { record: PiecePracticeRunRecordV2; resolve: () => void; reject: (error: Error) => void }[] = [];
  const store: PiecePracticeRunStore = {
    async list() { return []; },
    save(record) {
      return new Promise<void>((resolve, reject) => { writes.push({ record, resolve, reject }); });
    },
    async discard() {},
  };
  return { store, writes };
}

function completeBySkipping() {
  for (let i = 0; i < 30 && mocks.inputOptions?.sessionState.status !== "piece-complete"; i += 1) {
    const next = screen.queryByRole("button", { name: "Next Measure" });
    fireEvent.click(next ?? screen.getByRole("button", { name: "Skip Target" }));
  }
  expect(mocks.inputOptions?.sessionState.status).toBe("piece-complete");
}

function completedSavedRun(score = realisticPolyphonicScore(), project = projectStaffBuilderPieceForPractice) {
  const projected = project(score);
  if (!projected.ok) throw new Error("Invalid fixture");
  const created = createPiecePracticeSession(projected.piece, { startMeasureIndex: 0, startedAtMs: 0 });
  if (!created.ok) throw new Error("Invalid range");
  let state = created.state;
  for (let i = 0; i < 20 && state.status !== "piece-complete"; i += 1) state = skipCurrentPiecePracticeTarget(projected.piece, state, i + 1).state;
  if (state.status !== "piece-complete") throw new Error("Fixture did not complete");
  return { score, piece: projected.piece, record: createPiecePracticeRun(score, state, 50) };
}

it("opens a historical pitch-mismatched report and rejects both ways to start a new graded run", () => {
  const original = realisticPolyphonicScore();
  const sourceScore = { ...original, measures: original.measures.map(measure => ({
    ...measure, events: measure.events.map(event => event.kind === "rest" ? event : {
      ...event, pitches: event.pitches.map(pitch => ({ ...pitch, octave: pitch.octave + 1 })),
    }),
  })) };
  const parsed = parsePiecePracticeRun(completedSavedRun(sourceScore, projectStoredPieceSnapshot).record);
  if (!parsed.ok) throw Error("Historical snapshot must still open");
  const store = runStore();
  render(<PiecePracticeSession piece={parsed.piece} recoveredRun={parsed.record} onExit={vi.fn()} runStore={store} />);
  for (const name of ["Practice measure 1", "Practice Again"]) {
    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.getByText(/does not match MIDI/)).toBeTruthy();
    expect(screen.getByText("Completed practice saved.")).toBeTruthy();
    expect(store.records).toHaveLength(0);
  }
});

it("offers contextual recommendations inside Mobile Play only after actual session completion storage acknowledgement", async () => {
  vi.spyOn(rolodexStore, "list").mockResolvedValue({ entries: [], unavailableCount: 0 });
  const { store, resolveCompletion } = heldCompletionStore();
  const save = vi.spyOn(rolodexStore, "save");
  const score = realisticPolyphonicScore(), projected = projectStaffBuilderPieceForPractice(score);
  if (!projected.ok) throw Error("fixture");
  render(<PiecePracticeSession piece={projected.piece} sourceScore={score} onExit={vi.fn()} runStore={store} now={() => 65_000} />);
  expect(screen.queryByRole("region", { name: "Recommended next practice" })).toBeNull();
  fireEvent.click(screen.getByText("Start Practice"));
  fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
  completeBySkipping();
  expect(screen.queryByRole("region", { name: "Recommended next practice" })).toBeNull();
  await act(async () => { resolveCompletion(); });
  const panel = await screen.findByRole("region", { name: "Recommended next practice" });
  expect(await within(panel).findAllByRole("button", { name: /Inspect measure/ })).not.toHaveLength(0);
  expect(panel.closest(".mobile-play-mode")).toBe(screen.getByRole("heading", { name: "Piece complete" }).closest(".mobile-play-mode"));
  const inspect = within(panel).getAllByRole("button", { name: /Inspect measure/ })[0];
  inspect.focus();
  expect(document.activeElement).toBe(inspect);
  fireEvent.click(inspect);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Save to Practice Rolodex" }));
  fireEvent.click(screen.getByText("Cancel"));
  await waitFor(() => expect(document.activeElement).toBe(within(panel).getByRole("heading", { name: "Recommended next practice" })));
  fireEvent.click(within(panel).getByText("Return to results"));
  expect(screen.getByRole("region", { name: "Piece Practice results" })).toBeTruthy();
  expect(store.records.at(-1)?.status).toBe("completed");
  expect(save).not.toHaveBeenCalled();
});

function start(source = piece(), measure = 1, endMeasure: number | null = null) {
  const rendered = render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={source} runStore={runStore()} />);
  if (measure !== 1) fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: String(measure - 1) } });
  if (endMeasure !== null) fireEvent.change(screen.getByLabelText(/End Measure/), { target: { value: String(endMeasure - 1) } });
  fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
  return rendered;
}

function installRecordingHarness() {
  class NativeRecorder {
    static instances: NativeRecorder[] = [];
    static isTypeSupported = () => true;
    state: RecordingState = "inactive";
    mimeType = "audio/webm;codecs=opus";
    onstart: (() => void) | null = null;
    onstop: (() => void) | null = null;
    ondataavailable: ((event: BlobEvent) => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(readonly stream: MediaStream) { NativeRecorder.instances.push(this); }
    start() { this.state = "recording"; this.onstart?.(); }
    stop() { this.state = "inactive"; }
    finish() {
      this.ondataavailable?.({ data: new Blob(["performance"], { type: this.mimeType }) } as BlobEvent);
      this.onstop?.();
    }
  }
  const revoke = vi.fn();
  vi.stubGlobal("MediaRecorder", NativeRecorder);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return `blob:focused-${NativeRecorder.instances.length}`; }
    static revokeObjectURL(url: string) { revoke(url); }
  });
  return { NativeRecorder, revoke };
}

async function startFocusedAcousticRun(store = runStore()) {
  render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
  fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
  fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: "ocarina" } });
  fireEvent.click(screen.getByLabelText("Upper Staff"));
  fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
  fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
  for (let i = 0; i < 20 && !screen.queryByRole("heading", { name: "Piece complete" }); i += 1) {
    fireEvent.click(screen.queryByRole("button", { name: "Next Measure" }) ?? screen.getByRole("button", { name: "Skip Target" }));
  }
  await screen.findByText("Completed practice saved.");
  fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
  fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
  return { capture: microphone.sessions.at(-1)!, store };
}

function deliverMockStream(capture: (typeof microphone.sessions)[number]) {
  const stopTrack = vi.fn();
  const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
  act(() => capture.emitReady(stream));
  return { stream, stopTrack };
}

beforeEach(() => {
  mocks.midiStatus = "connected";
  microphone.sessions.length = 0;
  mocks.feedback = { status: "idle", source: null, grade: null };
  mocks.resetInput.mockClear(); mocks.useInputCalls = 0; mocks.inputMounts = 0; mocks.inputUnmounts = 0; mocks.inputOptions = null; mocks.scoreProps = null; mocks.success.mockClear(); mocks.incorrect.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Standalone Piece Practice settings", () => {
  afterEach(() => { resetPracticePreferences(); });
  it("keeps the preferred Continuous mode when a projection only supports pitch-first", () => {
    const key = "prelude-practice-setup-piece";
    localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, mode: "continuous", input: { mode: "keyboard" }, focus: "both", preset: "Normal" }));
    render(<StandalonePreferences.Provider value={true}><PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} /></StandalonePreferences.Provider>);
    expect(screen.queryByLabelText("Continuous tempo")).toBeNull();
    fireEvent.click(screen.getByLabelText("Upper Staff"));
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ mode: "continuous", focus: "upper" });
  });
  it("restores input, tolerance and assessment without activating capture, and scopes measure endpoints to the piece", () => {
    const open = (sourceScoreId: string) => render(<StandalonePreferences.Provider value={true}><PiecePracticeSession piece={{ ...piece(), sourceScoreId }} onExit={vi.fn()} runStore={runStore()} /></StandalonePreferences.Provider>);
    const edit = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const selected = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLSelectElement).value;
    const first = open("one");
    edit("Input", "microphone"); edit("Instrument", "ocarina"); edit("Pitch tolerance", "Tight");
    fireEvent.click(screen.getByLabelText("Upper Staff"));
    edit("Start Measure", "1"); edit(/^End Measure/, "1");
    first.unmount();
    const second = open("two");
    expect(selected("Start Measure")).toBe("0");
    expect(selected(/^End Measure/)).toBe("");
    expect(selected("Instrument")).toBe("ocarina");
    second.unmount();
    open("one");
    expect(selected("Start Measure")).toBe("1");
    expect(selected(/^End Measure/)).toBe("1");
    expect(selected("Pitch tolerance")).toBe("Tight");
    expect((screen.getByLabelText("Upper Staff") as HTMLInputElement).checked).toBe(true);
    expect(microphone.sessions).toHaveLength(0);
    edit("Instrument", "violin"); edit("Input", "keyboard");
    expect(screen.queryByLabelText("Instrument")).toBeNull();
  });
});

describe("PiecePracticeSession", () => {
  it.each(["violin", "ocarina"] as const)("places %s playing feedback and notation ahead of secondary controls", (instrument) => {
    render(<PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} />);
    fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
    fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: instrument } });
    fireEvent.click(screen.getByLabelText("Upper Staff"));
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    if (instrument === "violin") fireEvent.click(screen.getByRole("button", { name: "Skip Calibration and Start Practice" }));
    const playing = screen.getByLabelText("Microphone playing feedback"), workspace = screen.getByLabelText("Active practice workspace"), secondary = screen.getByLabelText("Microphone practice details");
    expect(workspace.contains(playing)).toBe(true);
    expect(playing.compareDocumentPosition(within(workspace).getByTestId("score-view")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(workspace.compareDocumentPosition(secondary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(playing).getByRole("button", { name: "Start Listening" })).toBeTruthy();
    expect(within(playing).getByLabelText("Measure progress")).toBeTruthy();
    expect(within(playing).getByLabelText("Live microphone pitch")).toBeTruthy();
    expect(within(playing).queryByRole("checkbox", { name: "Record performance audio" })).toBeNull();
    expect(within(secondary).getByRole("checkbox", { name: "Record performance audio" })).toBeTruthy();
    expect(within(workspace).getByTestId("score-view")).toBeTruthy();
    expect(within(workspace).queryByLabelText("Violin first-position guide") !== null).toBe(instrument === "violin");
    expect(within(workspace).queryByLabelText("Ocarina fingering guide") !== null).toBe(instrument === "ocarina");
    for (const summary of secondary.querySelectorAll("summary")) expect(summary.parentElement!.hasAttribute("open")).toBe(false);
    expect(microphone.sessions).toHaveLength(1);
  });

  it("places keyboard playing information ahead of its microphone recording controls", () => {
    start();
    const workspace = screen.getByLabelText("Active practice workspace"), recording = screen.getByLabelText("Performance audio recording");
    expect(within(workspace).getByLabelText("Measure progress")).toBeTruthy();
    expect(within(workspace).getByText("Expected: C4, E4")).toBeTruthy();
    expect(workspace.compareDocumentPosition(recording) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByLabelText("Performance audio notice")).toBeNull();
    expect(microphone.sessions).toHaveLength(0);
    expect(screen.queryByLabelText("Ocarina fingering guide")).toBeNull();
  });
  it("automatically follows MIDI availability until an explicit keyboard choice, without remounting input", () => {
    const source = piece(), store = runStore(), onExit = vi.fn();
    mocks.midiStatus = "disconnected";
    const view = render(<PiecePracticeSession piece={source} onExit={onExit} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    const keyboard = screen.getByLabelText("Practice keyboard");
    expect(keyboard.hidden).toBe(false);
    const refresh = () => view.rerender(<PiecePracticeSession piece={source} onExit={onExit} runStore={store} />);
    mocks.midiStatus = "connected"; refresh();
    expect(keyboard.hidden).toBe(true);
    expect(screen.getByRole("button", { name: "Show Keyboard" }).getAttribute("aria-controls")).toBe(keyboard.id);
    mocks.midiStatus = "disconnected"; refresh(); expect(keyboard.hidden).toBe(false);
    mocks.midiStatus = "connected"; refresh();
    fireEvent.click(screen.getByRole("button", { name: "Show Keyboard" }));
    expect(screen.getByRole("button", { name: "Hide Keyboard" }).getAttribute("aria-pressed")).toBe("true");
    refresh(); expect(keyboard.hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" })); expect(keyboard.hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Hide Keyboard" }));
    mocks.midiStatus = "disconnected"; refresh(); expect(keyboard.hidden).toBe(true);
    expect(screen.getByLabelText("Active practice workspace").style.gridTemplateRows).toBe("auto");
    expect(screen.getByLabelText("Active practice workspace").style.minHeight).toBe("min-content");
    act(() => submit([60, 64]));
    expect(screen.getByText("Expected: G4")).toBeTruthy();
    expect(mocks.inputMounts).toBe(1); expect(mocks.inputUnmounts).toBe(0);
    expect(mocks.resetInput).not.toHaveBeenCalled();
  });
  it("keeps the recording action before the score and links keyboard focus to details", () => {
    start();
    const action = screen.getByRole("button", { name: "Record performance audio" });
    expect(action.getAttribute("aria-pressed")).toBe("false");
    expect(action.compareDocumentPosition(screen.getByTestId("score-view")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const details = screen.getByLabelText("Performance audio recording");
    const scroll = vi.fn(); details.scrollIntoView = scroll;
    fireEvent.click(screen.getByRole("link", { name: "Recording details" }));
    expect(document.activeElement).toBe(details); expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
    expect(within(screen.getByLabelText("Target options")).getByRole("button", { name: "Skip Target" })).toBeTruthy();
    expect(microphone.sessions).toHaveLength(0);
  });
  it("preserves ocarina grading, completion, reports, recording and analysis while expected/live fingerings update independently", async () => {
    vi.useFakeTimers(); localStorage.clear();
    const download = vi.spyOn(analysisBrowser, "downloadAcousticAnalysis").mockImplementation(() => {});
    const { NativeRecorder, revoke } = installRecordingHarness();
    try {
      let now = 0;
      const score: StaffBuilderScore = { ...realisticPolyphonicScore(), ties: [], annotations: [], initialTimeSignature: "4/4", measures: [{ id: "ocarina-measure", events: [
        ...([{ midiNumber: 72, letter: "C", accidental: "natural" }, { midiNumber: 79, letter: "G", accidental: "natural" },
          { midiNumber: 75, letter: "E", accidental: "flat" }] as const).map((pitch, index) => ({ id: `ocarina-event-${index}`, kind: "notes" as const,
          staff: "treble" as const, startTick: index * 480, rhythm: { status: "final" as const, duration: index === 2 ? "half" as const : "quarter" as const },
          pitches: [{ ...pitch, id: `ocarina-pitch-${index}`, octave: 5 }] })),
        { id: "ocarina-bass-rest", kind: "rest", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "whole" } },
      ] }] };
      const projected = projectStaffBuilderPieceForPractice(score);
      if (!projected.ok) throw Error("Invalid ocarina fixture");
      const store = runStore();
      const { container, unmount } = render(<PiecePracticeSession piece={projected.piece} sourceScore={score} onExit={vi.fn()} runStore={store} now={() => now} />);
      expect(screen.queryByLabelText("Ocarina fingering guide")).toBeNull();
      fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
      fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: "ocarina" } });
      fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
      expect(screen.queryByRole("button", { name: "Skip Calibration and Start Practice" })).toBeNull();
      expect(screen.queryByLabelText("Violin first-position guide")).toBeNull();
      const expected = () => screen.getByLabelText("Expected ocarina fingering").getAttribute("data-ocarina-expected");
      const live = () => screen.getByLabelText("Live ocarina fingering suggestion").getAttribute("data-ocarina-live");
      expect(expected()).toBe("72");
      const c5Holes = screen.getByLabelText("Expected hole states").textContent;
      fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
      const capture = microphone.sessions[0], tracker = createPitchStabilizer();
      const { stream, stopTrack } = deliverMockStream(capture);
      fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
      expect(NativeRecorder.instances).toHaveLength(1); expect(NativeRecorder.instances[0].stream).toBe(stream);
      const frames = (hz: number | null, count: number) => {
        for (let i = 0; i < count; i++) {
          now += 40;
          const observation = { frequencyHz: hz, quality: hz ? 0.99 : 0, levelDbfs: hz ? -20 : -80, reason: hz ? "usable" as const : "quiet" as const };
          capture.reading = tracker.update(observation, now, now / 1000);
          act(() => {
            capture.options.onObservation?.({ observation, snapshot: capture.reading, observedAtMs: now, audioSeconds: now / 1000, captureGeneration: capture.epoch });
            vi.advanceTimersByTime(40);
          });
        }
      };
      frames(440, 6); // Fresh A4 with no quiet boundary: suggestion only, no accepted attack.
      expect(live()).toBe("69"); expect(expected()).toBe("72");
      expect(screen.getByLabelText("Expected hole states").textContent).toBe(c5Holes);
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toBe("");
      frames(null, 3); frames(523.25113, 8);
      expect(expected()).toBe("79");
      expect(container.querySelector('[data-ocarina-hole="RI"]')?.getAttribute("data-state")).toBe("open");
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("C5 accepted");
      capture.reading = { ...capture.reading, fresh: true, ageMs: 121 };
      act(() => vi.advanceTimersByTime(100)); expect(live()).toBeNull(); expect(expected()).toBe("79");
      frames(587.329536, 8); expect(live()).toBe("74"); expect(expected()).toBe("79");
      expect(screen.getAllByLabelText("Accepted pitch/attack")).toHaveLength(1);
      frames(null, 3); frames(783.990872, 8);
      expect(expected()).toBeNull();
      expect(screen.getByLabelText("Expected ocarina fingering").textContent).toContain("Expected E♭5");
      expect(container.querySelectorAll('[data-state="unavailable"]')).toHaveLength(12);
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("G5 accepted");
      expect(microphone.sessions).toHaveLength(1); expect(capture.start).toHaveBeenCalledTimes(1); expect(mocks.useInputCalls).toBe(0);
      fireEvent.click(screen.getByRole("button", { name: "Stop Listening" }));
      expect(screen.getByText("Finalizing recording")).toBeTruthy();
      act(() => NativeRecorder.instances[0].finish());
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /Download segment/ })).toBeTruthy();
      expect(container.querySelector("audio")?.getAttribute("src")).toMatch(/^blob:/);
      const analysis = screen.getByText(/Acoustic Analysis \/ Export/).closest("details")!;
      fireEvent.click(analysis.querySelector("summary")!); fireEvent.click(screen.getByRole("button", { name: "Export Acoustic Analysis" })); fireEvent.click(screen.getByRole("button", { name: "Download" }));
      const bundle = JSON.parse(await (download.mock.calls[0][0] as Blob).text());
      expect(bundle.schemaVersion).toBe(1); expect(bundle.policies.calibration.version).toBe(3);
      expect(bundle.attempts.filter((attempt: { evidence: { accepted: boolean } }) => attempt.evidence.accepted)).toHaveLength(2);
      expect(bundle.derivedSummaries.every((summary: { actualPhysicalLocation: string }) => summary.actualPhysicalLocation === "unknown")).toBe(true);
      expect(await (download.mock.calls[0][0] as Blob).text()).not.toMatch(/coveredHoles|standard-12-hole-alto-c-provisional|ocarinaFingering/);
      fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
      fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
      expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
      expect(screen.queryByLabelText("Ocarina fingering guide")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Generate Report" }));
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Print / Save PDF" }));
      expect(screen.getByRole("region", { name: /practice report/ }).textContent).not.toMatch(/fingering|covered holes/);
      unmount(); expect(revoke).toHaveBeenCalledTimes(1);
    } finally { download.mockRestore(); cleanup(); vi.useRealTimers(); }
  });
  it("updates violin expected and live markers independently while preserving grading, acknowledgment, recording and analysis", async () => {
    vi.useFakeTimers(); localStorage.clear();
    const download = vi.spyOn(analysisBrowser, "downloadAcousticAnalysis").mockImplementation(() => {});
    const { NativeRecorder, revoke } = installRecordingHarness();
    try {
      let now = 0;
      const { container, unmount } = render(<PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} now={() => now} />);
      fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
      fireEvent.click(screen.getByLabelText("Upper Staff"));
      fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
      expect(screen.queryByLabelText("Violin first-position guide")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Skip Calibration and Start Practice" }));
      const marker = (kind: string) => container.querySelector(`[data-violin-marker="${kind}"]`);
      expect(marker("expected")?.getAttribute("data-midi")).toBe("60");
      expect(marker("expected")?.getAttribute("data-string")).toBe("G");
      expect(screen.getByLabelText("Live microphone pitch").querySelector('.text-\\[64px\\]')).toBeTruthy();
      expect(microphone.sessions).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
      const capture = microphone.sessions[0], tracker = createPitchStabilizer();
      const { stream, stopTrack } = deliverMockStream(capture);
      fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
      expect(NativeRecorder.instances).toHaveLength(1);
      expect(NativeRecorder.instances[0].stream).toBe(stream);
      const notice = screen.getByLabelText("Performance audio notice");
      expect(notice.textContent).toContain("Recording performance audio");
      expect(notice.textContent).toContain("Temporary audio");
      expect(notice.compareDocumentPosition(screen.getByLabelText("Active practice workspace")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const frames = (hz: number | null, count: number) => {
        for (let i = 0; i < count; i++) {
          now += 40;
          const observation = { frequencyHz: hz, quality: hz ? 0.99 : 0, levelDbfs: hz ? -20 : -80, reason: hz ? "usable" as const : "quiet" as const };
          capture.reading = tracker.update(observation, now, now / 1000);
          act(() => {
            capture.options.onObservation?.({ observation, snapshot: capture.reading, observedAtMs: now, audioSeconds: now / 1000, captureGeneration: capture.epoch });
            vi.advanceTimersByTime(40);
          });
        }
      };
      frames(246.94165, 6); // Fresh B3, but no quiet boundary: no graded attack.
      expect(marker("live")?.getAttribute("data-midi")).toBe("59");
      expect(marker("expected")?.getAttribute("data-midi")).toBe("60");
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toBe("");
      frames(null, 3); frames(261.625565, 8);
      expect(marker("expected")?.getAttribute("data-midi")).toBe("67");
      expect(marker("expected")?.getAttribute("data-string")).toBe("D");
      const acknowledged = screen.getByLabelText("Accepted pitch/attack");
      expect(acknowledged.textContent).toContain("✓ C4 accepted");
      capture.reading = { ...capture.reading, fresh: true, ageMs: 121 };
      act(() => vi.advanceTimersByTime(100));
      expect(marker("live")).toBeNull();
      expect(marker("expected")?.getAttribute("data-midi")).toBe("67");
      frames(293.664768, 3);
      expect(screen.getAllByLabelText("Accepted pitch/attack")).toHaveLength(1);
      frames(293.664768, 8);
      expect(marker("live")?.getAttribute("data-midi")).toBe("62");
      expect(marker("expected")?.getAttribute("data-midi")).toBe("67");
      expect(acknowledged.textContent).toContain("✓ C4 accepted");
      fireEvent.click(screen.getByText("Fingerboard options and details"));
      fireEvent.change(screen.getByLabelText("String for diagram"), { target: { value: "G" } });
      expect(marker("expected")).toBeNull(); expect(marker("live")?.getAttribute("data-string")).toBe("G");
      expect(screen.getByText(/Selected G string cannot produce/)).toBeTruthy();
      expect(capture.start).toHaveBeenCalledTimes(1); expect(microphone.sessions).toHaveLength(1);
      expect(mocks.useInputCalls).toBe(0);
      frames(null, 3); expect(marker("live")).toBeNull();
      expect(screen.getByText(/Practice Details.*Last graded attempt/)).toBeTruthy();
      expect(screen.getByRole("checkbox", { name: "Record performance audio" })).toBeTruthy();
      const analysis = screen.getByText(/Acoustic Analysis \/ Export/).closest("details")!;
      expect(analysis.open).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Stop Listening" }));
      act(() => NativeRecorder.instances[0].finish());
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Performance Recordings (1)")).toBeTruthy();
      expect(screen.getByRole("button", { name: /Download segment/ })).toBeTruthy();
      fireEvent.click(analysis.querySelector("summary")!); fireEvent.click(screen.getByRole("button", { name: "Export Acoustic Analysis" })); fireEvent.click(screen.getByRole("button", { name: "Download" }));
      const bundle = JSON.parse(await (download.mock.calls[0][0] as Blob).text());
      expect(bundle.schemaVersion).toBe(1); expect(bundle.policies.calibration.version).toBe(3);
      expect(bundle.attempts.some((attempt: { evidence: { accepted: boolean } }) => attempt.evidence.accepted)).toBe(true);
      unmount(); expect(revoke).toHaveBeenCalledTimes(1);
    } finally { download.mockRestore(); cleanup(); vi.useRealTimers(); }
  });

  it("preserves authored flat spelling in the mounted violin target and stickers", () => {
    const score: StaffBuilderScore = { ...realisticPolyphonicScore(), ties: [], annotations: [], initialTimeSignature: "4/4", measures: [{ id: "flat-measure", events: [
      { id: "flat-event", kind: "notes", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "whole" },
        pitches: [{ id: "flat-pitch", midiNumber: 63, letter: "E", accidental: "flat", octave: 4 }] },
      { id: "flat-rest", kind: "rest", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "whole" } },
    ] }] };
    const projected = projectStaffBuilderPieceForPractice(score);
    if (!projected.ok) throw new Error(`Invalid flat fixture: ${JSON.stringify(projected.issues)}`);
    const { container } = render(<PiecePracticeSession piece={projected.piece} sourceScore={score} onExit={vi.fn()} runStore={runStore()} />);
    fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip Calibration and Start Practice" }));
    expect(screen.getByLabelText("Expected fingerboard position").textContent).toContain("E♭4");
    expect(container.querySelector('[data-violin-sticker="D:1"]')?.textContent).toBe("E♭4");
    expect(container.querySelector('[data-violin-marker="expected"]')?.getAttribute("data-midi")).toBe("63");
  });

  it("places authoritative measure/current/remaining progress beside playing panels, through completion", () => {
    start();
    expect(screen.getByLabelText("Measure progress").textContent).toBe("Measure 1 of 3 · 3 measures remaining in practice (including current)");
    act(() => submit([60, 64])); act(() => submit([67]));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 3 · 2 measures remaining");
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 3 of 3 · 1 measure remaining");
    act(() => submit([69]));
    expect(screen.getByLabelText("Measure progress").textContent).toBe("Measure 3 of 3 · 0 measures remaining in practice · Complete");
  });

  it("counts only the selected inclusive practice range", () => {
    start(piece(), 2, 2);
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 3 · 1 measure remaining");
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 3 · 0 measures remaining");
  });

  it("acknowledges the previous target briefly without changing the new target highlight", () => {
    vi.useFakeTimers();
    try {
      start(); act(() => submit([60, 64]));
      const acknowledgment = screen.getByRole("status", { name: "Accepted pitch/attack" });
      expect(acknowledgment.textContent).toContain("✓ C4, E4 accepted");
      expect(acknowledgment.querySelector("span")?.getAttribute("data-target-id")).toBe("m1:attack:0");
      expect(screen.getByText("Expected: G4")).toBeTruthy();
      expect(mocks.scoreProps?.eventHighlights).toEqual([{ eventId: "polyphonic-event", status: "current" }]);
      expect(mocks.keyboardProps?.lastAnswer).toBeNull();
      expect(mocks.keyboardProps?.targetMidiNumbers).toEqual(new Set([67]));
      expect(screen.queryByText("✓ Correct")).toBeNull();
      act(() => vi.advanceTimersByTime(1199)); expect(acknowledgment.textContent).toContain("accepted");
      act(() => vi.advanceTimersByTime(1)); expect(acknowledgment.textContent).toBe("");
    } finally { vi.useRealTimers(); }
  });

  it("replaces rapid acknowledgments and gives repeated identical pitches a fresh identity", () => {
    vi.useFakeTimers();
    try {
      const source = piece();
      const repeated = target("repeat", 0, 480, [pitch("repeat-event", "repeat-pitch", 60, "C")]);
      start({ ...source, measures: [{ ...source.measures[0], targets: [target("first", 0, 0, [pitch("first-event", "first-pitch", 60, "C")]), repeated] }, ...source.measures.slice(1)] });
      act(() => submit([60]));
      const acknowledgment = screen.getByLabelText("Accepted pitch/attack");
      const firstSpan = acknowledgment.firstElementChild;
      act(() => vi.advanceTimersByTime(600)); act(() => submit([60]));
      expect(acknowledgment.textContent).toContain("✓ C4 accepted");
      expect(acknowledgment.firstElementChild).not.toBe(firstSpan);
      expect(acknowledgment.firstElementChild?.getAttribute("data-target-id")).toBe("repeat");
      act(() => vi.advanceTimersByTime(600)); expect(acknowledgment.textContent).toContain("accepted");
      act(() => vi.advanceTimersByTime(600)); expect(acknowledgment.textContent).toBe("");
    } finally { vi.useRealTimers(); }
  });

  it.each(["pause", "Restart Measure", "Restart Piece", "exit", "unmount"])("clears acknowledgment on %s and cancels its timer", async (action) => {
    vi.useFakeTimers();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      const view = start(); act(() => submit([60, 64]));
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("accepted");
      if (action === "pause") act(() => mocks.inputOptions!.onSessionStateChange({ ...mocks.inputOptions!.sessionState, clockPaused: true }));
      else if (action === "unmount") view.unmount();
      else await act(async () => { fireEvent.click(screen.getByRole("button", { name: action === "exit" ? "Exit Piece Practice" : action })); });
      expect(screen.queryByText(/✓ C4, E4 accepted/)).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally { confirm.mockRestore(); vi.useRealTimers(); }
  });

  it("identifies whole-note acceptance as pitch/attack, retains it at completion, and clears it for Practice Again", async () => {
    const source = piece();
    const measure = source.measures[2];
    const wholeTarget = { ...measure.targets[0], attackedPitches: measure.targets[0].attackedPitches.map((note) => ({ ...note, duration: "whole" as const, durationTicks: 1920 })) };
    start({ ...source, measures: [...source.measures.slice(0, 2), { ...measure, targets: [{ ...wholeTarget,
      checks: [{ ...wholeTarget.checks[0], attackedPitches: wholeTarget.attackedPitches }] }] }] }, 3);
    act(() => submit([69]));
    expect(screen.getByLabelText("Accepted pitch/attack").textContent).toBe("✓ A4 accepted · pitch/attack");
    expect(screen.queryByText(/duration success|held for four beats/i)).toBeNull();
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(screen.getByLabelText("Accepted pitch/attack").textContent).toBe("");
  });

  it("collects and exports while analysis is collapsed and clears microphone acknowledgment on Stop", async () => {
    vi.useFakeTimers();
    const download = vi.spyOn(analysisBrowser, "downloadAcousticAnalysis").mockImplementation(() => {});
    localStorage.clear();
    try {
      let now = 0;
      render(<PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} now={() => now} />);
      fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
      fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: "ocarina" } });
      fireEvent.click(screen.getByLabelText("Upper Staff"));
      fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
      const analysis = screen.getByText(/Acoustic Analysis \/ Export/).closest("details")!;
      expect(analysis.open).toBe(false);
      const progress = screen.getByLabelText("Measure progress");
      expect(progress.nextElementSibling?.getAttribute("aria-label")).toBe("Live microphone pitch");
      fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
      const capture = microphone.sessions.at(-1)!; const tracker = createPitchStabilizer();
      const frames = (hz: number | null, count: number) => {
        for (let i = 0; i < count; i++) {
          now += 40;
          const observation = { frequencyHz: hz, quality: hz ? 0.99 : 0, levelDbfs: hz ? -20 : -80, reason: hz ? "usable" as const : "quiet" as const };
          act(() => capture.options.onObservation?.({ observation, snapshot: tracker.update(observation, now, now / 1000), observedAtMs: now, audioSeconds: now / 1000, captureGeneration: capture.epoch }));
        }
      };
      frames(null, 3); frames(261.625565, 8);
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("✓ C4 accepted");
      expect(screen.getByLabelText("Live microphone pitch").textContent).toContain("G4");
      expect(analysis.open).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Stop Listening" }));
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toBe("");
      fireEvent.click(analysis.querySelector("summary")!);
      fireEvent.click(screen.getByRole("button", { name: "Export Acoustic Analysis" })); fireEvent.click(screen.getByRole("button", { name: "Download" }));
      const bundle = JSON.parse(await (download.mock.calls[0][0] as Blob).text());
      expect(bundle.trace.length).toBeGreaterThan(0);
      expect(bundle.attempts).toHaveLength(1);
      expect(bundle.attempts[0].evidence.accepted).toBe(true);
      expect(bundle.policies.calibration.version).toBe(3);
      expect(bundle.schemaVersion).toBe(1);
      act(() => vi.advanceTimersByTime(1200));
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toBe("");
    } finally { download.mockRestore(); vi.useRealTimers(); }
  });

  it.each(["violin", "ocarina"])("shows the live target display for %s microphone practice", (instrument) => {
    render(<PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} />);
    fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
    fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: instrument } });
    fireEvent.click(screen.getByLabelText("Upper Staff"));
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    if (instrument === "violin") {
      for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Skip String" }));
      fireEvent.click(screen.getByRole("button", { name: "Enter Piece Practice" }));
    }
    const display = screen.getByLabelText("Live microphone pitch");
    expect(display.textContent).toContain("EXPECTED");
    expect(display.textContent).toContain("ACTUAL / HEARD");
    expect(display.textContent).toContain("No current pitch");
    expect(display.querySelector('.text-\\[64px\\]')).toBeTruthy();
  });

  it("refuses acoustic chords before capture and mounts only the acoustic owner after Staff Focus", () => {
    render(<PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} />);
    fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
    expect(screen.getByRole("button", { name: "Start Practice" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("assessed chord");
    expect(microphone.sessions).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("Upper Staff"));
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(microphone.sessions).toHaveLength(1); expect(microphone.sessions[0].start).not.toHaveBeenCalled();
    expect(mocks.inputMounts).toBe(0); expect(screen.queryByTestId("piano-keyboard")).toBeNull();
    expect(screen.getByRole("button", { name: "Start Listening" })).toBeTruthy();
  });
  it("keeps an active recording and run untouched when Restart Piece discards are canceled", async () => {
    class NativeRecorder {
      static isTypeSupported = () => true;
      state: RecordingState = "inactive";
      mimeType = "audio/webm;codecs=opus";
      onstart: (() => void) | null = null;
      onstop: (() => void) | null = null;
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(readonly stream: MediaStream) {}
      start() { this.state = "recording"; this.onstart?.(); }
      stop() { this.state = "inactive"; }
    }
    vi.stubGlobal("MediaRecorder", NativeRecorder);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      render(<PiecePracticeSession piece={piece()} onExit={vi.fn()} runStore={runStore()} />);
      fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
      fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: "ocarina" } });
      fireEvent.click(screen.getByLabelText("Upper Staff"));
      fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
      fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
      const capture = microphone.sessions.at(-1)!;
      const stream = { getTracks: () => [] } as unknown as MediaStream;
      await act(async () => { capture.options.onStreamReady?.({ stream, generation: capture.epoch, atMs: 0 }); });
      expect(screen.getByText("● Recording performance audio")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Discard this audio"));
      expect(microphone.sessions).toHaveLength(1);
      expect(screen.getByText("● Recording performance audio")).toBeTruthy();
      expect((screen.getByRole("checkbox", { name: "Record performance audio" }) as HTMLInputElement).checked).toBe(true);
      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
      expect(microphone.sessions).toHaveLength(2);
      expect((screen.getByRole("checkbox", { name: "Record performance audio" }) as HTMLInputElement).checked).toBe(false);
    } finally { confirm.mockRestore(); }
  });
  it("guards active focused recording before resetting input or restoring the original run", async () => {
    const { NativeRecorder } = installRecordingHarness();
    const { capture, store } = await startFocusedAcousticRun();
    fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
    const { stream, stopTrack } = deliverMockStream(capture);
    const recorder = NativeRecorder.instances.at(-1)!;
    expect(recorder.stream).toBe(stream);
    expect(screen.getByText("● Recording performance audio")).toBeTruthy();
    const focusedRunId = store.records.at(-1)!.runId;
    capture.stop.mockClear();
    const confirm = vi.spyOn(window, "confirm").mockImplementation((message) => !message?.includes("Discard this audio"));
    try {
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Discard this audio"));
      expect(store.records.at(-1)!.runId).toBe(focusedRunId);
      expect(capture.stop).not.toHaveBeenCalled();
      expect(stopTrack).not.toHaveBeenCalled();
      expect(recorder.state).toBe("recording");
      expect(screen.getByText("● Recording performance audio")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Return to Targeted Practice" })).toBeTruthy();

      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      await waitFor(() => expect(capture.stop).toHaveBeenCalled());
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(recorder.state).toBe("inactive");
      expect(screen.getByText(/Original results restored/)).toBeTruthy();
      expect(screen.getByRole("region", { name: "Targeted Practice" })).toBeTruthy();
    } finally { confirm.mockRestore(); }
  });

  it("keeps a focused microphone recording through a conflicting return and a canceled discard", async () => {
    const { NativeRecorder, revoke } = installRecordingHarness();
    const { capture, store } = await startFocusedAcousticRun();
    const focusedRun = store.records.at(-1)!;
    fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
    const { stopTrack } = deliverMockStream(capture);
    const recorder = NativeRecorder.instances.at(-1)!;
    const save = vi.spyOn(store, "save").mockRejectedValueOnce(new PiecePracticeRunConflict());
    const confirm = vi.fn<typeof window.confirm>().mockReturnValue(true);
    vi.stubGlobal("confirm", confirm);
    const returnButton = screen.getByRole("button", { name: "Return to Targeted Practice" });
    await act(async () => { fireEvent.click(returnButton); });
    expect(screen.getByRole("alert").textContent).toMatch(/changed elsewhere.*download your temporary audio/i);
    expect(store.records.at(-1)).toBe(focusedRun);
    expect(stopTrack).not.toHaveBeenCalled();
    expect(recorder.state).toBe("recording");
    fireEvent.click(screen.getByRole("button", { name: "Stop Listening" }));
    act(() => recorder.finish());
    fireEvent.click(screen.getByText("Performance Recordings (1)"));
    expect(screen.getByLabelText("Play recording segment 1").getAttribute("src")).toBe("blob:focused-1");
    expect(screen.getByRole("button", { name: "Download segment 1" })).toBeTruthy();
    confirm.mockImplementation(message => !String(message).includes("Discard this audio"));
    fireEvent.click(returnButton);
    expect(revoke).not.toHaveBeenCalled();
    expect(screen.queryByText(/Original results restored/)).toBeNull();
    confirm.mockReturnValue(true);
    fireEvent.click(returnButton);
    expect(screen.getByRole("region", { name: "Targeted Practice" })).toBeTruthy();
    expect(revoke).toHaveBeenCalledWith("blob:focused-1");
    expect(save).toHaveBeenCalledOnce();
  });

  it("keeps a completed focused run intact when finalizing audio discard is canceled", async () => {
    const { NativeRecorder } = installRecordingHarness();
    const { capture, store } = await startFocusedAcousticRun();
    fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
    deliverMockStream(capture);
    const recorder = NativeRecorder.instances.at(-1)!;
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    await screen.findByText("Completed practice saved.");
    expect(screen.getByText("Finalizing recording")).toBeTruthy();
    const focusedRunId = store.records.at(-1)!.runId;
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Discard this audio"));
      expect(store.records.at(-1)!.runId).toBe(focusedRunId);
      expect(screen.getByText("Finalizing recording")).toBeTruthy();
      expect(recorder.onstop).not.toBeNull();
      expect(microphone.sessions).toHaveLength(2);
      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(recorder.onstop).toBeNull();
      expect(screen.getByText(/Original results restored/)).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Practice measure 3" }));
    } finally { confirm.mockRestore(); }
  });

  it("preserves a focused acceptance acknowledgment when audio departure is canceled after its save settles", async () => {
    const { NativeRecorder } = installRecordingHarness();
    const { store, release } = heldFocusedCompletionStore();
    const { capture } = await startFocusedAcousticRun(store);
    fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
    deliverMockStream(capture);
    const tracker = createPitchStabilizer();
    let observedAtMs = 65_000;
    const frames = (hz: number | null, count: number) => {
      for (let i = 0; i < count; i += 1) {
        observedAtMs += 40;
        const observation = { frequencyHz: hz, quality: hz ? 0.99 : 0, levelDbfs: hz ? -20 : -80,
          reason: hz ? "usable" as const : "quiet" as const };
        act(() => capture.options.onObservation?.({ observation, snapshot: tracker.update(observation, observedAtMs, observedAtMs / 1000),
          observedAtMs, audioSeconds: observedAtMs / 1000, captureGeneration: capture.epoch }));
      }
    };
    frames(null, 3); frames(440, 8);
    expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("A4 accepted");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      await act(async () => { release(); });
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Discard this audio"));
      expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("A4 accepted");
      expect(screen.getByText("Finalizing recording")).toBeTruthy();
      expect(NativeRecorder.instances.at(-1)?.onstop).not.toBeNull();
      expect(microphone.sessions).toHaveLength(2);
    } finally { confirm.mockRestore(); }
  });

  it("retains a finalized focused segment on cancel and revokes its URL on accepted return", async () => {
    const { NativeRecorder, revoke } = installRecordingHarness();
    const { capture } = await startFocusedAcousticRun();
    fireEvent.click(screen.getByRole("checkbox", { name: "Record performance audio" }));
    const { stopTrack } = deliverMockStream(capture);
    const recorder = NativeRecorder.instances.at(-1)!;
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    await screen.findByText("Completed practice saved.");
    act(() => recorder.finish());
    expect(screen.getByText("Performance Recordings (1)")).toBeTruthy();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(screen.getByText("Performance Recordings (1)")).toBeTruthy();
      expect(revoke).not.toHaveBeenCalled();
      expect(microphone.sessions).toHaveLength(2);
      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(revoke).toHaveBeenCalledWith("blob:focused-1");
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("region", { name: "Measure 3 practice comparison" })).toBeTruthy();
    } finally { confirm.mockRestore(); }
  });

  it("returns from focused acoustic practice without an audio prompt when recording stayed Off", async () => {
    const { NativeRecorder } = installRecordingHarness();
    const { capture } = await startFocusedAcousticRun();
    const { stopTrack } = deliverMockStream(capture);
    expect(NativeRecorder.instances).toHaveLength(0);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0]?.[0]).not.toContain("Discard this audio");
      await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(1));
      expect(screen.getByRole("region", { name: "Targeted Practice" })).toBeTruthy();
    } finally { confirm.mockRestore(); }
  });
  it("recovers microphone settings paused and off, preserving them on Restart Piece", () => {
    const score = realisticPolyphonicScore(); const projected = projectStaffBuilderPieceForPractice(score); if (!projected.ok) throw Error();
    const focused = focusPiecePracticeProjection(projected.piece, "lower");
    const created = createPiecePracticeSession(focused, { startMeasureIndex: 1, endMeasureIndex: 1, startedAtMs: 0,
      inputConfiguration: { mode: "microphone", instrument: "ocarina", pitchToleranceCents: 40 } });
    if (!created.ok) throw Error();
    const recoveredRun = createPiecePracticeRun(score, created.state, 0); const store = runStore();
    render(<PiecePracticeSession piece={projected.piece} recoveredRun={recoveredRun} sourceScore={score} onExit={vi.fn()} runStore={store} now={() => 1000} />);
    expect(screen.getByText(/paused with microphone off/)).toBeTruthy(); expect(microphone.sessions[0].start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    expect(store.records.at(-1)!.configuration.inputConfiguration).toEqual({ mode: "microphone", instrument: "ocarina", pitchToleranceCents: 40 });
    expect(microphone.sessions.at(-1)!.start).not.toHaveBeenCalled(); expect(store.records.at(-1)!.checkpoint.clockPaused).toBe(true);
  });
  it("accepts scalar microphone evidence, suppresses chirps, and requires a new Start after Practice Again", async () => {
    const source = piece(); const store = runStore(); let now = 0;
    render(<PiecePracticeSession piece={source} onExit={vi.fn()} runStore={store} now={() => now} />);
    fireEvent.change(screen.getByLabelText("Input"), { target: { value: "microphone" } });
    fireEvent.click(screen.getByLabelText("Upper Staff"));
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" })); fireEvent.click(screen.getByRole("button", { name: "Start Listening" }));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Skip String" }));
    fireEvent.click(screen.getByRole("button", { name: "Enter Piece Practice" }));
    const capture = microphone.sessions.at(-1)!; const tracker = createPitchStabilizer();
    const frames = (hz: number | null, count: number) => {
      for (let i = 0; i < count; i++) {
        now += 40; const observation = { frequencyHz: hz, quality: hz ? 0.99 : 0, levelDbfs: hz ? -20 : -80, reason: hz ? "usable" as const : "quiet" as const };
        act(() => capture.options.onObservation?.({ observation, snapshot: tracker.update(observation, now, now / 1000), observedAtMs: now, audioSeconds: now / 1000, captureGeneration: capture.epoch }));
      }
    };
    frames(null, 3); frames(466.164, 8);
    expect(screen.getByText("Re-articulate to try this target again.")).toBeTruthy();
    frames(null, 3); frames(440, 8);
    await screen.findByText("Completed practice saved.");
    expect(screen.getByRole("heading", { name: "Microphone pitch attacks" })).toBeTruthy();
    expect(mocks.success).not.toHaveBeenCalled(); expect(mocks.incorrect).not.toHaveBeenCalled(); expect(mocks.inputMounts).toBe(0);
    expect(store.records.at(-1)!.checkpoint.acousticEvidence).toHaveLength(2);
    expect(screen.getByLabelText("Accepted pitch/attack").textContent).toContain("✓ A4 accepted");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(microphone.sessions.at(-1)!.start).not.toHaveBeenCalled();
    expect(store.records.at(-1)!.configuration.inputConfiguration).toMatchObject({ mode: "microphone", pitchToleranceCents: 25 });
  });
  it.each(["resolve", "reject"] as const)("ignores a late original checkpoint %s while focused completion is pending and restores original durability", async (settle) => {
    const { store, writes } = controlledRunStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    const earlierOriginal = writes[0];
    completeBySkipping();
    const originalState = mocks.inputOptions!.sessionState;
    const original = writes.at(-1)!;
    await act(async () => { original.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
    act(() => submit([69]));
    const focusedState = mocks.inputOptions!.sessionState;
    const focused = writes.at(-1)!;
    expect(focused.record.runId).not.toBe(original.record.runId);
    await act(async () => { earlierOriginal[settle](new Error("Late checkpoint failure")); });
    expect(mocks.inputOptions!.sessionState).toBe(focusedState);
    expect(screen.queryByText("Completed practice saved.")).toBeNull();
    expect(screen.getByText(/Saving the completed practice result/)).toBeTruthy();
    expect(screen.getByText(/Focused result is not safely stored/)).toBeTruthy();
    expect(unloadIsProtected()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    await act(async () => { focused.resolve(); });
    expect(mocks.inputOptions!.sessionState).toBe(originalState);
    expect(screen.getByText("Completed practice saved.")).toBeTruthy();
    expect(screen.queryByText(/Focused result is not safely stored/)).toBeNull();
    expect(unloadIsProtected()).toBe(false);
  });

  it.each(["resolve", "reject"] as const)("isolates a late abandoned focused checkpoint %s from another passage's pending result", async (settle) => {
    const original = completedSavedRun();
    const { store, writes } = controlledRunStore();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store} />);
      fireEvent.click(screen.getByRole("button", { name: "Practice measure 1" }));
      const abandoned = writes.at(-1)!;
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      await act(async () => { writes.at(-1)!.resolve(); });
      const restored = mocks.inputOptions!.sessionState;
      expect(restored.skipEvidence).toEqual(original.record.checkpoint.skipEvidence);
      expect(unloadIsProtected()).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
      completeBySkipping();
      const pending = writes.at(-1)!;
      const pendingState = mocks.inputOptions!.sessionState;
      await act(async () => { abandoned[settle](new Error("Late abandoned failure")); });
      expect(mocks.inputOptions!.sessionState).toBe(pendingState);
      expect(screen.queryByText("Completed practice saved.")).toBeNull();
      expect(screen.getByText(/Saving the completed practice result/)).toBeTruthy();
      expect(unloadIsProtected()).toBe(true);
      expect(screen.queryByRole("region", { name: "Measure 1 practice comparison" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      await act(async () => { pending.resolve(); });
      expect(mocks.inputOptions!.sessionState).toBe(restored);
      expect(screen.getByRole("region", { name: "Measure 2 practice comparison" })).toBeTruthy();
      expect(unloadIsProtected()).toBe(false);
    } finally { confirm.mockRestore(); }
  });

  it.each(["resolve", "reject"] as const)("ignores a late pre-restart checkpoint %s during the replacement focused completion", async (settle) => {
    const original = completedSavedRun();
    const { store, writes } = controlledRunStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    const old = writes.at(-1)!;
    vi.stubGlobal("confirm", vi.fn(() => true));
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    const restarted = writes.at(-1)!;
    expect(restarted.record.runId).not.toBe(old.record.runId);
    expect(restarted.record.configuration).toEqual(old.record.configuration);
    expect(restarted.record.sourceScore).toEqual(original.record.sourceScore);
    expect(restarted.record.checkpoint.mistakeEvidence).toEqual([]);
    completeBySkipping();
    const completed = writes.at(-1)!;
    await act(async () => { old[settle](new Error("Late restart failure")); });
    expect(screen.queryByText("Completed practice saved.")).toBeNull();
    expect(unloadIsProtected()).toBe(true);
    await act(async () => { completed.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(mocks.inputOptions!.sessionState.skipEvidence).toEqual(original.record.checkpoint.skipEvidence);
    expect(screen.queryByText(/Focused result is not safely stored/)).toBeNull();
    expect(unloadIsProtected()).toBe(false);
  });

  it("keeps a failed completed comparison explicitly unsaved across an unfinished repetition", async () => {
    const original = completedSavedRun();
    const { store, writes } = controlledRunStore();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store} />);
      fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
      completeBySkipping();
      const failed = writes.at(-1)!;
      await act(async () => { failed.reject(new Error("Storage full")); });
      fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
      await screen.findByRole("button", { name: "Restart Piece" });
      expect(confirm).toHaveBeenCalledWith("The completed practice result is not safely stored. Start a new run anyway?");
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      await act(async () => { writes.at(-1)!.resolve(); });
      const comparison = screen.getByRole("region", { name: "Measure 2 practice comparison" });
      expect(within(comparison).getByText(/Focused result is not safely stored/)).toBeTruthy();
      expect(screen.getByText("Completed practice saved.")).toBeTruthy();
      expect(unloadIsProtected()).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
      completeBySkipping();
      await act(async () => { writes.at(-1)!.resolve(); });
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(screen.queryByText(/Focused result is not safely stored/)).toBeNull();
    } finally { confirm.mockRestore(); }
  });

  it("restores an acknowledged unsaved original run's failed status and unload protection", async () => {
    const { store, writes } = controlledRunStore();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
      fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
      completeBySkipping();
      const originalState = mocks.inputOptions!.sessionState;
      const original = writes.at(-1)!;
      await act(async () => { original.reject(new Error("Original failed")); });
      fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
      await screen.findByRole("button", { name: "Return to Targeted Practice" });
      act(() => submit([69]));
      await act(async () => { writes.at(-1)!.resolve(); });
      expect(screen.getByText("Completed practice saved.")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
      expect(mocks.inputOptions!.sessionState).toBe(originalState);
      expect(screen.queryByText("Completed practice saved.")).toBeNull();
      expect(screen.getByText(/not safely stored for crash or reload recovery/)).toBeTruthy();
      expect(screen.queryByText(/Focused result is not safely stored/)).toBeNull();
      expect(unloadIsProtected()).toBe(true);
    } finally { confirm.mockRestore(); }
  });

  it("recovers a focused attempt through the existing V1 parser paused, without inventing a persisted Targeted Practice relationship", () => {
    const original = completedSavedRun(); const store = runStore();
    const rendered = render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    const focused = store.records.at(-1)!;
    const parsed = parsePiecePracticeRun(focused);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("Focused record did not parse");
    rendered.unmount();
    render(<PiecePracticeSession now={() => 100_000} onExit={vi.fn()} piece={parsed.piece} recoveredRun={parsed.record} runStore={store} />);
    expect(screen.getByText("Recovered practice session")).toBeTruthy();
    expect(mocks.inputOptions?.sessionState).toMatchObject({ startMeasureIndex: 1, endMeasureIndex: 1, assessmentFocus: "both", clockPaused: true });
    expect(screen.queryByRole("button", { name: "Return to Targeted Practice" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resume Practice" }));
    expect(mocks.inputOptions?.sessionState.clockPaused).toBe(false);
  });

  it("keeps Mobile Play and one input tree across launch, completion and return", async () => {
    const { container } = start(piece()); completeBySkipping(); await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
    expect(container.querySelectorAll(".mobile-play-mode")).toHaveLength(1);
    expect(screen.getAllByTestId("piano-keyboard")).toHaveLength(1);
    act(() => submit([69])); await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(container.querySelectorAll(".mobile-play-mode")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Practice measure 3" }));
    expect(mocks.inputMounts).toBe(1); expect(mocks.inputUnmounts).toBe(0);
  });

  it("allows a restart-only targetless measure to be revisited with existing explicit Next Measure progression", async () => {
    start(piece());
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    fireEvent.click(screen.getByRole("button", { name: "Restart Measure" }));
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    await screen.findByText("Completed practice saved.");
    expect(screen.getByText("Recorded in the original run: 1 measure restart.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    expect(screen.getByRole("button", { name: "Next Measure" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Skip Target" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    expect(mocks.inputOptions?.sessionState.status).toBe("piece-complete");
    expect(mocks.inputOptions?.sessionState.currentMeasureIndex).toBe(1);
    expect(screen.getByRole("region", { name: "Measure 2 practice comparison" })).toBeTruthy();
  });

  it("returns to original evidence and replaces only the latest completed comparison for a repeated passage", async () => {
    const store = runStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    completeBySkipping();
    await screen.findByText("Completed practice saved.");
    const originalState = mocks.inputOptions!.sessionState;
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Hallelujah" }));
    act(() => submit([69]));
    await screen.findByText("Completed practice saved.");
    let comparison = screen.getByRole("region", { name: "Measure 3 practice comparison" });
    expect(within(comparison).getAllByText("Skipped targets").map((dt) => dt.nextElementSibling?.textContent)).toEqual(["1", "0"]);
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(mocks.inputOptions?.sessionState).toBe(originalState);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Practice measure 3" }));
    expect(screen.getByText(/Original results restored/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
    act(() => submit([60])); act(() => submit([69]));
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    comparison = screen.getByRole("region", { name: "Measure 3 practice comparison" });
    expect(within(comparison).getAllByText("Mistakes").map((dt) => dt.nextElementSibling?.textContent)).toEqual(["0", "1"]);
    expect(screen.getAllByRole("region", { name: /practice comparison/ })).toHaveLength(1);
    expect(mocks.inputOptions?.sessionState).toBe(originalState);
    expect(new Set(store.records.map(({ runId }) => runId)).size).toBe(3);
    expect(mocks.inputMounts).toBe(1);
  });

  it("waits for the focused completed save before return and restores recommendation focus afterward", async () => {
    const original = completedSavedRun();
    const { store, resolveCompletion } = heldCompletionStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store} sourceScore={original.score} />);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    completeBySkipping();
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(screen.getByText("Waiting for the completed result to finish saving.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Targeted Practice" })).toBeNull();
    expect(unloadIsProtected()).toBe(true);
    await act(async () => { resolveCompletion(); });
    await screen.findByRole("region", { name: "Targeted Practice" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Practice measure 2" }));
    expect(unloadIsProtected()).toBe(false);
    expect(screen.getByRole("region", { name: "Measure 2 practice comparison" })).toBeTruthy();
  });

  it("keeps failed focused results available until return is acknowledged without transferring failure to the original", async () => {
    const original = completedSavedRun();
    const { store, rejectCompletion } = heldCompletionStore();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    let returning = false;
    const guardAtReturn: boolean[] = [];
    render(<Profiler id="focused-return" onRender={() => {
      // Observe the first committed original report before passive effects are flushed.
      if (returning && !guardAtReturn.length && screen.queryByRole("region", { name: "Targeted Practice" })) {
        guardAtReturn.push(unloadIsProtected());
      }
    }}><PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store} /></Profiler>);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    completeBySkipping();
    await act(async () => { rejectCompletion(new Error("Storage unavailable")); });
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith("The completed practice result is not safely stored. Return to Targeted Practice anyway?"));
    expect(screen.getByRole("region", { name: "Measure 2 practice comparison" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Targeted Practice" })).toBeNull();
    expect(unloadIsProtected()).toBe(true);
    returning = true;
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    await screen.findByRole("region", { name: "Targeted Practice" });
    expect(screen.getByText("Completed practice saved.")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Measure 2 practice comparison" })).getByText(/Focused result is not safely stored/)).toBeTruthy();
    expect(unloadIsProtected()).toBe(false);
    expect(guardAtReturn).toEqual([false]);
    expect(mocks.inputOptions?.sessionState.skipEvidence).toEqual(original.record.checkpoint.skipEvidence);
    confirm.mockRestore();
  });

  it("uses the reopened run snapshot and preserves incoming ties at the focused boundary", () => {
    const original = completedSavedRun(); const store = runStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={original.piece} recoveredRun={original.record} runStore={store}
      sourceScore={{ ...original.score, title: "Later library revision", ties: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    expect(store.records.at(-1)?.sourceScore).toEqual(original.record.sourceScore);
    const options = mocks.inputOptions!;
    expect(getCurrentPiecePracticeTarget(options.piece, options.sessionState)?.expectedMidiNumbers).toEqual([52, 65, 69]);
    expect((mocks.scoreProps?.score as StaffBuilderScore).ties).toEqual(original.score.ties);
  });

  it("retains the latest completed comparison when a subsequent focused repetition ends unfinished", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    start(piece()); completeBySkipping(); await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
    act(() => submit([69])); await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(mocks.inputOptions?.sessionState.startMeasureIndex).toBe(2);
    expect(mocks.inputOptions?.sessionState.endMeasureIndex).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(await screen.findByText(/ended before completion; no completed comparison was added/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Measure 3 practice comparison" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(mocks.inputOptions?.sessionState.startMeasureIndex).toBe(0);
    expect(screen.queryByRole("button", { name: "Return to Targeted Practice" })).toBeNull();
    completeBySkipping();
    expect(screen.queryByRole("region", { name: /practice comparison/ })).toBeNull();
    confirm.mockRestore();
  });

  it("launches a recommended original measure as a fresh run with the same snapshot and one input owner", async () => {
    const score = realisticPolyphonicScore();
    const projected = projectStaffBuilderPieceForPractice(score);
    if (!projected.ok) throw new Error("Invalid fixture");
    const store = runStore();
    render(<StandalonePreferences.Provider value={true}><PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={projected.piece} runStore={store} sourceScore={score} /></StandalonePreferences.Provider>);
    fireEvent.click(screen.getByLabelText("Lower Staff"));
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(localStorage.getItem("prelude-practice-setup-piece")).toContain('"lower"');
    act(() => { resetPracticePreferences(); });
    expect(mocks.inputOptions!.sessionState.assessmentFocus).toBe("lower");
    completeBySkipping();
    await screen.findByText("Completed practice saved.");
    const original = store.records.at(-1)!;
    const originalCopy = structuredClone(original);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 2" }));
    const focused = store.records.at(-1)!;
    expect(focused.runId).not.toBe(original.runId);
    expect(focused.configuration).toEqual({ startMeasureIndex: 1, endMeasureIndex: 1, assessmentFocus: "lower", inputConfiguration: { mode: "keyboard" } });
    expect(localStorage.getItem("prelude-practice-setup-pitch-passages")).toBeNull();
    expect(localStorage.getItem("prelude-practice-setup-piece")).toBeNull();
    expect(focused.sourceScore).toEqual(original.sourceScore);
    expect(focused.checkpoint.skipEvidence).toEqual([]);
    expect(focused.checkpoint.mistakeEvidence).toEqual([]);
    expect(focused.checkpoint.restartEvidence).toEqual([]);
    expect(mocks.inputOptions?.sessionState.firstTargetTimingPending).toBe(true);
    expect(mocks.inputOptions?.piece.measures).toHaveLength(2);
    expect(mocks.inputMounts).toBe(1);
    expect(mocks.inputUnmounts).toBe(0);
    expect(screen.getAllByTestId("piano-keyboard")).toHaveLength(1);
    expect(original).toEqual(originalCopy);
    expect(unloadIsProtected()).toBe(true);
    expect(screen.getByRole("button", { name: "Return to Targeted Practice" })).toBeTruthy();
  });

  it("waits for the original completed revision before launching Targeted Practice and rejects duplicate launch clicks", async () => {
    const { store, resolveCompletion } = heldCompletionStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    completeBySkipping();
    const originalId = store.records[0].runId;
    const launch = screen.getByRole("button", { name: "Practice measure 1" });
    fireEvent.click(launch); fireEvent.click(launch);
    expect(screen.getByText("Waiting for the completed result to finish saving.")).toBeTruthy();
    expect(store.records.every(({ runId }) => runId === originalId)).toBe(true);
    await act(async () => { resolveCompletion(); });
    await screen.findByRole("button", { name: "Return to Targeted Practice" });
    expect(new Set(store.records.map(({ runId }) => runId)).size).toBe(2);
  });

  it("requires explicit acknowledgement after a failed original save before starting Targeted Practice", async () => {
    const { store, rejectCompletion } = heldCompletionStore();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    completeBySkipping();
    await act(async () => { rejectCompletion(new Error("Full")); });
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 1" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith("The completed practice result is not safely stored. Start focused practice anyway?"));
    expect(screen.queryByRole("button", { name: "Return to Targeted Practice" })).toBeNull();
    expect(unloadIsProtected()).toBe(true);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 1" }));
    await screen.findByRole("button", { name: "Return to Targeted Practice" });
    confirm.mockRestore();
  });

  it("cancels unfinished return without resetting input, then restores the original completed evidence when confirmed", async () => {
    const store = runStore(); const onExit = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<PiecePracticeSession now={() => 65_000} onExit={onExit} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    completeBySkipping();
    await screen.findByText("Completed practice saved.");
    const originalState = mocks.inputOptions!.sessionState;
    fireEvent.click(screen.getByRole("button", { name: "Practice measure 3" }));
    mocks.resetInput.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(mocks.resetInput).not.toHaveBeenCalled();
    expect(mocks.inputOptions?.sessionState.status).toBe("practicing");
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    await waitFor(() => expect(mocks.inputOptions?.sessionState).toBe(originalState));
    expect(store.records.at(-1)?.status).toBe("ended-incomplete");
    expect(onExit).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Targeted Practice" })).toBeTruthy();
    expect(mocks.inputMounts).toBe(1);
    confirm.mockRestore();
  });

  it("writes an initial active record and checkpoints wrong input and restart within the run", async () => {
    const store = runStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    await waitFor(() => expect(store.records).toHaveLength(1));
    expect(store.records[0].checkpoint.firstTargetTimingPending).toBe(true);
    act(() => submit([61]));
    await waitFor(() => expect(store.records.length).toBeGreaterThan(1));
    expect(store.records.at(-1)?.checkpoint.mistakeEvidence).toHaveLength(1);
    const runId = store.records[0].runId;
    fireEvent.click(screen.getByRole("button", { name: "Restart Measure" }));
    expect(store.records.at(-1)?.runId).toBe(runId);
    expect(store.records.at(-1)?.revision).toBeGreaterThan(2);
  });

  it("keeps a run active on cancelled Exit and terminalizes it on accepted Exit", async () => {
    const store = runStore();
    const onExit = vi.fn();
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    render(<PiecePracticeSession now={() => 65_000} onExit={onExit} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    expect(onExit).not.toHaveBeenCalled();
    expect(store.records.at(-1)?.status).toBe("active");
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    await waitFor(() => expect(onExit).toHaveBeenCalledOnce());
    expect(store.records.at(-1)?.status).toBe("ended-incomplete");
  });

  async function restartFromSavedCheckpoint() {
    const fake = new FakeImprovIndexedDb();
    vi.stubGlobal("indexedDB", fake.factory);
    const store = new IndexedDbPiecePracticeRunStore();
    const score = realisticPolyphonicScore();
    const projected = projectStaffBuilderPieceForPractice(score);
    if (!projected.ok) throw new Error("Invalid fixture score.");
    const created = createPiecePracticeSession(projected.piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!created.ok) throw new Error("Invalid fixture range.");
    const state = restartCurrentPiecePracticeMeasure(projected.piece, created.state, 20);
    const original = createPiecePracticeRun(score, state, 30);
    await store.save(original);
    const { unmount } = render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()}
      piece={projected.piece} recoveredRun={original} runStore={store} sourceScore={score} />);
    const save = vi.spyOn(store, "save");
    const hold = fake.holdNextCommit();
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    await waitFor(() => expect(hold.ready()).toBe(true));
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: "active", revision: 1 }), null);
    return { fake, original, hold, store, unmount };
  }

  it("ends the previous run only after Restart Piece commits a new resumable checkpoint", async () => {
    const { fake, original, hold, store } = await restartFromSavedCheckpoint();
    expect(fake.get(PIECE_PRACTICE_STORE_NAME, original.runId, PIECE_PRACTICE_DB_NAME)).toEqual(original);
    await act(async () => hold.release());
    await waitFor(async () => {
      const records = await store.list();
      expect(records).toHaveLength(2);
      const [replacement] = selectPiecePracticeRecovery(records).active;
      expect(replacement?.record.runId).not.toBe(original.runId);
      expect(replacement?.record.checkpoint.restartEvidence).toEqual([]);
      expect(records).toContainEqual(expect.objectContaining({
        runId: original.runId, status: "ended-incomplete",
        checkpoint: expect.objectContaining({ restartEvidence: original.checkpoint.restartEvidence }),
      }));
    });
  });

  it.each([
    { scenario: "fails", error: "QuotaExceededError", interrupted: false },
    { scenario: "is interrupted before commit", error: "AbortError", interrupted: true },
  ])("recovers the previous checkpoint when Restart Piece $scenario", async ({ error, interrupted }) => {
    const { fake, original, hold, unmount } = await restartFromSavedCheckpoint();
    if (interrupted) unmount();
    fake.commitError = error;
    await act(async () => hold.release());
    if (!interrupted) {
      expect(screen.getByRole("alert").textContent).toMatch(/recovery is currently unavailable/);
      unmount();
    }
    const freshStore = new IndexedDbPiecePracticeRunStore();
    const records = await freshStore.list();
    expect(records).toEqual([original]);
    const [recovered] = selectPiecePracticeRecovery(records).active;
    expect(recovered.record).toEqual(original);
    render(<PiecePracticeSession onExit={vi.fn()} piece={recovered.piece} recoveredRun={recovered.record} runStore={freshStore} />);
    expect(screen.getByRole("button", { name: "Resume Practice" })).toBeTruthy();
    expect(mocks.inputOptions?.sessionState.restartEvidence).toEqual(original.checkpoint.restartEvidence);
  });

  it("leaves an unfinished run recoverable on unmount and warns on browser unload", () => {
    const store = runStore();
    const discard = vi.spyOn(store, "discard");
    const rendered = render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    const unloading = new Event("beforeunload", { cancelable: true });
    act(() => { window.dispatchEvent(unloading); });
    expect(unloading.defaultPrevented).toBe(true);
    rendered.unmount();
    expect(store.records.at(-1)?.status).toBe("active");
    expect(discard).not.toHaveBeenCalled();
    const afterUnmount = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(afterUnmount);
    expect(afterUnmount.defaultPrevented).toBe(false);
  });

  it("persists completion, skips the unload warning, and gives Practice Again a new run ID", async () => {
    const store = runStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    const firstRunId = store.records[0].runId;
    // Flush the save promise's React update and unload-effect cleanup, not just the saved label.
    await act(async () => { submit([69]); });
    expect(store.records.at(-1)?.status).toBe("completed");
    expect(store.records.at(-1)?.completedAt).toBeTruthy();
    await screen.findByText("Completed practice saved.");
    const unloading = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unloading);
    expect(unloading.defaultPrevented).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(store.records.at(-1)?.runId).not.toBe(firstRunId);
    expect(store.records.at(-1)?.status).toBe("active");
  });

  it.each(["Exit Piece Practice", "main navigation"])("protects a newly completed report until its final revision commits on %s", async exit => {
    const { store, resolveCompletion } = heldCompletionStore();
    const onExit = vi.fn();
    const register = vi.fn();
    render(<PiecePracticeSession now={() => 65_000} onExit={onExit} onAudioGuardChange={register} piece={piece()} runStore={store} />);
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    act(() => submit([69]));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText(/Saving the completed practice result/)).toBeTruthy();
    expect(unloadIsProtected()).toBe(true);
    if (exit === "main navigation") act(() => { expect(register.mock.lastCall?.[0](onExit)).toBe(false); });
    else fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    expect(onExit).not.toHaveBeenCalled();
    expect(screen.getByText("Waiting for the completed result to finish saving.")).toBeTruthy();
    await act(async () => { resolveCompletion(); });
    expect(store.records.at(-1)?.status).toBe("completed");
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("acknowledges the exact completed revision before removing unload protection", async () => {
    const { store, resolveCompletion } = heldCompletionStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    act(() => submit([69]));
    expect(unloadIsProtected()).toBe(true);
    await act(async () => { resolveCompletion(); });
    expect(screen.getByText("Completed practice saved.")).toBeTruthy();
    expect(store.records.at(-1)?.revision).toBe(2);
    expect(unloadIsProtected()).toBe(false);
  });

  it("keeps a failed completed report visible and protected until Exit is explicitly accepted", async () => {
    const { store, rejectCompletion } = heldCompletionStore();
    const onExit = vi.fn();
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    render(<PiecePracticeSession now={() => 65_000} onExit={onExit} piece={piece()} runStore={store} />);
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    act(() => submit([69]));
    await act(async () => { rejectCompletion(new Error("quota")); });
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/not safely stored/);
    expect(unloadIsProtected()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(onExit).not.toHaveBeenCalled();
    expect(confirm.mock.calls[0]?.[0]).toMatch(/not safely stored/);
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    await waitFor(() => expect(onExit).toHaveBeenCalledOnce());
  });

  it.each(["Restart Measure", "Exit Piece Practice"])("retains a stale tab's evidence on %s and protects report navigation", async action => {
    const fake = new FakeImprovIndexedDb();
    vi.stubGlobal("indexedDB", fake.factory);
    const store = new IndexedDbPiecePracticeRunStore();
    const other = new IndexedDbPiecePracticeRunStore();
    const score = realisticPolyphonicScore();
    const projected = projectStaffBuilderPieceForPractice(score);
    if (!projected.ok) throw Error("Invalid score");
    const created = createPiecePracticeSession(projected.piece, { startMeasureIndex: 1, startedAtMs: 100 });
    if (!created.ok) throw Error("Invalid range");
    const initial = createPiecePracticeRun(score, created.state, 110);
    await store.save(initial);
    const recovered = selectPiecePracticeRecovery(await store.list()).active[0];
    const onExit = vi.fn();
    const guard = vi.fn();
    render(<PiecePracticeSession onExit={onExit} onAudioGuardChange={guard} piece={recovered.piece}
      recoveredRun={recovered.record} runStore={store} />);
    const winner = { ...initial, revision: 2, checkpoint: { ...initial.checkpoint, activeElapsedMs: 50 } };
    await other.save(winner, initial);
    const writes = vi.spyOn(store, "save");
    const confirm = vi.fn(() => action === "Exit Piece Practice");
    vi.stubGlobal("confirm", confirm);
    fireEvent.click(screen.getByRole("button", { name: action }));
    await screen.findByText(/This run changed elsewhere/);
    expect(onExit).not.toHaveBeenCalled();
    expect(unloadIsProtected()).toBe(true);
    confirm.mockReturnValue(false);
    act(() => { expect(guard.mock.lastCall![0](onExit)).toBe(false); });
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    expect(writes).toHaveBeenCalledTimes(1);
    expect(onExit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "End Practice Early" }));
    expect(screen.getByRole("heading", { name: "Practice ended early in measure 2" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/Copy or print your report/);
    expect(screen.queryByText("Early-stop result saved.")).toBeNull();
    expect(screen.getByRole("button", { name: "Copy Report" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("early-stop practice result is not safely stored")));
    expect(onExit).not.toHaveBeenCalled();
    expect(writes).toHaveBeenCalledTimes(1);
    expect(await other.list()).toEqual([winner]);
  });

  it("keeps the local session available when its final Exit transaction fails", async () => {
    const store = runStore();
    const save = vi.spyOn(store, "save");
    const onExit = vi.fn();
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    render(<PiecePracticeSession onExit={onExit} piece={piece()} runStore={store} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start Practice" })); });
    await act(async () => { submit([61]); });
    const saved = store.records.at(-1)!;
    save.mockRejectedValueOnce(new DOMException("Full", "QuotaExceededError"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" })); });
    expect(onExit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/could not be saved/);
    expect(store.records.at(-1)).toBe(saved);
    expect(mocks.inputOptions!.sessionState.mistakeEvidence).toEqual(saved.checkpoint.mistakeEvidence);
    confirm.mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Leave without saving" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("discard any unsaved changes"));
    expect(onExit).not.toHaveBeenCalled();
    expect(unloadIsProtected()).toBe(true);
  });

  it("starts a separate run while another tab's active checkpoint remains resumable", async () => {
    vi.stubGlobal("indexedDB", new FakeImprovIndexedDb().factory);
    const store = new IndexedDbPiecePracticeRunStore();
    const { score, piece: projection } = completedSavedRun();
    const state = createPiecePracticeSession(projection, { startedAtMs: 0, startMeasureIndex: 0 });
    if (!state.ok) throw Error("Invalid fixture");
    const original = createPiecePracticeRun(score, state.state, 20);
    await store.save(original);
    render(<PiecePracticeSession onExit={vi.fn()} piece={projection} runStore={store} sourceScore={score} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start Practice" })); });
    const recovery = selectPiecePracticeRecovery(await store.list());
    expect(recovery.active).toHaveLength(2);
    expect(recovery.active.map(run => run.record)).toContainEqual(original);
  });

  it("shows a nonblocking warning after persistence failure", async () => {
    const store: PiecePracticeRunStore = { async list() { return []; }, async save() { throw new Error("quota"); }, async discard() {} };
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/recovery is currently unavailable/);
    expect(screen.getByText("Hallelujah")).toBeTruthy();
  });

  it("recovers a focused run paused with fresh input state and a separate Resume action", () => {
    const score = realisticPolyphonicScore();
    const projected = projectStaffBuilderPieceForPractice(score);
    if (!projected.ok) throw new Error("Expected valid score.");
    const focused = { ...projected.piece, assessmentFocus: "lower" as const };
    const created = createPiecePracticeSession(focused, { startMeasureIndex: 0, startedAtMs: 100 });
    if (!created.ok) throw new Error("Expected session.");
    const recoveredRun = createPiecePracticeRun(score, created.state, 100);
    const remembered = JSON.stringify({ schemaVersion: 1, mode: "continuous", focus: "upper", input: { mode: "microphone", instrument: "ocarina", pitchToleranceCents: 25 }, preset: "Normal" });
    localStorage.setItem("prelude-practice-setup-piece", remembered);
    render(<StandalonePreferences.Provider value={true}><PiecePracticeSession now={() => 50_000} onExit={vi.fn()} piece={projected.piece} recoveredRun={recoveredRun} runStore={runStore()} sourceScore={score} /></StandalonePreferences.Provider>);
    expect(localStorage.getItem("prelude-practice-setup-piece")).toBe(remembered);
    expect(microphone.sessions).toHaveLength(0);
    resetPracticePreferences();
    expect(screen.getByText("Recovered practice session")).toBeTruthy();
    expect(screen.getByText("Assessing: Lower Staff")).toBeTruthy();
    expect(mocks.inputOptions?.sessionState.clockPaused).toBe(true);
    expect(mocks.scoreProps?.ghostedStaff).toBe("treble");
    fireEvent.click(screen.getByRole("button", { name: "Resume Practice" }));
    expect(mocks.inputOptions?.sessionState.clockPaused).toBe(false);
  });

  it.each([false, true])("persists repaired legacy completion with storageFailure=%s before acknowledging durability", async (storageFailure) => {
    const date = "2026-09-30T12:00:00.000Z";
    const pitches = [
      { id: "c", midiNumber: 60, letter: "C" as const, accidental: "natural" as const, octave: 4 },
      { id: "e", midiNumber: 64, letter: "E" as const, accidental: "natural" as const, octave: 4 },
    ];
    const source: StaffBuilderScore = {
      schemaVersion: 4, id: "legacy-roll", title: "Tied roll", createdAt: date, updatedAt: date,
      tempoBpm: 120, initialKeySignatureId: "c-major", initialTimeSignature: "4/4", annotations: [],
      measures: [{ id: "m1", events: [
        { id: "origin", kind: "notes", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "half" }, pitches, arpeggiation: "up" },
        { id: "continuation", kind: "notes", staff: "treble", startTick: 960, rhythm: { status: "final", duration: "half" }, pitches, arpeggiation: "up" },
        { id: "rest", kind: "rest", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "half" } },
        { id: "parallel", kind: "notes", staff: "bass", startTick: 960, rhythm: { status: "final", duration: "half" },
          pitches: [{ id: "g", midiNumber: 55, letter: "G", accidental: "natural", octave: 3 }] },
      ] }],
      ties: pitches.map(({ id }) => ({ id: `${id}-tie`, fromEventId: "origin", fromPitchId: id, toEventId: "continuation", toPitchId: id })),
    };
    const projected = projectStaffBuilderPieceForPractice(source);
    if (!projected.ok) throw new Error("Expected legacy roll projection.");
    const created = createPiecePracticeSession(projected.piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!created.ok) throw new Error(created.reason);
    let state = created.state;
    for (const midiNumber of [60, 64]) state = submitPiecePracticePitch(projected.piece, state, {
      targetId: getCurrentPiecePracticeTarget(projected.piece, state)!.id, midiNumber, atMs: 10,
    }).state;
    state = { ...state, currentCheckProgress: state.currentCheckProgress.map((progress, index) => ({ ...progress, completed: index === 0 })) };
    const legacy = createPiecePracticeRun(source, state, 40);
    const { store, resolveCompletion, rejectCompletion } = heldCompletionStore();
    const onExit = vi.fn();
    render(<PiecePracticeSession now={() => 50_000} onExit={onExit} piece={projected.piece} recoveredRun={legacy} runStore={store} sourceScore={source} />);
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText(/Saving the completed practice result/)).toBeTruthy();
    expect(screen.queryByText("Completed practice saved.")).toBeNull();
    expect(unloadIsProtected()).toBe(true);
    if (storageFailure) {
      await act(async () => { rejectCompletion(new Error("quota")); });
      expect(screen.getByRole("alert").textContent).toContain("not safely stored for crash or reload recovery");
      expect(unloadIsProtected()).toBe(true);
      expect(store.records).toHaveLength(0);
    } else {
      fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
      expect(onExit).not.toHaveBeenCalled();
      await act(async () => { resolveCompletion(); });
      expect(onExit).toHaveBeenCalledOnce();
      expect(store.records).toHaveLength(1);
      expect(store.records[0]).toMatchObject({ runId: legacy.runId, revision: legacy.revision + 1, status: "completed", checkpoint: { completedTargetCount: 2, mistakeEvidence: [] } });
      expect(screen.getByText("Completed practice saved.")).toBeTruthy();
      expect(unloadIsProtected()).toBe(false);
    }
    expect(legacy.status).toBe("active");
  });

  it("releases the microphone on early stop and returns from focused practice without a completed comparison", async () => {
    const { capture, store } = await startFocusedAcousticRun();
    const { stopTrack } = deliverMockStream(capture);
    fireEvent.click(screen.getByRole("button", { name: "End Practice Early" }));
    await screen.findByText("Early-stop result saved.");
    expect(capture.options.eligible()).toBe(false);
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(store.records.filter(record => record.status === "ended-early")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Start Listening" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Return to Targeted Practice" }));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText(/no completed comparison was added/)).toBeTruthy();
  });

  it.each(["standard", "mobile"])("keeps End Practice Early keyboard-accessible above the score in %s play", (layout) => {
    start();
    if (layout === "mobile") fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    const button = screen.getByRole("button", { name: "End Practice Early" });
    expect(button.closest("header")).toBeTruthy();
    expect(button.closest("details")).toBeNull();
    expect(button.compareDocumentPosition(screen.getByLabelText("Active practice workspace")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.tabIndex).toBe(0);
  });

  it("saves a partial result once, keeps exit protected until acknowledgment, and reopens its printable evidence", async () => {
    const { score, piece } = completedSavedRun();
    const { store, writes } = controlledRunStore();
    const exit = vi.fn();
    const view = render(<PiecePracticeSession now={() => 1000} onExit={exit} piece={piece} sourceScore={score} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    act(() => submit([11]));
    act(() => submit([64, 48, 55]));
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    const active = mocks.inputOptions!;
    const stop = screen.getByRole("button", { name: "End Practice Early" });
    act(() => { stop.click(); stop.click(); });
    // Even a queued input publication from the previous render cannot reopen the attempt.
    act(() => active.onSessionStateChange({ ...active.sessionState }));
    expect(writes.filter(({ record }) => record.status === "ended-early")).toHaveLength(1);
    const terminal = writes.at(-1)!;
    expect(terminal.record).toMatchObject({ status: "ended-early", completedAt: null, checkpoint: { completedMeasureCount: 0, completedTargetCount: 1, skippedTargetCount: 1 } });
    expect(terminal.record.checkpoint.mistakeEvidence).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Practice ended early in measure 1" }));
    expect(screen.getByText("Unattempted targets in the selected range: 3 (ungraded).")).toBeTruthy();
    expect(unloadIsProtected()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    expect(exit).not.toHaveBeenCalled();
    await act(async () => { terminal.resolve(); });
    expect(exit).toHaveBeenCalledOnce();
    expect(unloadIsProtected()).toBe(false);
    view.unmount();

    const recovery = selectPiecePracticeRecovery([terminal.record]);
    expect(recovery.latestCompleted).toBeNull();
    expect(recovery.active).toHaveLength(0);
    const [saved] = recovery.earlyStops;
    expect(saved.record).toEqual(terminal.record);
    const reopenedStore = runStore();
    render(<PiecePracticeSession recoveredRun={saved.record} piece={saved.piece} onExit={vi.fn()} runStore={reopenedStore} />);
    expect(screen.getByText("Early-stop result saved.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Recommended next practice" })).toBeNull();
    const print = vi.fn(() => expect(document.title).toBe("six_eight_practice_study_001_early_stop_msgr_01"));
    vi.stubGlobal("print", print);
    fireEvent.click(screen.getByRole("button", { name: "Generate Report" }));
    expect((screen.getByRole("radio", { name: "Full practiced excerpt" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
    const report = screen.getByRole("region", { name: "Six-Eight Practice Study practice report" });
    expect(report.textContent).toContain("Practice ended early in measure 1.");
    expect(report.textContent).toContain("Explicitly skipped targets: 1");
    expect(within(report).getByText(/^Completed: /)).toBeTruthy();
    expect(within(report).queryByRole("heading", { name: "Measure 2" })).toBeNull();
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    act(() => window.dispatchEvent(new Event("afterprint")));
    expect(reopenedStore.records).toHaveLength(0);
  });

  it("keeps a failed early-stop save available for reporting and protects departure", async () => {
    const { score, piece } = completedSavedRun();
    const { store, writes } = controlledRunStore();
    const onExit = vi.fn();
    render(<PiecePracticeSession onExit={onExit} piece={piece} sourceScore={score} runStore={store} />);
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    fireEvent.click(screen.getByRole("button", { name: "End Practice Early" }));
    await act(async () => { writes.at(-1)!.reject(Error("quota")); });
    expect(screen.getByRole("heading", { name: "Practice ended early in measure 2" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/early-stop result.*not safely stored/);
    expect(unloadIsProtected()).toBe(true);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
      await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("early-stop practice result")));
      expect(onExit).not.toHaveBeenCalled();
    } finally { confirm.mockRestore(); }
  });

  it("reopens completed results and printable report from the stored score alone", async () => {
    document.title = "Prelude: MIDI Mentor";
    const print = vi.fn(() => expect(document.title).toBe("six_eight_practice_study_001"));
    vi.stubGlobal("print", print);
    const source = realisticPolyphonicScore();
    const projected = projectStaffBuilderPieceForPractice(source);
    if (!projected.ok) throw new Error("Expected valid score.");
    const focused = focusPiecePracticeProjection(projected.piece, "lower");
    const created = createPiecePracticeSession(focused, { startMeasureIndex: 0, startedAtMs: 100 });
    if (!created.ok) throw new Error("Expected session.");
    let state = created.state;
    for (let index = 0; index < 20 && state.status !== "piece-complete"; index += 1) {
      const skipped = skipCurrentPiecePracticeTarget(focused, state, 110 + index);
      if (!skipped.skipped) throw new Error("Expected target to skip.");
      state = skipped.state;
    }
    expect(state.status).toBe("piece-complete");
    const completed = createPiecePracticeRun(source, state, 200);
    render(<PiecePracticeSession now={() => 50_000} onExit={vi.fn()} piece={projected.piece} recoveredRun={completed} runStore={runStore()} sourceScore={source} />);
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText("Completed practice saved.")).toBeTruthy();
    expect(unloadIsProtected()).toBe(false);
    expect(screen.getByText("Assessment: Lower Staff")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Show MIDI details"));
    fireEvent.click(screen.getByLabelText("Include MIDI attack strength"));
    fireEvent.click(screen.getByRole("button", { name: "Generate Report" }));
    fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
    expect(screen.getByRole("region", { name: "Six-Eight Practice Study practice report" })).toBeTruthy();
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    act(() => window.dispatchEvent(new Event("afterprint")));
    expect(document.title).toBe("Prelude: MIDI Mentor");
  });
  it("starts in strict Both Staves mode without staff ghosting", () => {
    start();
    expect(mocks.inputOptions?.sessionState.assessmentFocus).toBe("both");
    expect(mocks.scoreProps?.ghostedStaff).toBeUndefined();
    expect(screen.getByText("Assessing: Both Staves")).toBeTruthy();
  });

  it("defaults to Both Staves and fixes semantic focus for the active run and restarts", () => {
    const store = runStore();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={store} />);
    expect((screen.getByRole("radio", { name: "Both Staves" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Lower Staff" }));
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByText("Assessing: Lower Staff")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Upper Staff" })).toBeNull();
    expect(mocks.inputOptions?.sessionState.assessmentFocus).toBe("lower");
    expect(mocks.inputOptions?.piece.measures[0]!.targets[0]!.expectedMidiNumbers).toEqual([64]);
    expect(mocks.scoreProps?.ghostedStaff).toBe("treble");
    fireEvent.click(screen.getByRole("button", { name: "Restart Measure" }));
    expect(mocks.inputOptions?.sessionState.assessmentFocus).toBe("lower");
    const priorRunId = store.records.at(-1)!.runId;
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    expect(confirm.mock.calls).toEqual([["The latest practice evidence is only available in this tab. Restart Piece and discard any unsaved changes?"]]);
    expect(store.records.at(-1)!.runId).not.toBe(priorRunId);
    expect(mocks.inputOptions?.sessionState.assessmentFocus).toBe("lower");
    confirm.mockRestore();
  });

  it("retains assessment focus through completion and Practice Again", async () => {
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} runStore={runStore()} />);
    fireEvent.click(screen.getByRole("radio", { name: "Lower Staff" }));
    fireEvent.change(screen.getByLabelText(/End Measure/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    act(() => submit([64]));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getAllByText("Assessment: Lower Staff").length).toBeGreaterThan(0);
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(screen.getByText("Assessing: Lower Staff")).toBeTruthy();
    expect(mocks.inputOptions?.sessionState.assessmentFocus).toBe("lower");
  });

  it("uses F5, A5, and D6 for played, extra, and held live feedback", () => {
    start();
    const grade = { correct: false, expectedMidiNumbers: [60, 64], receivedMidiNumbers: [77, 81, 86], missingMidiNumbers: [60, 64], extraMidiNumbers: [77, 81, 86], unexpectedHeldMidiNumbers: [77, 81, 86], expectedWrittenPitches: piece().measures[0]!.targets[0]!.attackedPitches };
    mocks.feedback = { status: "incorrect", source: "midi", grade };
    act(() => mocks.inputOptions!.onSessionStateChange({ ...mocks.inputOptions!.sessionState }));
    expect(screen.getByText("Played: F5, A5, D6")).toBeTruthy();
    expect(screen.getByText("Extra: F5, A5, D6")).toBeTruthy();
    expect(screen.getByText("Other notes still held: F5, A5, D6")).toBeTruthy();
    expect(screen.queryByText(/MIDI 77/)).toBeNull();
  });
  it("classifies result rows by existing diagnostics and exposes the compact textual key", () => {
    const mistake = (measureIndex: number, sequence: number) => ({
      kind: "normal-attempt" as const, sequence, measureIndex, sourceMeasureId: `m${measureIndex + 1}`, targetId: `t${measureIndex}`, checkId: `c${measureIndex}`, occurredAtActiveMs: 100,
      expectedPitches: [], receivedMidiNumbers: [61], missingMidiNumbers: [], extraMidiNumbers: [61], unexpectedHeldMidiNumbers: [],
    });
    const hesitation = (measureIndex: number, sequence: number) => ({
      sequence, measureIndex, sourceMeasureId: `m${measureIndex + 1}`, targetId: `t${measureIndex}`, sourceEventIds: [], expectedPitches: [], timingBasis: "target-activation" as const, activatedAtActiveMs: 0,
      completedAtActiveMs: 3_000, responseDurationMs: 3_000, expectedWindowMs: 500, hesitationThresholdMs: 2_500, isHesitation: true, outcome: "completed" as const,
    });
    const state = {
      measureTimings: Array.from({ length: 5 }, (_, measureIndex) => ({ measureIndex, sourceMeasureId: `m${measureIndex + 1}`, activeDurationMs: 1_000 })),
      mistakeEvidence: [mistake(1, 0), mistake(3, 1)], targetTimings: [hesitation(2, 0), hesitation(3, 1)],
      skipEvidence: [{ sequence: 0, measureIndex: 4, sourceMeasureId: "m5", targetId: "t4", occurredAtActiveMs: 500 }],
      activeElapsedMs: 5_000, completedAtActiveMs: 5_000,
    } as unknown as PiecePracticeSessionState;
    render(<PiecePracticeResults displayScore={{} as StaffBuilderScore} rangeText="Measures 1–5" state={state} title="Test" />);
    expect(within(screen.getByLabelText("Measure result color key")).getByText("Mistake")).toBeTruthy();
    expect(within(screen.getByLabelText("Measure result color key")).getByText("Hesitation")).toBeTruthy();
    expect(within(screen.getByLabelText("Measure result color key")).getByText("Both")).toBeTruthy();
    const rows = screen.getByLabelText("Measure-by-measure results").querySelectorAll(".piece-practice-measure-result");
    expect([...rows].map((row) => row.getAttribute("data-result-presentation"))).toEqual(["clean", "mistake", "hesitation", "both", "skip-only"]);
    expect(screen.getByLabelText("Pitch problem evidence: 1 mistake in measure 2").textContent).toBe("Pitch ×1");
    expect(screen.getByLabelText("1 tempo-aware slow response in measure 3").textContent).toBe("Hesitation ×1");
    expect(screen.getByLabelText("1 target was skipped in measure 5").textContent).toBe("Skipped ×1");
    fireEvent.click(screen.getByLabelText("Show problem measures only"));
    expect(screen.getByLabelText("Measure-by-measure results").children).toHaveLength(4);
  });
  it("passes authored lyric cues through the shared read-only score view", () => {
    const source = piece();
    const annotated = { ...source, annotations: [{ id: "lyric", kind: "lyric-cue" as const, anchor: { kind: "event" as const, eventId: "sustained-e" }, text: "Bells" }] };
    start(annotated);
    expect(mocks.scoreProps?.score).toMatchObject({ annotations: [{ kind: "lyric-cue", text: "Bells", anchor: { eventId: "sustained-e" } }] });
  });
  it("offers an accessible Start at Measure setup and initializes the selected range", () => {
    start(piece(), 3);
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 3 of 3");
    expect(screen.getByText("Practicing Measure 3 through end")).toBeTruthy();
    expect(screen.getByText("Target 1 of 1")).toBeTruthy();
  });

  it("offers an optional inclusive End Measure and clamps it when Start moves beyond it", () => {
    render(<PiecePracticeSession now={() => 65_000} onExit={vi.fn()} piece={piece()} />);
    const end = screen.getByLabelText(/End Measure/) as HTMLSelectElement;
    expect(end.value).toBe("");
    expect(within(end).getByRole("option", { name: "Through end" })).toBeTruthy();
    fireEvent.change(end, { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Start Measure"), { target: { value: "2" } });
    expect(end.value).toBe("2");
    expect(within(end).queryByRole("option", { name: "Measure 2" })).toBeNull();
  });

  it("completes at an explicit inclusive end without entering the following measure", () => {
    start(piece(), 1, 1);
    act(() => submit([60, 64]));
    act(() => submit([67]));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText((_content, element) => element?.tagName === "P" && element.textContent === "You completed Measure 1 for Hallelujah.")).toBeTruthy();
    expect(screen.queryByText("No notes to play in this measure.")).toBeNull();
  });

  it("renders the current authored measure read-only with every cross-staff/polyphonic source highlight", () => {
    start();
    expect(screen.getByTestId("score-view").dataset.highlights).toBe("bass-event,treble-event");
    expect(mocks.scoreProps).toMatchObject({ measureIndex: 0 });
    expect(mocks.scoreProps).not.toHaveProperty("onEventSelect");
    expect(screen.queryByText(/Capture Notes|Rhythm Correction/)).toBeNull();
    expect(screen.getByText("Expected: C4, E4")).toBeTruthy();
  });

  it("shows compact normal and rolled-check progress without a live per-note announcement", () => {
    const source = piece();
    const first = source.measures[0]!.targets[0]!;
    const normalPitch = first.attackedPitches[0]!;
    const rolledPitches = [first.attackedPitches[1]!, pitch("bass-event", "g", 67, "G", "bass")];
    const checks = [
      { id: `${first.id}:normal`, kind: "normal" as const, sourceEventIds: [normalPitch.sourceEventId], expectedMidiNumbers: [normalPitch.midiNumber], attackedPitches: [normalPitch] },
      { id: `${first.id}:rolled:bass-event`, kind: "rolled-chord" as const, direction: "up" as const, sourceEventIds: ["bass-event"], expectedMidiNumbers: rolledPitches.map(({ midiNumber }) => midiNumber), attackedPitches: rolledPitches },
    ];
    start({ ...source, measures: [{ ...source.measures[0]!, targets: [{ ...first, checks }, ...source.measures[0]!.targets.slice(1)] }, ...source.measures.slice(1)] });
    const progress = screen.getByLabelText("Current target checks");
    expect(within(progress).getByText("Normal C4 — pending")).toBeTruthy();
    expect(within(progress).getByText("Rolled upward:")).toBeTruthy();
    expect(within(progress).getByText("E4 pending")).toBeTruthy();
    expect(progress.getAttribute("aria-live")).toBeNull();
  });

  it("shows beginner-readable incorrect details, stays blocked, and announces once", () => {
    start();
    act(() => submit([60, 65]));
    expect(screen.getByText("Incorrect — try the same target again.")).toBeTruthy();
    expect(screen.getByText("Missing: E4")).toBeTruthy();
    expect(screen.getByText("Extra: F4")).toBeTruthy();
    expect(screen.getByText("Target 1 of 2")).toBeTruthy();
    expect(screen.getAllByRole("status").some((status) => /Incorrect/.test(status.textContent ?? ""))).toBe(true);
    expect(mocks.incorrect).toHaveBeenCalledTimes(1);
  });

  it("keeps visual grading and retry available if optional feedback audio fails", () => {
    mocks.incorrect.mockImplementationOnce(() => { throw new Error("Audio unavailable"); });
    start();
    act(() => submit([60, 65]));
    expect(screen.getByText(/Incorrect .* try the same target again\./)).toBeTruthy();
    expect(screen.getByText("Target 1 of 2")).toBeTruthy();
  });

  it("advances targets and normal measures through Phase B without a Next button", () => {
    start();
    act(() => submit([64, 60]));
    expect(screen.getByText("Target 2 of 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next Measure" })).toBeNull();
    act(() => submit([67]));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 3");
    expect(screen.getByText("No notes to play in this measure.")).toBeTruthy();
    expect(mocks.success).toHaveBeenCalledTimes(2);
  });

  it("requires explicit accessible advancement for each no-attack measure", () => {
    const source = piece();
    const extraRest: PiecePracticePiece = { ...source, measures: [
      { ...source.measures[1]!, measureIndex: 0, sourceMeasureId: "rest-1", absoluteStartTick: 0 },
      { ...source.measures[1]!, measureIndex: 1, sourceMeasureId: "rest-2", absoluteStartTick: 1920 },
      { ...source.measures[2]!, measureIndex: 2 },
    ] };
    start(extraRest);
    expect(screen.queryByRole("button", { name: "Skip Target" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 3");
    expect(screen.getByRole("button", { name: "Next Measure" })).toBeTruthy();
  });

  it("offers Skip Target only for authored attacks and reports neutral skip completion", () => {
    start(piece(), 3);
    fireEvent.click(screen.getByRole("button", { name: "Skip Target" }));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText("Completed targets").parentElement?.querySelector("dd")?.textContent).toBe("0");
    expect(screen.getByText("Skipped targets").parentElement?.querySelector("dd")?.textContent).toBe("1");
    expect(mocks.resetInput).toHaveBeenCalledTimes(1);
  });

  it("resets transient input for Restart Measure and Restart Piece, including the same target", async () => {
    start();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Restart Measure" })); });
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    expect(mocks.resetInput).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Target 1 of 2")).toBeTruthy();
  });

  it("shows completion, approved statistics, focuses its heading, and supports Practice Again", async () => {
    start(piece(), 3);
    act(() => submit([68]));
    act(() => submit([69]));
    const heading = screen.getByRole("heading", { name: "Piece complete" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText("Measures practiced").parentElement?.querySelector("dd")?.textContent).toBe("1");
    expect(screen.getByText("Mistakes").parentElement?.querySelector("dd")?.textContent).toBe("1");
    const results = screen.getByLabelText("Measure-by-measure results");
    expect(within(results).getByText("Measure 3")).toBeTruthy();
    expect(within(results).getByText(/1 mistake/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Show problem measures only"));
    expect(results.children).toHaveLength(1);
    fireEvent.click(within(results).getByText("Measure 3").closest("summary")!);
    fireEvent.click(within(results).getByText("Show mistakes"));
    expect(within(results).getByText("Expected: A4")).toBeTruthy();
    expect(within(results).getByText(/Played: A♭4/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate Report" }));
    expect(screen.getByRole("dialog", { name: "Generate Report" })).toBeTruthy();
    expect((screen.getByLabelText("Problem measures only") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 3 of 3");
    expect(screen.getByText("Practicing Measure 3 through end")).toBeTruthy();
    expect(mocks.resetInput).toHaveBeenCalledTimes(1);
  });

  it("reports clean and problem measures in authored order and Practice Again retains the explicit excerpt", async () => {
    start(piece(), 1, 2);
    act(() => submit([60, 64]));
    act(() => submit([67]));
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    const results = screen.getByLabelText("Measure-by-measure results");
    const rows = within(results).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["Measure 1No mistakes · 0.0s", "Measure 2No mistakes · 0.0s"]);
    fireEvent.click(screen.getByLabelText("Show problem measures only"));
    expect(screen.getByText("No problem measures in this attempt.")).toBeTruthy();
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 1 of 3");
    expect(screen.getByText("Practicing Measures 1–2")).toBeTruthy();
  });

  it("requires explicit Mobile Play on narrow/coarse layouts and preserves one input tree", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    start();
    expect(screen.getByRole("button", { name: "Test Piano" })).toBeTruthy();
    expect(screen.getAllByTestId("piano-keyboard")).toHaveLength(1);
    expect(screen.getByLabelText("Practice keyboard").dataset.presentation).toBe("standard");
    expect(screen.queryByRole("button", { name: "Exit Mobile Play" })).toBeNull();
    expect(mocks.inputMounts).toBe(1);

    act(() => submit([60, 64]));
    const entry = screen.getByRole("button", { name: "Mobile Play" });
    expect(entry.classList.contains("practice-mobile-play-entry")).toBe(true);
    fireEvent.click(entry);
    expect(screen.getAllByTestId("piano-keyboard")).toHaveLength(1);
    expect(screen.getByLabelText("Practice keyboard").dataset.presentation).toBe("mobile-play");
    expect(screen.getByText("Target 2 of 2")).toBeTruthy();
    expect(mocks.inputMounts).toBe(1);
    expect(mocks.inputUnmounts).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    expect(screen.getByLabelText("Practice keyboard").dataset.presentation).toBe("standard");
    expect(screen.getByText("Target 2 of 2")).toBeTruthy();
    expect(mocks.inputMounts).toBe(1);
  });

  it("keeps blocking mistakes and session timing state through Mobile Play", () => {
    start();
    act(() => submit([60, 65]));
    expect(mocks.inputOptions?.sessionState).toMatchObject({
      currentMeasureIndex: 0,
      currentTargetIndex: 0,
      mistakeEvidence: [expect.any(Object)],
      startedAtMs: 65_000,
    });

    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));

    expect(screen.getByText("Target 1 of 2")).toBeTruthy();
    expect(screen.getByText(/Incorrect .* try the same target again\./)).toBeTruthy();
    expect(mocks.inputOptions?.sessionState).toMatchObject({
      mistakeEvidence: [expect.any(Object)],
      startedAtMs: 65_000,
    });
  });

  it("keeps restart and explicit no-attack progression controls working in Mobile Play", async () => {
    start();
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Restart Measure" })); });
    fireEvent.click(screen.getByRole("button", { name: "Restart Piece" }));
    expect(mocks.resetInput).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();

    act(() => submit([60, 64]));
    act(() => submit([67]));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 3");
    expect(screen.getByRole("button", { name: "Next Measure" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next Measure" }));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 3 of 3");
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
  });

  it("distinguishes Mobile Play exit from Piece Practice exit and restores focus", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    const onExit = vi.fn();
    const store = runStore();
    render(<PiecePracticeSession now={() => 65_000} onExit={onExit} piece={piece()} runStore={store} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    await act(async () => { await new Promise((resolve) => window.setTimeout(resolve, 0)); });
    expect(onExit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mobile Play" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" })); });
    expect(store.records.at(-1)?.status).toBe("ended-incomplete");
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("remains in Mobile Play through completion and Practice Again", async () => {
    start(piece(), 3);
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    act(() => submit([69]));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBe(document.activeElement);
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(screen.getByText("Completed targets")).toBeTruthy();
    expect(screen.getByText("Mistakes")).toBeTruthy();
    expect(screen.getByText("Elapsed")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    expect(screen.queryByRole("button", { name: "Exit Mobile Play" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Practice Again" }));
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 3 of 3");
    expect(screen.getByText("Practicing Measure 3 through end")).toBeTruthy();
  });

  it("routes virtual keyboard presses through the single input owner", () => {
    start(piece(), 3);
    expect(mocks.useInputCalls).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Show Keyboard" }));
    fireEvent.click(screen.getByRole("button", { name: "Virtual C4" }));
    expect(screen.getByText("Incorrect — try the same target again.")).toBeTruthy();
  });

  it("does not mutate the PiecePracticePiece or invoke persistence/Sequence conversion", () => {
    const source = piece();
    const before = structuredClone(source);
    start(source);
    act(() => submit([60, 64]));
    expect(source).toEqual(before);
  });

  it("runs a realistic validated 6/8 polyphonic and tied piece through retry, completion, and exit", async () => {
    const sourceScore = realisticPolyphonicScore();
    const sourceBefore = structuredClone(sourceScore);
    const projection = projectStaffBuilderPieceForPractice(sourceScore);
    expect(projection.ok).toBe(true);
    if (!projection.ok) throw new Error("Expected the realistic score to be eligible.");
    const projectedBefore = structuredClone(projection.piece);
    expect(projection.piece.measures.map(({ targets }) => targets.map(({ startTick, expectedMidiNumbers }) => [startTick, expectedMidiNumbers]))).toEqual([
      [[0, [48, 55, 64]], [480, [60]], [720, [62]], [960, [65]]],
      [[0, [52, 69]]],
    ]);

    const onExit = vi.fn();
    render(<PiecePracticeSession now={() => 65_000} onExit={onExit} piece={projection.piece} runStore={runStore()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByTestId("score-view").dataset.highlights).toBe("bass-chord,sustained-e");
    act(() => submit([48, 55]));
    expect(screen.getByText("Target 1 of 4")).toBeTruthy();
    act(() => submit([64, 55, 48]));
    act(() => submit([60]));
    act(() => submit([62]));
    act(() => submit([65]));
    expect(screen.getByLabelText("Measure progress").textContent).toContain("Measure 2 of 2");
    expect(screen.getByText("Expected: E3, A4")).toBeTruthy();
    act(() => submit([52, 69]));
    expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
    expect(screen.getByText("Mistakes").parentElement?.querySelector("dd")?.textContent).toBe("1");
    await screen.findByText("Completed practice saved.");
    fireEvent.click(screen.getByRole("button", { name: "Exit Piece Practice" }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(sourceScore).toEqual(sourceBefore);
    expect(projection.piece).toEqual(projectedBefore);
  });
});

it("passes inherited clefs to active and diagnostic notation without changing expected MIDI targets", () => {
  const original = piece();
  const changed: PiecePracticePiece = { ...original, measures: original.measures.map((measure, i) => ({ ...measure, clefs: i === 0 ? { treble: "bass", bass: "treble" } : { treble: "treble", bass: "treble" } })) };
  start(changed, 3);
  const display = mocks.scoreProps!.score as StaffBuilderScore;
  expect(resolveStaffBuilderMeasureContext(display, 2).clefs).toEqual({ treble: "treble", bass: "treble" });
  expect(mocks.inputOptions!.piece.measures.map(({ targets }) => targets)).toEqual(original.measures.map(({ targets }) => targets));
  act(() => submit([99]));
  act(() => submit(original.measures[2]!.targets[0]!.expectedMidiNumbers));
  expect(screen.getByRole("heading", { name: "Piece complete" })).toBeTruthy();
  const detail = screen.getByLabelText("Measure-by-measure results").querySelector("details");
  if (detail) detail.open = true;
  expect(resolveStaffBuilderMeasureContext(mocks.scoreProps!.score as StaffBuilderScore, 2).clefs).toEqual({ treble: "treble", bass: "treble" });
});
