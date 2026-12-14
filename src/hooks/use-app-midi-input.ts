import { useContext, useLayoutEffect, useRef } from "react";
import { AppMidiContext, MidiHostVisible, type AppMidiConsumer, type AppMidiContextValue } from "@/components/midi/midi-context";

export function useAppMidiInput(consumer: AppMidiConsumer): Omit<AppMidiContextValue, "registerConsumer"> {
  const context = useContext(AppMidiContext);
  if (!context) throw new Error("useAppMidiInput must be used within MidiProvider.");

  const consumerRef = useRef(consumer);
  useLayoutEffect(() => {
    consumerRef.current = consumer;
  }, [consumer]);

  const { registerConsumer } = context;
  const visible = useContext(MidiHostVisible);
  const ownsInput = useRef(false);
  const release = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => {
    release.current?.();
    release.current = null;
    ownsInput.current = false;
  }, [registerConsumer]);

  useLayoutEffect(() => {
    // Hiding an engine keeps its existing grant until another consumer takes
    // it. Returning claims once if displaced. The provider fences stale cleanup.
    if (!visible || ownsInput.current) return;
    release.current?.();
    release.current = registerConsumer({
      get rawInputId() { return consumerRef.current.rawInputId; },
      onRawMessage: (message) => consumerRef.current.onRawMessage?.(message),
      onInputConnectionChange: (change) => consumerRef.current.onInputConnectionChange?.(change),
      onOwnershipChange: (active) => {
        ownsInput.current = active;
        consumerRef.current.onOwnershipChange?.(active);
      },
      onHeldNotesChanged: (notes) => consumerRef.current.onHeldNotesChanged?.(notes),
      onNotePlayed: (midiNumber, attackVelocity, sourceTimeStampMs) => {
        if (sourceTimeStampMs === undefined) consumerRef.current.onNotePlayed?.(midiNumber, attackVelocity);
        else consumerRef.current.onNotePlayed?.(midiNumber, attackVelocity, sourceTimeStampMs);
      },
      onNoteReleased: (release) => consumerRef.current.onNoteReleased?.(release),
      onSustainPedalSnapshot: (isDown) => consumerRef.current.onSustainPedalSnapshot?.(isDown),
      onSustainPedalChanged: (isDown) => consumerRef.current.onSustainPedalChanged?.(isDown),
    });
  }, [registerConsumer, visible]);

  return {
    connectMidi: context.connectMidi,
    deviceName: context.deviceName,
    error: context.error,
    status: context.status,
    connectedInputs: context.connectedInputs,
    piano: context.piano,
    snapshotInput: context.snapshotInput,
  };
}
