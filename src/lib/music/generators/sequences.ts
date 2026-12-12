import { NOTE_RANGES } from "@/data/note-ranges";
import {
  getChordProgressionTemplate,
  getSupportedChordProgressionKey,
  realizeChordProgression,
} from "@/lib/music/chord-progressions";
import type {
  ChordProgressionKeyId,
  ChordProgressionTemplateId,
} from "@/lib/music/chord-progressions";
import type {
  Clef,
  PracticeNote,
  SequenceArpeggio,
  SequenceArpeggioDirection,
  SequenceDirection,
  SequenceExerciseType,
  SequenceInterval,
  SequenceNoteCategory,
  SequenceScale,
  SequenceScaleDirection,
  SequenceTarget,
} from "@/types/practice";
import {
  SEQUENCE_DEFAULT_STEP_DURATION_TICKS,
  SEQUENCE_DEFAULT_TIMING,
} from "../sequence-timing";

import {
  tryCreateTheoryPracticeNote,
  getRandomItem,
  getTheoryRootLetterCandidates,
  isNaturalMidiNumber,
} from "../note-utils";
import type { NoteLetter } from "../note-utils";
import {
  getIntervalDiatonicSteps,
  getIntervalLabel,
  getIntervalSemitones,
} from "../intervals";

export const SCALE_SEMITONE_PATTERNS: Readonly<
  Record<SequenceScale, ReadonlyArray<number>>
> = {
  major: [0, 2, 4, 5, 7, 9, 11, 12],

  "natural-minor": [0, 2, 3, 5, 7, 8, 10, 12],

  "harmonic-minor": [0, 2, 3, 5, 7, 8, 11, 12],

  "melodic-minor": [0, 2, 3, 5, 7, 9, 11, 12],

  "major-pentatonic": [0, 2, 4, 7, 9, 12],

  "minor-pentatonic": [0, 3, 5, 7, 10, 12],
};

const SCALE_DIATONIC_PATTERNS: Readonly<
  Record<SequenceScale, ReadonlyArray<number>>
> = {
  major: [0, 1, 2, 3, 4, 5, 6, 7],
  "natural-minor": [0, 1, 2, 3, 4, 5, 6, 7],
  "harmonic-minor": [0, 1, 2, 3, 4, 5, 6, 7],
  "melodic-minor": [0, 1, 2, 3, 4, 5, 6, 7],
  "major-pentatonic": [0, 1, 2, 4, 5, 7],
  "minor-pentatonic": [0, 2, 3, 4, 6, 7],
};

const SCALE_LABELS: Readonly<Record<SequenceScale, string>> = {
  major: "Major scale",

  "natural-minor": "Natural minor scale",

  "harmonic-minor": "Harmonic minor scale",

  "melodic-minor": "Melodic minor scale",

  "major-pentatonic": "Major pentatonic scale",

  "minor-pentatonic": "Minor pentatonic scale",
};

export const ARPEGGIO_SEMITONE_PATTERNS: Readonly<
  Record<SequenceArpeggio, ReadonlyArray<number>>
> = {
  major: [0, 4, 7, 12],

  minor: [0, 3, 7, 12],

  diminished: [0, 3, 6, 12],

  augmented: [0, 4, 8, 12],

  "dominant-seventh": [0, 4, 7, 10, 12],

  "major-seventh": [0, 4, 7, 11, 12],

  "minor-seventh": [0, 3, 7, 10, 12],
};

const ARPEGGIO_DIATONIC_PATTERNS: Readonly<
  Record<SequenceArpeggio, ReadonlyArray<number>>
> = {
  major: [0, 2, 4, 7],
  minor: [0, 2, 4, 7],
  diminished: [0, 2, 4, 7],
  augmented: [0, 2, 4, 7],
  "dominant-seventh": [0, 2, 4, 6, 7],
  "major-seventh": [0, 2, 4, 6, 7],
  "minor-seventh": [0, 2, 4, 6, 7],
};

