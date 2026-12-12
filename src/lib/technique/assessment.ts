import { align } from "./alignment";

export const levels = ["pp", "p", "mp", "mf", "f", "ff"] as const;
type Level = typeof levels[number];
export const dynamics = {
  free: "No level target", pp: "pp · Pianissimo", p: "p · Piano", mp: "mp · Mezzo-piano", mf: "mf · Mezzo-forte",
  f: "f · Forte", ff: "ff · Fortissimo", rise: "Crescendo", fall: "Diminuendo", arch: "Cresc. then dim.",
  valley: "Dim. then cresc.", contour: "Cresc. up, dim. down",
  alternate: "Alternate in fours", stairs: "Steps from pp to ff",
};
export type Objectives = {
  dynamic: keyof typeof dynamics;
  from: Level;
  to: Level;
  velocity: boolean;
  rhythm: boolean;
  articulation: "Legato" | "Staccato" | "Natural";
};
export type Calibration = { input: string; date: number; soft: number; medium: number; loud: number };
export type Attack = {
  midi: number; velocity: number; at: number; reliable: boolean; release?: number; ambiguous?: boolean;
};
export const parameters = {
  version: 1, soft: 30, medium: 65, loud: 100, timing: 0.15, legatoMin: 0.85, legatoMax: 1.2, staccatoMax: 0.55,
};
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}
export function calibrate(input: string, date: number, samples: number[]): Calibration | null {
  if (samples.length !== 9 || samples.some(v => !Number.isInteger(v) || v < 1 || v > 127)) return null;
  const [soft, medium, loud] = [0, 3, 6].map(i => median(samples.slice(i, i + 3)));
  return medium - soft >= 8 && loud - medium >= 8 ? { input, date, soft, medium, loud } : null;
}

export function envelope(o: Objectives, positions: number[], calibration: Calibration | null) {
  const { soft, medium, loud } = calibration ?? parameters;
  const velocity = (x: number) => Math.round(x < 0.5 ? soft + (medium - soft) * x * 2 : medium + (loud - medium) * (x * 2 - 1));
  const lo = levels.indexOf(o.from) / 5;
  const hi = levels.indexOf(o.to) / 5;
  return positions.map((height, i) => {
    const x = i / Math.max(1, positions.length - 1);
    let amount: number;
    switch (o.dynamic) {
      case "free": return null;
      case "rise": amount = x; break;
      case "fall": amount = 1 - x; break;
      case "arch": amount = 1 - Math.abs(2 * x - 1); break;
      case "valley": amount = Math.abs(2 * x - 1); break;
      case "contour": amount = height; break;
      case "alternate": amount = Math.floor(i / 4) % 2; break;
      case "stairs": return velocity(Math.floor(6 * i / positions.length) / 5);
      default: return velocity(levels.indexOf(o.dynamic) / 5);
    }
    return velocity(lo + amount * (hi - lo));
  });
}
export type Mark = "within" | "near" | "outside" | "unknown";
function mark(distance: number, tolerance: number): Mark {
  return distance <= tolerance ? "within" : distance <= tolerance * 2 ? "near" : "outside";
}
export function articulationMark(kind: Objectives["articulation"], ratio: number | null): Mark {
  if (kind === "Natural" || ratio === null) return "unknown";
  if (kind === "Staccato") return ratio <= parameters.staccatoMax ? "within" : ratio <= 0.75 ? "near" : "outside";
  return ratio >= parameters.legatoMin && ratio <= parameters.legatoMax ? "within"
    : ratio >= 0.7 && ratio <= 1.4 ? "near" : "outside";
}
export type Prescription = {
  pitches: number[];
  targets: (number | null)[];
  calibration: Calibration | null;
  objectives: Objectives;
  intervalMs: number | null;
  assessed: boolean;
};

type Sample = { index: number | null; pitch: string; velocity: number };
type Trend = { first: number; last: number; expected: number; observed: number; direction: "rising" | "falling" | "level" };

