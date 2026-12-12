import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePracticePreference } from "@/hooks/use-practice-preference";
import { buildExercise, initial, parseSetup, pitch, type Setup } from "./exercise";
import { Live, Review } from "./feedback";
import { readCalibration } from "./history";
import { Notation } from "./notation";
import { description, objectives } from "./exercise";
import { SetupForm } from "./setup";
import { usePerformance } from "./use-performance";
import "./technique.css";

export default function Technique() {
  const preference = usePracticePreference("technique", parseSetup);
  const [setup, setSetup] = useState(preference.saved ?? initial);
  const exercise = useMemo(() => buildExercise(setup), [setup]);
  const { screen, show, input, inputs, select, midi, start, restart, close, issue, storage, retry, history } = usePerformance();
  const calibration = screen.kind === "setup" && input?.id ? readCalibration(input.id) : null;
  const shell = useRef<HTMLElement>(null);
  const previous = useRef(screen.kind);
  useLayoutEffect(() => {
    if (previous.current !== screen.kind && screen.kind !== "starting") {
      shell.current?.focus({ preventScroll: true });
      shell.current?.scrollIntoView({ block: "nearest" });
    }
    previous.current = screen.kind;
  }, [screen.kind]);

  function change(next: Setup) {
    setSetup(next);
    if (!buildExercise(next).error) preference.remember(next);
  }
  const connect = <button className="tc-primary" onClick={() => void midi.connectMidi()}>Connect MIDI</button>;
  const back = <button onClick={() => show({ kind: "setup" })}>Return to setup</button>;
  const historyButton = <button onClick={() => void history()}>History</button>;
  const playing = screen.kind === "playing" ? screen : null;
  const current = playing?.report.end ?? 0;
  const target = playing?.take.exercise.targets[current];

  return <section className="tc" aria-label="Scales & Technique" ref={shell} tabIndex={-1}>
    {issue && <p role="alert">{issue}</p>}
    {midi.error && <p role="alert">{midi.error}</p>}
    {storage !== "saved" && storage !== "saving" && <div role="alert">
      {storage === "pending" ? "Recovery copy stored on this device. History write pending." : storage === "memory" ?
        "Unsaved performance in memory. Keep this tab open and retry before reloading." : "Recovery storage unavailable or unreadable. Check site data."}
      <button onClick={retry}>Retry save</button>
    </div>}
    {screen.kind === "setup" && <>
      <header><h1>Scales &amp; Technique</h1>
        <div className="tc-actions">{historyButton}
          {input ? <button className="tc-primary" disabled={!!exercise.error} onClick={() => void start(setup)}>Start exercise</button> : connect}
        </div>
      </header>
      <div className="tc-device">
        {input ? <>
          {inputs.length > 1 ? <select aria-label="MIDI input" value={input.id!} onChange={e => select(e.target.value)}>
            {inputs.map(i => <option key={i.id} value={i.id!}>{i.name ?? i.id}</option>)}
          </select> : <strong>{input.name ?? "MIDI connected"}</strong>}
          <span>{calibration ? "Calibrated · " + [calibration.soft, calibration.medium, calibration.loud].join(" / ") : "Approximate dynamics"}</span>
          <button onClick={() => void start()}>{calibration ? "Recalibrate" : "Calibrate velocity"}</button>
        </> : <p>Connect a MIDI piano with a device ID. Use your piano’s own sound.</p>}
      </div>
      {exercise.error && <p role="alert">{exercise.error}</p>}
      <SetupForm setup={setup} exercise={exercise} change={change}/>
    </>}
    {screen.kind === "starting" && <header><h2>Preparing piano…</h2><button onClick={() => close("Stopped")}>Cancel</button></header>}
    {screen.kind === "calibrate" && <>
      <header><h1>Calibrate velocity</h1><button onClick={() => close("Stopped")}>Cancel</button></header>
      <h2 role="status">Play three {["soft", "medium", "loud"][Math.floor(screen.velocities.length / 3)]} notes · {screen.velocities.length % 3} of 3</h2>
      <p>Use comfortable soft, medium and loud attacks. No need to play as hard as possible. Nine notes save a new profile for this input.</p>
      <p>Velocities · {screen.velocities.join(" · ") || "Waiting for piano"}</p>
    </>}
    {playing && <>
      <header><div><h1>{playing.take.exercise.title}</h1><p>{description(playing.take.setup)}</p></div>
        <div className="tc-actions">
          <button onClick={() => close("Stopped")}>Stop</button>
          <button onClick={restart}>Restart</button>
          <button className="tc-primary" onClick={() => close("Finished")}>Finish</button>
        </div>
      </header>
      <p>{objectives(playing.take.setup)}</p>
      <div className="tc-position">
        <strong>{playing.count ? "Count in · " + playing.count : target ? "Play " + pitch(target) : "Ready to finish"}</strong>
        <progress value={current} max={playing.take.exercise.targets.length} aria-label="Traversal"/>
        <span>{current} of {playing.take.exercise.targets.length}</span>
      </div>
      <Notation exercise={playing.take.exercise} setup={playing.take.setup} current={current} />
      {playing.take.setup.feedback === "live" ? <Live p={playing.take.prescription} report={playing.report}/> :
        <p>{playing.take.setup.feedback === "off" ? "Unassessed practice" : "Feedback at the end"} · Play through, then choose Finish.</p>}
    </>}
    {screen.kind === "review" && <>
      {(screen.archived || storage === "saved" || storage === "saving") && <p role="status">
        {!screen.archived && storage === "saving" ? "Saving performance…" : "Saved in History on this device."}
      </p>}
      <header><h1>Performance review</h1><div className="tc-actions">
        {historyButton}{back}
        <button onClick={() => { change(screen.record.setup); show({kind:"setup"}); }}>Change objectives</button>
        {input ? <button className="tc-primary" onClick={() => { change(screen.record.setup); void start(screen.record.setup); }}>Repeat</button> : connect}
      </div></header>
      <Review record={screen.record}/>
    </>}
    {screen.kind === "history" && <>
      <header><h1>Recent performances</h1>{back}</header>
      <p>{screen.records.length ? "Latest 30 performances on this device" : "No performances saved yet."}</p>
      {screen.records.map(r => <button className="tc-record" key={r.id} onClick={() => show({ kind: "review", record: r, archived: true })}>
        <strong>{r.exercise.title}</strong> · {description(r.setup)}<br/>{new Date(r.started).toLocaleString()} · {r.completed ? "Completed" : "Interrupted"} · {r.reason}
      </button>)}
    </>}
  </section>;
}