const ARPEGGIO_LABELS: Readonly<Record<SequenceArpeggio, string>> = {
  major: "Major arpeggio",

  minor: "Minor arpeggio",

  diminished: "Diminished arpeggio",

  augmented: "Augmented arpeggio",

  "dominant-seventh": "Dominant seventh arpeggio",

  "major-seventh": "Major seventh arpeggio",

  "minor-seventh": "Minor seventh arpeggio",
};

type GenerateIntervalTargetOptions = Readonly<{
  clef: Clef;
  enabledDirections: ReadonlySet<SequenceDirection>;
  enabledIntervals: ReadonlySet<SequenceInterval>;
  enabledNoteCategories: ReadonlySet<SequenceNoteCategory>;
}>;

type GenerateScaleTargetOptions = Readonly<{
  clef: Clef;
  enabledNoteCategories: ReadonlySet<SequenceNoteCategory>;
  enabledScaleDirections: ReadonlySet<SequenceScaleDirection>;
  enabledScales: ReadonlySet<SequenceScale>;
}>;

type GenerateArpeggioTargetOptions = Readonly<{
  clef: Clef;
  enabledArpeggios: ReadonlySet<SequenceArpeggio>;
  enabledArpeggioDirections: ReadonlySet<SequenceArpeggioDirection>;
  enabledNoteCategories: ReadonlySet<SequenceNoteCategory>;
}>;

type GenerateChordProgressionTargetOptions = Readonly<{
  clef: Clef;
  enabledChordProgressionKeyIds: ReadonlySet<ChordProgressionKeyId>;
  enabledChordProgressionTemplateIds: ReadonlySet<ChordProgressionTemplateId>;
}>;

export type GenerateSequenceTargetOptions = Readonly<{
  exerciseType: SequenceExerciseType;
  clef: Clef;
  enabledArpeggios: ReadonlySet<SequenceArpeggio>;
  enabledArpeggioDirections: ReadonlySet<SequenceArpeggioDirection>;
  enabledChordProgressionKeyIds: ReadonlySet<ChordProgressionKeyId>;
  enabledChordProgressionTemplateIds: ReadonlySet<ChordProgressionTemplateId>;
  enabledDirections: ReadonlySet<SequenceDirection>;
  enabledIntervals: ReadonlySet<SequenceInterval>;
  enabledNoteCategories: ReadonlySet<SequenceNoteCategory>;
  enabledScaleDirections: ReadonlySet<SequenceScaleDirection>;
  enabledScales: ReadonlySet<SequenceScale>;
}>;

const CHORD_PROGRESSION_RANGES: Readonly<
  Record<Clef, Readonly<{ minMidi: number; maxMidi: number }>>
> = {
  bass: { minMidi: NOTE_RANGES.bass.minMidi, maxMidi: 64 },
  treble: { minMidi: NOTE_RANGES.treble.minMidi, maxMidi: 88 },
};

function getDirectionMultiplier(direction: SequenceDirection): 1 | -1 {
  return direction === "ascending" ? 1 : -1;
}

function getNoteCategory(midiNumber: number): SequenceNoteCategory {
  return isNaturalMidiNumber(midiNumber) ? "naturals" : "accidentals";
}

const NOTE_LETTERS: ReadonlyArray<NoteLetter> = [
  "C",
  "D",
  "E",
  "F",
  "G",
  "A",
  "B",
];

function shiftNoteLetter(
  startingLetter: NoteLetter,
  diatonicSteps: number,
): NoteLetter {
  const startingIndex = NOTE_LETTERS.indexOf(startingLetter);

  if (startingIndex === -1) {
    throw new Error(`Unable to shift unknown note letter ${startingLetter}.`);
  }

  const shiftedIndex =
    (((startingIndex + diatonicSteps) % NOTE_LETTERS.length) +
      NOTE_LETTERS.length) %
    NOTE_LETTERS.length;

  const shiftedLetter = NOTE_LETTERS[shiftedIndex];

  if (shiftedLetter === undefined) {
    throw new Error(
      `Unable to resolve note letter ${diatonicSteps} steps from ${startingLetter}.`,
    );
  }

  return shiftedLetter;
}