// Measure the shape separately from the pointwise tolerance. Even when two
// nearby target bands overlap, a flat phrase should still be described as flat.
function phraseChanges(targets: (number | null)[], rows: Sample[]): Trend[] {
  const changes: Trend[] = [];
  if (targets[0] === null) return changes;
  let first = 0;
  let direction = 0;
  function measure(last: number) {
    const width = Math.floor((last - first + 1) / 3);
    if (width < 2) return;
    const samples = rows.filter(r => r.pitch !== "uncertain" && r.index !== null && r.index >= first && r.index <= last);
    const a = samples.filter(r => r.index! < first + width);
    const b = samples.filter(r => r.index! > last - width);
    const minimum = Math.max(2, Math.ceil(width / 2));
    if (a.length < minimum || b.length < minimum) return;
    const change = (value: (row: Sample) => number) => median(b.map(value)) - median(a.map(value));
    const expected = change(r => targets[r.index!]!);
    if (Math.abs(expected) < 2) return;
    const observed = change(r => r.velocity);
    changes.push({ first, last, expected, observed,
      direction: Math.abs(observed) < 2 ? "level" : observed > 0 ? "rising" : "falling" });
  }
  for (let i = 1; i < targets.length; i++) {
    const next = Math.sign(targets[i]! - targets[i - 1]!);
    if (!next) continue;
    if (direction && next !== direction) { measure(i - 1); first = i - 1; }
    direction = next;
  }
  if (direction) measure(targets.length - 1);
  return changes;
}

export function assess(p: Prescription, attacks: Attack[]) {
  const { end, positions, uncertain } = align(p.pitches, attacks.map(a => a.midi));
  if (!p.assessed) return { end, rows: [], changes: [] };
  const o = p.objectives;
  const { loud, soft } = p.calibration ?? parameters;
  const tolerance = Math.max(4, Math.round((loud - soft) / 8));
  const pace: number[] = [];
  const residuals: number[] = [];
  const rows = attacks.map((a, i) => {
    const index = positions[i];
    const certain = index !== null && !uncertain[i];
    const pitch = uncertain[i] ? "uncertain" : index === null ? "extra" : p.pitches[index] === a.midi ? "correct" : "wrong";
    const target = certain ? p.targets[index] : null;
    const residual = a.velocity - (target ?? 0);
    const dynamic: Mark = target === null ? "unknown" : mark(Math.abs(residual), tolerance);
    const steady: Mark = !certain || !o.velocity || residuals.length < 2 ? "unknown"
      : mark(Math.abs(residual - median(residuals.slice(-5))), tolerance);
    if (certain) residuals.push(residual);

    const next = attacks[i + 1];
    const adjacent = certain && next && !uncertain[i + 1] && positions[i + 1] === index + 1;
    const interval = adjacent && a.reliable && next.reliable && next.at > a.at ? next.at - a.at : null;
    const ratio = interval !== null && !a.ambiguous && a.release !== undefined && a.release > a.at
      ? (a.release - a.at) / interval : null;
    const articulation = articulationMark(o.articulation, ratio);

    // Self-paced spacing is attached to the arriving note. Estimate locally,
    // excluding pauses. Guided timing compares every reliable onset to audio time.
    const prev = attacks[i - 1];
    const spacing = certain && prev && !uncertain[i - 1] && positions[i - 1] === index - 1
      && prev.reliable && a.reliable && a.at > prev.at ? a.at - prev.at : null;
    const reference = p.intervalMs ?? (pace.length >= 2 ? median(pace.slice(-5)) : null);
    const pause = spacing !== null && reference !== null && spacing > 2.5 * reference;
    const offset = !o.rhythm || !certain || !a.reliable || reference === null ? null
      : p.intervalMs !== null ? a.at - index * reference : spacing === null ? null : spacing - reference;
    const rhythm: Mark = offset === null || reference === null ? "unknown" : pause ? "outside"
      : mark(Math.abs(offset), Math.max(20, parameters.timing * reference));
    if (spacing !== null && !pause) pace.push(spacing);
    return { index, pitch, dynamic, steady, rhythm, articulation, ratio, spacing, offset, pause, velocity: a.velocity, midi: a.midi };
  });
  return { end, rows, changes: phraseChanges(p.targets.slice(0, end), rows) };
}
export type Report = ReturnType<typeof assess>;
