import type { MidiInputInfo } from "@/lib/midi/midi-transport";
import { CONTINUOUS_INPUT_PREFERENCE_KEY } from "@/lib/practice-preferences";

export { CONTINUOUS_INPUT_PREFERENCE_KEY };
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
type Preference = Readonly<{ input: MidiInputInfo | null; message: string; status: "ready" | "saved" | "incompatible" | "unavailable" | "write-failed" }>;
const browserStorage = () => window.localStorage;
const maxStoredLength = 4_096;

/** A selection hint, never proof of connection, activity or physical timing acceptance. */
export function loadPianoPreference(storage: () => Storage = browserStorage): Preference {
  let text: string | null;
  try { text = storage().getItem(CONTINUOUS_INPUT_PREFERENCE_KEY); }
  catch { return { input: null, status: "unavailable", message: "The remembered MIDI input could not be loaded. Allow site storage to remember a device." }; }
  if (text === null) return { input: null, status: "ready", message: "" };
  try {
    if (text.length > maxStoredLength) throw Error("Oversized preference");
    const record = JSON.parse(text);
    if (record?.version !== 1 || Object.keys(record).length !== 2 || !(record.input === null || (typeof record.input?.id === "string" && record.input.id.trim().length > 0 && Object.keys(record.input).length === 2
      && (record.input.name === null || typeof record.input.name === "string")))) throw Error("Invalid preference");
    return { input: record.input === null ? null : { id: record.input.id, name: record.input.name }, status: "ready", message: "" };
  } catch { return { input: null, status: "incompatible", message: "The saved MIDI preference was preserved. You can still select a piano for this tab." }; }
}

export function savePianoPreference(input: MidiInputInfo | null, storage: () => Storage = browserStorage): Preference {
  if (input && !input.id) throw Error("Select an input with a usable browser identity.");
  const current = loadPianoPreference(storage);
  if (current.status === "incompatible" || current.status === "unavailable") {
    return { input, status: current.status, message: `This choice applies only to this tab. ${current.message}` };
  }
  try {
    const encoded = JSON.stringify({ version: 1, input: input && { id: input.id, name: input.name } });
    if (encoded.length > maxStoredLength) return { input, status: "write-failed", message: "This port identity is too long to remember. It is selected for this tab." };
    storage().setItem(CONTINUOUS_INPUT_PREFERENCE_KEY, encoded);
    return { input, status: "saved", message: "" };
  } catch { return { input, status: "write-failed", message: "The MIDI input choice applies only to this tab. Check available storage and select the device again." }; }
}

/** Never infer identity from enumeration order or a matching name after an ID change. */
export function resolvePiano(preferred: MidiInputInfo | null, inputs: readonly MidiInputInfo[]): MidiInputInfo | null {
  if (!preferred?.id) return null;
  const matches = inputs.filter(i => i.id === preferred.id);
  return matches.length === 1 && matches[0]!.name === preferred.name ? matches[0]! : null;
}

export function eligiblePianos(inputs: readonly MidiInputInfo[]) {
  return inputs.filter(input => input.id?.trim() && resolvePiano(input, inputs));
}