type TheoryPattern = Readonly<{
  semitones: readonly number[];
  diatonicSteps: readonly number[];
}>;

function getPatternSpellings(
  root: number,
  pattern: TheoryPattern,
  letters = getTheoryRootLetterCandidates(root),
): PracticeNote[][] {
  if (pattern.semitones.length !== pattern.diatonicSteps.length) {
    throw new Error("Theory semitone and diatonic patterns must have matching lengths.");
  }

  return letters.flatMap((letter) => {
    const notes: PracticeNote[] = [];
    for (const [index, semitones] of pattern.semitones.entries()) {
      const note = tryCreateTheoryPracticeNote(
        root + semitones,
        shiftNoteLetter(letter, pattern.diatonicSteps[index]),
      );
      if (note === null) return [];
      notes.push(note);
    }
    return [notes];
  });
}

function selectPatternNotes(
  clef: Clef,
  categories: ReadonlySet<SequenceNoteCategory>,
  pattern: TheoryPattern,
): PracticeNote[] {
  if (categories.size === 0) return [];
  const range = NOTE_RANGES[clef];
  const firstRoot = range.minMidi - Math.min(...pattern.semitones);
  const lastRoot = range.maxMidi - Math.max(...pattern.semitones);
  const eligibleRoots: PracticeNote[][][] = [];
  for (let root = firstRoot; root <= lastRoot; root++) {
    if (!categories.has(getNoteCategory(root))) continue;
    const spellings = getPatternSpellings(root, pattern);
    if (spellings.length) eligibleRoots.push(spellings);
  }

  // Draw a root first so having two spellings does not double its chance.
  if (eligibleRoots.length === 0) return [];
  const spellings = getRandomItem(eligibleRoots);
  return getRandomItem(spellings);
}

function patternTarget(clef: Clef, name: SequenceTarget["name"], notes: PracticeNote[]): SequenceTarget {
  return {
    clef,
    name: notes.length ? name : {
      primary: `No playable roots for ${name.primary.toLowerCase()} in the ${clef} clef.`,
      secondary: "Choose a root category or change the clef or exercise. All notes must fit the range with at most one sharp or flat.",
    },
    steps: notes.map((note) => ({
      durationTicks: SEQUENCE_DEFAULT_STEP_DURATION_TICKS,
      notes: [note],
    })),
    timing: SEQUENCE_DEFAULT_TIMING,
  };
}

function choosePatternTarget<Direction, Quality>(
  directions: ReadonlySet<Direction>,
  qualities: ReadonlySet<Quality>,
  build: (direction: Direction, quality: Quality) => SequenceTarget,
): SequenceTarget {
  const direction = getRandomItem(Array.from(directions));
  const quality = getRandomItem(Array.from(qualities));
  const target = build(direction, quality);
  if (target.steps.length || (directions.size === 1 && qualities.size === 1)) return target;

  // Only exhaust the other enabled combinations when the first one's pool is empty.
  const alternatives: SequenceTarget[] = [];
  for (const otherDirection of directions) {
    for (const otherQuality of qualities) {
      if (otherDirection === direction && otherQuality === quality) continue;
      const alternative = build(otherDirection, otherQuality);
      if (alternative.steps.length) alternatives.push(alternative);
    }
  }
  if (alternatives.length) return getRandomItem(alternatives);
  return {
    ...target,
    name: { ...target.name, primary: `No playable roots in the ${target.clef} clef for these settings.` },
  };
}

function traverseOctave(
  ascending: readonly number[],
  direction: SequenceScaleDirection,
  descendingForm = ascending,
): readonly number[] {
  if (direction === "ascending") return ascending;
  const descending = [...descendingForm].reverse();
  return direction === "descending" ? descending : [...ascending, ...descending.slice(1)];
}

