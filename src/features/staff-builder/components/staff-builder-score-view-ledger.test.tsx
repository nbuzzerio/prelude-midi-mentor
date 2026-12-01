import { readFileSync } from "node:fs";
import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffBuilderMeasureRenderResult } from "../notation/render-staff-builder-measure";
import type { StaffBuilderScore } from "../staff-builder-types";
import { getStaffBuilderInternalTouchSize } from "./staff-builder-interaction-geometry";
import { StaffBuilderScoreView, type StaffBuilderEventHighlight } from "./staff-builder-score-view";

const css = readFileSync("src/index.css", "utf8").replace('@import "tailwindcss";', "");

function score(): StaffBuilderScore {
  return {
    schemaVersion: 4, annotations: [], id: "ledger-score", title: "Ledger readability",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    tempoBpm: 100, initialKeySignatureId: "c-major", initialTimeSignature: "4/4", ties: [],
    measures: [{ id: "m", events: [
      { id: "c6", kind: "notes", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "sixteenth" }, pitches: [{ id: "c", midiNumber: 84, letter: "C", octave: 6, accidental: "natural" }] },
      { id: "a6-chord", kind: "notes", staff: "treble", startTick: 120, rhythm: { status: "final", duration: "sixteenth" }, pitches: [
        { id: "g", midiNumber: 91, letter: "G", octave: 6, accidental: "natural" },
        { id: "a", midiNumber: 93, letter: "A", octave: 6, accidental: "natural" },
      ] },
      { id: "low", kind: "notes", staff: "bass", startTick: 0, rhythm: { status: "final", duration: "quarter" }, pitches: [
        { id: "lc", midiNumber: 36, letter: "C", octave: 2, accidental: "natural" },
        { id: "ld", midiNumber: 38, letter: "D", octave: 2, accidental: "natural" },
      ] },
    ] }],
  };
}

