import { useId, useState, type Ref } from "react";
import type { MelodyLimitedCapture } from "../melody-practice-result";

export function MelodyLimitedCaptureReport({ capture: { attacks }, headingRef }: Readonly<{
  capture: MelodyLimitedCapture;
  headingRef?: Ref<HTMLHeadingElement>;
}>) {
  const descriptionId = useId();
  const [field, setField] = useState({ attacks, position: 1, value: "1" });
  if (field.attacks !== attacks) {
    setField({ attacks, position: 1, value: "1" });
    return null;
  }
  const count = attacks.length;
  const attack = attacks[field.position - 1];
  return <section aria-label="Interrupted Melody capture" className="space-y-2 rounded border border-amber-500/50 p-3">
    <h3 ref={headingRef} tabIndex={-1} aria-describedby={descriptionId}>Melody input limit reached</h3>
    <p id={descriptionId} role="status">This attempt stopped after {count.toLocaleString()} captured attacks and received no score.</p>
    {attack && <details><summary className="min-h-11 cursor-pointer">Inspect captured notes</summary>
      <label>Attack number <input type="number" min={1} max={count} value={field.value} className="min-h-11 w-24 rounded bg-zinc-800 px-2"
        onChange={({ currentTarget: { value, valueAsNumber } }) => {
          const valid = Number.isInteger(valueAsNumber) && valueAsNumber >= 1 && valueAsNumber <= count;
          setField({ attacks, value, position: valid ? valueAsNumber : field.position });
        }}
        onBlur={() => setField({ ...field, value: String(field.position) })} /></label>
      <p>MIDI note {attack.midiNumber} · {attack.relativeTimeMs.toFixed(1)} ms from the downbeat · {attack.source === "midi" ? "MIDI input" : "On-screen keyboard"}{attack.attackVelocity === undefined ? "" : ` · Velocity ${attack.attackVelocity}`}</p>
    </details>}
  </section>;
}