export { getIntervalSemitones } from "../intervals";

function generateIntervalTarget({
  clef,
  enabledDirections,
  enabledIntervals,
  enabledNoteCategories,
}: GenerateIntervalTargetOptions): SequenceTarget {
  if (enabledDirections.size === 0) {
    throw new Error("At least one sequence direction must be enabled.");
  }

  if (enabledIntervals.size === 0) {
    throw new Error("At least one sequence interval must be enabled.");
  }

  return choosePatternTarget(enabledDirections, enabledIntervals, (direction, interval) => {
    const sign = getDirectionMultiplier(direction);
    const notes = selectPatternNotes(clef, enabledNoteCategories, {
      semitones: [0, sign * getIntervalSemitones(interval)],
      diatonicSteps: [0, sign * getIntervalDiatonicSteps(interval)],
    });
    return patternTarget(clef, {
      primary: getIntervalLabel(interval),
      secondary: direction === "ascending" ? "Ascending melodic interval" : "Descending melodic interval",
    }, notes);
  });
}

function generateScaleTarget({
  clef,
  enabledNoteCategories,
  enabledScaleDirections,
  enabledScales,
}: GenerateScaleTargetOptions): SequenceTarget {
  if (enabledScaleDirections.size === 0) {
    throw new Error("At least one scale direction must be enabled.");
  }

  if (enabledScales.size === 0) {
    throw new Error("At least one sequence scale must be enabled.");
  }

  return choosePatternTarget(enabledScaleDirections, enabledScales, (direction, scale) => {
    const notes = selectPatternNotes(clef, enabledNoteCategories, scalePattern(scale, direction));
    return patternTarget(clef, scaleName(scale, direction), notes);
  });
}

function scalePattern(scale: SequenceScale, direction: SequenceScaleDirection): TheoryPattern {
  const descendingForm = scale === "melodic-minor" ? "natural-minor" : scale;
  return {
    semitones: traverseOctave(SCALE_SEMITONE_PATTERNS[scale], direction, SCALE_SEMITONE_PATTERNS[descendingForm]),
    diatonicSteps: traverseOctave(SCALE_DIATONIC_PATTERNS[scale], direction),
  };
}

function scaleName(scale: SequenceScale, direction: SequenceScaleDirection): SequenceTarget["name"] {
  return {
    primary: SCALE_LABELS[scale],
    secondary: direction === "ascending" ? "Ascending one-octave scale"
      : direction === "descending" ? "Descending one-octave scale"
      : "Ascending and descending one-octave scale",
  };
}

/** Realize the requested tonic or throw if the full scale cannot be spelled in this clef. */
export function realizeScaleTarget({ clef, lowerTonicMidiNumber, scale, direction, rootLetter }: Readonly<{
  clef: Clef;
  lowerTonicMidiNumber: number;
  scale: SequenceScale;
  direction: SequenceScaleDirection;
  rootLetter?: NoteLetter;
}>): SequenceTarget {
  const { minMidi, maxMidi } = NOTE_RANGES[clef];
  if (!Number.isInteger(lowerTonicMidiNumber) || lowerTonicMidiNumber < minMidi || lowerTonicMidiNumber + 12 > maxMidi) {
    throw new RangeError(`The full scale from MIDI ${lowerTonicMidiNumber} must fit the ${clef} clef range (${minMidi}–${maxMidi}).`);
  }
  const spellings = getPatternSpellings(
    lowerTonicMidiNumber, scalePattern(scale, direction), rootLetter ? [rootLetter] : undefined,
  );
  if (spellings.length === 0) {
    throw new Error(`No valid theory spelling exists for MIDI ${lowerTonicMidiNumber}.`);
  }
  return patternTarget(clef, scaleName(scale, direction), getRandomItem(spellings));
}

