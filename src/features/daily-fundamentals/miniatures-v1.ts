import { getMusicKeyDefinition } from "@/lib/music/keys";
import { createTheoryPracticeNote, type NoteLetter } from "@/lib/music/note-utils";
import { durationToTicks, type StaffBuilderDuration } from "@/features/staff-builder/staff-builder-time";
import type { StaffBuilderEvent, StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import type { Clef } from "@/types/practice";

export type FeaturedKey = "c-major" | "g-major" | "f-major" | "a-minor";
export function degreeNote(key: FeaturedKey, degree: number, clef: Clef, raised = false) {
  const definition = getMusicKeyDefinition(key);
  const index = ((degree - 1) % 7 + 7) % 7;
  const spelling = definition.diatonicScale[index];
  const tonic = { "c-major": 60, "g-major": 55, "f-major": 65, "a-minor": 57 }[key];
  const midi = tonic - (clef === "bass" ? 12 : 0) + (spelling.pitchClass - definition.tonicPitchClass + 12) % 12
    + 12 * Math.floor((degree - 1) / 7) + (raised && index === 6 ? 1 : 0);
  return createTheoryPracticeNote(midi, spelling.letter);
}

// Original phrases. Each pair is [scale degree, quarter-note beats]; zero is a written rest.
type Bar = readonly (readonly [number, number])[];
const opening: Bar = [[1, 1], [3, 1], [5, 2]];
const answer: Bar = [[4, 1], [2, 1], [1, 2]];
const steps: Bar = [[3, 1], [4, 1], [5, 1], [0, 1]];
const echo: Bar = [[5, 1], [3, 1], [2, 2]];
const evening: Bar = [[5, 2], [4, 1], [3, 1]];
const eighths: Bar = [[3, .5], [4, .5], [5, 1], [3, 2]];
const returning: Bar = [[3, 1], [2, 1], [1, 2]];
const tripleCall: Bar = [[1, 1], [3, 1], [5, 1]];
const tripleReply: Bar = [[4, 1], [3, 1], [2, 1]];
const tripleClose: Bar = [[2, 1], [1, 2]];
const compoundCall: Bar = [[1, 1.5], [3, .5], [2, .5], [1, .5]];
const compoundReply: Bar = [[4, 1.5], [2, 1.5]];
const compoundClose: Bar = [[2, 1.5], [1, 1.5]];
const durations: Record<number, StaffBuilderDuration> = { .5: "eighth", 1: "quarter", 1.5: "dotted-quarter", 2: "half", 3: "dotted-half", 4: "whole" };
const titles = ["Morning Prelude", "Evening Melody", "Little Procession", "Echo", "Quiet Conversation", "The Morning Walk", "Morning Prelude · returning home"];

export function miniature(key: FeaturedKey, week: number, day: number, id: string): StaffBuilderScore {
  const triple = week === 3 && day >= 3;
  const compound = week === 3 && day === 7;
  const withBass = week === 4 && day >= 3;
  const meter = compound ? "6/8" : triple ? "3/4" : "4/4";
  const phraseBook: Bar[][] = [
    [opening, answer], [evening, returning], [steps, returning],
    [opening, echo, opening, answer], [echo, steps, evening, returning],
    [steps, echo, steps, answer], [opening, echo, evening, returning],
  ];
  let bars = phraseBook[day - 1];
  if (week === 2 && day >= 3) bars = bars.map((bar, i) => i === 0 ? eighths : bar);
  if (week === 2 && day === 7) bars = [opening, echo, eighths, returning, opening, echo, evening, returning];
  if (triple) {
    const waltzEcho: Bar = [[5, 1], [3, 2]];
    const waltzRest: Bar = [[3, 1], [0, 1], [2, 1]];
    const waltzStep: Bar = [[3, 1], [4, 1], [5, 1]];
    const waltzes: Bar[][] = [[tripleCall, tripleClose], [tripleCall, waltzEcho, tripleCall, tripleClose],
      [waltzEcho, waltzRest, tripleReply, tripleClose], [waltzStep, tripleReply, waltzStep, tripleClose]];
    bars = waltzes[day - 3] ?? [];
  }
  if (compound) bars = [compoundCall, compoundReply, compoundCall, compoundClose];
  const title = compound ? "Two rocking beats" : triple ? ["Little Waltz", "Echo in Three", "Waltz Conversation", "Three-step Walk"][day - 3]
    : week === 4 ? ["In the Lamplight", "Evening in Minor", "Slow Footsteps", "Echo over a Bass", "Two Voices", "Under the Arch", "Lamplight Reprise"][day - 1]
    : titles[day - 1] + (week === 2 ? " in G" : week === 3 ? " in F" : "");
  const measures = bars.map((bar, index) => {
    const line = (staff: Clef, notes: Bar): StaffBuilderEvent[] => {
      let startTick = 0;
      return notes.map(([degree, beats], n) => {
        const duration = durations[beats];
        const base = { id: `m${index + 1}-${staff}-${n}`, staff, startTick, rhythm: { status: "final" as const, duration } };
        startTick += durationToTicks(duration);
        if (!degree) return { ...base, kind: "rest" };
        const note = degreeNote(key, degree, staff);
        return { ...base, kind: "notes", pitches: [{ id: base.id + "-p", midiNumber: note.midiNumber,
          octave: note.octave, letter: note.name[0] as NoteLetter,
          accidental: note.name.includes("♭") ? "flat" : note.name.includes("♯") ? "sharp" : "natural" }] };
      });
    };
    const bassDegree = index % 2 ? (index === bars.length - 1 ? 1 : 5) : 1;
    const bass: Bar = !withBass ? [[0, triple ? 3 : 4]]
      : day < 6 ? [[bassDegree, 4]] : [[bassDegree, 2], [bassDegree === 5 ? 2 : 5, 2]];
    return { id: `m${index + 1}`, events: [...line("treble", bar), ...line("bass", bass)] };
  });
  return { schemaVersion: 4, id: id + "-score", title, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
    initialKeySignatureId: key, initialTimeSignature: meter, tempoBpm: compound ? 90 : 60, measures, annotations: [], ties: [] };
}
