import { isSelectableRepertoire, type ScalePracticeMode, type ScaleRepertoireId } from "./scale-repertoire";
import { booleanField, enumField, parseConfig, requireConfig, selectionField } from "@/lib/config-validation";
import { PRACTICE_CLEF_MODES, PRACTICE_NOTE_CATEGORIES, SEQUENCE_ARPEGGIO_DIRECTIONS, SEQUENCE_ARPEGGIOS, SEQUENCE_DIRECTIONS, SEQUENCE_SCALE_DIRECTIONS, SEQUENCE_SCALES, type SequenceExerciseType, type PracticeClefMode, type SequenceDirection, type SequenceInterval, type SequenceNoteCategory, type SequenceScale, type SequenceScaleDirection, type SequenceArpeggio, type SequenceArpeggioDirection } from "@/types/practice";
import { MUSICAL_INTERVALS } from "@/lib/music/intervals";
import { CHORD_PROGRESSION_TEMPLATES, SUPPORTED_CHORD_PROGRESSION_KEYS, type ChordProgressionKeyId, type ChordProgressionTemplateId } from "@/lib/music/chord-progressions";

export type SequenceConfig = Readonly<{
  schemaVersion: 2;
  exerciseType: SequenceExerciseType;
  scalePracticeMode: ScalePracticeMode;
  scaleRepertoire: readonly ScaleRepertoireId[];
  mode: PracticeClefMode;
  showTargetName: boolean;
  enabledDirections: readonly SequenceDirection[];
  enabledIntervals: readonly SequenceInterval[];
  enabledNoteCategories: readonly SequenceNoteCategory[];
  enabledScales: readonly SequenceScale[];
  enabledScaleDirections: readonly SequenceScaleDirection[];
  enabledArpeggios: readonly SequenceArpeggio[];
  enabledArpeggioDirections: readonly SequenceArpeggioDirection[];
  enabledChordProgressionKeyIds: readonly ChordProgressionKeyId[];
  enabledChordProgressionTemplateIds: readonly ChordProgressionTemplateId[];
}>;

export const DEFAULT_SEQUENCE_CONFIG: SequenceConfig = Object.freeze({
  schemaVersion: 2,
  exerciseType: "intervals",
  scalePracticeMode: "random",
  scaleRepertoire: Object.freeze([]),
  mode: "treble",
  showTargetName: false,
  enabledDirections: Object.freeze(["ascending"] as SequenceDirection[]),
  enabledIntervals: Object.freeze(["minor-second", "major-second", "minor-third", "major-third"] as SequenceInterval[]),
  enabledNoteCategories: Object.freeze(["naturals"] as SequenceNoteCategory[]),
  enabledScales: Object.freeze(["major"] as SequenceScale[]),
  enabledScaleDirections: Object.freeze(["ascending"] as SequenceScaleDirection[]),
  enabledArpeggios: Object.freeze(["major"] as SequenceArpeggio[]),
  enabledArpeggioDirections: Object.freeze(["ascending-descending"] as SequenceArpeggioDirection[]),
  enabledChordProgressionKeyIds: Object.freeze(["c-major"] as ChordProgressionKeyId[]),
  enabledChordProgressionTemplateIds: Object.freeze(["major-1451"] as ChordProgressionTemplateId[]),
});

export function parseSequenceConfig(value: unknown) {
  const parsed = parseConfig<SequenceConfig>(value, {
    schemaVersion: enumField([2]),
    scalePracticeMode: enumField(["random", "repertoire-in-order", "repertoire-shuffle"]),
    scaleRepertoire: isSelectableRepertoire,
    exerciseType: enumField(["intervals", "scales", "arpeggios", "chord-progressions"]),
    mode: enumField(PRACTICE_CLEF_MODES),
    showTargetName: booleanField,
    enabledDirections: selectionField(SEQUENCE_DIRECTIONS),
    enabledIntervals: selectionField(MUSICAL_INTERVALS),
    enabledNoteCategories: selectionField(PRACTICE_NOTE_CATEGORIES),
    enabledScales: selectionField(SEQUENCE_SCALES),
    enabledScaleDirections: selectionField(SEQUENCE_SCALE_DIRECTIONS),
    enabledArpeggios: selectionField(SEQUENCE_ARPEGGIOS),
    enabledArpeggioDirections: selectionField(SEQUENCE_ARPEGGIO_DIRECTIONS),
    enabledChordProgressionKeyIds: selectionField(SUPPORTED_CHORD_PROGRESSION_KEYS.map(({ id }) => id)),
    enabledChordProgressionTemplateIds: selectionField(CHORD_PROGRESSION_TEMPLATES.map(({ id }) => id)),
  }, 2);
  if (parsed.ok && !hasCompatibleProgressionSelection(new Set(parsed.value.enabledChordProgressionKeyIds), new Set(parsed.value.enabledChordProgressionTemplateIds))) return { ok: false as const, reason: "corrupt" as const };
  return parsed;
}

