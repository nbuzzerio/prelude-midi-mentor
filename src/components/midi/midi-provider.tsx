import { Fragment, useCallback, useRef, type ReactNode } from "react";
import { useMidi, type MidiReleaseObservation } from "@/hooks/use-midi";
import { AppMidiContext, type MidiObserver, type AppMidiConsumer, type AppMidiContextValue } from "./midi-context";
import { updateInputState, type InputState, type MidiInputConnectionChange, type RawMidiMessage } from "@/lib/midi/midi-transport";
import { usePiano } from "@/hooks/use-piano";
import { PianoDialog } from "./piano-control";

export function MidiProvider({ children }: Readonly<{ children: ReactNode }>) {
  const activeConsumerRef = useRef<Readonly<{ token: symbol; consumer: AppMidiConsumer }> | null>(null);
  const heldNotesRef = useRef<ReadonlySet<number>>(new Set());
  const sustainDownRef = useRef(false);
  const observers = useRef(new Set<MidiObserver>());
  const observe = useCallback((observer: MidiObserver) => {
    observers.current.add(observer);
    return () => { observers.current.delete(observer); };
  }, []);
  const inputs = useRef(new Map<string, InputState>());
  const snapshotInput = useCallback((id: string) => {
    const state = inputs.current.get(id);
    return { held: new Set(state?.held), pedals: new Set(state?.pedals) };
  }, []);
  // Pin derived callbacks to the registration that received this message. A reentrant
  // replacement must not receive the remainder of the previous consumer's delivery.
  const deliveryConsumerRef = useRef<typeof activeConsumerRef.current | undefined>(undefined);
  const currentDeliveryConsumer = useCallback(() => {
    const active = activeConsumerRef.current;
    return deliveryConsumerRef.current === undefined || deliveryConsumerRef.current === active ? active?.consumer : undefined;
  }, []);

  const handleHeldNotesChanged = useCallback((heldNotes: ReadonlySet<number>) => {
    const snapshot = new Set(heldNotes);
    heldNotesRef.current = snapshot;
    currentDeliveryConsumer()?.onHeldNotesChanged?.(new Set(snapshot));
  }, [currentDeliveryConsumer]);

  const handleNotePlayed = useCallback((midiNumber: number, attackVelocity?: number, sourceTimeStampMs?: number) => {
    const callback = currentDeliveryConsumer()?.onNotePlayed;
    if (sourceTimeStampMs === undefined) callback?.(midiNumber, attackVelocity);
    else callback?.(midiNumber, attackVelocity, sourceTimeStampMs);
  }, [currentDeliveryConsumer]);

  const handleNoteReleased = useCallback((release: MidiReleaseObservation) => {
    currentDeliveryConsumer()?.onNoteReleased?.(release);
  }, [currentDeliveryConsumer]);

  const handleSustainPedalChanged = useCallback((isDown: boolean) => {
    sustainDownRef.current = isDown;
    currentDeliveryConsumer()?.onSustainPedalChanged?.(isDown);
  }, [currentDeliveryConsumer]);

  const handleRawMessage = useCallback((message: RawMidiMessage) => {
    const { input, bytes } = message;
    for (const observer of observers.current) observer.onRawMessage?.(message);
    if (input.id && message.dataStatus === "available" && bytes) {
      let state = inputs.current.get(input.id);
      if (!state) {
        state = { held: new Set(), pedals: new Set() };
        inputs.current.set(input.id, state);
      }
      updateInputState(state, bytes);
    }
    const active = activeConsumerRef.current;
    deliveryConsumerRef.current = active;
    const consumer = active?.consumer;
    if (consumer && (consumer.rawInputId === undefined || consumer.rawInputId === message.input.id)) consumer.onRawMessage?.(message);
  }, []);
  const handleInputConnectionChange = useCallback((change: MidiInputConnectionChange) => {
    for (const observer of observers.current) observer.onInputConnectionChange?.(change);
    if (change.input.id) inputs.current.delete(change.input.id);
    const active = activeConsumerRef.current;
    deliveryConsumerRef.current = active;
    const consumer = active?.consumer;
    if (consumer && (consumer.rawInputId === undefined || consumer.rawInputId === change.input.id)) consumer.onInputConnectionChange?.(change);
  }, []);

  const midi = useMidi({ onHeldNotesChanged: handleHeldNotesChanged, onNotePlayed: handleNotePlayed, onNoteReleased: handleNoteReleased,
    onSustainPedalChanged: handleSustainPedalChanged, onRawMessage: handleRawMessage, onInputConnectionChange: handleInputConnectionChange });

  const registerConsumer = useCallback((consumer: AppMidiConsumer) => {
    const token = Symbol("app-midi-consumer");
    const previous = activeConsumerRef.current;
    activeConsumerRef.current = { token, consumer };
    previous?.consumer.onOwnershipChange?.(false);
    if (activeConsumerRef.current?.token !== token) return () => {};
    consumer.onOwnershipChange?.(true);
    if (activeConsumerRef.current?.token !== token) return () => {};
    consumer.onHeldNotesChanged?.(new Set(heldNotesRef.current));
    if (activeConsumerRef.current?.token === token) consumer.onSustainPedalSnapshot?.(sustainDownRef.current);
    return () => {
      if (activeConsumerRef.current?.token === token) {
        activeConsumerRef.current = null;
        consumer.onOwnershipChange?.(false);
      }
    };
  }, []);

  const piano = usePiano(midi.connectedInputs ?? [], midi.connectMidi);
  const value: AppMidiContextValue = {
    ...midi, registerConsumer, snapshotInput, observe, piano,
    deviceName: piano.input?.name ?? (midi.connectedInputs?.length > 1 ? "Multiple MIDI inputs" : midi.deviceName),
  };
  return <AppMidiContext.Provider value={value}>
    {/* Preserve the child list's keys when a second consumer mounts or unmounts. */}
    <Fragment key="modes">{children}</Fragment>
    {piano.visible && <PianoDialog piano={piano} />}
  </AppMidiContext.Provider>;
}
