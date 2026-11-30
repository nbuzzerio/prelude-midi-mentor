import { useState } from "react";
import { usePracticePreference } from "@/hooks/use-practice-preference";
import { enumField, parseConfig } from "@/lib/config-validation";
import { CONTINUOUS_MAX_MEASURES } from "./continuous/continuous-budget";
import type { PiecePracticeAssessmentFocus } from "./piece-practice-assessment";
import type { PiecePracticeInputConfiguration } from "./piece-practice-acoustic-types";
import { PITCH_TOLERANCE_PRESETS, validPiecePracticeInputConfiguration } from "./piece-practice-acoustic-validation";

type PieceSetup = {
  schemaVersion: 1; mode: "pitch-first" | "continuous"; focus: PiecePracticeAssessmentFocus;
  input: PiecePracticeInputConfiguration; preset: string;
};
export function parsePieceSetup(value: unknown) {
  const parsed = parseConfig<PieceSetup>(value, {
    schemaVersion: enumField([1]), mode: enumField(["pitch-first", "continuous"]), focus: enumField(["both", "upper", "lower"]),
    input: input => validPiecePracticeInputConfiguration(input) && Object.keys(input).length === (input.mode === "keyboard" ? 1 : 3),
    preset: enumField([...Object.keys(PITCH_TOLERANCE_PRESETS), "Custom"]),
  });
  if (parsed.ok) {
    const { input, preset } = parsed.value;
    if (input.mode === "microphone" && preset !== "Custom" && PITCH_TOLERANCE_PRESETS[preset as keyof typeof PITCH_TOLERANCE_PRESETS] !== input.pitchToleranceCents) {
      return { ok: false as const, reason: "corrupt" as const };
    }
  }
  return parsed;
}

type Passage = { pieceId: string; first: string; last: string | null; bpm: number | null };
type Passages = { schemaVersion: 1; entries: Passage[] };
const limit = 16;
const validId = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 160;
function parsePassages(value: unknown) {
  return parseConfig<Passages>(value, { schemaVersion: enumField([1]), entries: entries =>
    Array.isArray(entries) && entries.length <= limit && entries.every(entry =>
      entry && typeof entry === "object" && Object.keys(entry).length === 4 && validId(entry.pieceId) && validId(entry.first)
      && (entry.last === null || validId(entry.last)) && (entry.bpm === null || (Number.isInteger(entry.bpm) && entry.bpm >= 40 && entry.bpm <= 120)))
      && new Set(entries.map(entry => entry.pieceId)).size === entries.length,
  });
}

/** Resolve stable measure IDs against the current score. Removed or reversed endpoints invalidate the range. */
export function usePassagePreference(name: "pitch-passages" | "continuous-passages", pieceId: string, ids: readonly string[], allowed = true) {
  const preference = usePracticePreference(name, parsePassages, allowed);
  const continuous = name === "continuous-passages";
  const [saved] = useState(() => {
    const entry = preference.saved?.entries.find(item => item.pieceId === pieceId);
    if (!entry) return;
    const start = ids.indexOf(entry.first);
    const end = entry.last === null ? null : ids.indexOf(entry.last);
    if (start < 0 || (end !== null && end < start) || (continuous && (end === null || end - start >= CONTINUOUS_MAX_MEASURES || entry.bpm === null))) return;
    return { start, end, bpm: entry.bpm };
  });
  function remember(start: number, end: number | null, bpm: number | null) {
    if (!ids[start] || (end !== null && (end < start || !ids[end]))
      || (continuous && (end === null || end - start >= CONTINUOUS_MAX_MEASURES))) return;
    const entry = { pieceId, first: ids[start]!, last: end === null ? null : ids[end]!, bpm };
    return preference.update(current => ({
      schemaVersion: 1, entries: [entry, ...(current?.entries ?? []).filter(item => item.pieceId !== pieceId)].slice(0, limit),
    }));
  }
  return { saved, remember };
}