export type SequenceRuntimeSettings = Readonly<Omit<SequenceConfig, "schemaVersion" | "enabledDirections" | "enabledIntervals" | "enabledNoteCategories" | "enabledScales" | "enabledScaleDirections" | "enabledArpeggios" | "enabledArpeggioDirections" | "enabledChordProgressionKeyIds" | "enabledChordProgressionTemplateIds"> & {
  enabledDirections: ReadonlySet<SequenceDirection>;
  enabledIntervals: ReadonlySet<SequenceInterval>;
  enabledNoteCategories: ReadonlySet<SequenceNoteCategory>;
  enabledScales: ReadonlySet<SequenceScale>;
  enabledScaleDirections: ReadonlySet<SequenceScaleDirection>;
  enabledArpeggios: ReadonlySet<SequenceArpeggio>;
  enabledArpeggioDirections: ReadonlySet<SequenceArpeggioDirection>;
  enabledChordProgressionKeyIds: ReadonlySet<ChordProgressionKeyId>;
  enabledChordProgressionTemplateIds: ReadonlySet<ChordProgressionTemplateId>;
}>;

export function sequenceConfigToSettings(input: SequenceConfig): SequenceRuntimeSettings {
  const config = requireConfig(parseSequenceConfig(input));
  return {
    exerciseType: config.exerciseType,
    scalePracticeMode: config.scalePracticeMode,
    scaleRepertoire: [...config.scaleRepertoire],
    mode: config.mode,
    showTargetName: config.showTargetName,
    enabledDirections: new Set(config.enabledDirections),
    enabledIntervals: new Set(config.enabledIntervals),
    enabledNoteCategories: new Set(config.enabledNoteCategories),
    enabledScales: new Set(config.enabledScales),
    enabledScaleDirections: new Set(config.enabledScaleDirections),
    enabledArpeggios: new Set(config.enabledArpeggios),
    enabledArpeggioDirections: new Set(config.enabledArpeggioDirections),
    enabledChordProgressionKeyIds: new Set(config.enabledChordProgressionKeyIds),
    enabledChordProgressionTemplateIds: new Set(config.enabledChordProgressionTemplateIds),
  };
}

export function sequenceSettingsToConfig(settings: SequenceRuntimeSettings): SequenceConfig {
  return requireConfig(parseSequenceConfig({
    schemaVersion: 2,
    exerciseType: settings.exerciseType,
    scalePracticeMode: settings.scalePracticeMode,
    scaleRepertoire: [...settings.scaleRepertoire],
    mode: settings.mode,
    showTargetName: settings.showTargetName,
    enabledDirections: [...settings.enabledDirections],
    enabledIntervals: [...settings.enabledIntervals],
    enabledNoteCategories: [...settings.enabledNoteCategories],
    enabledScales: [...settings.enabledScales],
    enabledScaleDirections: [...settings.enabledScaleDirections],
    enabledArpeggios: [...settings.enabledArpeggios],
    enabledArpeggioDirections: [...settings.enabledArpeggioDirections],
    enabledChordProgressionKeyIds: [...settings.enabledChordProgressionKeyIds],
    enabledChordProgressionTemplateIds: [...settings.enabledChordProgressionTemplateIds],
  }));
}

export function hasCompatibleProgressionSelection(
  keyIds: ReadonlySet<ChordProgressionKeyId>,
  templateIds: ReadonlySet<ChordProgressionTemplateId>,
): boolean {
  const enabledModes = new Set(
    SUPPORTED_CHORD_PROGRESSION_KEYS.filter((key) => keyIds.has(key.id)).map(
      (key) => key.mode,
    ),
  );

  return CHORD_PROGRESSION_TEMPLATES.some(
    (template) =>
      templateIds.has(template.id) && enabledModes.has(template.mode),
  );
}


export function parseSequenceDisplay(value: unknown) {
  return parseConfig<{ schemaVersion: 1; wholeSequence: boolean }>(value, {
    schemaVersion: enumField([1]), wholeSequence: booleanField,
  });
}
