import { useContext } from "react";
import { AppMidiContext } from "@/components/midi/midi-context";
import { PianoButton } from "@/components/midi/piano-control";

export function ContinuousInputStatus() {
  const midi = useContext(AppMidiContext);
  if (midi?.status !== "connected" || midi.piano?.input) return null;
  return <div>
    {midi.piano?.preference.input && <p role="alert">Selected piano unavailable or its identity changed. No other port has been substituted.</p>}
    <PianoButton label="Choose MIDI piano" />
  </div>;
}
