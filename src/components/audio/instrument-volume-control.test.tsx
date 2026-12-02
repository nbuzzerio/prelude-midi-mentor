import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getInstrumentVolume, setInstrumentVolume } from "@/lib/audio/instrument-volume";
import InstrumentVolumeControl from "./instrument-volume-control";
import FeedbackVolumeControl from "./feedback-volume-control";

afterEach(() => { cleanup(); setInstrumentVolume(0.5); });

describe("InstrumentVolumeControl", () => {
  it("hides the replay section for volume-only consumers", () => {
    render(<InstrumentVolumeControl showReplayCompletedChords={false} />);

    expect(screen.getByRole("slider", { name: "Instrument volume" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /replay completed chords/i })).toBeNull();
  });

  it("keeps visible replay behavior and invokes its required callback", () => {
    const onReplayChange = vi.fn();
    render(
      <InstrumentVolumeControl
        onReplayCorrectVirtualChordsChange={onReplayChange}
        replayCorrectVirtualChords={false}
      />,
    );

    fireEvent.click(
      screen.getByRole("checkbox", { name: /replay completed chords/i }),
    );

    expect(onReplayChange).toHaveBeenCalledWith(true);
  });

  it("keeps distinct, stable label targets across retained and foreground instances", () => {
    const pair = (hidden: boolean) => <StrictMode>
      <div hidden={hidden}><InstrumentVolumeControl showReplayCompletedChords={false} /><FeedbackVolumeControl /></div>
      <div><InstrumentVolumeControl showReplayCompletedChords={false} /><FeedbackVolumeControl /></div>
    </StrictMode>;
    const view = render(pair(false));
    const ids = () => [...view.container.querySelectorAll("input")].map(input => input.id);
    const initial = ids();
    expect(new Set(initial).size).toBe(4);
    view.rerender(pair(true));
    expect(ids()).toEqual(initial);
    for (const label of view.container.querySelectorAll("label")) {
      expect(label.control).toBe(label.closest("section")?.querySelector("input"));
    }
    const slider = screen.getByRole("slider", { name: "Instrument volume" });
    fireEvent.change(slider, { target: { value: "70" } });
    expect(getInstrumentVolume()).toBe(0.7);
    expect(screen.getByRole("slider", { name: "Feedback volume" })).toBeTruthy();
  });
});
