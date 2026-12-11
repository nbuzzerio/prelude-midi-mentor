import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useAppMidiInput } from "@/hooks/use-app-midi-input";
import { useNotationFontsReady } from "@/components/notation/use-notation-fonts-ready";
import { renderStaffBuilderMeasure } from "@/features/staff-builder/notation/render-staff-builder-measure";
import type { StaffBuilderScore } from "@/features/staff-builder/staff-builder-types";
import { projectContinuousPassage } from "@/features/piece-practice/continuous/continuous-projection";
import { ContinuousSession } from "@/features/piece-practice/continuous/continuous-session";
import type { MidiInputInfo } from "@/lib/midi/midi-transport";
import type { Assignment } from "./curriculum-v1";
import { dailyJournal } from "./journal";
import { recordReading, type Result } from "./session";

const Measure = memo(function Measure({ score, index }: { score: StaffBuilderScore; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const fonts = useNotationFontsReady();
  useLayoutEffect(() => {
    if (!ref.current) return;
    const grand = score.measures.some(m => m.events.some(e => e.staff === "bass" && e.kind === "notes"));
    renderStaffBuilderMeasure(ref.current, score, index, grand ? { grandReading: { width: 340, pitchSources: [], topLaneReservation: 0 } }
      : { visibleStaff: "treble", readingFlowWidth: 340, readingFlowCompact: true });
  }, [score, index, fonts]);
  return <div ref={ref} className="df-measure" role="img" aria-label={`Measure ${index + 1}, ${score.measures[index].events.filter(e => e.kind === "notes").map(e => e.kind === "notes" && e.pitches.map(p => p.letter + (p.accidental === "sharp" ? " sharp " : p.accidental === "flat" ? " flat " : "") + p.octave).join(" and ")).join(", ")}`} />;
});

export function PassagePractice({ assignment, token, result, input, stopRef }: {
  assignment: Assignment; token: string; result: Result; input: MidiInputInfo; stopRef: RefObject<(() => void) | null>;
}) {
  const score = assignment.score!;
  const passage = useMemo(() => projectContinuousPassage(score, 0, score.measures.length - 1, score.tempoBpm), [score]);
  const [engine] = useState(() => new ContinuousSession(passage, input, { list: async () => [], save: async attempt => {
    // stop() hands us the terminal evidence before its caller advances the exercise token.
    // Accept it synchronously, even when an earlier checkpoint is still writing.
    dailyJournal.change(state => recordReading(state, token, assignment, attempt));
    await dailyJournal.flush();
  } }));
  const view = useSyncExternalStore(engine.subscribe, engine.snapshot);
  const lastSequence = useRef(-1);
  useAppMidiInput({ rawInputId: input.id ?? undefined, onOwnershipChange: engine.ownershipChanged,
    onRawMessage: m => {
      if (m.sequence <= lastSequence.current) return;
      lastSequence.current = m.sequence;
      engine.rawMessage(m);
    }, onInputConnectionChange: c => c.state === "connected" ? engine.reconnect(c.input.id) : engine.disconnect(c.input.id) });
  useLayoutEffect(() => {
    stopRef.current = engine.stop;
    return () => { stopRef.current = null; engine.interrupt("Practice paused."); };
  }, [engine, stopRef]);
  const playing = view.phase === "playing";
  const measure = Math.min(score.measures.length - 1, Math.floor(view.elapsedMs / passage.measureMs));
  const live = playing || view.phase === "count-in";
  const latest = result.readings.at(-1);
  const measureRefs = useRef<(HTMLDivElement | null)[]>([]);
  useLayoutEffect(() => {
    if (playing) measureRefs.current[measure]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [measure, playing]);
  return <div className="df-passage">
    {view.phase === "ready" && result.readings.some(r => !r.finished) &&
      <p className="df-note">Your earlier reading evidence is retained. Restart the unfinished reading from measure 1.</p>}
    <div className="df-reading-bar">
      <span>{score.initialTimeSignature} · {Math.round(60000 / passage.pulseMs)} {score.initialTimeSignature === "6/8" ? "dotted-quarter" : "quarter-note"} beats/min</span>
      {view.phase === "ready" && <button className="df-primary" disabled={view.midiNote === null} onClick={engine.begin}>Start count-in</button>}
      {live && <strong>{playing ? `Measure ${measure + 1}` : "Count in"} · Beat {view.pulse || 1}</strong>}
      {view.phase === "results" && result.outcome === "Active" && view.save === "saved" &&
        <button className="df-primary" onClick={() => { engine.replay(); engine.begin(); }}>Play again with count-in</button>}
      {view.save === "failed" && <button onClick={view.phase === "results" ? engine.retrySave : engine.begin}>Retry reading save</button>}
    </div>
    <p role="status">{view.error ?? (view.phase === "ready" ? (view.midiNote === null ? "Play any piano key to check input, then start the count-in." : "Piano ready. Start when you have read the opening.")
      : view.phase === "results" && latest ? (latest.played ? `${latest.matched} pitches matched · ${latest.onTime} on time.` : "No attacks recorded. Try the reading again.")
      : view.phase === "starting" ? "Preparing count-in…" : "Follow the click through the end of the phrase.")}</p>
    <div className="df-score">{score.measures.map((m, i) => <div key={m.id} ref={el => { measureRefs.current[i] = el; }} data-current={playing && measure === i}>
      <span aria-hidden="true">{i + 1}</span><Measure score={score} index={i} />
    </div>)}</div>
  </div>;
}
