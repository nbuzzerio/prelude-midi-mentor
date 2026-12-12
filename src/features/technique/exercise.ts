import { booleanField, enumField, parseConfig } from "@/lib/config-validation";
import { ARPEGGIO_SEMITONE_PATTERNS, SCALE_SEMITONE_PATTERNS } from "@/lib/music/generators/sequences";
import { createTheoryPracticeNote, type NoteLetter } from "@/lib/music/note-utils";
import { dynamics, levels, type Objectives } from "@/lib/technique/assessment";
import { fingers } from "./fingering";

export const scales = { major: "Major", "natural-minor": "Natural minor", "harmonic-minor": "Harmonic minor", "melodic-minor": "Classical melodic minor" };
export const chords = { major: "Major triad", minor: "Minor triad", "dominant-seventh": "Dominant seventh", "major-seventh": "Major seventh", "minor-seventh": "Minor seventh" };
export const directions = { up: "Ascending", down: "Descending", both: "Ascend then descend", reverse: "Descend then ascend" };
export const families = { scale: "Scales", arpeggio: "Arpeggios", crawl: "Scale Crawl" };
export const feedback = { live: "Live and final review", review: "Final review only", off: "Unassessed practice" };
export const keyboards = {
  full: [21, 108], compact: [28, 103], five: [36, 96], four: [36, 84],
} as const;
export type Setup = Objectives & {
  schemaVersion: 1;
  family: keyof typeof families;
  scale: keyof typeof scales;
  chord: keyof typeof chords;
  tonic: number;
  hand: "Right" | "Left";
  register: number;
  keyboard: keyof typeof keyboards;
  octaves: number;
  shifts: number;
  inversion: number;
  direction: keyof typeof directions;
  guided: boolean;
  bpm: number;
  subdivision: number;
  fingering: boolean;
  feedback: keyof typeof feedback;
};
export const initial: Setup = {
  schemaVersion: 1, family: "scale", scale: "major", chord: "major", tonic: 0, hand: "Right", register: 3,
  keyboard: "full", octaves: 2, shifts: 5, inversion: 0, direction: "both",
  dynamic: "mf", from: "p", to: "f", velocity: true, rhythm: true, articulation: "Natural",
  guided: false, bpm: 80, subdivision: 2, fingering: true, feedback: "live",
};
const integer = (min: number, max: number) => (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

export function parseSetup(value: unknown) {
  const parsed = parseConfig<Setup>(value, {
    schemaVersion: enumField([1]), family: enumField(Object.keys(families)), scale: enumField(Object.keys(scales)),
    chord: enumField(Object.keys(chords)), tonic: integer(0, 11), register: integer(0, 7), keyboard: enumField(Object.keys(keyboards)),
    hand: enumField(["Right", "Left"]), octaves: integer(1, 4), shifts: integer(1, 21), inversion: integer(0, 3),
    direction: enumField(Object.keys(directions)), guided: booleanField, bpm: integer(40, 200), subdivision: enumField([1, 2, 4]),
    dynamic: enumField(Object.keys(dynamics)), from: enumField(levels), to: enumField(levels), velocity: booleanField, rhythm: booleanField,
    articulation: enumField(["Natural", "Legato", "Staccato"]), feedback: enumField(Object.keys(feedback)), fingering: booleanField,
  });
  if (parsed.ok && buildExercise(parsed.value).error) return { ok: false, reason: "corrupt" } as const;
  return parsed;
}

// Use A-flat minor instead of G-sharp minor so the raised leading note is a single natural.
export function tonics(s: Setup) {
  const minor = s.family === "scale" ? s.scale !== "major" : s.family === "arpeggio" && s.chord.startsWith("minor");
  return (minor ? "C C♯ D E♭ E F F♯ G A♭ A B♭ B" : "C D♭ D E♭ E F F♯ G A♭ A B♭ B").split(" ");
}
export function buildExercise(s: Setup) {
  const crawl = s.family === "crawl";
  const arp = s.family === "arpeggio";
  const root = tonics(s)[s.tonic];
  const minor = arp ? s.chord.startsWith("minor") : !crawl && s.scale !== "major";
  const signature = root.replace("♭", "b").replace("♯", "#") + (minor ? "m" : "");
  const base = 12 * (s.register + 1) + s.tonic;
  const letter = "CDEFGAB".indexOf(root[0]);
  const chord = ARPEGGIO_SEMITONE_PATTERNS[s.chord];
  const period = arp ? chord.length - 1 : 7;
  const steps = crawl ? s.shifts * 8 : s.octaves * period;
  const mirrored = crawl && s.hand === "Left";
  const ascending = s.direction !== "down" && s.direction !== "reverse";
  const returns = s.direction === "both" || s.direction === "reverse";
  const digits = s.fingering ? fingers(s, steps) : undefined;
  const targets = Array.from({ length: steps * (returns ? 2 : 1) + 1 }, (_, i) => {
    const up = i <= steps ? ascending : !ascending;
    const progress = i <= steps ? i : i - steps;
    const index = up ? progress : steps - progress;
    let degree = index + (arp ? s.inversion : 0);
    if (crawl) {
      const j = mirrored ? steps - index : index;
      const offset = Math.floor(j / 8) + [0, 2, 3, 4, 5, 4, 3, 2][j % 8];
      degree = mirrored ? s.shifts - offset : offset;
    }
    const octave = Math.floor(degree / period);
    const part = degree - octave * period;
    const scale = crawl ? "major" : s.scale === "melodic-minor" && !up ? "natural-minor" : s.scale;
    const midi = base + octave * 12 + (arp ? chord : SCALE_SEMITONE_PATTERNS[scale])[part];
    const written = "CDEFGAB"[(letter + (arp ? part * 2 : part)) % 7] as NoteLetter;
    return { ...createTheoryPracticeNote(midi, written), finger: digits?.[index], up, position: index / steps };
  });
  const [low, high] = keyboards[s.keyboard];
  const title = root + " " + (crawl ? "major Scale Crawl" : arp ? chords[s.chord] + " arpeggio" : scales[s.scale] + " scale");
  const error = arp && s.inversion >= period ? "Choose an inversion available for this chord."
    : targets.some(t => t.midiNumber < low || t.midiNumber > high) ? "Outside your keyboard. Change the register or shorten the traversal."
    : ["rise", "fall", "arch", "valley", "alternate", "contour"].includes(s.dynamic) && levels.indexOf(s.from) >= levels.indexOf(s.to)
      ? "Choose a softer low dynamic than the high dynamic." : "";
  return { targets, title, signature, error, steps };
}
export function description(s: Setup) {
  const length = s.family === "crawl" ? s.shifts + (s.shifts === 1 ? " shift" : " shifts") :
    s.octaves + (s.octaves === 1 ? " octave" : " octaves");
  const inversion = s.family === "arpeggio" ? ["Root position", "1st inversion", "2nd inversion", "3rd inversion"][s.inversion] + " · " : "";
  return inversion + s.hand + " hand · " + length + " · " + directions[s.direction];
}
export function objectives(s: Setup) {
  const detail = ["rise", "fall", "arch", "valley", "alternate", "contour"].includes(s.dynamic)
    ? " (" + s.from + "–" + s.to + ")" : "";
  return [dynamics[s.dynamic] + detail, s.articulation, s.velocity && "Even velocity", s.rhythm && "Even rhythm",
    s.guided ? s.bpm + " bpm · " + ({1:"quarters",2:"eighths",4:"sixteenths"}[s.subdivision]) : "Self-paced"].filter(Boolean).join(" · ");
}
export type Exercise = ReturnType<typeof buildExercise>;
export type Target = Exercise["targets"][number];
export const pitch = (t: Target) => t.name + t.octave;
