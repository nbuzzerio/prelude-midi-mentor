import { getMusicKeyDefinition } from "@/lib/music/keys";
import type { Clef, PracticeTarget } from "@/types/practice";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { degreeNote, miniature, type FeaturedKey } from "./miniatures-v1";

export const categories = ["Keyboard mechanics", "Musical recognition", "Harmonic fluency", "Practical musicianship"] as const;
export const weekKeys = ["c-major", "g-major", "f-major", "a-minor"] as const;
export type Family = "scale" | "arpeggio" | "notes" | "intervals" | "chords" | "progression" | "rhythm" | "miniature";
export type Assignment = {
  id: string; title: string; objective: string; key: FeaturedKey; family: Family;
  seconds: number; units: number; unit: string; targets: PracticeTarget[]; score?: StaffBuilderScore;
};
export type DailyLesson = { week: number; session: number; key: FeaturedKey; assignments: Assignment[] };

function target(key: FeaturedKey, degrees: number[], clef: Clef, raised = false): PracticeTarget {
  return { clef, name: { primary: "" }, notes: degrees.map(d => degreeNote(key, d, clef, raised)) };
}

type Exercise = Pick<Assignment, "family" | "title" | "objective" | "targets" | "unit">;
function mechanics(key: FeaturedKey, day: number): Exercise {
  const left = day === 2 || day === 6;
  const clef = left ? "bass" : "treble";
  const arp = day === 3 || day === 5 || day === 7;
  const broken = day === 5;
  const degrees = broken ? [1, 3, 5, 3, 4, 6, 8, 6, 1, 3, 5, 1]
    : arp ? [1, 3, 5, 8, 5, 3, 1] : [1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1];
  const harmonic = key === "a-minor" && [4, 6].includes(day);
  const quality = harmonic ? "A harmonic minor" : key === "a-minor" && !arp ? "A natural minor" : getMusicKeyDefinition(key).name;
  const hands: Clef[] = day === 4 || day === 7 ? ["treble", "bass"] : [clef];
  const hand = hands.length === 2 ? "hands separately" : left ? "left hand" : "right hand";
  return { family: arp ? "arpeggio" : "scale", title: `${quality} ${broken ? "broken chords" : arp ? "arpeggio" : "scale"} · ${hand}`,
    objective: hands.length === 2 ? "Play the right-hand pattern, then the left. Follow the clef change and keep the turns even."
      : broken ? "Let the wrist travel with each change of shape. Play each written note in order."
      : `Play with the ${hand} up and back. Keep a relaxed wrist and plan the turn before you reach it.`,
    unit: "notes", targets: hands.flatMap(c => degrees.map(d => target(key, [d], c, harmonic))) };
}

function recognition(key: FeaturedKey, day: number): Exercise {
  if (day === 3 || day === 5 || day === 7) {
    const harmonic = day === 5;
    const pairs = [[1, 3], [2, 5], [1, 5], [5, 3], [1, 8]];
    return { family: "intervals", title: harmonic ? "Written intervals together" : "Melodic distances",
      objective: harmonic ? "Read both notes as one shape and play them together." : "Play each pair in order. Notice its direction and the space between notes.",
      unit: harmonic ? "intervals" : "notes", targets: pairs.flatMap(pair => harmonic
        ? [target(key, pair, "treble")] : pair.map(d => target(key, [d], "treble"))) };
  }
  const mixed = day >= 4;
  const degrees = day === 1 ? [1, 3, 2, 4, 3, 5, 4, 2, 1, 3] : [3, 1, 5, 2, 4, 6, 3, 7, 8, 5];
  return { family: "notes", title: mixed ? "Across the two clefs" : day === 2 ? "Bass landmarks" : "Treble landmarks",
    objective: "Find the written note on the keyboard. Check the clef before each attack.", unit: "notes",
    targets: degrees.map((d, i) => target(key, [d], day === 2 || (mixed && i % 2 === 1) ? "bass" : "treble")) };
}

function harmony(key: FeaturedKey, day: number, week: number): Exercise {
  const roots = [[1, 4, 5, 1], [1, 6, 4, 1], [1, 4, 1, 4, 1], [1, 5, 1, 5, 1],
    [1, 1, 4, 4, 1], [1, 4, 5, 1], [1, 6, 4, 5, 1]][day - 1];
  const minor = key === "a-minor";
  const titles = minor ? ["Minor-key triads", "Tonic and submediant", "i–iv changes", "i–V changes", "Turning the minor triad", "i–iv–V–i cadence", "Minor-key cadence review"]
    : ["Three primary triads", "Major and minor shapes", "I–IV changes", "I–V changes", "First inversion shapes", "I–IV–V–I cadence", "Cadence review"];
  const progression = [3, 4, 6, 7].includes(day);
  return { family: progression ? "progression" : "chords", title: titles[day - 1],
    objective: progression ? "Look for common tones as the harmony changes. Rearticulate each written chord together."
      : "Read the whole triad before playing. Strike the three keys as one gesture.", unit: "chords",
    targets: roots.map((r, i) => {
      let degrees = [r, r + 2, r + 4];
      if (day === 5 && i % 2 === 1) degrees = [r + 2, r + 4, r + 7];
      if (week >= 2 && day >= 6 && r === 4) degrees = [r - 3, r, r + 2];
      if (week >= 2 && day >= 6 && r === 5) degrees = [r - 5, r - 3, r];
      return target(key, degrees, "treble", minor && r === 5);
    }) };
}

export function lessonV1(position: number): DailyLesson {
  if (!Number.isInteger(position) || position < 0 || position >= 28) throw Error("Unknown curriculum session.");
  const w = Math.floor(position / 7), day = position % 7 + 1, key = weekKeys[w];
  const reviewKey = w > 0 && [6, 7].includes(day) ? weekKeys[(day === 6 ? w - 1 : 0)] : key;
  const id = `fundamentals-v1-w${w + 1}-s${day}`;
  const assignments: Assignment[] = [mechanics(key, day), recognition(reviewKey, day), harmony(key, day, w + 1)]
    .map((ex, i) => ({ ...ex, id: `${id}-${i + 1}`, key: i === 1 ? reviewKey : key, seconds: 120, units: ex.targets.length }));
  const score = miniature(key, w + 1, day, id);
  const rhythm = day === 3 || day === 6;
  assignments.push({ id: `${id}-4`, family: rhythm ? "rhythm" : "miniature", title: score.title, key,
    objective: rhythm ? "Tap the pulse, then play two readings with the click. Carry the beat through rests and longer notes."
      : "Study the opening phrase, then play it twice with the count-in. Keep moving if a note slips.", unit: "readings",
    seconds: 240, units: 2, targets: [], score });
  return { week: w + 1, session: day, key, assignments };
}
