import { dynamics, levels } from "@/lib/technique/assessment";
import { chords, directions, families, feedback, pitch, scales, tonics, type Exercise, type Setup } from "./exercise";


const numbers = (count: number, start = 1) => Array.from({ length: count }, (_, i) => start + i);
const options = (values: readonly (string | number)[]) => Object.fromEntries(values.map(v => [v, v]));
export function SetupForm({ setup: s, exercise, change }: { setup: Setup; exercise: Exercise; change: (s: Setup) => void }) {
  const crawl = s.family === "crawl";
  const arp = s.family === "arpeggio";
  const update = (patch: Partial<Setup>) => change({ ...s, ...patch });
  function choice(key: keyof Setup, title: string, items: Record<string, string | number>) {
    return <label>{title}<select aria-label={title} value={String(s[key])} onChange={e => {
      const value = e.target.value;
      update({ [key]: typeof s[key] === "number" ? Number(value) : value,
        ...(key === "chord" && !value.includes("seventh") && s.inversion > 2 ? { inversion: 0 } : {}) });
    }}>{Object.entries(items).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>;
  }
  function check(key: "fingering" | "velocity" | "rhythm" | "guided", text: string) {
    return <label className="tc-check"><input type="checkbox" checked={s[key]} onChange={e => update({ [key]: e.target.checked })} />{text}</label>;
  }
  const low = exercise.targets[s.direction === "down" || s.direction === "reverse" ? exercise.steps : 0];
  const high = exercise.targets[s.direction === "down" || s.direction === "reverse" ? 0 : exercise.steps];
  return <>
    <div className="tc-tabs" role="group" aria-label="Exercise family">
      {(Object.keys(families) as Setup["family"][]).map(family => <button key={family} aria-pressed={family === s.family}
        onClick={() => update({ family })}>{families[family]}</button>)}
    </div>
    <div className="tc-pair">
      <fieldset><legend>Music</legend><div className="tc-grid">
        {choice("tonic", "Key", Object.fromEntries(tonics(s).map((t, i) => [i, t])))}
        {arp ? choice("chord", "Chord", chords) : crawl ? choice("shifts", "Hand shifts", options(numbers(21))) : choice("scale", "Scale", scales)}
        {choice("hand", "Hand", { Right: "Right", Left: "Left" })}
        {choice("register", "Lower tonic register", options(numbers(8, 0)))}
        {crawl ? <label>Upper thumb register<select aria-label="Upper thumb register" value={high.octave} onChange={e => {
          const shifts = numbers(21).filter(n => buildEnd(s, n) === Number(e.target.value));
          update({ shifts: shifts.find(n => n % 7 === s.shifts % 7) ?? shifts[0] });
        }}>{[...new Set(numbers(21).map(n => buildEnd(s, n)))].map(n => <option key={n}>{n}</option>)}</select></label>
          : choice("octaves", "Octaves", options(numbers(4)))}
        {arp && choice("inversion", "Inversion", s.chord.includes("seventh") ? {0:"Root position",1:"First",2:"Second",3:"Third"} : {0:"Root position",1:"First",2:"Second"})}
        {choice("direction", "Direction", directions)}
        {choice("keyboard", "Keyboard range", {full:"88 keys · A0–C8", compact:"76 keys · E1–G7", five:"61 keys · C2–C7", four:"49 keys · C2–C6"})}
        {check("fingering", "Show fingering")}
      </div>
      <p>{crawl ? "Thumb positions" : "Traversal"} · {pitch(low)} to {pitch(high)} · {exercise.targets.length} notes</p>
      {crawl && <p>{s.hand === "Left" ? "Proposed left-hand mirror. Start descending to reach down from the thumb." :
        "On the ascending path, skip the degree above the thumb. Shift the thumb on the way back. Reverse these moves to travel down."}</p>}
      {s.fingering && <p>{low.finger ? "Fingering is a guide only. MIDI cannot identify fingers." : "No verified fingering for this variation."}</p>}
      </fieldset>
      <fieldset><legend>Technique</legend><div className="tc-grid">
        {choice("dynamic", "Dynamics", dynamics)}
        {choice("articulation", "Articulation", { Natural: "Natural", Legato: "Legato", Staccato: "Staccato" })}
        {["rise", "fall", "arch", "valley", "alternate", "contour"].includes(s.dynamic) && <>
          {choice("from", "Soft level", options(levels))}{choice("to", "Loud level", options(levels))}
        </>}
        {check("velocity", "Even velocity")}{check("rhythm", "Even rhythm")}
        {choice("feedback", "Feedback", feedback)}
        {check("guided", "Metronome")}
        {s.guided && <>{choice("bpm", "Tempo (bpm)", options(numbers(161, 40)))}
          {choice("subdivision", "Subdivision", { 1: "Quarter", 2: "Eighth", 4: "Sixteenth" })}</>}
      </div>
      <p>{s.guided ? "Count four clicks, then play on the next beat." : "Set your own pace. Keep moving through mistakes."}</p>
      <p>Velocity reflects MIDI attacks. It cannot measure force or acoustic loudness. Articulation uses key releases, independent of pedal sound.</p>
      </fieldset>
    </div>
  </>;
}

function buildEnd(s: Setup, shifts: number) {
  return s.register + Math.floor(("CDEFGAB".indexOf(tonics(s)[s.tonic][0]) + shifts) / 7);
}
