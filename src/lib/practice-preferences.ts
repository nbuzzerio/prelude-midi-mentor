import { enumField, parseConfig, type ConfigParseResult } from "./config-validation";

const names = ["destination", "technique", "flashcards", "sequence", "sequence-display", "ear-training", "melody", "freeplay", "piece", "pitch-passages", "continuous-passages"] as const;
export type PracticePreference = typeof names[number];
type Parser<T> = (value: unknown) => ConfigParseResult<T>;
const key = (name: PracticePreference) => `prelude-practice-setup-${name}`;
const maxLength = 16_384;
export const CONTINUOUS_INPUT_PREFERENCE_KEY = "prelude-continuous-midi-input-v1";
const owners = [...names, "midi-input"] as const;
type PreferenceOwner = typeof owners[number];
const storageKey = (name: PreferenceOwner) => name === "midi-input" ? CONTINUOUS_INPUT_PREFERENCE_KEY : key(name);
const generations = new Map<PreferenceOwner, number>();
export const preferenceGeneration = (name: PreferenceOwner) => generations.get(name) ?? 0;

export type PreferenceWriteResult = "saved" | "unavailable" | "write-failed" | "incompatible" | "reset" | "invalid";
type NoticeOwner = PracticePreference | "instrument-volume" | "feedback-volume";
const preferenceLabels: Record<NoticeOwner, string> = {
  "instrument-volume": "instrument volume", "feedback-volume": "feedback volume",
  destination: "the startup destination", technique: "Scales & Technique", flashcards: "Flashcards", sequence: "Sequences", "sequence-display": "the sequence display",
  "ear-training": "Ear Training", melody: "Melody", freeplay: "Free Play", piece: "Piece Practice",
  "pitch-passages": "the pitch-first passage", "continuous-passages": "the continuous passage",
};
const messages = {
  unavailable: (scope: string) => `Browser storage is unavailable for ${scope}. Changes apply only to this visit. Allow site storage to remember them.`,
  "write-failed": (scope: string) => `The browser could not save your choice for ${scope}. It applies only to this visit. Check available storage and try your change again.`,
  incompatible: (scope: string) => `Prelude preserved unreadable settings for ${scope}. Changes apply only to this visit. Choose Reset practice preferences in Settings, then reopen the mode to remember new choices.`,
  reset: (scope: string) => `Preferences were reset. Edits to ${scope} apply only to this visit. Reopen the mode to remember new choices.`,
};
const issues = new Map<NoticeOwner, keyof typeof messages>();
const listeners = new Set<() => void>();
export function preferenceNotice() {
  return [...new Set(issues.values())].map(issue => {
    const affected = [...issues].filter(([, result]) => result === issue).map(([name]) => preferenceLabels[name]);
    return messages[issue](affected.join(", "));
  }).join(" ");
}
export function subscribePreferenceNotice(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorageRemoval);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorageRemoval);
  };
}

export function reportPreferenceResult(name: NoticeOwner, result: PreferenceWriteResult) {
  // An incomplete form value (for example a BPM field during typing) is handled by its control.
  if (result === "invalid") return result;
  if (result === "saved") {
    if (!issues.delete(name)) return result;
  } else {
    if (issues.get(name) === result) return result;
    issues.set(name, result);
  }
  listeners.forEach(listener => listener());
  return result;
}
export const clearPreferenceNotice = (name: PracticePreference) => { reportPreferenceResult(name, "saved"); };

function invalidatePreference(name: PreferenceOwner) {
  generations.set(name, preferenceGeneration(name) + 1);
  if (name !== "midi-input") clearPreferenceNotice(name);
}

/** Browsers deliver storage removals to other open same-origin documents. The resetting document invalidates directly. */
function onStorageRemoval(event: StorageEvent) {
  if (event.newValue !== null) return;
  try { if (event.storageArea !== window.localStorage) return; } catch { return; }
  for (const name of owners) {
    if (event.key === null || event.key === storageKey(name)) invalidatePreference(name);
  }
}

function decode<T>(text: string, parse: Parser<T>): T | undefined {
  if (text.length > maxLength) return undefined;
  const parsed = parse(JSON.parse(text));
  return parsed.ok ? parsed.value : undefined;
}

export function readPracticePreference<T>(name: PracticePreference, parse: Parser<T>): T | undefined {
  try {
    const text = window.localStorage.getItem(key(name));
    return text === null ? undefined : decode(text, parse);
  } catch { return undefined; }
}

/** Recheck the current record on edit. An older client leaves unfamiliar data intact. */
export function updatePracticePreference<T>(name: PracticePreference, parse: Parser<T>, change: (current: T | undefined) => T, generation = preferenceGeneration(name)): PreferenceWriteResult {
  if (generation !== preferenceGeneration(name)) return reportPreferenceResult(name, "reset");
  let storage: Storage;
  let text: string | null;
  try {
    storage = window.localStorage;
    text = storage.getItem(key(name));
  } catch { return reportPreferenceResult(name, "unavailable"); }
  let current: T | undefined;
  if (text !== null) {
    try { current = decode(text, parse); } catch { return reportPreferenceResult(name, "incompatible"); }
    if (current === undefined) return reportPreferenceResult(name, "incompatible");
  }
  const next = parse(change(current));
  if (!next.ok) return "invalid";
  const encoded = JSON.stringify(next.value);
  if (encoded.length > maxLength) return reportPreferenceResult(name, "write-failed");
  try {
    if (encoded !== text) storage.setItem(key(name), encoded);
  } catch { return reportPreferenceResult(name, "write-failed"); }
  return reportPreferenceResult(name, "saved");
}

export function resetPracticePreferences() {
  let complete = true;
  for (const name of owners) {
    try { window.localStorage.removeItem(storageKey(name)); }
    catch { complete = false; continue; }
    invalidatePreference(name);
  }
  return complete;
}

const destinations = ["freeplay", "daily-fundamentals", "technique", "flashcards", "sequence", "ear-training", "melody", "piece-library", "piano-rolodex", "practice-session", "midi-diagnostic", "tuner", "improv"] as const;
type Destination = { schemaVersion: 1; section: typeof destinations[number] };
const parseDestination = (value: unknown) => parseConfig<Destination>(value, { schemaVersion: enumField([1]), section: enumField(destinations) });
export const readPracticeDestination = () => readPracticePreference("destination", parseDestination)?.section ?? "freeplay";
export function rememberPracticeDestination(section: Destination["section"] | "staff-builder") {
  return updatePracticePreference("destination", parseDestination, () => ({ schemaVersion: 1, section: section === "staff-builder" ? "piece-library" : section }));
}
