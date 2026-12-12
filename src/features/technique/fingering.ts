import type { Setup } from "./exercise";

// Indexed from the low end. The return retraces the same physical positions.
export function fingers(s: Setup, steps: number) {
  if (s.family === "crawl" && s.tonic === 0 && s.hand === "Right") {
    return Array.from({ length: steps + 1 }, (_, i) => [1, 2, 3, 4, 5, 4, 3, 2][i % 8]);
  }
  // See docs/TECHNIQUE.md for the teaching references. These are cycles
  // across octave joins with separate outside fingers at white-key endpoints.
  const right = s.hand === "Right";
  const cycle = (pattern: string, first = Number(pattern[0]), last = Number(pattern[0])) =>
    Array.from({ length: steps + 1 }, (_, i) => i === 0 ? first : i === steps ? last : Number(pattern[i % pattern.length]));
  if (s.family === "scale" && s.scale === "major") {
    switch (s.tonic) {
      case 1: return cycle(right ? "2312341" : "3214321");
      case 3: return cycle(right ? "3123412" : "3214321");
      case 6: return cycle(right ? "2341231" : "4321321");
      case 8: return cycle(right ? "3412312" : "3214321");
      case 10: return cycle(right ? "4123123" : "3214321");
      case 5: return right ? cycle("1234123", 1, 4) : cycle("1432132", 5);
      case 11: return right ? cycle("1231234", 1, 5) : cycle("1321432", 4);
      default: return right ? cycle("1231234", 1, 5) : cycle("1432132", 5);
    }
  }
  if (s.family === "arpeggio" && s.inversion === 0 && ["major", "minor"].includes(s.chord)
      && [0, 2, 4, 5, 7, 9].includes(s.tonic)) {
    return right ? cycle("123", 1, 5) : cycle("142", 5);
  }
  return undefined;
}
