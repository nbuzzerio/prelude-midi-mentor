import { createContext } from "react";
import type { MidiConnectionStatus, MidiReleaseObservation } from "@/hooks/use-midi";
import type { InputState, MidiInputConnectionChange, MidiInputInfo, RawMidiMessage } from "@/lib/midi/midi-transport";

export type AppMidiConsumer = Readonly<{
  onHeldNotesChanged?: (heldNotes: ReadonlySet<number>) => void;
  onNotePlayed?: (midiNumber: number, attackVelocity?: number, sourceTimeStampMs?: number) => void;
  onNoteReleased?: (release: MidiReleaseObservation) => void;
  onSustainPedalChanged?: (isDown: boolean) => void;
  /** Current physical state on acquiring input. This is not a pedal gesture. */
  onSustainPedalSnapshot?: (isDown: boolean) => void;
  /** Filters raw transport only. Omitted means all inputs; legacy normalized input stays unchanged. */
  rawInputId?: string;
  onRawMessage?: (message: RawMidiMessage) => void;
  onInputConnectionChange?: (change: MidiInputConnectionChange) => void;
  /** Lifecycle only; no per-message context/state update. Replaced consumers aren't auto-restored. */
  onOwnershipChange?: (active: boolean) => void;
}>;

export type MidiObserver = Pick<AppMidiConsumer, "onRawMessage" | "onInputConnectionChange">;

export type AppMidiContextValue = Readonly<{
  connectMidi: () => Promise<void>;
  deviceName: string | null;
  error: string | null;
  status: MidiConnectionStatus;
  connectedInputs: readonly MidiInputInfo[];
  piano?: Readonly<{
    input: MidiInputInfo | null;
    preference: { input: MidiInputInfo | null };
    open: () => void;
    freeze: () => () => void;
  }>;
  observe?: (observer: MidiObserver) => () => void;
  snapshotInput?: (id: string) => InputState;
  registerConsumer: (consumer: AppMidiConsumer) => () => void;
}>;

export const AppMidiContext = createContext<AppMidiContextValue | null>(null);

// Only a retained host changes visibility without unmounting its engine.
export const MidiHostVisible = createContext(true);
