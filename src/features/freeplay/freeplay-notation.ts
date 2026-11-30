import { enumField, parseConfig } from "@/lib/config-validation";
import { MUSIC_KEYS, type MusicKeyId } from "@/lib/music/keys";
import {
  DEFAULT_CHROMATIC_SPELLING_PREFERENCE,
  DEFAULT_KEY_AWARE_NOTATION_CONTEXT,
  spellKeyAwareMidiNumber,
  spellKeyAwareMidiNumbers,
  type ChromaticSpellingPreference,
  type KeyAwareNotationContext,
} from "@/lib/music/key-aware-spelling";

export type FreeplayNotationContext = KeyAwareNotationContext;
export type FreeplayChromaticPreference = ChromaticSpellingPreference;
export const DEFAULT_FREEPLAY_NOTATION_CONTEXT = DEFAULT_KEY_AWARE_NOTATION_CONTEXT;
export const DEFAULT_FREEPLAY_CHROMATIC_PREFERENCE = DEFAULT_CHROMATIC_SPELLING_PREFERENCE;
export const spellFreeplayMidiNumber = spellKeyAwareMidiNumber;
export const spellFreeplayMidiNumbers = spellKeyAwareMidiNumbers;

export function parseFreeplaySetup(value: unknown) {
  return parseConfig<{ schemaVersion: 1; key: MusicKeyId | "no-key"; spelling: FreeplayChromaticPreference }>(value, {
    schemaVersion: enumField([1]), key: enumField(["no-key", ...MUSIC_KEYS.map(key => key.id)]),
    spelling: enumField(["automatic", "prefer-sharps", "prefer-flats"]),
  });
}
