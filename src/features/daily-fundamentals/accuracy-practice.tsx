import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAppMidiInput } from "@/hooks/use-app-midi-input";
import { CHORD_ATTEMPT_GRACE_MS } from "@/hooks/use-chord-attempt";
import { renderStaffNotation } from "@/lib/music/vexflow";
import { useNotationFontsReady } from "@/components/notation/use-notation-fonts-ready";
import { createContinuousMidiCapture } from "@/features/piece-practice/continuous/continuous-midi";
import type { MidiInputInfo, RawMidiMessage } from "@/lib/midi/midi-transport";
import type { Assignment } from "./curriculum-v1";
import { dailyJournal } from "./journal";
import { exerciseToken, gradeTarget, type Result } from "./session";

export function AccuracyPractice({ assignment, result, token, input }: {
  assignment: Assignment; result: Result; token: string; input: MidiInputInfo;
}) {
  const staff = useRef<HTMLDivElement>(null);
  const ready = useNotationFontsReady();
  const index = Math.min(result.earned, assignment.units - 1);
  const target = assignment.targets[index];
  const phrase = useMemo(() => {
    const group = assignment.family === "intervals" && target.notes.length === 1 ? 2
      : assignment.family === "scale" || assignment.family === "arpeggio" ? 4 : 1;
    // Start a fresh group when hands change so every note is read in its actual clef.
    const handStart = assignment.targets.findIndex(t => t.clef === target.clef);
    const start = index - (index - handStart) % group;
    const targets = assignment.targets.slice(start, start + group);
    const change = targets.findIndex(t => t.clef !== target.clef);
    return { groups: (change < 0 ? targets : targets.slice(0, change)).map(t => t.notes), active: index - start };
  }, [assignment, index, target]);
  const [feedback, setFeedback] = useState("");
  const [capture] = useState(() => createContinuousMidiCapture(input));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(new Set<number>());
  const lastSequence = useRef(-1);
  const cutoff = useRef(Infinity);
  function clear() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    pending.current.clear();
  }
  useLayoutEffect(() => clear, [token]);
  useLayoutEffect(() => {
    if (staff.current) renderStaffNotation(staff.current, { clef: target.clef, noteGroups: phrase.groups, activeGroupIndex: phrase.active, keySignature: assignment.key });
  }, [target, assignment.key, ready, phrase]);
  function grade(unit: number, notes: ReadonlySet<number>) {
    dailyJournal.change(state => {
      const next = gradeTarget(state, token, assignment, unit, notes);
      if (next !== state) setFeedback(next.active!.results[next.active!.index].earned > unit ? "Correct." : "Try that target again.");
      return next;
    });
  }
  function message(raw: RawMidiMessage) {
    if (document.hidden || raw.sequence <= lastSequence.current || raw.receivedAtMs < cutoff.current
      || (raw.sourceTimeStampMs !== null && raw.sourceTimeStampMs < cutoff.current)) return;
    lastSequence.current = raw.sequence;
    const attack = capture(raw, 0, 0);
    const active = dailyJournal.snapshot().data?.active;
    if (!attack || !active || exerciseToken(active) !== token) return;
    const current = active.results[active.index];
    if (current.outcome !== "Active") return;
    const unit = current.earned;
    if (assignment.targets[unit].notes.length === 1) { grade(unit, new Set([attack.midi])); return; }
    pending.current.add(attack.midi);
    if (timer.current === null) timer.current = setTimeout(() => {
      const notes = new Set(pending.current);
      clear();
      if (!document.hidden && cutoff.current !== Infinity) grade(unit, notes);
    }, CHORD_ATTEMPT_GRACE_MS);
  }
  useAppMidiInput({ rawInputId: input.id ?? undefined, onRawMessage: message,
    onOwnershipChange: owns => { clear(); cutoff.current = owns ? performance.now() : Infinity; },
    onInputConnectionChange: change => { clear(); cutoff.current = change.state === "connected" ? performance.now() : Infinity; } });
  return <div className="df-accuracy">
    <div ref={staff} role="img" className="df-target" aria-label={`${target.clef} clef, ${target.notes.map(n => n.name + n.octave).join(" and ")}`} />
    <p role="status">{feedback || (phrase.groups.length > 1 ? "Play the dark note. Read ahead to the next one." : "Play the target on the staff.")}</p>
  </div>;
}
