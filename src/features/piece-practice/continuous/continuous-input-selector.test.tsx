import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { usePiano } from "@/hooks/use-piano";
import { AppMidiContext } from "@/components/midi/midi-context";
import { PianoDialog } from "@/components/midi/piano-control";
import type { MidiInputInfo } from "@/lib/midi/midi-transport";
import { resetPracticePreferences } from "@/lib/practice-preferences";
import { saveContinuousInputPreference } from "./continuous-input-preference";
const a = { id: "silent", name: "Same name" }, b = { id: "piano", name: "Same name" };
const connectMidi = async () => {};
function Selector({ inputs, onSelection }: { inputs: MidiInputInfo[]; onSelection: (input: MidiInputInfo | null) => void }) {
  const piano = usePiano(inputs, connectMidi);
  useEffect(() => onSelection(piano.input), [onSelection, piano.input]);
  return <AppMidiContext.Provider value={{ piano, connectedInputs: inputs, status: "connected", deviceName: null, error: null, connectMidi, registerConsumer: () => () => {} }}>
    <PianoDialog piano={piano} />
  </AppMidiContext.Provider>;
}
beforeEach(() => localStorage.clear());
afterEach(cleanup);
it("keeps an open port usable after reset and requires a new choice on reopening", () => {
  const onSelection = vi.fn();
  const open = () => render(<Selector inputs={[a, b]} onSelection={onSelection} />);
  const view = open();
  const select = screen.getByLabelText("Physical MIDI Input") as HTMLSelectElement;
  fireEvent.change(select, { target: { value: a.id } });
  resetPracticePreferences();
  expect(select.value).toBe(a.id);
  fireEvent.change(select, { target: { value: b.id } });
  expect(onSelection).toHaveBeenLastCalledWith(b);
  expect(screen.getByRole("alert").textContent).toContain("Reopen Prelude");
  view.unmount(); open();
  expect((screen.getByLabelText("Physical MIDI Input") as HTMLSelectElement).value).toBe("");
});
it("shows distinguishable ports, requires a choice, and restores the explicit second port", () => {
  const onSelection = vi.fn(), v = render(<Selector inputs={[a, b]} onSelection={onSelection} />);
  const select = screen.getByLabelText("Physical MIDI Input") as HTMLSelectElement;
  expect(select.value).toBe(""); expect(screen.getByText("Same name · silent")).toBeTruthy(); expect(screen.getByText("Same name · piano")).toBeTruthy();
  fireEvent.change(select, { target: { value: "piano" } }); expect(onSelection).toHaveBeenLastCalledWith(b);
  v.unmount(); render(<Selector inputs={[a, b]} onSelection={onSelection} />);
  expect((screen.getByLabelText("Physical MIDI Input") as HTMLSelectElement).value).toBe("piano");
});
it("explains a lost or changed identity and requires deliberate selection of its replacement", () => {
  saveContinuousInputPreference(b); const onSelection = vi.fn();
  const v = render(<Selector inputs={[a]} onSelection={onSelection} />);
  expect(screen.getByRole("alert").textContent).toContain("No other port has been substituted"); expect(onSelection).toHaveBeenLastCalledWith(null);
  v.rerender(<Selector inputs={[a, { ...b, id: "new" }]} onSelection={onSelection} />);
  expect((screen.getByLabelText("Physical MIDI Input") as HTMLSelectElement).value).toBe("");
  fireEvent.change(screen.getByLabelText("Physical MIDI Input"), { target: { value: "new" } });
  expect(onSelection).toHaveBeenLastCalledWith({ ...b, id: "new" });
});
it("displays unidentifiable ports but cannot select them or ambiguous IDs", () => {
  render(<Selector inputs={[{ id: null, name: "Keys" }, b, b]} onSelection={vi.fn()} />);
  const options = screen.getAllByRole("option") as HTMLOptionElement[];
  expect(options.slice(1).every(o => o.disabled)).toBe(true);
  expect(screen.getByText(/browser identity unavailable/)).toBeTruthy();
});
