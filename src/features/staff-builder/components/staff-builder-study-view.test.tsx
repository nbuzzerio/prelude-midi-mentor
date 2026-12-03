import { Stave } from "vexflow";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffBuilderScore } from "../staff-builder-types";
import { StaffBuilderStudyView } from "./staff-builder-study-view";
import { ALL_STAFF_BUILDER_ANNOTATION_LAYERS, type StaffBuilderAnnotationLayer } from "../staff-builder-annotation-layers";

const score: StaffBuilderScore = {
  schemaVersion: 4, annotations: [{ id: "ignored", kind: "study-note", anchor: { kind: "measure", measureId: "m0" }, text: "Not in Phase 5A" }], id: "study", title: "Clean Study", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  tempoBpm: 100, initialKeySignatureId: "c-major", initialTimeSignature: "4/4", ties: [],
  measures: Array.from({ length: 4 }, (_value, index) => ({ id: `m${index}`, events: [] })),
};

let resize: ((width: number) => void) | null = null;
let observed: Element | null = null;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) { this.callback = callback; resize = (width) => this.callback([{ target: observed!, contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
    observe(target: Element) { observed = target; }
    disconnect() { observed = null; }
  });
});
afterEach(() => { cleanup(); resize = null; observed = null; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("StaffBuilderStudyView", () => {
  const viewProps = { visibleAnnotationLayers: ALL_STAFF_BUILDER_ANNOTATION_LAYERS, onLayerVisibilityChange: vi.fn(), onShowAllAnnotationLayers: vi.fn(), onHideAllAnnotationLayers: vi.fn() };
  it("dismisses Print before Study View and returns to its Print button", () => {
    const exit = vi.fn();
    render(<StaffBuilderStudyView {...viewProps} onExit={exit} score={score} />);
    const print = screen.getByRole("button", { name: "Print / Save PDF" });
    print.focus();
    fireEvent.click(print);
    const dialog = screen.getByRole("dialog", { name: "Print / Save PDF" });
    expect(document.activeElement).toBe(within(dialog).getByRole("heading"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(print);
    fireEvent.keyDown(print, { key: "Escape" });
    expect(exit).toHaveBeenCalledOnce();
  });

  it("keeps the print document through print and removes it on afterprint", () => {
    vi.useFakeTimers();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<StaffBuilderStudyView {...viewProps} onExit={vi.fn()} score={score} />);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Print / Save PDF" }));
    expect(document.querySelector(".staff-builder-print-document")).toBeTruthy();
    act(() => vi.advanceTimersByTime(0));
    expect(print).toHaveBeenCalledOnce();
    expect(document.querySelector(".staff-builder-print-document")).toBeTruthy();
    act(() => window.dispatchEvent(new Event("afterprint")));
    expect(document.querySelector(".staff-builder-print-document")).toBeNull();
    vi.useRealTimers();
  });

  it("falls back when afterprint is absent and supports a later print", () => {
    vi.useFakeTimers();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const { unmount } = render(<StaffBuilderStudyView {...viewProps} onExit={vi.fn()} score={score} />);
    const startPrint = () => { fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" })); fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Print / Save PDF" })); };
    startPrint();
    act(() => vi.advanceTimersByTime(12_000));
    expect(document.querySelector(".staff-builder-print-document")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(print).toHaveBeenCalledOnce();
    expect(document.querySelector(".staff-builder-print-document")).toBeNull();
    startPrint();
    act(() => vi.advanceTimersByTime(0));
    expect(print).toHaveBeenCalledTimes(2);
    unmount();
    act(() => vi.runOnlyPendingTimers());
    vi.useRealTimers();
  });
  it("renders lyric cues in Study View without annotation markers", () => {
    const event = { id: "event", kind: "notes" as const, staff: "treble" as const, startTick: 0, rhythm: { status: "final" as const, duration: "whole" as const }, pitches: [{ id: "pitch", midiNumber: 60, letter: "C" as const, accidental: "natural" as const, octave: 4 }] };
    const lyricScore = { ...score, measures: [{ id: "m0", events: [event] }], annotations: [{ id: "lyric", kind: "lyric-cue" as const, anchor: { kind: "event" as const, eventId: "event" }, text: "Bells" }] };
    const { container } = render(<StaffBuilderStudyView {...viewProps} onExit={vi.fn()} score={lyricScore} />);
    act(() => resize?.(700));
    expect([...container.querySelectorAll("svg text")].some(({ textContent }) => textContent === "Bells")).toBe(true);
    expect(container.querySelector('[data-annotation-kind="lyric-cue"]')).toBeNull();
    expect(container.querySelector("[data-staff-builder-score-semantics]")?.textContent?.match(/Lyric cue: Bells/g)).toHaveLength(1);
  });
  it("owns responsive layout from its labelled scroll viewport and ignores zero width", () => {
    const before = JSON.stringify(score);
    render(<StaffBuilderStudyView {...viewProps} onExit={vi.fn()} score={score} />);
    const viewport = screen.getByLabelText("Clean Study Study View score, scroll to explore");
    expect(observed).toBe(viewport);
    expect(viewport.getAttribute("tabindex")).toBe("0");
    act(() => resize?.(360));
    const narrowSystems = document.querySelectorAll("[data-staff-builder-system]").length;
    expect(narrowSystems).toBeGreaterThan(1);
    act(() => resize?.(0));
    expect(document.querySelectorAll("[data-staff-builder-system]")).toHaveLength(narrowSystems);
    act(() => resize?.(1100));
    expect(document.querySelectorAll("[data-staff-builder-system]").length).toBeLessThan(narrowSystems);
    expect(screen.getByRole("button", { name: /Study Note, Measure 1, measure/ })).toBeTruthy();
    expect(JSON.stringify(score)).toBe(before);
  });

  it("is read-only, accessible, and exits by button or Escape", () => {
    const exit = vi.fn();
    const { container } = render(<StaffBuilderStudyView {...viewProps} onExit={exit} score={score} />);
    act(() => resize?.(700));
    expect(screen.getByRole("heading", { name: "Clean Study", level: 1 })).toBeTruthy();
    const button = screen.getByRole("button", { name: "Exit Study View" });
    expect(document.activeElement).toBe(button);
    expect(container.querySelectorAll("[data-staff-builder-score-semantics]")).toHaveLength(1);
    expect([...container.querySelectorAll("svg")].every((svg) => svg.getAttribute("aria-hidden") === "true" && svg.getAttribute("focusable") === "false")).toBe(true);
    expect(screen.getByText("Not in Phase 5A")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /play|annotation|zoom|full screen/i })).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(exit).toHaveBeenCalledOnce();
    fireEvent.click(button);
    expect(exit).toHaveBeenCalledTimes(2);
  });

  it("offers independent annotation layers plus Show All and Hide All without mutating score", () => {
    const before = JSON.stringify(score);
    const change = vi.fn();
    const show = vi.fn();
    const hide = vi.fn();
    render(<StaffBuilderStudyView {...viewProps} onHideAllAnnotationLayers={hide} onLayerVisibilityChange={change} onShowAllAnnotationLayers={show} onExit={vi.fn()} score={score} />);
    act(() => resize?.(700));
    fireEvent.click(screen.getByLabelText("Study Notes"));
    fireEvent.click(screen.getByRole("button", { name: "Show All" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide All" }));
    expect(change).toHaveBeenCalledWith("study-notes", false);
    expect(show).toHaveBeenCalledOnce();
    expect(hide).toHaveBeenCalledOnce();
    expect(containerSemanticTrees()).toBe(1);
    expect(screen.getByRole("heading", { name: "Study annotations" })).toBeTruthy();
    expect(JSON.stringify(score)).toBe(before);
  });

  it("keeps selection when unrelated layers hide and clears it only with its own layer", () => {
    function LayerHarness() {
      const [layers, setLayers] = useState<ReadonlySet<StaffBuilderAnnotationLayer>>(() => new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS));
      const change = (layer: StaffBuilderAnnotationLayer, visible: boolean) => setLayers((current) => { const next = new Set(current); if (visible) next.add(layer); else next.delete(layer); return next; });
      return <StaffBuilderStudyView onExit={vi.fn()} onHideAllAnnotationLayers={() => setLayers(new Set())} onLayerVisibilityChange={change} onShowAllAnnotationLayers={() => setLayers(new Set(ALL_STAFF_BUILDER_ANNOTATION_LAYERS))} score={score} visibleAnnotationLayers={layers} />;
    }
    render(<LayerHarness />);
    act(() => resize?.(700));
    const marker = screen.getByRole("button", { name: /Study Note, Measure 1, measure/ });
    fireEvent.click(marker);
    expect(marker.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByLabelText("Bookmarks"));
    expect(marker.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByLabelText("Practice Marks"));
    expect(marker.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByLabelText("Study Notes"));
    expect(screen.queryByRole("button", { name: /Study Note, Measure 1, measure/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show All" }));
    expect(screen.getByRole("button", { name: /Study Note, Measure 1, measure/ }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Hide All" }));
    expect(screen.queryByRole("button", { name: /Study Note, Measure 1, measure/ })).toBeNull();
  });
});

function containerSemanticTrees() {
  return document.querySelectorAll("[data-staff-builder-score-semantics]").length;
}

it("shows authored clef changes through the shared Study View system renderer", () => {
  const current: StaffBuilderScore = { ...score, measures: score.measures.map((measure, i) => ({ ...measure, ...(i === 1 ? { clefChanges: { bass: "treble" as const } } : {}) })) };
  const draws = vi.spyOn(Stave.prototype, "draw");
  const { container } = render(<StaffBuilderStudyView visibleAnnotationLayers={ALL_STAFF_BUILDER_ANNOTATION_LAYERS} onLayerVisibilityChange={vi.fn()} onShowAllAnnotationLayers={vi.fn()} onHideAllAnnotationLayers={vi.fn()} onExit={vi.fn()} score={current} />);
  act(() => resize?.(1100));
  expect(draws.mock.instances.some((stave) => (stave as Stave).getClef() === "treble")).toBe(true);
  expect(draws.mock.instances.slice(-8).filter((_stave, i) => i % 2 === 1).map((stave) => (stave as Stave).getClef())).toEqual(["bass", "treble", "treble", "treble"]);
  expect(container.querySelectorAll(".vf-clef")).toHaveLength(3);
});
