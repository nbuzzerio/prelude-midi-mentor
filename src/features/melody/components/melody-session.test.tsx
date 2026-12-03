import { StandalonePreferences } from "@/hooks/use-practice-preference";
import { FeatureBoundary } from "@/components/feature-boundary";
import { createRef, StrictMode, useState } from "react";
import * as melodyGenerator from "../melody-generator";
import { DEFAULT_MELODY_CONFIG, melodyConfigToSettings, type MelodyConfig } from "../melody-config";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMelodyExercise } from "../melody-generator";
import { getMelodyTimedExpectedAttacks } from "../melody-timing";
import { createMelodyPerformanceRecorder, MELODY_MAX_CAPTURED_ATTACKS } from "../melody-performance";
import { MelodyLimitedCaptureReport } from "./melody-limited-capture";
import type { MelodyAttemptResult } from "../melody-scoring";
import { DEFAULT_MELODY_SETTINGS } from "../melody-types";
import MelodySession, { type MelodySessionHandle } from "./melody-session";

vi.mock("@/hooks/use-mobile-play", async () => {
  const { useState } = await import("react");
  return {
    useMobilePlay: () => {
      const [isMobilePlayMode, setIsMobilePlayMode] = useState(false);
      return {
        enterMobilePlay: () => setIsMobilePlayMode(true),
        exitMobilePlay: () => setIsMobilePlayMode(false),
        isMobilePlayMode,
      };
    },
  };
});

const midi = vi.hoisted(() => ({ options: null as null | { onNotePlayed?: (midi: number, velocity?: number) => void; onSustainPedalChanged?: (isDown: boolean) => void; onSustainPedalSnapshot?: (isDown: boolean) => void; onInputConnectionChange?: (change: { state: "connected" | "disconnected" }) => void; onOwnershipChange?: (active: boolean) => void } }));
vi.mock("@/hooks/use-app-midi-input", () => ({ useAppMidiInput: (options: typeof midi.options) => {
  midi.options = options;
  return { status: "connected", deviceName: "Test Keys", error: null, connectMidi: vi.fn() };
} }));
vi.mock("@/features/staff-builder/components/staff-builder-score-view", () => ({ StaffBuilderScoreView: ({ measureIndex, visibleStaff, playbackPosition }: Record<string, unknown>) => <div data-offset={(playbackPosition as { offsetTicks?: number } | undefined)?.offsetTicks} data-staff={visibleStaff}>{Number(measureIndex) === 0 ? "Preparatory rest region" : `Score measure ${Number(measureIndex)}`}</div> }));
vi.mock("./melody-reading-measure", () => ({ MelodyReadingMeasure: ({ measureIndex, measureCount, staff, offsetTicks, role }: { measureIndex: number; measureCount: number; staff: string; offsetTicks?: number; role: string }) => <figure data-measure-role={role}><figcaption>Measure {measureIndex} of {measureCount}</figcaption><div data-offset={offsetTicks} data-staff={staff}>{`Score measure ${measureIndex}`}</div></figure> }));
vi.mock("@/components/notation/piano-keyboard", () => ({ default: ({ minMidi, maxMidi, onNotePress, onNoteRelease }: { minMidi: number; maxMidi: number; onNotePress: (midi: number) => void; onNoteRelease: (midi: number) => void }) => <div><span>Keyboard {minMidi}-{maxMidi}</span><button onPointerDown={() => onNotePress(minMidi)} onPointerUp={() => onNoteRelease(minMidi)}>Virtual note</button></div> }));

function fakeAudio() {
  let now = 0;
  const nodes: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
  const close = vi.fn(async () => undefined);
  const context = {
    get currentTime() { return now; }, state: "running" as AudioContextState, destination: {}, resume: vi.fn(async () => undefined),
    close,
    createOscillator: vi.fn(() => { const node = { frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), type: "sine" as OscillatorType }; nodes.push(node); return node; }),
    createGain: vi.fn(() => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() })),
  };
  return { context, nodes, close, setNow: (value: number) => { now = value; } };
}