let style: HTMLStyleElement;
beforeEach(() => {
  style = document.createElement("style");
  style.textContent = "*, ::before, ::after { box-sizing: border-box; }" + css;
  document.head.append(style);
});
afterEach(() => { cleanup(); style.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function rectangle(element: HTMLElement) {
  return { x: parseFloat(element.style.left), y: parseFloat(element.style.top),
    width: parseFloat(element.style.width), height: parseFloat(element.style.height) };
}

describe("ledger-aware score highlights with the real renderer", () => {
  it("replaces the ink and all affected anchors on a same-ID, same-timestamp revision", () => {
    const original = score();
    const revised: StaffBuilderScore = { ...original, measures: [{ id: "m", events: [
      { id: "c6", kind: "rest", staff: "treble", startTick: 0, rhythm: { status: "final", duration: "sixteenth" } },
      { id: "a6-chord", kind: "notes", staff: "treble", startTick: 120, rhythm: { status: "final", duration: "sixteenth" },
        pitches: [{ id: "new-d", midiNumber: 74, letter: "D", octave: 5, accidental: "natural" },
          { id: "new-f", midiNumber: 77, letter: "F", octave: 5, accidental: "natural" }] },
    ] }] };
    const before = vi.fn<(result: StaffBuilderMeasureRenderResult) => void>();
    const after = vi.fn<typeof before>();
    const view = (piece: StaffBuilderScore, onRender: typeof before) => <StaffBuilderScoreView score={piece} measureIndex={0}
      onRender={onRender} selectedEventId="low" eventHighlights={[{ eventId: "low", status: "incorrect" }]}
      diagnosticHighlights={["a", "new-f"].map(pitchId => ({ eventId: "a6-chord", kind: "mistake", pitchId }))} />;
    const page = render(view(original, before));
    const foreground = screen.getByTestId("staff-builder-notation-foreground");
    const svg = foreground.querySelector("svg")!;
    const sixteenthRest = "\uE4E7"; // SMuFL rest16th in the engraved SVG text.
    expect(svg.textContent).not.toContain(sixteenthRest);
    expect(page.container.querySelector("[data-pitch-id=a]")).toBeTruthy();
    expect(screen.getByTestId("staff-builder-event-highlight").dataset.eventId).toBe("low");
    page.rerender(view(original, after));
    expect(foreground.querySelector("svg")).toBe(svg);
    expect(after).not.toHaveBeenCalled();
    page.rerender(view(revised, after));
    expect(before).toHaveBeenCalledOnce();
    expect(after).toHaveBeenCalledOnce();
    expect(svg.isConnected).toBe(false);
    expect(foreground.querySelectorAll("svg")).toHaveLength(1);
    expect(foreground.querySelector("svg")!.textContent).toContain(sixteenthRest);
    const geometry = after.mock.calls[0]![0];
    expect(geometry.projection.staves.treble).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "rest", eventId: "c6", pitches: [] }),
    ]));
    expect([...geometry.anchors.authoritativeEvents.keys()].sort()).toEqual(["a6-chord", "c6"]);
    expect([...geometry.anchors.pitches.keys()].sort()).toEqual(["new-d", "new-f"]);
    expect(page.container.querySelector("[data-pitch-id=a]")).toBeNull();
    expect(screen.queryByTestId("staff-builder-event-highlight")).toBeNull();
    expect(screen.queryByTestId("staff-builder-selection-outline")).toBeNull();
    const anchor = geometry.anchors.pitches.get("new-f")!;
    expect(rectangle(page.container.querySelector<HTMLElement>("[data-pitch-id=new-f]")!)).toEqual({
      x: anchor.x - 5, y: anchor.y - 5, width: anchor.width + 10, height: anchor.height + 10,
    });
  });

  it("engraves pending pitches, their rhythmic space and lyrics only when the notation input changes", () => {
    const piece: StaffBuilderScore = { ...score(), annotations: [
      { id: "lyric", kind: "lyric-cue", anchor: { kind: "event", eventId: "c6" }, text: "Sing" },
    ] };
    const rendered = vi.fn<(result: StaffBuilderMeasureRenderResult) => void>();
    const view = (props: Partial<ComponentProps<typeof StaffBuilderScoreView>>) =>
      <StaffBuilderScoreView score={piece} measureIndex={0} onRender={rendered} {...props} />;
    const cursor = { offsetTicks: 480, stepDuration: "quarter" } as const;
    const shorter = { ...cursor, stepDuration: "eighth" } as const;
    const chord = { treble: [65, 69], bass: [] };
    const page = render(view({ cursor }));
    const foreground = screen.getByTestId("staff-builder-notation-foreground");
    const original = foreground.querySelector("svg");
    const width = screen.getByTestId("staff-builder-capture-cursor").style.width;
    page.rerender(view({ cursor: shorter, visibleAnnotationLayers: new Set(["lyric-cues"]) }));
    expect(screen.getByTestId("staff-builder-capture-cursor").style.width).not.toBe(width);
    expect(foreground.querySelector("svg")).toBe(original);
    expect(rendered).toHaveBeenCalledTimes(1);
    expect(foreground.textContent).toContain("Sing");
    page.rerender(view({ cursor: shorter, visibleAnnotationLayers: new Set() }));
    expect(foreground.textContent).not.toContain("Sing");
    expect(rendered).toHaveBeenCalledTimes(2);
    page.rerender(view({ cursor }));
    expect(foreground.textContent).toContain("Sing");
    expect(rendered).toHaveBeenCalledTimes(3);
    page.rerender(view({ cursor, pendingPreview: chord }));
    const snapshot = () => rendered.mock.lastCall![0];
    const projected = () => snapshot().projection.staves.treble.find(item => item.kind !== "spacer" && item.startTick === 480);
    expect(projected()).toMatchObject({ kind: "notes", layoutDurationTicks: 480, pitches: [{ midiNumber: 65 }, { midiNumber: 69 }] });
    expect(snapshot().anchors.authoritativeEvents.size).toBe(3);
    expect(rendered).toHaveBeenCalledTimes(4);
    page.rerender(view({ cursor: shorter, pendingPreview: chord }));
    expect(projected()).toMatchObject({ layoutDurationTicks: 240 });
    expect(rendered).toHaveBeenCalledTimes(5);
    page.rerender(view({ cursor: shorter, pendingPreview: { treble: [67], bass: [] } }));
    expect(projected()).toMatchObject({ pitches: [{ midiNumber: 67 }] });
    expect(rendered).toHaveBeenCalledTimes(6);
    page.rerender(view({ cursor: shorter }));
    expect(projected()?.kind).not.toBe("notes");
    expect(rendered).toHaveBeenCalledTimes(7);
  });

  it("reformats Reading Flow only when its effective engraving width changes", () => {
    let resize!: () => void;
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {} disconnect() {}
    });
    const rendered = vi.fn<(result: StaffBuilderMeasureRenderResult) => void>();
    const page = render(<StaffBuilderScoreView score={score()} measureIndex={0} readingFlow="normal" visibleStaff="treble" onRender={rendered} />);
    const scroll = page.container.querySelector(".staff-builder-notation-scroll")!;
    const setWidth = (width: number) => {
      Object.defineProperty(scroll, "clientWidth", { configurable: true, value: width });
      act(resize);
    };
    const initial = rendered.mock.calls.length;
    const svg = scroll.querySelector("svg");
    setWidth(600);
    expect(scroll.querySelector("svg")).toBe(svg); // The narrow layout stays at its 440-unit minimum.
    setWidth(1080);
    expect(rendered).toHaveBeenCalledTimes(initial + 1);
    expect(rendered.mock.lastCall![0].coordinateSpace.width).toBe(600);
    expect(svg?.isConnected).toBe(false);
    setWidth(1081);
    expect(rendered).toHaveBeenCalledTimes(initial + 1);
  });
  it.each(["current", "correct", "incorrect", "complete", "missed", "wrong-pitch"] as const)("keeps %s indicators clear of upper and lower ledger strokes", (status) => {
    const rendered = vi.fn<(result: StaffBuilderMeasureRenderResult) => void>();
    const current = score();
    const highlights: StaffBuilderEventHighlight[] = current.measures[0]!.events.map(({ id }) => ({ eventId: id, status }));
    const { container, rerender } = render(<StaffBuilderScoreView eventHighlights={highlights} measureIndex={0} onRender={rendered} score={current} />);
    const result = rendered.mock.calls.at(-1)![0];
    const canvas = container.querySelector(".staff-builder-notation-canvas")!;
    const foreground = screen.getByTestId("staff-builder-notation-foreground");
    const notation = foreground.innerHTML.replace(/id="vf-auto\d+"/g, "");
    for (const marker of screen.getAllByTestId("staff-builder-event-highlight")) {
      const bounds = result.anchors.events.get(marker.dataset.eventId!)!.highlightBounds!;
      const rect = rectangle(marker);
      expect(rect).toEqual({ x: bounds.x - 6, y: bounds.y - 6, width: bounds.width + 12, height: bounds.height + 12 });
      expect(marker.parentElement).toBe(canvas);
      expect(Number(getComputedStyle(marker).zIndex)).toBeLessThan(Number(getComputedStyle(foreground).zIndex));
      const border = parseFloat(getComputedStyle(marker).borderTopWidth);
      // The border and 2px outer white halo cannot reach the enclosed ledger strokes.
      expect(bounds.y - (rect.y + border)).toBeGreaterThan(2);
      expect(rect.y + rect.height - border - (bounds.y + bounds.height)).toBeGreaterThan(2);
    }
    rerender(<StaffBuilderScoreView measureIndex={0} onRender={rendered} score={current} />);
    expect(screen.queryByTestId("staff-builder-event-highlight")).toBeNull();
    expect(foreground.innerHTML.replace(/id="vf-auto\d+"/g, "")).toBe(notation);
  });

  it.each([480, 570, 760])("scales marker clearance and preserves editor selection/editing at %dpx", (availableWidth) => {
    let resize: (() => void) | undefined;
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    const select = vi.fn(() => true);
    const assign = vi.fn(() => true);
    const rendered = vi.fn<(result: StaffBuilderMeasureRenderResult) => void>();
    const current = score();
    const highlights: StaffBuilderEventHighlight[] = [{ eventId: "c6", status: "current" }, { eventId: "a6-chord", status: "current" }];
    const { container, rerender } = render(<StaffBuilderScoreView eventHighlights={highlights} measureIndex={0} onAssignDuration={assign} onEventSelect={select} onRender={rendered} score={current} selectedEventId="c6" />);
    const scroll = container.querySelector(".staff-builder-notation-scroll")!;
    const originalSvg = scroll.querySelector("svg");
    Object.defineProperty(scroll, "clientWidth", { configurable: true, value: availableWidth });
    act(() => resize!());
    expect(scroll.querySelector("svg")).toBe(originalSvg);
    expect(rendered).toHaveBeenCalledOnce();
    const result = rendered.mock.calls.at(-1)![0];
    const canvas = container.querySelector<HTMLDivElement>(".staff-builder-notation-canvas")!;
    const scale = availableWidth / result.width;
    expect(canvas.style.transform).toBe(`scale(${scale})`);
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: result.width * scale, height: result.height * scale,
      right: result.width * scale, bottom: result.height * scale, toJSON: () => ({}) });
    const targets = [...container.querySelectorAll<HTMLButtonElement>(".staff-builder-event-target")];
    const before = targets.map((target) => rectangle(target));
    for (const target of targets) {
      const anchor = result.anchors.events.get(target.dataset.eventId!)!;
      const width = getStaffBuilderInternalTouchSize(anchor.width, scale);
      const height = getStaffBuilderInternalTouchSize(anchor.height, scale);
      expect(rectangle(target)).toEqual({ x: anchor.x + anchor.width / 2 - width / 2,
        y: anchor.y + anchor.height / 2 - height / 2, width, height });
      // Adjacent high notes and a chord must retain their original pointer ownership.
      fireEvent.pointerDown(target, { pointerId: 1, clientX: (anchor.x + anchor.width / 2) * scale, clientY: (anchor.y + anchor.height / 2) * scale });
      fireEvent.pointerUp(target, { pointerId: 1, clientX: (anchor.x + anchor.width / 2) * scale, clientY: (anchor.y + anchor.height / 2) * scale });
      expect(select).toHaveBeenLastCalledWith({ measureIndex: 0, eventId: target.dataset.eventId });
      const dialog = screen.queryByRole("dialog", { name: "Duration choices" });
      if (dialog) fireEvent.keyDown(dialog, { key: "Escape" });
    }
    const anchor = result.anchors.events.get("c6")!;
    expect(rectangle(screen.getByTestId("staff-builder-selection-outline"))).toEqual({
      x: anchor.x - 5, y: anchor.y - 5, width: anchor.width + 10, height: anchor.height + 10,
    });
    const marker = screen.getAllByTestId("staff-builder-event-highlight")[0]!;
    const rect = rectangle(marker);
    const bounds = anchor.highlightBounds!;
    expect((bounds.y - rect.y - 3) * scale).toBeCloseTo(3 * scale);
    expect((rect.y + rect.height - 3 - bounds.y - bounds.height) * scale).toBeCloseTo(3 * scale);
    rerender(<StaffBuilderScoreView measureIndex={0} onAssignDuration={assign} onEventSelect={select} onRender={rendered} score={current} selectedEventId="a6-chord" />);
    expect(targets.map((target) => rectangle(target))).toEqual(before);
    fireEvent.click(targets[1]!);
    fireEvent.click(screen.getByRole("radio", { name: "Eighth-note duration" }));
    expect(assign).toHaveBeenCalledWith("eighth");
  });
});
