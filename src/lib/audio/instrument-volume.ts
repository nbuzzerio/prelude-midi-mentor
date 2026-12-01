import { readVolume, rememberVolume } from "./volume-storage";
import { reportPreferenceResult } from "../practice-preferences";

const DEFAULT_INSTRUMENT_VOLUME = 0.5;
const INSTRUMENT_VOLUME_STORAGE_KEY = "prelude-instrument-volume";

let instrumentVolume: number | null = null;
const listeners = new Set<() => void>();

function clampVolume(volume: number): number {
  return Math.min(1, Math.max(0, volume));
}

export function getInstrumentVolume(): number {
  instrumentVolume ??= readVolume(INSTRUMENT_VOLUME_STORAGE_KEY, DEFAULT_INSTRUMENT_VOLUME);

  return instrumentVolume;
}

export function setInstrumentVolume(volume: number): void {
  instrumentVolume = clampVolume(volume);

  reportPreferenceResult("instrument-volume", rememberVolume(INSTRUMENT_VOLUME_STORAGE_KEY, instrumentVolume));

  listeners.forEach((listener) => listener());
}

export function subscribeInstrumentVolume(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