describe("MelodySession", () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  beforeEach(() => {
    midi.options = null;
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    let frame: FrameRequestCallback | null = null;
    vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => { frame = callback; return 1; }));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    Object.assign(globalThis, { runMelodyFrame: () => frame?.(0) });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  });

  it("restores timed setup after a restart and waits for a deliberate count-in", () => {
    const factory = vi.fn(() => fakeAudio().context);
    const open = () => render(<StandalonePreferences.Provider value={true}><MelodySession createAudioContext={factory} /></StandalonePreferences.Provider>);
    const first = open();
    fireEvent.change(screen.getByLabelText("Staff"), { target: { value: "bass" } });
    fireEvent.change(screen.getByLabelText("Tempo"), { target: { value: "80" } });
    fireEvent.click(screen.getByLabelText("Continuous Practice"));
    fireEvent.change(screen.getByLabelText("Session duration"), { target: { value: "3" } });
    first.unmount();
    open();
    expect((screen.getByLabelText("Staff") as HTMLSelectElement).value).toBe("bass");
    expect((screen.getByLabelText("Tempo") as HTMLSelectElement).value).toBe("80");
    expect((screen.getByLabelText("Session duration") as HTMLSelectElement).value).toBe("3");
    expect(screen.getByRole("button", { name: /Begin Count-in/ })).toBeTruthy();
    expect(factory).not.toHaveBeenCalled();
    localStorage.removeItem("prelude-practice-setup-melody");
  });

  const timedConfig: MelodyConfig = { ...DEFAULT_MELODY_CONFIG, continuousPractice: true, continuousDurationMinutes: 1 };
  const frame = () => act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
  // Preparation actions now require a separate, deliberate transport start.
  const beginCountInIfReady = async () => {
    await act(async () => { await Promise.resolve(); });
    const ready = screen.queryByRole("button", { name: "Ready — Begin Count-in" });
    if (ready) await act(async () => { fireEvent.click(ready); });
    return screen.getByText("Count-in");
  };
  const startTimed = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });

  it.each([true, false])("uses the pedal as exactly one deliberate continuation, Continuous=%s", async continuousPractice => {
    const audio = fakeAudio(), factory = vi.fn(() => audio.context), seeds = vi.fn(() => `pedal-${seeds.mock.calls.length}`), results = vi.fn();
    render(<MelodySession initialConfig={{ ...timedConfig, continuousPractice }} createAudioContext={factory} seedFactory={seeds} onPracticeResultChange={results} />);
    expect(factory).not.toHaveBeenCalled();
    await startTimed();
    audio.setNow(20); frame();
    const original = results.mock.calls.at(-1)?.[0];
    const before = seeds.mock.calls.length;
    await act(async () => {
      midi.options?.onSustainPedalChanged?.(true);
      midi.options?.onSustainPedalChanged?.(true);
      midi.options?.onSustainPedalChanged?.(false);
      midi.options?.onSustainPedalChanged?.(true);
    });
    expect(seeds).toHaveBeenCalledTimes(before + (continuousPractice ? 1 : 0));
    if (continuousPractice) {
      expect(screen.getByText("Count-in")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Ready.*Begin Count-in/ })).toBeNull();
      expect(results.mock.calls.at(-1)?.[0]).toBe(original);
      expect(original.diagnosticTrials).toHaveLength(1);
      // A late previous attack during B preparation is never attributed to B.
      act(() => midi.options?.onNotePlayed?.(60));
      expect(screen.queryByText(/Input:/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Stop Playing" }));
      expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
      expect(results.mock.calls.at(-1)?.[0].diagnosticTrials).toHaveLength(1);
    } else {
      expect(screen.getByRole("button", { name: /Ready.*Begin Count-in/ })).toBeTruthy();
      expect(screen.queryByText("Count-in")).toBeNull();
    }
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it.each(["disconnect", "ownership", "suspension"])("interrupts preparation on %s and rejects stale pedal actions", async cause => {
    const audio = fakeAudio(), results = vi.fn(), seeds = vi.fn(() => `health-${seeds.mock.calls.length}`);
    render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} seedFactory={seeds} onPracticeResultChange={results} />);
    await startTimed(); audio.setNow(20); frame();
    await act(async () => midi.options?.onSustainPedalChanged?.(true));
    expect(screen.getByText("Count-in")).toBeTruthy();
    act(() => {
      if (cause === "disconnect") midi.options?.onInputConnectionChange?.({ state: "disconnected" });
      if (cause === "ownership") midi.options?.onOwnershipChange?.(false);
      if (cause === "suspension") { audio.context.state = "suspended"; frame(); }
    });
    expect(screen.getByRole("heading", { name: "Session interrupted" })).toBeTruthy();
    expect(results.mock.calls.at(-1)?.[0]).toMatchObject({ interrupted: true, diagnosticTrials: [{ originalOrder: 1 }] });
    act(() => { midi.options?.onSustainPedalChanged?.(false); midi.options?.onSustainPedalChanged?.(true); });
    expect(seeds).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Count-in")).toBeNull();
  });

  it.each(["prescribed", "bonus"])("interrupts a %s input flood once under StrictMode and retains only earned hosted credit", async phase => {
    const audio = fakeAudio(), results = vi.fn(), target = vi.fn(), activity = vi.fn();
    let seed = 0;
    const handle = createRef<MelodySessionHandle>();
    let now = 0;
    render(<StrictMode><MelodySession ref={handle} practiceSessionMode initialConfig={timedConfig}
      seedFactory={() => `successor-${++seed}`}
      createAudioContext={() => audio.context} nowMs={() => now} onPracticeResultChange={results}
      onPracticeActivityChange={activity} onPracticeTargetReached={target} /></StrictMode>);
    await startTimed();
    if (phase === "bonus") now = 60_000;
    audio.setNow(20); frame();
    const original = results.mock.lastCall![0].diagnosticTrials[0];
    if (phase === "bonus") {
      act(() => { expect(handle.current?.continuePractice()).toBe(true); });
      await startTimed();
    } else {
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try Another" })));
    }
    audio.setNow(24); frame();
    const oldFrame = vi.mocked(requestAnimationFrame).mock.lastCall![0];
    act(() => {
      for (let i = 0; i < MELODY_MAX_CAPTURED_ATTACKS; i++) midi.options!.onNotePlayed!(60 + i % 4, 1 + i % 127);
    });
    expect(screen.getByText("Play")).toBeTruthy();
    expect(screen.queryByText(/input limit reached/)).toBeNull();
    now = 61_000;
    act(() => { midi.options!.onNotePlayed!(80); oldFrame(0); midi.options!.onNotePlayed!(82); });
    const end = results.mock.lastCall![0];
    expect(end.interrupted).toBe(true);
    expect(end.diagnosticTrials).toHaveLength(1);
    expect(end.diagnosticTrials[0]).toBe(original);
    expect(end.limitedCapture.attacks).toHaveLength(MELODY_MAX_CAPTURED_ATTACKS);
    expect(end.limitedCapture.exercise.seed).toBe(`successor-${seed}`);
    expect(end.limitedCapture.exercise.id).not.toBe(original.exercise.id);
    expect(end.limitedCapture.attacks.at(-1).id).toBe(`${end.limitedCapture.exercise.id}-performed-19999`);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Melody input limit reached" }));
    expect(screen.getByRole("heading", { name: "Session interrupted" })).toBeTruthy();
    const inspector = screen.getByText("Inspect captured notes");
    fireEvent.click(inspector);
    fireEvent.change(screen.getByLabelText("Attack number"), { target: { value: "20000" } });
    expect(screen.getByText(/MIDI note 63.*Velocity 61/)).toBeTruthy();
    act(() => { oldFrame(0); midi.options!.onSustainPedalChanged!(true); });
    expect(results.mock.calls.filter(([value]) => value.limitedCapture)).toHaveLength(1);
    expect(activity.mock.lastCall).toEqual([false]);
    expect(handle.current?.continuePractice()).toBe(false);
    expect(target).toHaveBeenCalledTimes(phase === "bonus" ? 1 : 0);
  });

  it("restores a valid inspector position and resets it for replacement evidence from the same exercise", () => {
    const exercise = generateMelodyExercise(DEFAULT_MELODY_SETTINGS, "inspector");
    const capture = (notes: number[]) => {
      const recorder = createMelodyPerformanceRecorder(exercise, { performanceStartedAtSeconds: 0, evaluationEndsAtSeconds: 5, nowSeconds: () => 1 });
      notes.forEach(note => recorder.recordAttack(note, "virtual"));
      return { exercise, attacks: recorder.finish() };
    };
    const page = render(<MelodyLimitedCaptureReport capture={capture([60, 62, 64])} />);
    fireEvent.click(screen.getByText("Inspect captured notes"));
    const field = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(field.value).toBe("1");
    expect(screen.getByText(/MIDI note 60/)).toBeTruthy();
    fireEvent.change(field, { target: { value: "3" } });
    for (const value of ["0", "4", "1.5", ""]) {
      fireEvent.change(field, { target: { value } });
      expect(screen.getByText(/MIDI note 64/)).toBeTruthy();
      fireEvent.blur(field);
      expect(field.value).toBe("3");
    }
    page.rerender(<MelodyLimitedCaptureReport capture={capture([72])} />);
    expect(field.value).toBe("1");
    expect(screen.getByText(/MIDI note 72/)).toBeTruthy();
    expect(screen.queryByText(/MIDI note 64/)).toBeNull();
  });

  it("preserves completed diagnostics and repairs when a later repair overflows, then opens a fresh timed session", async () => {
    const audio = fakeAudio(), results = vi.fn(), target = vi.fn();
    let now = 0, seed = 0;
    render(<MelodySession initialConfig={timedConfig} seedFactory={() => ++seed} nowMs={() => now}
      createAudioContext={() => audio.context} onPracticeResultChange={results} onPracticeTargetReached={target} />);
    await startTimed(); audio.setNow(20); frame();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try Another" })));
    now = 60_000; audio.setNow(40); frame();
    const trialA = results.mock.lastCall![0].diagnosticTrials[0];
    const trialB = results.mock.lastCall![0].diagnosticTrials[1];
    expect(trialA.exercise.id).not.toBe(trialB.exercise.id);
    const retry = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retry This Melody" }));
      await startTimed();
    };
    await retry(); audio.setNow(60); frame();
    const repaired = results.mock.lastCall![0].diagnosticTrials[0];
    expect(repaired.retryResults).toHaveLength(1);
    expect(repaired.originalResult).toBe(trialA.originalResult);
    await retry(); audio.setNow(64); frame();
    act(() => { for (let i = 0; i <= MELODY_MAX_CAPTURED_ATTACKS; i++) midi.options!.onNotePlayed!(70); });
    const end = results.mock.lastCall![0];
    expect(end.interrupted).toBe(true);
    expect(end.limitedCapture.exercise).toBe(trialA.exercise);
    expect(end.limitedCapture.attacks[0].id).toBe(`${trialA.exercise.id}-performed-0`);
    expect(end.diagnosticTrials).toHaveLength(2);
    expect(end.diagnosticTrials[0]).toBe(repaired);
    expect(end.diagnosticTrials[1]).toBe(trialB);
    expect(target).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Melody input limit reached" }));
    fireEvent.click(screen.getByRole("button", { name: "Original" }));
    fireEvent.click(screen.getByRole("button", { name: "Latest" }));
    fireEvent.click(screen.getByRole("button", { name: "Next trial" }));
    expect(screen.getByText("Diagnostic trial 2 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New Timed Session" }));
    expect(results.mock.lastCall![0]).toMatchObject({ diagnosticTrials: [], interrupted: false });
    expect(results.mock.lastCall![0]).not.toHaveProperty("limitedCapture");
    expect(screen.queryByLabelText("Interrupted Melody capture")).toBeNull();
    await startTimed(); audio.setNow(80); frame();
    expect(results.mock.lastCall![0].diagnosticTrials).toHaveLength(1);
    expect(results.mock.lastCall![0].diagnosticTrials[0].retryResults).toHaveLength(0);
  });

  it("rejects a cancelled frame and superseded input callback during a later performance on the same keyboard", async () => {
    const audio = fakeAudio(), results = vi.fn();
    render(<MelodySession createAudioContext={() => audio.context} initialConfig={timedConfig} onPracticeResultChange={results} />);
    await startTimed(); audio.setNow(4); frame();
    act(() => midi.options!.onNotePlayed!(61));
    const previousFrame = vi.mocked(requestAnimationFrame).mock.lastCall![0];
    const previousInput = midi.options!.onNotePlayed!;
    act(() => midi.options!.onOwnershipChange!(false));
    expect(results.mock.lastCall![0].diagnosticTrials).toEqual([]);
    act(() => midi.options!.onOwnershipChange!(true));
    fireEvent.click(screen.getByRole("button", { name: "New Timed Session" }));
    await startTimed(); audio.setNow(8); frame();
    act(() => { previousInput(81, 30); midi.options!.onNotePlayed!(65, 77); });
    audio.setNow(30);
    const publications = results.mock.calls.length;
    act(() => previousFrame(0));
    expect(results).toHaveBeenCalledTimes(publications);
    frame();
    const originalResult: MelodyAttemptResult = results.mock.lastCall![0].diagnosticTrials[0].originalResult;
    const played = [...originalResult.attacks.flatMap(attack => attack.performedAttack ? [attack.performedAttack] : []), ...originalResult.extras];
    expect(played).toMatchObject([{ midiNumber: 65, attackVelocity: 77, sequenceIndex: 0 }]);
  });

  it("seals the departed attempt on a rendering failure and waits for an explicit start after Retry", async () => {
    const audio = fakeAudio(), results = vi.fn();
    const fault = new Error("Injected Melody render failure");
    function Faultable({ broken }: { broken: boolean }) {
      if (broken) throw fault;
      return <MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} onPracticeResultChange={results} />;
    }
    const view = (broken: boolean) => <FeatureBoundary name="Melody"><Faultable broken={broken} /></FeatureBoundary>;
    const page = render(view(false), { onCaughtError: error => { if (error !== fault) throw error; } });
    await startTimed(); audio.setNow(4); frame();
    act(() => midi.options!.onNotePlayed!(61));
    const oldMidi = midi.options!, oldFrame = vi.mocked(requestAnimationFrame).mock.lastCall![0];
    page.rerender(view(true));
    expect(screen.getByRole("heading", { name: "Melody encountered an error" })).toBeTruthy();
    expect(audio.close).toHaveBeenCalledOnce();
    page.rerender(view(false)); fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.queryByText("Count-in")).toBeNull();
    await startTimed(); audio.setNow(8); frame();
    act(() => { oldMidi.onNotePlayed!(80); oldFrame(0); midi.options!.onNotePlayed!(65); });
    audio.setNow(20); frame();
    const result: MelodyAttemptResult = results.mock.lastCall![0].diagnosticTrials[0].originalResult;
    expect([...result.attacks.flatMap(note => note.performedAttack ?? []), ...result.extras].map(note => note.midiNumber)).toEqual([65]);
  });

  it("contains successor generation failure without invalidating the completed original", async () => {
    const audio = fakeAudio(), results = vi.fn();
    const seeds = vi.fn().mockReturnValueOnce("valid").mockImplementation(() => { throw Error("generation failed"); });
    render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} seedFactory={seeds} onPracticeResultChange={results} />);
    await startTimed(); audio.setNow(20); frame();
    const original = results.mock.calls.at(-1)?.[0].diagnosticTrials[0];
    await act(async () => midi.options?.onSustainPedalChanged?.(true));
    expect(screen.getByRole("heading", { name: "Session interrupted" })).toBeTruthy();
    expect(results.mock.calls.at(-1)?.[0].diagnosticTrials[0]).toBe(original);
    expect(screen.queryByText("Count-in")).toBeNull();
  });

  it("fences a successor audio resume that resolves after Stop, retaining only the completed original", async () => {
    const audio = fakeAudio(), results = vi.fn(), factory = vi.fn(() => audio.context);
    render(<MelodySession initialConfig={timedConfig} createAudioContext={factory} onPracticeResultChange={results} />);
    await startTimed(); audio.setNow(20); frame();
    let resume: (() => void) | undefined;
    audio.context.state = "suspended";
    audio.context.resume.mockImplementation(() => new Promise<undefined>(resolve => { resume = () => { audio.context.state = "running"; resolve(undefined); }; }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try Another" })); });
    expect(screen.getByText("Starting audio…")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop Playing" }));
    await act(async () => resume?.());
    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
    expect(screen.queryByText("Count-in")).toBeNull();
    expect(results.mock.calls.at(-1)?.[0].diagnosticTrials).toHaveLength(1);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(audio.nodes.every(node => node.stop.mock.calls.length >= 2)).toBe(true);
  });

  it("contains a rejected successor start and ignores double continuation requests", async () => {
    const audio = fakeAudio(), results = vi.fn(), seeds = vi.fn(() => `rejected-${seeds.mock.calls.length}`);
    render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} seedFactory={seeds} onPracticeResultChange={results} />);
    await startTimed(); audio.setNow(20); frame();
    const original = results.mock.calls.at(-1)?.[0].diagnosticTrials[0];
    audio.context.state = "suspended";
    audio.context.resume.mockRejectedValue(Error("unavailable"));
    const next = screen.getByRole("button", { name: "Try Another" });
    await act(async () => { fireEvent.click(next); fireEvent.click(next); });
    expect(screen.getByRole("heading", { name: "Session interrupted" })).toBeTruthy();
    expect(results.mock.calls.at(-1)?.[0].diagnosticTrials[0]).toBe(original);
    expect(seeds).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Count-in")).toBeNull();
  });

  it("does not admit a pedal successor at the duration boundary", async () => {
    const audio = fakeAudio(), seeds = vi.fn(() => "duration"), target = vi.fn();
    let now = 0;
    render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} seedFactory={seeds} nowMs={() => now} onPracticeTargetReached={target} />);
    await startTimed(); audio.setNow(20); frame(); now = 60_000;
    await act(async () => midi.options?.onSustainPedalChanged?.(true));
    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
    expect(target).toHaveBeenCalledTimes(1);
    expect(seeds).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Count-in")).toBeNull();
  });

  it("freezes Ready without audio, grading, source locking or phrase regeneration and starts deliberate continuous successors without another Ready", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio(), createAudioContext = vi.fn(() => audio.context), seeds = vi.fn(() => `ready-${seeds.mock.calls.length}`), results = vi.fn(), completed = vi.fn(), activity = vi.fn();
    let now = 0;
    const view = render(<MelodySession initialConfig={timedConfig} practiceSessionMode hostedStart createAudioContext={createAudioContext} nowMs={() => now} seedFactory={seeds} onPracticeResultChange={results} onPracticeTargetReached={completed} onPracticeActivityChange={activity} />);
    await act(async () => { await Promise.resolve(); });
    const score = screen.getByText("Score measure 1");
    now = 300_000; act(() => vi.advanceTimersByTime(300_000)); frame();
    act(() => midi.options?.onNotePlayed?.(60));
    expect(createAudioContext).not.toHaveBeenCalled(); expect(completed).not.toHaveBeenCalled();
    expect(activity).toHaveBeenLastCalledWith(false); expect(score.getAttribute("data-offset")).toBeNull();
    expect(screen.queryByText(/Input:/)).toBeNull(); expect(seeds).toHaveBeenCalledTimes(1);
    await startTimed(); expect(screen.getByText("Score measure 1")).toBe(score);
    expect(score.getAttribute("data-offset")).toBeNull(); expect(screen.getByText(/3 preparatory beats/)).toBeTruthy();
    now += 10_000; audio.setNow(20); frame();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try Another" })); });
    const nextScore = screen.getByText("Score measure 1");
    expect(nextScore).not.toBe(score);
    expect(screen.queryByRole("button", { name: /Ready.*Begin Count-in/ })).toBeNull();
    expect(screen.getByText("Count-in")).toBeTruthy();
    expect(nextScore.getAttribute("data-offset")).toBeNull();
    expect(seeds).toHaveBeenCalledTimes(2);
    expect(createAudioContext).toHaveBeenCalledTimes(1);
    view.unmount(); expect(audio.close).toHaveBeenCalledTimes(1);
  });

  it("prepares one acknowledged hosted morning session under Strict Mode before deliberate count-in", async () => {
    const audio = fakeAudio(), createAudioContext = vi.fn(() => audio.context);
    const view = render(<StrictMode><MelodySession createAudioContext={createAudioContext} initialConfig={timedConfig} practiceSessionMode hostedStart seedFactory={() => "morning"} /></StrictMode>);
    await act(async () => { await Promise.resolve(); });
    expect(createAudioContext).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    await beginCountInIfReady(); expect(createAudioContext).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Ready — Begin Count-in" })).toBeNull();
    view.unmount(); expect(audio.close).toHaveBeenCalledTimes(1);
    expect(audio.nodes.every(node => node.stop.mock.calls.length > 0)).toBe(true);
  });
  it("keeps hosted reading continuation outside collapsed native diagnostics without replacing the input owner", async () => {
    const audio = fakeAudio(), createAudioContext = vi.fn(() => audio.context);
    const view = render(<MelodySession createAudioContext={createAudioContext} initialConfig={timedConfig} practiceSessionMode hostedStart hostedPracticePresentation={{ isFocusMode: false, isMobilePlayMode: false, showVirtualKeyboard: true, isPlayingView: true }} seedFactory={() => "compact-reading"} />);
    await beginCountInIfReady();
    audio.setNow(9.6); frame();
    expect(screen.getByRole("heading", { name: "Reading trial complete" })).toBeTruthy();
    const disclosure = screen.getByText("Native reading diagnostics").closest("details")!;
    expect(disclosure.open).toBe(false);
    const next = screen.getByRole("button", { name: "Try Another" });
    expect(next.closest("details")).toBeNull();
    fireEvent.click(screen.getByText("Native reading diagnostics"));
    expect(disclosure.open).toBe(true);
    expect(screen.getByLabelText("Melody pitch result score")).toBeTruthy();
    fireEvent.click(next);
    await beginCountInIfReady();
    expect(createAudioContext).toHaveBeenCalledTimes(1);
    view.unmount(); expect(audio.close).toHaveBeenCalledTimes(1);
  });
  it("offers an explicit audio continuation using the same pending context and attempt", async () => {
    const audio = fakeAudio(), resume: (() => void)[] = [], activity = vi.fn();
    audio.context.state = "suspended";
    audio.context.resume.mockImplementation(() => new Promise<undefined>(resolve => { resume.push(() => resolve(undefined)); }));
    const createAudioContext = vi.fn(() => audio.context);
    const view = render(<MelodySession createAudioContext={createAudioContext} initialConfig={timedConfig} practiceSessionMode hostedStart onPracticeActivityChange={activity} seedFactory={() => "blocked-audio"} />);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" }));
    await screen.findByRole("button", { name: "Enable audio and continue" });
    expect(activity).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Enable audio and continue" }));
    await act(async () => { audio.context.state = "running"; resume.forEach(resolve => resolve()); });
    await beginCountInIfReady(); expect(createAudioContext).toHaveBeenCalledTimes(1);
    expect(activity).toHaveBeenLastCalledWith(true);
    expect(audio.context.resume).toHaveBeenCalledTimes(2);
    view.unmount(); expect(activity).toHaveBeenLastCalledWith(false);
  });
  it("never auto-starts standalone Melody and cancels a discarded hosted setup", async () => {
    const audio = fakeAudio(), createAudioContext = vi.fn(() => audio.context);
    const view = render(<MelodySession createAudioContext={createAudioContext} initialConfig={timedConfig} hostedStart />);
    await act(async () => { await Promise.resolve(); }); expect(createAudioContext).not.toHaveBeenCalled(); view.unmount();
    const hosted = render(<MelodySession createAudioContext={createAudioContext} initialConfig={timedConfig} practiceSessionMode hostedStart />); hosted.unmount();
    await act(async () => { await Promise.resolve(); }); expect(createAudioContext).not.toHaveBeenCalled();
  });

  it("suppresses setup controls but preserves the hosted Start action", () => {
    const view = render(<MelodySession initialConfig={timedConfig} seedFactory={() => "hosted"} />);
    expect(screen.getByRole("combobox", { name: "Tempo" })).toBeTruthy();
    view.rerender(<MelodySession initialConfig={timedConfig} practiceSessionMode seedFactory={() => "hosted"} />);
    expect(screen.queryByRole("combobox", { name: "Tempo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it("renders hosted Mobile Play inside its owner without local entry or exit controls", () => {
    const { container } = render(<MelodySession hostedPracticePresentation={{ isFocusMode: false, isMobilePlayMode: true, showVirtualKeyboard: true }} initialConfig={timedConfig} practiceSessionMode seedFactory={() => "hosted-mobile"} />);
    const session = container.querySelector("[data-testid='melody-session']")!;
    expect(session.classList.contains("melody-mobile-play")).toBe(true);
    expect(session.classList.contains("mobile-play-mode")).toBe(false);
    expect(session.classList.contains("fixed")).toBe(false);
    expect(screen.queryByRole("button", { name: "Mobile Play" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Exit Mobile Play" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it("hides and restores the hosted keyboard without remounting Melody", () => {
    const presentation = { isFocusMode: true, isMobilePlayMode: false, showVirtualKeyboard: false } as const;
    const seedFactory = vi.fn(() => "hosted-keyboard");
    const view = render(<MelodySession hostedPracticePresentation={presentation} initialConfig={timedConfig} practiceSessionMode seedFactory={seedFactory} />);
    const session = view.container.querySelector("[data-testid='melody-session']")!;
    expect(view.container.querySelector(".melody-keyboard")?.hasAttribute("hidden")).toBe(true);
    view.rerender(<MelodySession hostedPracticePresentation={{ ...presentation, showVirtualKeyboard: true }} initialConfig={timedConfig} practiceSessionMode seedFactory={seedFactory} />);
    expect(view.container.querySelector("[data-testid='melody-session']")).toBe(session);
    expect(view.container.querySelector(".melody-keyboard")?.hasAttribute("hidden")).toBe(false);
    expect(seedFactory).toHaveBeenCalledTimes(1);
  });

  it("generates only the configured first material and consumes configuration only at mount", () => {
    const config: MelodyConfig = { ...timedConfig, staff: "bass", keyId: "d-minor", tempoBpm: 50, measureCount: 2, continuousDurationMinutes: 3 };
    const generate = vi.spyOn(melodyGenerator, "generateMelodyExercise");
    const seedFactory = vi.fn(() => "configured");
    const view = render(<MelodySession initialConfig={config} seedFactory={seedFactory} />);
    expect(generate).toHaveBeenCalledExactlyOnceWith(melodyConfigToSettings(config), "configured");
    for (const [name, value] of [["Staff", "bass"], ["Key", "d-minor"], ["Tempo", "50"], ["Length", "2"], ["Session duration", "3"]]) {
      expect((screen.getByRole("combobox", { name }) as HTMLSelectElement).value).toBe(value);
    }
    expect((screen.getByRole("checkbox", { name: "Continuous Practice" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByText(/Score measure/)).toHaveLength(2);
    expect(screen.getByText("Keyboard 48-60")).toBeTruthy();
    const score = screen.getByText("Score measure 1");
    view.rerender(<MelodySession initialConfig={{ ...config }} seedFactory={seedFactory} />);
    view.rerender(<MelodySession initialConfig={DEFAULT_MELODY_CONFIG} seedFactory={seedFactory} />);
    expect(screen.getByText("Score measure 1")).toBe(score);
    expect(generate).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole("combobox", { name: "Tempo" }), { target: { value: "70" } });
    view.rerender(<MelodySession initialConfig={config} seedFactory={seedFactory} />);
    expect((screen.getByRole("combobox", { name: "Tempo" }) as HTMLSelectElement).value).toBe("70");
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("does not start configured timing/audio until Start and the successful count-in", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    const completed = vi.fn();
    let now = 0;
    render(<MelodySession initialConfig={timedConfig} createAudioContext={createAudioContext} nowMs={() => now} onPracticeTargetReached={completed} />);
    now = 600_000;
    act(() => vi.advanceTimersByTime(600_000));
    expect(createAudioContext).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();
    expect(screen.queryByText(/Time remaining:/)).toBeNull();
    await startTimed();
    expect(screen.getByText(/Time remaining: 1:00/)).toBeTruthy();
    expect(completed).not.toHaveBeenCalled();
  });

  it("commits final in-flight evidence before notifying the latest callback exactly once in Strict Mode", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    let now = 0;
    const oldCallback = vi.fn();
    const order: string[] = [];
    const resultChanged = vi.fn((practiceResult) => {
      if (practiceResult.diagnosticTrials.length > 0) order.push("result");
    });
    const latest = vi.fn(() => {
      order.push("target");
      expect(resultChanged.mock.calls.at(-1)?.[0]).toMatchObject({ diagnosticTrials: [{ originalOrder: 1, retryResults: [] }], interrupted: false });
      expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
      expect(screen.getByText("Diagnostic trial 1 of 1")).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Original Sight Read" })).toBeTruthy();
    });
    const props = { initialConfig: timedConfig, createAudioContext: () => audio.context, nowMs: () => now };
    const view = render(<StrictMode><MelodySession {...props} onPracticeResultChange={resultChanged} onPracticeTargetReached={oldCallback} /></StrictMode>);
    await startTimed();
    view.rerender(<StrictMode><MelodySession {...props} initialConfig={{ ...DEFAULT_MELODY_CONFIG }} onPracticeResultChange={resultChanged} onPracticeTargetReached={latest} /></StrictMode>);
    now = 60_000;
    act(() => vi.advanceTimersByTime(1000));
    expect(latest).not.toHaveBeenCalled();
    expect(screen.getByText("Count-in")).toBeTruthy();
    audio.setNow(3.1);
    frame();
    expect(screen.getByText("Play")).toBeTruthy();
    expect(latest).not.toHaveBeenCalled();
    audio.setNow(20);
    frame();
    frame();
    act(() => vi.advanceTimersByTime(120_000));
    expect(oldCallback).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    expect(order.slice(-2)).toEqual(["result", "target"]);
    view.rerender(<StrictMode><MelodySession {...props} onPracticeResultChange={resultChanged} onPracticeTargetReached={oldCallback} /></StrictMode>);
    expect(oldCallback).not.toHaveBeenCalled();
  });

  it("notifies once when the deadline expires between phrases without generating another", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    let now = 0;
    const completed = vi.fn();
    const seeds = vi.fn(() => "between");
    render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} nowMs={() => now} seedFactory={seeds} onPracticeTargetReached={completed} />);
    await startTimed();
    audio.setNow(20);
    frame();
    expect(completed).not.toHaveBeenCalled();
    now = 60_000;
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText("Diagnostic trial 1 of 1")).toBeTruthy();
    expect(completed).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(completed).toHaveBeenCalledTimes(1);
    expect(seeds).toHaveBeenCalledTimes(1);
  });

  it("supports synchronous continuation from notification and retains original and repair evidence", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    let now = 0;
    const ref = createRef<MelodySessionHandle>();
    const resultChanged = vi.fn();
    const completed = vi.fn(() => {
      expect(screen.getByText("Diagnostic trial 1 of 1")).toBeTruthy();
      expect(ref.current?.continuePractice()).toBe(true);
      expect(ref.current?.continuePractice()).toBe(false);
    });
    render(<MelodySession ref={ref} initialConfig={timedConfig} createAudioContext={() => audio.context} nowMs={() => now} seedFactory={() => "continuation"} onPracticeResultChange={resultChanged} onPracticeTargetReached={completed} />);
    expect(ref.current?.continuePractice()).toBe(false);
    await startTimed();
    now = 60_000;
    audio.setNow(20);
    await act(async () => { frame(); });
    await beginCountInIfReady();
    expect(screen.queryByText(/Time remaining:/)).toBeNull();
    now = 600_000;
    act(() => vi.advanceTimersByTime(120_000));
    audio.setNow(40);
    frame();
    expect(screen.getByText("Diagnostic trial 2 complete")).toBeTruthy();
    expect(screen.queryByText(/Time remaining:/)).toBeNull();
    // Existing continuous-practice interaction advances without host intervention.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try Another" })); });
    await beginCountInIfReady();
    audio.setNow(60);
    frame();
    expect(screen.getByText("Diagnostic trial 3 complete")).toBeTruthy();
    expect(resultChanged.mock.calls.at(-1)?.[0].diagnosticTrials).toHaveLength(3);
    expect(completed).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try Another" })); });
    await beginCountInIfReady();
    // Existing interruption returns to Review, preserving completed trials.
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    expect(screen.getByText("Diagnostic trial 1 of 3")).toBeTruthy();
    const original = screen.getByRole("heading", { name: "Original Sight Read" }).parentElement!.textContent;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retry This Melody" })); });
    await beginCountInIfReady();
    expect(ref.current?.continuePractice()).toBe(false);
    audio.setNow(80);
    frame();
    expect(screen.getByText("Diagnostic trial 1 of 3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Original Sight Read" }).parentElement!.textContent).toBe(original);
    expect(screen.getByRole("heading", { name: "Repair" })).toBeTruthy();
    expect(resultChanged.mock.calls.at(-1)?.[0].diagnosticTrials[0].retryResults).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Original" }));
    fireEvent.click(screen.getByRole("button", { name: "Latest" }));
    await act(async () => { expect(ref.current?.continuePractice()).toBe(true); });
    await beginCountInIfReady();
    audio.setNow(100);
    frame();
    expect(screen.getByText("Diagnostic trial 4 complete")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try Another" })); });
    await beginCountInIfReady();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByText("Diagnostic trial 1 of 4")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Repair" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Original Sight Read" }).parentElement!.textContent).toBe(original);
    expect(resultChanged.mock.calls.at(-1)?.[0].interrupted).toBe(true);
    expect(completed).toHaveBeenCalledTimes(1);
  });

  it("invalidates old timers on Settings and grants a genuinely new timed run one notification", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    let now = 0;
    const completed = vi.fn();
    render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} nowMs={() => now} onPracticeTargetReached={completed} />);
    await startTimed();
    audio.setNow(20);
    frame();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    now = 60_000;
    act(() => vi.advanceTimersByTime(60_000));
    frame();
    expect(completed).not.toHaveBeenCalled();
    await startTimed();
    audio.setNow(40);
    frame();
    now = 119_999;
    act(() => vi.advanceTimersByTime(1000));
    expect(completed).not.toHaveBeenCalled();
    now = 120_000;
    act(() => vi.advanceTimersByTime(1000));
    expect(completed).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "New Timed Session" })); });
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    expect(screen.queryByText(/Time remaining:/)).toBeNull();
    await startTimed();
    expect(screen.getByText(/Time remaining: 1:00/)).toBeTruthy();
    now = 180_000;
    audio.setNow(60);
    frame();
    expect(completed).toHaveBeenCalledTimes(2);
  });

  it("safely lets notification unmount the engine after committed evidence", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    let now = 0;
    const ref = createRef<MelodySessionHandle>();
    const completed = vi.fn();
    function Host() {
      const [active, setActive] = useState(true);
      return active ? <MelodySession ref={ref} initialConfig={timedConfig} createAudioContext={() => audio.context} nowMs={() => now} onPracticeTargetReached={() => {
        expect(screen.getByText("Diagnostic trial 1 of 1")).toBeTruthy();
        completed();
        setActive(false);
      }} /> : <p>Host moved on</p>;
    }
    render(<Host />);
    const handle = ref.current!;
    await startTimed();
    now = 60_000;
    audio.setNow(20);
    frame();
    expect(screen.getByText("Host moved on")).toBeTruthy();
    expect(handle.continuePractice()).toBe(false);
    act(() => vi.advanceTimersByTime(120_000));
    frame();
    expect(completed).toHaveBeenCalledTimes(1);
    expect(audio.close).toHaveBeenCalledTimes(1);
  });

  it("does not notify after unmounting an unfinished run or from non-continuous results", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    let now = 0;
    const completed = vi.fn();
    const view = render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} nowMs={() => now} onPracticeTargetReached={completed} />);
    await startTimed();
    view.unmount();
    now = 60_000;
    audio.setNow(20);
    act(() => vi.advanceTimersByTime(60_000));
    frame();
    expect(completed).not.toHaveBeenCalled();
    const singleAudio = fakeAudio();
    render(<MelodySession initialConfig={DEFAULT_MELODY_CONFIG} createAudioContext={() => singleAudio.context} nowMs={() => now} onPracticeTargetReached={completed} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    singleAudio.setNow(20);
    now = 600_000;
    frame();
    expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
    expect(completed).not.toHaveBeenCalled();
  });

  it("does not start a deadline from an audio startup that resolves after unmount", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const audio = fakeAudio();
    audio.context.state = "suspended";
    let resume!: (value: undefined) => void;
    audio.context.resume.mockImplementation(() => new Promise<undefined>((resolve) => { resume = resolve; }));
    const completed = vi.fn();
    const view = render(<MelodySession initialConfig={timedConfig} createAudioContext={() => audio.context} onPracticeTargetReached={completed} />);
    await startTimed();
    expect(screen.queryByText(/Time remaining:/)).toBeNull();
    view.unmount();
    await act(async () => { resume(undefined); });
    act(() => vi.advanceTimersByTime(600_000));
    frame();
    expect(completed).not.toHaveBeenCalled();
    expect(audio.nodes.every((node) => node.stop.mock.calls.length > 0)).toBe(true);
  });

  it("shows defaults, generated notation, one keyboard, and changes settings", () => {
    const generate = vi.spyOn(melodyGenerator, "generateMelodyExercise");
    render(<MelodySession seedFactory={() => "seed"} />);
    expect(generate).toHaveBeenCalledExactlyOnceWith(DEFAULT_MELODY_SETTINGS, "seed");
    expect((screen.getByRole("combobox", { name: "Staff" }) as HTMLSelectElement).value).toBe("treble");
    expect((screen.getByRole("combobox", { name: "Tempo" }) as HTMLSelectElement).value).toBe("60");
    expect(screen.getAllByText(/Score measure/)).toHaveLength(1);
    expect(screen.getByText("Keyboard 60-72")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Staff" }), { target: { value: "bass" } });
    expect(screen.getByText("Keyboard 48-60")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Length" }), { target: { value: "2" } });
    expect(screen.getAllByText(/Score measure/)).toHaveLength(2);
    expect(screen.getByText("Measure 1 of 2")).toBeTruthy();
  });

  it("keeps Continuous Practice optional with a five-minute default", () => {
    render(<MelodySession seedFactory={() => "seed"} />);
    const continuous = screen.getByRole("checkbox", {
      name: "Continuous Practice",
    });
    expect((continuous as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Session duration" })).toBeNull();

    fireEvent.click(continuous);
    const duration = screen.getByRole("combobox", { name: "Session duration" });
    expect((duration as HTMLSelectElement).value).toBe("5");
    expect([...duration.querySelectorAll("option")].map(({ value }) => value)).toEqual(["1", "2", "3", "5"]);
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it("keeps authored measure one during count-in, ignores prep input, and accepts the first target downbeat", async () => {
    const audio = fakeAudio();
    const target = generateMelodyExercise(DEFAULT_MELODY_SETTINGS, "lead-in-boundary");
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "lead-in-boundary"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });

    expect(screen.getByText("Count-in")).toBeTruthy();
    expect(screen.queryByText("Preparatory rest region")).toBeNull();
    expect(screen.getByText("Score measure 1")).toBeTruthy();
    expect(screen.getByText("Score measure 1").getAttribute("data-offset")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Melody Results" })).toBeNull();
    act(() => midi.options?.onNotePlayed?.(target.expectedAttacks[0]!.midiNumber));
    expect(screen.queryByText(/Input:/)).toBeNull();

    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByText("Play")).toBeTruthy();
    expect(screen.getByText("Score measure 1")).toBeTruthy();
    act(() => midi.options?.onNotePlayed?.(target.expectedAttacks[0]!.midiNumber));
    audio.setNow(10);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    const details = screen.getByLabelText("Pitch result details").querySelectorAll("li");
    expect(details[0]?.textContent).toMatch(/correct/);
    expect(screen.getByText(/Extra: 0/)).toBeTruthy();
  });

  it("does not count attacks during any of the three preparatory beats", async () => {
    const audio = fakeAudio();
    const target = generateMelodyExercise(DEFAULT_MELODY_SETTINGS, "early-first-note");
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "early-first-note"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    for (const time of [0.1, 1.1, 2.1, 3.099]) {
      audio.setNow(time); frame();
      act(() => midi.options?.onNotePlayed?.(target.expectedAttacks[0]!.midiNumber));
      expect(screen.queryByText(/Input: MIDI/)).toBeNull();
    }
    audio.setNow(10); frame();
    expect(screen.getByText(/Missed: \d+/).textContent).toContain(`Missed: ${target.expectedAttacks.length}`);
    expect(screen.getByText(/Extra: 0/)).toBeTruthy();
  });

  it("starts the timed diagnostic at the first count-in and advances without Retry Same", async () => {
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    let nowMs = 10_000;
    render(<MelodySession createAudioContext={createAudioContext} nowMs={() => nowMs} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), {
      target: { value: "1" },
    });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(screen.getByText(/Time remaining: 1:00/)).toBeTruthy();
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByText(/Diagnostic trial 1 complete/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry Same" })).toBeNull();
    nowMs = 20_000;
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    await beginCountInIfReady();
    expect(screen.queryByRole("button", { name: "Ready — Begin Count-in" })).toBeNull();
    expect(createAudioContext).toHaveBeenCalledTimes(1);
  });

  it("finishes an in-flight trial after the deadline and retains it", async () => {
    const audio = fakeAudio();
    let nowMs = 0;
    render(<MelodySession createAudioContext={() => audio.context} nowMs={() => nowMs} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    nowMs = 60_001;
    expect(screen.getByText("Count-in")).toBeTruthy();
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
    expect(screen.getByText("1", { selector: "strong" })).toBeTruthy();
  });

  it("prevents a new diagnostic trial when the deadline expires on results", async () => {
    const audio = fakeAudio();
    let nowMs = 0;
    const seedFactory = vi.fn(() => "seed");
    const completed = vi.fn();
    render(<MelodySession createAudioContext={() => audio.context} nowMs={() => nowMs} seedFactory={seedFactory} onPracticeTargetReached={completed} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    nowMs = 60_000;
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
    expect(seedFactory).toHaveBeenCalledTimes(1);
    expect(completed).toHaveBeenCalledTimes(1);
  });

  it("gives a new timed session a fresh deadline based on its own first count-in", async () => {
    const audio = fakeAudio();
    let nowMs = 10_000;
    const seedFactory = vi.fn(() => `seed-${seedFactory.mock.calls.length + 1}`);
    render(<MelodySession createAudioContext={() => audio.context} nowMs={() => nowMs} seedFactory={seedFactory} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(20);
    nowMs = 70_000;
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();

    nowMs = 100_000;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "New Timed Session" })); });
    expect(screen.queryByText(/Time remaining:/)).toBeNull();
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    await startTimed();
    expect(screen.getByText(/Time remaining: 1:00/)).toBeTruthy();
    audio.setNow(40);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    nowMs = 159_999;
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    await beginCountInIfReady();
    expect(seedFactory).toHaveBeenCalledTimes(3);
  });

  it("moves to the next diagnostic trial needing review and exits Review through Settings", async () => {
    const audio = fakeAudio();
    let nowMs = 0;
    const seeds = ["first-review", "second-review"];
    render(<MelodySession createAudioContext={() => audio.context} nowMs={() => nowMs} seedFactory={() => seeds.shift() ?? "later"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    nowMs = 1_000;
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    await beginCountInIfReady();
    nowMs = 60_000;
    audio.setNow(40);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    expect(screen.getByText("Diagnostic trial 1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next trial needing pitch review" }));
    expect(screen.getByText("Diagnostic trial 2 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Timed Melody Session Review" })).toBeNull();
  });

  it("prepares Try Another with a fresh exercise and the same AudioContext", async () => {
    const seeds = ["first", "second"];
    const seedFactory = vi.fn(() => seeds.shift() ?? "later");
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    render(<MelodySession createAudioContext={createAudioContext} seedFactory={seedFactory} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    const firstScore = screen.getByText("Score measure 1");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    await beginCountInIfReady();
    expect(screen.getByText("Score measure 1")).not.toBe(firstScore);
    expect(seedFactory).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: /Start (Session|Exercise)/ })).toBeNull();
    expect(createAudioContext).toHaveBeenCalledTimes(1);
  });

  it("routes an imperfect timed diagnostic pedal press into a fresh trial", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    act(() => midi.options?.onSustainPedalChanged?.(true));
    await beginCountInIfReady();
    expect(screen.getByText(/Trials completed: 1/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ready — Begin Count-in" })).toBeNull();
  });

  it("preserves completed diagnostic trials and enters an interrupted summary when hidden", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    await waitFor(() => expect(screen.getByText(/Trials completed: 1/)).toBeTruthy());

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("heading", { name: "Session interrupted" })).toBeTruthy();
    expect(screen.getAllByText(/Completed trials were preserved/)).toHaveLength(2);
    expect(screen.getByText("1", { selector: "strong" })).toBeTruthy();
  });

  it("resets attempt source locking between Continuous Practice attempts", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    act(() => midi.options?.onNotePlayed?.(60));
    expect(screen.getByText(/Input: MIDI/)).toBeTruthy();
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    await beginCountInIfReady();
    expect(screen.queryByText(/Input:/)).toBeNull();
    audio.setNow(23.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.getByText(/Input: On-screen keyboard/)).toBeTruthy();
  });

  it("retries the exact retained trial without a timer or new seed and pins mastery in Review", async () => {
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    const seedFactory = vi.fn(() => "review-retry-seed");
    let nowMs = 0;
    render(<MelodySession createAudioContext={createAudioContext} nowMs={() => nowMs} seedFactory={seedFactory} />);
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    nowMs = 60_000;
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
    expect(screen.queryByText(/Time remaining/)).toBeNull();
    expect(screen.queryByText(/Keyboard /)).toBeNull();
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    act(() => midi.options?.onSustainPedalChanged?.(true));
    act(() => midi.options?.onSustainPedalChanged?.(false));
    expect(screen.getByRole("heading", { name: "Timed Melody Session Review" })).toBeTruthy();
    expect(createAudioContext).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry This Melody" }));
    await beginCountInIfReady();
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
    expect(seedFactory).toHaveBeenCalledTimes(1);
    audio.setNow(40);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByText("Original + 1 retry")).toBeTruthy();
    expect(screen.getByText("Needs pitch review", { selector: "p" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Trial 1 result" }));

    fireEvent.click(screen.getByRole("button", { name: "Retry This Melody" }));
    await beginCountInIfReady();
    const retainedExercise = generateMelodyExercise(DEFAULT_MELODY_SETTINGS, "review-retry-seed");
    for (const attack of getMelodyTimedExpectedAttacks(retainedExercise)) {
      audio.setNow(43.1 + attack.expectedTimeSeconds);
      act(() => midi.options?.onNotePlayed?.(attack.midiNumber));
    }
    audio.setNow(60);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    expect(screen.getByText("Original + 2 retries")).toBeTruthy();
    expect(screen.getByText("Pitch mastered on a retry", { selector: "p" })).toBeTruthy();
    expect(screen.getByText(/Repair complete/)).toBeTruthy();
    expect(screen.getByText("Pitch mastered on all diagnostic trials")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry This Melody" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(screen.queryByText(/Keyboard /)).toBeNull();
    expect(seedFactory).toHaveBeenCalledTimes(1);
    expect(createAudioContext).toHaveBeenCalledTimes(1);
  });

  it("resets a diagnostic MIDI lock so a Review retry can lock to the virtual keyboard", async () => {
    const audio = fakeAudio();
    let nowMs = 0;
    render(<MelodySession createAudioContext={() => audio.context} nowMs={() => nowMs} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    act(() => midi.options?.onNotePlayed?.(60));
    expect(screen.getByText(/Input: MIDI/)).toBeTruthy();
    nowMs = 60_000;
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Retry This Melody" }));
    await beginCountInIfReady();
    audio.setNow(23.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.getByText(/Input: On-screen keyboard/)).toBeTruthy();
    act(() => midi.options?.onNotePlayed?.(60));
    expect(screen.getByText(/Input: On-screen keyboard/)).toBeTruthy();
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
    audio.setNow(40);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.queryByText(/Keyboard /)).toBeNull();
  });

  it("resets a diagnostic virtual lock so a Review retry can lock to MIDI", async () => {
    const audio = fakeAudio();
    let nowMs = 0;
    render(<MelodySession createAudioContext={() => audio.context} nowMs={() => nowMs} seedFactory={() => "seed"} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Continuous Practice" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Session duration" }), { target: { value: "1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.getByText(/Input: On-screen keyboard/)).toBeTruthy();
    nowMs = 60_000;
    audio.setNow(20);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Retry This Melody" }));
    await beginCountInIfReady();
    audio.setNow(23.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    act(() => midi.options?.onNotePlayed?.(60));
    expect(screen.getByText(/Input: MIDI/)).toBeTruthy();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.getByText(/Input: MIDI/)).toBeTruthy();
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
  });

  it("keeps one keyboard and count guide with both authoritative measures visible before playing", () => {
    const { container } = render(<MelodySession seedFactory={() => "seed"} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Length" }), { target: { value: "2" } });
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
    expect(screen.getAllByText(/Score measure/)).toHaveLength(2);
    const scroll = container.querySelector(".melody-score-scroll");
    expect(screen.getByText("Measure 1 of 2")).toBeTruthy();
    expect(screen.getByText("Measure 2 of 2")).toBeTruthy();
    expect(screen.getByText("Score measure 2").closest("figure")?.getAttribute("data-measure-role")).toBe("upcoming");
    expect(screen.getByLabelText("Melody exercise score and preparatory lead-in").tabIndex).toBe(0);
    expect(scroll?.querySelectorAll(".melody-score-track")).toHaveLength(0);
    expect(scroll?.querySelectorAll('[aria-label="Count guide"]')).toHaveLength(1);
  });

  it("enters and exits Mobile Play in setup without regenerating or duplicating practice UI", async () => {
    const seedFactory = vi.fn(() => "stable-seed");
    render(<MelodySession seedFactory={seedFactory} />);

    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));

    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
    expect(screen.getAllByText("Score measure 1")).toHaveLength(1);
    expect(screen.getAllByLabelText("Count guide")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Tempo" })).toBeTruthy();
    expect(seedFactory).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mobile Play" })));
    expect(seedFactory).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
  });

  it("preserves count-in, one AudioContext, and the active clock across Mobile Play", async () => {
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    render(<MelodySession createAudioContext={createAudioContext} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });

    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    expect(screen.getByText("Count-in")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    expect(screen.getByText("Count-in")).toBeTruthy();
    expect(createAudioContext).toHaveBeenCalledTimes(1);

    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByText(/^Play/)).toBeTruthy();
    expect(createAudioContext).toHaveBeenCalledTimes(1);
  });

  it("preserves the performing recorder and MIDI source lock across entry and exit", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    act(() => midi.options?.onNotePlayed?.(60));
    expect(screen.getByText(/Input: MIDI/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.getByText(/Input: MIDI/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    act(() => midi.options?.onNotePlayed?.(60));

    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
  });

  it("preserves a virtual source lock across Mobile Play", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.getByText(/Input: On-screen keyboard/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    act(() => midi.options?.onNotePlayed?.(60));
    expect(screen.getByText(/Input: On-screen keyboard/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Exit Mobile Play" }));
    expect(screen.getAllByText(/Keyboard /)).toHaveLength(1);
  });

  it("keeps Mobile Play active through results and result actions", async () => {
    const seeds = ["first", "second"];
    const seedFactory = vi.fn(() => seeds.shift() ?? "later");
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={seedFactory} />);
    fireEvent.click(screen.getByRole("button", { name: "Mobile Play" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());

    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Pitch results on the staff" })).toHaveLength(1);
    expect(screen.getByLabelText("Melody pitch result score").tabIndex).toBe(0);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Melody results" }));
    const resultActions = screen.getByRole("group", {
      name: "Melody primary result actions",
    });
    expect(resultActions.parentElement?.className).toContain(
      "melody-result-legend-row",
    );
    expect(
      screen.getByLabelText("Pitch result legend").parentElement,
    ).toBe(resultActions.parentElement);
    expect(
      screen.getByRole("button", { name: "Settings" }).closest("header")
        ?.className,
    ).toContain("melody-result-header");
    expect(screen.getAllByRole("button", { name: "Retry Same" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Try Another" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Settings" })).toHaveLength(1);
    expect(screen.getAllByLabelText("Melody pitch result score")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry Same" }));
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(seedFactory).toHaveBeenCalledTimes(1);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(17.2);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(seedFactory).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("combobox", { name: "Tempo" })).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(25.8);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("button", { name: "Exit Mobile Play" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Tempo" })).toBeTruthy();
  });

  it("requires a release after carrying sustain into results, then routes one fresh down", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    act(() => midi.options?.onSustainPedalChanged?.(true));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();

    act(() => midi.options?.onSustainPedalChanged?.(true));
    expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
    act(() => midi.options?.onSustainPedalChanged?.(false));
    act(() => midi.options?.onSustainPedalChanged?.(true));
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it.each([true, false])("restores the physical pedal state (%s) on return without acting on a snapshot", async downOnReturn => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    act(() => midi.options?.onSustainPedalChanged?.(true));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    act(() => {
      midi.options?.onOwnershipChange?.(false);
      midi.options?.onOwnershipChange?.(true);
      midi.options?.onSustainPedalSnapshot?.(downOnReturn);
    });
    expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
    if (downOnReturn) {
      act(() => midi.options?.onSustainPedalChanged?.(true));
      expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
      act(() => midi.options?.onSustainPedalChanged?.(false));
    }
    act(() => midi.options?.onSustainPedalChanged?.(true));
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it("preserves exercise and lazy AudioContext ownership across resize", async () => {
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    render(<MelodySession createAudioContext={createAudioContext} seedFactory={() => "stable"} />);
    const scoreBefore = screen.getByText("Score measure 1");
    fireEvent(window, new Event("resize"));
    expect(screen.getByText("Score measure 1")).toBe(scoreBefore);
    expect(createAudioContext).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    fireEvent(window, new Event("resize"));
    expect(createAudioContext).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Count-in")).toBeTruthy();
  });
  it("follows both authored measures without regenerating, restarting audio or publishing premature results", async () => {
    const audio = fakeAudio(), seedFactory = vi.fn(() => "two-measure-follow"), createAudioContext = vi.fn(() => audio.context), results = vi.fn();
    const config = { ...timedConfig, measureCount: 2 as const };
    const exercise = generateMelodyExercise(melodyConfigToSettings(config), "two-measure-follow");
    const view = render(<MelodySession initialConfig={config} createAudioContext={createAudioContext} seedFactory={seedFactory} onPracticeResultChange={results} />);
    const first = screen.getByText("Score measure 1"), next = screen.getByText("Score measure 2");
    expect(first.getAttribute("data-offset")).toBeNull(); expect(next.getAttribute("data-offset")).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(view.container.querySelector('[data-active-display-measure="1"]')).not.toBeNull();
    expect(screen.getByText("Score measure 1")).toBe(first); expect(screen.getByText("Score measure 2")).toBe(next);
    expect(next.getAttribute("data-offset")).toBeNull();
    results.mockClear(); audio.setNow(3.1); frame();
    expect(view.container.querySelector('[data-active-display-measure="1"]')).not.toBeNull();
    act(() => midi.options?.onNotePlayed?.(exercise.expectedAttacks[0]!.midiNumber));
    const sourceBefore = screen.getByText(/Input: MIDI/); fireEvent(window, new Event("resize"));
    audio.setNow(7.4); frame();
    expect(view.container.querySelector('[data-active-display-measure="2"]')).not.toBeNull();
    expect(screen.getByText("Score measure 1")).toBe(first); expect(screen.getByText("Score measure 2")).toBe(next);
    expect(first.getAttribute("data-offset")).toBeNull(); expect(next.getAttribute("data-offset")).not.toBeNull();
    expect(first.closest("figure")?.getAttribute("data-measure-role")).toBe("completed");
    expect(next.closest("figure")?.getAttribute("data-measure-role")).toBe("current");
    expect(screen.getByText(/Input: MIDI/)).toBe(sourceBefore); expect(results).not.toHaveBeenCalled();
    expect(seedFactory).toHaveBeenCalledTimes(1); expect(createAudioContext).toHaveBeenCalledTimes(1);
    audio.setNow(11.8); frame();
    expect(screen.getByText("Melody results")).toBeTruthy(); expect(results).toHaveBeenCalled();
    expect(view.container.querySelector('.melody-active-score')).toBeNull();
  });

  it.each(["count-in", "performing"] as const)("aborts without scoring when hidden during %s", async (phase) => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    if (phase === "performing") {
      audio.setNow(3.1);
      act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    }
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("status").textContent).toContain("no longer active");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByText(/Exercise stopped because Prelude was no longer active/)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Melody results" })).toBeNull();
    expect(audio.close).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it("aborts safely while audio startup is pending", async () => {
    const audio = fakeAudio();
    let resolveResume: (() => void) | undefined;
    audio.context.state = "suspended";
    audio.context.resume.mockImplementation(() => new Promise<undefined>((resolve) => { resolveResume = () => resolve(undefined); }));
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    act(() => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(screen.getByText("Starting audio…")).toBeTruthy();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("status").textContent).toContain("no longer active");
    expect(screen.queryByRole("alert")).toBeNull();
    resolveResume?.();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    expect(audio.nodes.every(({ stop }) => stop.mock.calls.length >= 2)).toBe(true);
  });

  it("ignores visibility changes during setup and results and removes its listener on unmount", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const audio = fakeAudio();
    const view = render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
    view.unmount();
    expect(add.mock.calls.some(([type]) => type === "visibilitychange")).toBe(true);
    expect(remove.mock.calls.some(([type]) => type === "visibilitychange")).toBe(true);
    add.mockRestore();
    remove.mockRestore();
  });

  it("starts explicitly, samples authoritative clock, records continuously, and presents results", async () => {
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    expect(audio.context.createOscillator).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(screen.getByText("Count-in")).toBeTruthy();
    act(() => midi.options?.onNotePlayed?.(60));
    audio.setNow(3.1);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(screen.getByText(/^Play/)).toBeTruthy();
    act(() => midi.options?.onNotePlayed?.(60));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Virtual note" }));
    expect(screen.queryByText(/wrong|incorrect/i)).toBeNull();
    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Melody results" }));
    expect(screen.getByRole("heading", { name: "Pitch" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Movement" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Timing" })).toBeTruthy();
    expect(screen.getByLabelText("Pitch result legend").textContent).toBe("CorrectMissedWrong pitch");
    expect(screen.getByText("The staff below shows pitch results. Timing is scored separately.")).toBeTruthy();
    expect(screen.getByLabelText("Pitch result details").querySelectorAll("li").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Keyboard 60-72/)).toBeNull();
  });

  it("keeps Retry Same notation and gives Try Another a fresh seed", async () => {
    const seeds = ["same", "different"];
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => seeds.shift() ?? "later"} />);
    const firstScore = screen.getByText("Score measure 1").getAttribute("data-staff");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(9.6);
    act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
    fireEvent.click(screen.getByRole("button", { name: "Retry Same" }));
    expect(screen.getByText("Score measure 1").getAttribute("data-staff")).toBe(firstScore);
  });

  it.each([
    ["standalone", undefined],
    ["hosted", { isFocusMode: true, isMobilePlayMode: false, showVirtualKeyboard: false }],
  ] as const)("brings replacement notation into view in %s presentation", async (_label, hostedPracticePresentation) => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
    const seeds = ["first", "replacement"];
    const audio = fakeAudio();
    render(<MelodySession createAudioContext={() => audio.context} hostedPracticePresentation={hostedPracticePresentation} seedFactory={() => seeds.shift() ?? "later"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    audio.setNow(9.6);
    frame();
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: "nearest", inline: "nearest" });
    expect(screen.getByLabelText("Melody exercise score and preparatory lead-in")).toBeTruthy();
  });

  it("reports audio startup failure without entering performance", async () => {
    render(<MelodySession createAudioContext={() => { throw new Error("no audio"); }} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(screen.getByRole("alert").textContent).toContain("couldn't start");
    expect(screen.getByRole("button", { name: "Ready — Begin Count-in" })).toBeTruthy();
  });

  it("cancels scheduled audio on unmount", async () => {
    const audio = fakeAudio();
    const view = render(<MelodySession createAudioContext={() => audio.context} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    view.unmount();
    expect(audio.nodes.every(({ stop }) => stop.mock.calls.length >= 2)).toBe(true);
    expect(audio.close).toHaveBeenCalledTimes(1);
  });

  it("lazily creates one context and reuses it for Retry Same, Try Another, and Settings starts", async () => {
    const audio = fakeAudio();
    const createAudioContext = vi.fn(() => audio.context);
    render(<MelodySession createAudioContext={createAudioContext} seedFactory={() => "seed"} />);
    expect(createAudioContext).not.toHaveBeenCalled();

    const startAndComplete = async () => {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
      audio.setNow(9.6);
      act(() => (globalThis as typeof globalThis & { runMelodyFrame: () => void }).runMelodyFrame());
      expect(screen.getByRole("heading", { name: "Melody results" })).toBeTruthy();
    };

    await startAndComplete();
    expect(createAudioContext).toHaveBeenCalledTimes(1);
    expect(audio.close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry Same" }));
    audio.setNow(0);
    await startAndComplete();
    fireEvent.click(screen.getByRole("button", { name: "Try Another" }));
    audio.setNow(0);
    await startAndComplete();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    audio.setNow(0);
    await startAndComplete();
    expect(createAudioContext).toHaveBeenCalledTimes(1);
    expect(audio.close).not.toHaveBeenCalled();
    expect(audio.nodes.some(({ stop }) => stop.mock.calls.length >= 2)).toBe(true);
  });

  it("retries context creation after the factory itself fails", async () => {
    const audio = fakeAudio();
    const createAudioContext = vi.fn()
      .mockImplementationOnce(() => { throw new Error("creation failed"); })
      .mockImplementationOnce(() => audio.context);
    render(<MelodySession createAudioContext={createAudioContext} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(screen.getByRole("alert")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(createAudioContext).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Count-in")).toBeTruthy();
  });

  it("reuses a created context after clock startup fails", async () => {
    const audio = fakeAudio();
    let failScheduling = true;
    audio.context.createOscillator.mockImplementation(() => {
      if (failScheduling) { failScheduling = false; throw new Error("schedule failed"); }
      const node = { frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), type: "sine" as OscillatorType };
      audio.nodes.push(node); return node;
    });
    const createAudioContext = vi.fn(() => audio.context);
    render(<MelodySession createAudioContext={createAudioContext} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(screen.getByRole("alert")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(createAudioContext).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Count-in")).toBeTruthy();
  });

  it("contains synchronous and asynchronous context close failures on unmount", async () => {
    const asyncAudio = fakeAudio();
    asyncAudio.close.mockRejectedValueOnce(new Error("close rejected"));
    const asyncView = render(<MelodySession createAudioContext={() => asyncAudio.context} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(() => asyncView.unmount()).not.toThrow();

    const syncAudio = fakeAudio();
    syncAudio.context.close = vi.fn(() => { throw new Error("close threw"); });
    const syncView = render(<MelodySession createAudioContext={() => syncAudio.context} seedFactory={() => "seed"} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ready — Begin Count-in" })); });
    expect(() => syncView.unmount()).not.toThrow();
  });
});
