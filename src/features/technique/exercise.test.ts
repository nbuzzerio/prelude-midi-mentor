import { describe, expect, it } from "vitest";
import { writtenPitchMidiNumber, type NoteLetter } from "@/lib/music/note-utils";
import { buildExercise, chords, directions, initial, keyboards, parseSetup, pitch, scales, type Setup } from "./exercise";

const exercise = (changes: Partial<Setup>) => buildExercise({ ...initial, direction: "up", ...changes });
const notes = (changes: Partial<Setup>) => exercise(changes).targets.map(pitch).join(" ");
const both = (ascending: string) => ascending + " " + ascending.split(" ").slice(0, -1).reverse().join(" ");
const patterns: [Partial<Setup>, string][] = [
  [{}, "C3 D3 E3 F3 G3 A3 B3 C4 D4 E4 F4 G4 A4 B4 C5"],
  [{ tonic: 1 }, "D♭3 E♭3 F3 G♭3 A♭3 B♭3 C4 D♭4 E♭4 F4 G♭4 A♭4 B♭4 C5 D♭5"],
  [{ tonic: 6 }, "F♯3 G♯3 A♯3 B3 C♯4 D♯4 E♯4 F♯4 G♯4 A♯4 B4 C♯5 D♯5 E♯5 F♯5"],
  [{ tonic: 9, scale: "harmonic-minor", octaves: 1 }, "A3 B3 C4 D4 E4 F4 G♯4 A4"],
  [{ family: "arpeggio" }, "C3 E3 G3 C4 E4 G4 C5"],
  [{ family: "arpeggio", tonic: 9, chord: "minor" }, "A3 C4 E4 A4 C5 E5 A5"],
  [{ family: "crawl", shifts: 5 }, "C3 E3 F3 G3 A3 G3 F3 E3 D3 F3 G3 A3 B3 A3 G3 F3 E3 G3 A3 B3 C4 B3 A3 G3 F3 A3 B3 C4 D4 C4 B3 A3 G3 B3 C4 D4 E4 D4 C4 B3 A3"],
];
describe("written technical exercises", () => {
  it.each(patterns)("plays %j and retraces its full path with one turn", (changes, golden) => {
    expect(notes(changes)).toBe(golden);
    expect(notes({ ...changes, direction: "both" })).toBe(both(golden));
    expect(notes({ ...changes, direction: "down" })).toBe(golden.split(" ").reverse().join(" "));
  });
  it("raises only the ascending sixth and seventh in melodic minor", () => {
    const a: Partial<Setup> = { tonic: 9, scale: "melodic-minor", octaves: 1 };
    expect(notes({ ...a, direction: "both" })).toBe("A3 B3 C4 D4 E4 F♯4 G♯4 A4 G4 F4 E4 D4 C4 B3 A3");
    expect(notes({ ...a, direction: "reverse" })).toBe("A4 G4 F4 E4 D4 C4 B3 A3 B3 C4 D4 E4 F♯4 G♯4 A4");
  });
  it("keeps mirrored crawls and unverified fingering distinct", () => {
    expect(notes({family:"crawl", hand:"Left", shifts:1, direction:"down"})).toBe("D3 B2 A2 G2 F2 G2 A2 B2 C3");
    for (const s of [{family:"crawl",hand:"Left"}, {family:"crawl",tonic:1}, {fingering:false}, {family:"arpeggio",inversion:1}] as Partial<Setup>[])
      expect(exercise(s).targets.every(t => !t.finger)).toBe(true);
    expect(exercise({family:"crawl", shifts:2}).targets.map(t => t.finger).join("")).toBe("12345432123454321");
  });
  it.each([[0, "123123412312345", "543213214321321"], [1, "231234123123412", "321432132143213"],
    [6, "234123123412312", "432132143213214"]] as const)("uses hand-specific crossings for tonic %i", (tonic, right, left) => {
    for (const hand of ["Right","Left"] as const)
      expect(exercise({ tonic, hand }).targets.map(t => t.finger).join("")).toBe(hand === "Right" ? right : left);
  });
  it("rejects invalid bounds, unsupported settings and reaches beyond the thumb", () => {
    expect(parseSetup(initial).ok).toBe(true);
    for (const bad of [{ schemaVersion:2 }, { shifts:22 }, { bpm:0 }, {register:7}, {family:"arpeggio",inversion:3},
      {keyboard:"four",family:"crawl",shifts:6,register:5}, {keyboard:"four",hand:"Left",family:"crawl",register:2}])
      expect(parseSetup({ ...initial, ...bad }).ok).toBe(false);
  });
  it("exhausts tonic, scale form, inversion, length, hand and direction against independent pitch intervals", () => {
    const intervals = { major:[0,2,4,5,7,9,11], "natural-minor":[0,2,3,5,7,8,10], "harmonic-minor":[0,2,3,5,7,8,11], "melodic-minor":[0,2,3,5,7,9,11] };
    const triads = { major:[0,4,7], minor:[0,3,7], "major-seventh":[0,4,7,11], "minor-seventh":[0,3,7,10], "dominant-seventh":[0,4,7,10] };
    const signatures = ["C Db D Eb E F F# G Ab A Bb B", "Cm C#m Dm Ebm Em Fm F#m Gm Abm Am Bbm Bm"];
    function check(s: Setup, cycle: number[], minor: boolean) {
      const ex = buildExercise(s);
      const n = ex.steps;
      const desc = s.direction === "down" || s.direction === "reverse";
      const returning = s.direction === "both" || s.direction === "reverse";
      if (ex.signature !== signatures[Number(minor)].split(" ")[s.tonic] || ex.targets.length !== n * (returning ? 2 : 1) + 1) throw Error(JSON.stringify(s));
      for (const [i, t] of ex.targets.entries()) {
        const written = writtenPitchMidiNumber(t.name[0] as NoteLetter, t.name.includes("♭") ? "flat" : t.name.includes("♯") ? "sharp" : "natural", t.octave);
        const down = i > n ? !desc : desc;
        const index = (desc ? Math.abs(n - i) : n - Math.abs(n - i)) + s.inversion;
        const pattern = s.scale === "melodic-minor" && down ? intervals["natural-minor"] : cycle;
        const midi = 48 + s.tonic + 12 * Math.floor(index / cycle.length) + pattern[index % cycle.length];
        if (t.midiNumber !== written || written !== midi || t.up === down || (t.finger && (t.finger < 1 || t.finger > 5)))
          throw Error(JSON.stringify({s, t, midi, i}));
      }
    }
    for (let tonic = 0; tonic < 12; tonic++) for (const hand of ["Right","Left"] as const)
      for (const direction of Object.keys(directions) as Setup["direction"][]) for (const octaves of [1,2,3,4]) {
        const s = { ...initial, tonic, hand, direction, octaves };
        for (const scale of Object.keys(scales) as Setup["scale"][]) check({ ...s, scale }, intervals[scale], scale !== "major");
        for (const chord of Object.keys(chords) as Setup["chord"][]) for (const inversion of triads[chord].keys())
          check({ ...s, family:"arpeggio", chord, inversion }, triads[chord], chord.startsWith("minor"));
      }
  });
  it("checks full pitch extents for every keyboard, register and crawl shift", () => {
    for (const keyboard of Object.keys(keyboards) as Setup["keyboard"][]) for (const hand of ["Right","Left"] as const)
      for (let register = 0; register <= 7; register++) for (let shifts = 1; shifts <= 21; shifts++) {
        const ex = exercise({ family:"crawl", keyboard, hand, register, shifts, direction:"both", tonic:shifts % 12 });
        const [lo, hi] = keyboards[keyboard];
        expect(!!ex.error).toBe(ex.targets.some(t => t.midiNumber < lo || t.midiNumber > hi));
        expect(ex.targets.length).toBe(16 * shifts + 1);
      }
  });
});
