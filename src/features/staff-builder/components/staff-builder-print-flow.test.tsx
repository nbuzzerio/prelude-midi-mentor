import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffBuilderScore } from "../staff-builder-types";
import { StaffBuilderPrintFlow } from "./staff-builder-print-flow";

const score: StaffBuilderScore = {
  schemaVersion: 4, annotations: [], id: "persisted", title: "Persisted Print", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  tempoBpm: 100, initialKeySignatureId: "c-major", initialTimeSignature: "4/4", ties: [], measures: Array.from({ length: 6 }, (_value, index) => ({ id: `m${index + 1}`, events: [] })),
};

beforeEach(() => {
  document.title = "Prelude: MIDI Mentor";
  vi.useFakeTimers();
});
afterEach(() => { cleanup(); vi.runOnlyPendingTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("StaffBuilderPrintFlow", () => {
  it.each(["loaded", "error"])("prints exactly once after the last pending notation face reaches %s", (status) => {
    const music = { family: "Bravura", status: "loading" };
    const text = { family: "Academico", status: "loading" };
    const fonts = Object.assign(new EventTarget(), { [Symbol.iterator]: () => [music, text].values() });
    const prior = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    try {
      const close = vi.fn();
      const print = vi.fn();
      vi.stubGlobal("print", print);
      const page = render(<StaffBuilderPrintFlow onClose={close} score={score} />);
      fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
      const systems = [...page.container.querySelectorAll("[data-staff-builder-system]")];
      const initial = systems.map(system => system.querySelector("svg")!);
      expect(initial.length).toBeGreaterThan(0);
      expect(initial.every(svg => svg?.isConnected)).toBe(true);
      music.status = "loaded";
      act(() => { fonts.dispatchEvent(new Event("loadingdone")); vi.advanceTimersByTime(1000); });
      expect(print).not.toHaveBeenCalled();
      expect(initial.every(svg => svg.isConnected)).toBe(true);
      text.status = status;
      act(() => { fonts.dispatchEvent(new Event(status === "loaded" ? "loadingdone" : "loadingerror")); });
      expect(initial.every(svg => !svg.isConnected)).toBe(true);
      expect(systems.every(system => system.querySelectorAll("svg").length === 1)).toBe(true);
      act(() => vi.advanceTimersByTime(0));
      expect(print).toHaveBeenCalledOnce();
      act(() => { fonts.dispatchEvent(new Event("loadingdone")); window.dispatchEvent(new Event("afterprint")); });
      expect(close).toHaveBeenCalledOnce();
      expect(document.title).toBe("Prelude: MIDI Mentor");
    } finally {
      if (prior) Object.defineProperty(document, "fonts", prior);
      else Reflect.deleteProperty(document, "fonts");
    }
  });
  it("prints custom ranges from the supplied score and closes on afterprint", () => {
    const close = vi.fn();
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<StaffBuilderPrintFlow onClose={close} score={score} />);
    fireEvent.click(screen.getByLabelText("Measure ranges", { selector: "input[type=radio]" }));
    fireEvent.change(screen.getByLabelText("Measure ranges", { selector: "input[type=text]" }), { target: { value: "2-3, 6" } });
    fireEvent.click(screen.getByRole("radio", { name: "5" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Print / Save PDF" }));
    expect([...document.querySelectorAll<HTMLElement>("[data-measure-number-lane=bottom]")].map(({ textContent }) => textContent)).toEqual(["Measure 2", "Measure 3", "Measure 6"]);
    act(() => vi.advanceTimersByTime(0));
    expect(print).toHaveBeenCalledOnce();
    expect(document.title).toBe("persisted_print_001");
    act(() => window.dispatchEvent(new Event("afterprint")));
    expect(close).toHaveBeenCalledOnce();
    expect(document.title).toBe("Prelude: MIDI Mentor");
  });

  it("falls back, cleans up on unmount, and supports a later flow instance", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const firstClose = vi.fn();
    const first = render(<StaffBuilderPrintFlow onClose={firstClose} score={score} />);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
    act(() => vi.advanceTimersByTime(1_000));
    expect(firstClose).toHaveBeenCalledOnce();
    expect(document.title).toBe("Prelude: MIDI Mentor");
    first.unmount();
    act(() => vi.runOnlyPendingTimers());
    const second = render(<StaffBuilderPrintFlow onClose={vi.fn()} score={score} />);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
    act(() => vi.advanceTimersByTime(0));
    expect(print).toHaveBeenCalledTimes(2);
    second.unmount();
    expect(document.title).toBe("Prelude: MIDI Mentor");
  });
});
