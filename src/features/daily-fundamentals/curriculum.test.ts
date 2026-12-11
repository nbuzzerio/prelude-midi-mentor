import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getMusicKeyDefinition } from "@/lib/music/keys";
import { writtenPitchMidiNumber, type NoteLetter } from "@/lib/music/note-utils";
import { durationToTicks, getMeasureCapacityTicks } from "@/features/staff-builder/staff-builder-time";
import { projectContinuousPassage } from "@/features/piece-practice/continuous/continuous-projection";
import { assessContinuous } from "@/features/piece-practice/continuous/continuous-assessment";
import { lessonV1, weekKeys } from "./curriculum-v1";
import { begin, emptyJournal, exerciseToken, gradeTarget } from "./session";

const positions = Array.from({ length: 28 }, (_, i) => i);
describe("built-in Fundamentals revision 1", () => {
  it.each(positions)("validates all four assignments of curriculum position %i", position => {
    const lesson = lessonV1(position);
    expect(lessonV1(position)).toEqual(lesson);
    expect(lesson.key).toBe(weekKeys[Math.floor(position / 7)]);
    expect(lesson.assignments.map(a => a.seconds)).toEqual([120, 120, 120, 240]);
    for (const [index, a] of lesson.assignments.entries()) {
      if (a.score) {
        const s = a.score;
        const p = projectContinuousPassage(s, 0, s.measures.length - 1, s.tempoBpm);
        expect(p.expected.length).toBeGreaterThan(3);
        expect(s.measures.length).toBeGreaterThanOrEqual(2);
        expect(s.measures.length).toBeLessThanOrEqual(8);
        expect(p.meter).toBe(s.initialTimeSignature);
        const expectedOnsets: number[][] = [];
        for (const m of s.measures) {
          const onsets = new Map<number, number[]>();
          for (const staff of ["treble", "bass"]) {
            let tick = 0;
            for (const e of m.events.filter(e => e.staff === staff)) {
              expect(e.startTick).toBe(tick);
              if (e.rhythm.status !== "final") throw Error("Unresolved rhythm");
              tick += durationToTicks(e.rhythm.duration);
              if (e.kind === "notes") for (const n of e.pitches) {
                expect(writtenPitchMidiNumber(n.letter, n.accidental, n.octave)).toBe(n.midiNumber);
                onsets.set(e.startTick, [...onsets.get(e.startTick) ?? [], n.midiNumber]);
              }
            }
            expect(tick).toBe(getMeasureCapacityTicks(p.meter));
          }
          expectedOnsets.push(...[...onsets.entries()].sort((a, b) => a[0] - b[0]).map(([, notes]) => notes.sort((a,b) => a-b)));
        }
        expect(p.expected.map(e => e.target.expectedMidiNumbers)).toEqual(expectedOnsets);
        let id = 0;
        const attacks = p.expected.flatMap(e => e.target.expectedMidiNumbers.map(midi => ({ id: ++id, midi, channel: 0, velocity: 80,
          timeMs: e.timeMs, sourceTimeStampMs: e.timeMs, receivedAtMs: e.timeMs, audioTimeSeconds: e.timeMs / 1000,
          uncertaintyMs: 5, input: { id: "piano", name: "Piano" }, source: "physical-midi" as const })));
        expect(assessContinuous(p, attacks)).toMatchObject({ matched: id, onTime: id, missing: 0, wrong: 0 });
        continue;
      }
      let state = begin({ ...emptyJournal(), position }, "id", "2026-01-01");
      const active = state.active!;
      active.index = index; active.results[index].outcome = "Active";
      for (const [unit, target] of a.targets.entries()) {
        const pitches = target.notes.map(n => n.midiNumber);
        target.notes.forEach(n => {
          expect(writtenPitchMidiNumber(n.name[0] as NoteLetter, n.name.includes("♭") ? "flat" : n.name.includes("♯") ? "sharp" : "natural", n.octave)).toBe(n.midiNumber);
          expect(n.midiNumber).toBeGreaterThanOrEqual(43); expect(n.midiNumber).toBeLessThanOrEqual(84);
        });
        state = gradeTarget(state, exerciseToken(active), a, unit, new Set(pitches));
        if (index === 2) {
          const pcs = pitches.map(n => n % 12);
          expect(pcs.some(root => pcs.includes((root + 7) % 12) && (pcs.includes((root + 3) % 12) || pcs.includes((root + 4) % 12)))).toBe(true);
        }
      }
      expect(state.active!.results[index]).toMatchObject({ earned: a.units, outcome: "Completed", errors: 0 });
    }
  });
  it("retains all family identities, review keys and a stable historical revision", () => {
    const lessons = positions.map(lessonV1);
    const list = lessons.flatMap(l => l.assignments);
    expect(new Set(list.map(a => a.id)).size).toBe(112);
    expect(new Set(list.map(a => a.family)).size).toBe(8);
    expect(lessons[19].assignments[1].key).toBe("g-major");
    expect(lessons[27].assignments[1].key).toBe("c-major");
    expect(createHash("sha256").update(JSON.stringify(lessons)).digest("hex")).toMatchInlineSnapshot(`"49f31109ff2d2e808a711b25c64790fa1f77a8dfa6badf6362e3047881c863b2"`);
  });
  it("builds the scale, arpeggio, melodic intervals and cadence from their written scale degrees", () => {
    for (const w of [0, 1, 2, 3]) {
      const first = lessonV1(w * 7);
      const tonic = getMusicKeyDefinition(first.key).tonicPitchClass;
      const pitches = (day: number, category: number) => lessonV1(w * 7 + day - 1).assignments[category].targets.map(t => t.notes.map(n => n.midiNumber));
      const notes = pitches(1, 0).flat();
      expect(notes.slice(0, 8)).toEqual(notes.slice(7).reverse());
      expect(notes.slice(0, 8).map(n => n - notes[0])).toEqual(w === 3 ? [0,2,3,5,7,8,10,12] : [0,2,4,5,7,9,11,12]);
      const arp = pitches(3, 0).flat();
      expect(arp.map(n => n - arp[0])).toEqual([0,w === 3 ? 3 : 4,7,12,7,w === 3 ? 3 : 4,0]);
      const pair = pitches(3, 1).flat();
      expect([2,4,8].map(i => Math.abs(pair[i+1]-pair[i]))).toEqual([5,7,12]);
      const cadence = pitches(6, 2);
      expect(cadence.map(p => (p[0] % 12 - tonic + 12) % 12)).toEqual(w === 0 ? [0,5,7,0] : [0,0,11,0]);
    }
    const minor = lessonV1(24).assignments[0].targets.slice(0,15).map(t => t.notes[0].name);
    expect(minor.filter(n => n === "G♯")).toHaveLength(2);
  });
});
