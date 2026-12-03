import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StaffBuilderPrintOptions } from "./staff-builder-print-options";

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
describe("StaffBuilderPrintOptions", () => {
  it("prints the entire piece at four measures per line by default", () => { const print = vi.fn(); render(<StaffBuilderPrintOptions measureCount={4} onCancel={vi.fn()} onPrint={print} />); expect(screen.getByRole("radio", { name: "4" }).getAttribute("checked")).not.toBeNull(); fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" })); expect(print).toHaveBeenCalledWith({ appearance: "standard", measureIndexes: [0, 1, 2, 3], measuresPerLine: 4 }); });
  it("offers accessible 2, 3, 4, and 5 options and submits the chosen value with custom ranges", () => { const print = vi.fn(); render(<StaffBuilderPrintOptions measureCount={20} onCancel={vi.fn()} onPrint={print} />); expect(screen.getByRole("group", { name: "Measures per line" })).toBeTruthy(); expect([2, 3, 4, 5].map((value) => screen.getByRole("radio", { name: String(value) }))).toHaveLength(4); fireEvent.click(screen.getByRole("radio", { name: "5" })); fireEvent.click(screen.getByLabelText("Measure ranges", { selector: "input[type=radio]" })); fireEvent.change(screen.getByLabelText("Measure ranges", { selector: "input[type=text]" }), { target: { value: "5-10, 15" } }); fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" })); expect(print).toHaveBeenCalledWith({ appearance: "standard", measureIndexes: [4, 5, 6, 7, 8, 9, 14], measuresPerLine: 5 }); });
  it("announces invalid ranges and cancels", () => { const cancel = vi.fn(); render(<StaffBuilderPrintOptions measureCount={4} onCancel={cancel} onPrint={vi.fn()} />); fireEvent.click(screen.getByLabelText("Measure ranges", { selector: "input[type=radio]" })); fireEvent.change(screen.getByLabelText("Measure ranges", { selector: "input[type=text]" }), { target: { value: "4-2" } }); fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" })); expect(screen.getByRole("alert").textContent).toMatch(/reversed/); fireEvent.click(screen.getByRole("button", { name: "Cancel" })); expect(cancel).toHaveBeenCalledOnce(); });
});

it("keeps accessible references and radio choices local to each mounted print panel", () => {
  render(<>{[4, 8].map(count => <StaffBuilderPrintOptions key={count} measureCount={count} onCancel={vi.fn()} onPrint={vi.fn()} />)}</>);
  const panels = screen.getAllByRole("dialog", { name: "Print / Save PDF" });
  expect(panels).toHaveLength(2);
  for (const panel of panels) {
    for (const attr of ["aria-labelledby", "aria-describedby"]) {
      const id = panel.getAttribute(attr)!;
      expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
      expect(panel.contains(document.getElementById(id))).toBe(true);
    }
    expect(panel.querySelector<HTMLInputElement>('input[type="radio"]')?.checked).toBe(true);
  }
});

it("remembers the last appearance on reopening and keeps the score selection independent", () => {
  const print = vi.fn();
  const panel = () => render(<StaffBuilderPrintOptions measureCount={2} onCancel={vi.fn()} onPrint={print} />);
  const first = panel();
  fireEvent.click(screen.getByRole("radio", { name: "Ink saver" }));
  first.unmount();
  panel();
  expect((screen.getByRole("radio", { name: "Ink saver" }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
  expect(print).toHaveBeenCalledWith({ appearance: "ink-saver", measuresPerLine: 4, measureIndexes: [0, 1] });
});

it.each(["unknown", "blocked"])("can print when the saved appearance is %s", kind => {
  const print = vi.fn();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    if (kind === "blocked") throw new DOMException("Denied", "SecurityError");
    return "unknown";
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Full", "QuotaExceededError"); });
  render(<StaffBuilderPrintOptions measureCount={1} onCancel={vi.fn()} onPrint={print} />);
  expect((screen.getByRole("radio", { name: "Standard" }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "Ink saver" }));
  expect(screen.getByRole("status").textContent).toContain("could not remember");
  fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
  expect(print).toHaveBeenCalledWith({ appearance: "ink-saver", measuresPerLine: 4, measureIndexes: [0] });
});