function generateArpeggioTarget({
  clef,
  enabledArpeggios,
  enabledArpeggioDirections,
  enabledNoteCategories,
}: GenerateArpeggioTargetOptions): SequenceTarget {
  if (enabledArpeggioDirections.size === 0) {
    throw new Error("At least one sequence arpeggio direction must be enabled.");
  }

  if (enabledArpeggios.size === 0) {
    throw new Error("At least one sequence arpeggio must be enabled.");
  }

  return choosePatternTarget(enabledArpeggioDirections, enabledArpeggios, (direction, arpeggio) => {
    const notes = selectPatternNotes(clef, enabledNoteCategories, {
      semitones: traverseOctave(ARPEGGIO_SEMITONE_PATTERNS[arpeggio], direction),
      diatonicSteps: traverseOctave(ARPEGGIO_DIATONIC_PATTERNS[arpeggio], direction),
    });
    return patternTarget(clef, {
      primary: ARPEGGIO_LABELS[arpeggio],
      secondary: direction === "ascending" ? "Ascending one-octave arpeggio"
        : direction === "descending" ? "Descending one-octave arpeggio"
        : "Ascending and descending one-octave arpeggio",
    }, notes);
  });
}

function generateChordProgressionTarget({
  clef,
  enabledChordProgressionKeyIds,
  enabledChordProgressionTemplateIds,
}: GenerateChordProgressionTargetOptions): SequenceTarget {
  if (enabledChordProgressionKeyIds.size === 0) {
    throw new Error("At least one chord progression key must be enabled.");
  }

  if (enabledChordProgressionTemplateIds.size === 0) {
    throw new Error("At least one chord progression template must be enabled.");
  }

  const keys = Array.from(enabledChordProgressionKeyIds).map(
    getSupportedChordProgressionKey,
  );
  const templates = Array.from(enabledChordProgressionTemplateIds).map(
    getChordProgressionTemplate,
  );
  const compatiblePairs = keys.flatMap((key) =>
    templates
      .filter((template) => template.mode === key.mode)
      .map((template) => ({ key, template })),
  );

  if (compatiblePairs.length === 0) {
    throw new Error(
      "At least one enabled chord progression key and template must have matching modes.",
    );
  }

  const range = CHORD_PROGRESSION_RANGES[clef];
  const eligibleTargets: SequenceTarget[] = [];

  for (const { key, template } of compatiblePairs) {
    for (
      let tonicMidiNumber = range.minMidi;
      tonicMidiNumber <= range.maxMidi;
      tonicMidiNumber += 1
    ) {
      if (((tonicMidiNumber % 12) + 12) % 12 !== key.tonicPitchClass) {
        continue;
      }

      const progression = realizeChordProgression({
        key,
        template,
        tonicMidiNumber,
      });

      if (
        progression === null ||
        progression.chords.some((chord) =>
          chord.notes.some(
            (note) =>
              note.midiNumber < range.minMidi ||
              note.midiNumber > range.maxMidi,
          ),
        )
      ) {
        continue;
      }

      eligibleTargets.push({
        clef,
        name: {
          primary: progression.template.name,
          secondary: progression.key.name,
        },
        steps: progression.chords.map((chord) => ({
          durationTicks: SEQUENCE_DEFAULT_STEP_DURATION_TICKS,
          name: {
            primary: chord.romanNumeral,
            secondary: chord.chordName,
          },
          notes: chord.notes,
        })),
        timing: SEQUENCE_DEFAULT_TIMING,
      });
    }
  }

  if (eligibleTargets.length === 0) {
    throw new Error(
      `No playable chord progression targets exist in the ${clef} clef for the current settings.`,
    );
  }

  return getRandomItem(eligibleTargets);
}

export function generateSequenceTarget(
  options: GenerateSequenceTargetOptions,
): SequenceTarget {
  switch (options.exerciseType) {
    case "intervals":
      return generateIntervalTarget(options);

    case "scales":
      return generateScaleTarget(options);

    case "arpeggios":
      return generateArpeggioTarget(options);

    case "chord-progressions":
      return generateChordProgressionTarget(options);
  }
}
