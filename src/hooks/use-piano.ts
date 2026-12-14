import { useCallback, useEffect, useRef, useState } from "react";
import type { MidiInputInfo } from "@/lib/midi/midi-transport";
import { eligiblePianos, loadPianoPreference, resolvePiano, savePianoPreference } from "@/lib/midi/piano-preference";
import { CONTINUOUS_INPUT_PREFERENCE_KEY, preferenceGeneration } from "@/lib/practice-preferences";

export function usePiano(inputs: readonly MidiInputInfo[], connect: () => Promise<void>) {
  const [generation] = useState(() => preferenceGeneration("midi-input"));
  const [preference, remember] = useState(loadPianoPreference);
  const [visible, show] = useState(false);
  const open = useCallback(() => show(true), []);
  const deferred = useRef(false);
  const locks = useRef(new Set<symbol>());
  const [locked, setLocked] = useState(false);
  // Another window may change the shared preference. Only follow a deliberate,
  // valid choice, and never replace the source of an in-progress take.
  const refresh = useCallback(() => {
    deferred.current = false;
    if (generation !== preferenceGeneration("midi-input")) return;
    const current = loadPianoPreference();
    if (current.input) remember(current);
  }, [generation]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== CONTINUOUS_INPUT_PREFERENCE_KEY || event.newValue === null) return;
      if (locks.current.size) deferred.current = true;
      else refresh();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [refresh]);
  const freeze = useCallback(() => {
    const token = Symbol();
    locks.current.add(token);
    setLocked(true);
    return () => {
      if (!locks.current.delete(token) || locks.current.size) return;
      setLocked(false);
      // Restart can synchronously transfer the lock to a new assessment.
      if (deferred.current) queueMicrotask(() => { if (!locks.current.size) refresh(); });
    };
  }, [refresh]);

  const choose = useCallback((input: MidiInputInfo) => {
    if (locks.current.size || !eligiblePianos(inputs).includes(input)) return;
    remember(generation === preferenceGeneration("midi-input")
      ? savePianoPreference(input)
      : { input, status: "unavailable", message: "This choice applies only to this tab after a reset. Reopen Prelude to remember a piano." });
  }, [generation, inputs]);

  // Let ports announced together settle. Never replace a missing preference with
  // the remaining port, even briefly during unplug, reconnect or enumeration.
  useEffect(() => {
    if (preference.input || locked) return;
    const eligible = eligiblePianos(inputs);
    if (eligible.length !== 1) return;
    const timer = window.setTimeout(() => {
      const saved = loadPianoPreference();
      if (saved.input) remember(saved);
      else choose(eligible[0]!);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [choose, inputs, locked, preference.input]);

  // A saved identity isn't permission. Only resume automatically with a positive
  // grant. Unsupported queries and prompts keep the explicit Connect MIDI path.
  const reconnect = !!preference.input;
  useEffect(() => {
    if (!reconnect || !navigator.permissions?.query || !navigator.requestMIDIAccess) return;
    let live = true;
    let permission: PermissionStatus | undefined;
    const resume = () => {
      if (live && permission?.state === "granted") void connect();
    };
    void (async () => {
      try {
        const result = await navigator.permissions.query({ name: "midi", sysex: false } as PermissionDescriptor);
        if (!live) return;
        permission = result;
        resume();
        permission.addEventListener?.("change", resume);
      } catch { /* The user can always request access from the connection control. */ }
    })();
    return () => { live = false; permission?.removeEventListener?.("change", resume); };
  }, [connect, reconnect]);

  return { input: resolvePiano(preference.input, inputs), preference, locked, freeze, choose, visible, open, show };
}
