import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BookOpen, ChevronRight, Clock3, Layers3, Music2, Piano } from "lucide-react";
import { AppMidiContext } from "@/components/midi/midi-context";
import MidiStatus from "@/components/midi/midi-status";
import { useAppMidiInput } from "@/hooks/use-app-midi-input";
import { resolvePiano } from "@/lib/midi/piano-preference";
import { getMusicKeyDefinition } from "@/lib/music/keys";
import { requestBrowserDownload } from "@/lib/files/browser-download";
import { AccuracyPractice } from "./accuracy-practice";
import { PassagePractice } from "./passage-practice";
import { categories, lessonV1, type DailyLesson } from "./curriculum-v1";
import { dailyJournal } from "./journal";
import { begin, exerciseToken, leaveExercise, repeat, updateResult, type Attempt, type Result } from "./session";
import "./daily-fundamentals.css";

const icons = [Piano, BookOpen, Layers3, Music2];
const isoNow = () => new Date().toISOString();
function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
function IdleInput() { useAppMidiInput({}); return null; }
function ChoosePiano() {
  const midi = useContext(AppMidiContext)!;
  return <p className="df-note"><button className="df-primary" onClick={midi.piano?.open}>Choose MIDI piano</button> Check the port that receives your notes.</p>;
}
function LessonLabel({ lesson }: { lesson: DailyLesson }) {
  return <p className="df-label">Week {lesson.week} <span> / </span> Session {lesson.session} of 7</p>;
}

function evidence(r: Result) {
  if (!r.readings.length) return r.earned + r.errors ? `${r.earned} correct in ${r.earned + r.errors} attempts` : "";
  const total = (key: "matched" | "onTime" | "early" | "late" | "uncertain" | "wrong" | "missing" | "extras") => r.readings.reduce((n, reading) => n + reading[key], 0);
  return `${total("matched")} pitches matched · ${total("wrong")} wrong · ${total("missing")} missed · ${total("extras")} extra. Timing of matched pitches: ${total("onTime")} on time, ${total("early")} early, ${total("late")} late, ${total("uncertain")} uncertain.`;
}
function Summary({ attempt, close, history }: { attempt: Attempt; close: () => void; history: boolean }) {
  const lesson = lessonV1(attempt.position);
  const elapsed = attempt.results.reduce((n, r) => n + r.elapsedMs, 0);
  const mostRetries = attempt.results.slice(0, 3).reduce((best, r, i, items) => r.errors > items[best].errors ? i : best, 0);
  const reading = attempt.results[3];
  const observation = attempt.results[mostRetries].errors
    ? `Revisit “${lesson.assignments[mostRetries].title}”. It took ${attempt.results[mostRetries].errors} extra ${attempt.results[mostRetries].errors === 1 ? "attempt" : "attempts"}.`
    : reading.readings.some(r => r.early + r.late > 0) ? "Some matched notes landed early or late. Listen through the count-in before your next reading."
    : attempt.results[0].earned ? `You played ${attempt.results[0].earned} mechanics notes correctly${attempt.results[0].errors === 0 ? " on the first try" : ""}.` : null;
  return <><LessonLabel lesson={lesson} /><h1>{attempt.advanced ? "Session finished" : "Session ended early"}</h1>
    <p>{getMusicKeyDefinition(lesson.key).name} · {clock(elapsed)} practice time · Cycle {attempt.cycle}</p>
    <ol className="df-list">{attempt.results.map((r, i) => <li key={r.assignmentId}>
      <div><p className="df-label">{categories[i]}</p><h3>{lesson.assignments[i].title}</h3>
        {r.outcome !== "Not attempted" && <p>{r.earned} of {lesson.assignments[i].units} {lesson.assignments[i].unit} · {clock(r.elapsedMs)}</p>}
        {evidence(r) && <p className="df-evidence">{evidence(r)}</p>}</div><strong>{r.outcome}</strong>
    </li>)}</ol>
    {observation && <div className="df-observation"><h3>For your next session</h3><p>{observation}</p></div>}
    {!attempt.advanced && <p>This session is available to try again. This attempt stays in your history.</p>}
    <button className="df-primary" onClick={close}>{history ? "Back to history" : "Finish"}</button></>;
}

function Practice({ attempt, lesson, leave, pause }: { attempt: Attempt; lesson: DailyLesson; leave: (early: boolean) => void; pause: () => void }) {
  const token = exerciseToken(attempt);
  const assignment = lesson.assignments[attempt.index], result = attempt.results[attempt.index];
  const done = result.outcome === "Completed";
  const stop = useRef<(() => void) | null>(null);
  const midi = useContext(AppMidiContext)!;
  // Practice is keyed by exercise token. Bind once, including a first connection
  // after Begin. Losing the port retires the live reader, not the exercise lock.
  const selected = midi.piano?.input;
  const [source, bind] = useState(selected ?? null);
  if (!source && selected && !done) bind(selected);
  const input = done ? selected : resolvePiano(source, midi.connectedInputs);
  const freeze = midi.piano?.freeze;
  useLayoutEffect(() => source && !done ? freeze?.() : undefined, [source, done, freeze]);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const checkpoint = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }); }, [token]);
  useLayoutEffect(() => {
    if (done) return;
    let previous = performance.now();
    function tick(closeClock = false) {
      const now = performance.now();
      const elapsed = Math.max(0, now - previous);
      previous = now;
      if (elapsed > 0) dailyJournal.change(state => updateResult(state, token, r => ({ ...r, elapsedMs: r.elapsedMs + elapsed }), closeClock));
    }
    checkpoint.current = tick;
    const timer = setInterval(tick, 1000);
    return () => { clearInterval(timer); tick(true); checkpoint.current = null; };
  }, [token, done]);
  useEffect(() => {
    const suspend = () => {
      checkpoint.current?.();
      stop.current?.();
      // pagehide may reach the journal before it reaches this mounted exercise.
      dailyJournal.checkpointForReload();
      pause();
    };
    const visibility = () => { if (document.hidden) suspend(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", suspend);
    return () => { document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pagehide", suspend); };
  }, [pause]);
  const overdue = !done && result.elapsedMs >= assignment.seconds * 1000;
  const proceed = (early: boolean) => { checkpoint.current?.(); stop.current?.(); leave(early); };
  return <>
    <div className="df-kicker"><span>Week {lesson.week} · {getMusicKeyDefinition(assignment.key).name}</span><span>Exercise {attempt.index + 1} of 4</span></div>
    <div className="df-track" aria-label={`Exercise ${attempt.index + 1} of 4`}>{categories.map((c, i) => <span key={c} data-reached={i <= attempt.index} />)}</div>
    <p className="df-label">{categories[attempt.index]}</p>
    <h1 ref={title} tabIndex={-1}>{assignment.title}</h1><p className="df-objective">{assignment.objective}</p>
    {!input && !done && (source ? <div className="df-note">
      <p role="status">Connect your MIDI piano ({source.name ?? source.id}) to continue. Your progress is kept if you change pianos.</p>
      <button className="df-primary" onClick={() => { pause(); midi.piano?.open(); }}>Pause and change piano</button>
    </div> : midi.status === "connected" ? <ChoosePiano /> : <p className="df-note">Connect your MIDI piano to play this exercise.</p>)}
    {!input ? <IdleInput />
      : assignment.score ? <PassagePractice key={JSON.stringify([input.id, input.name])} input={input} assignment={assignment} result={result} token={token} stopRef={stop} />
      : <AccuracyPractice key={JSON.stringify([input.id, input.name])} input={input} assignment={assignment} result={result} token={token} />}
    <div className="df-progress"><strong>{result.earned} of {assignment.units} {assignment.unit}</strong>
      <span><Clock3 size={15} aria-hidden="true" /> {clock(result.elapsedMs)} / {clock(assignment.seconds * 1000)} recommended</span>
      <progress max={assignment.units} value={result.earned} aria-label="Exercise completion" /></div>
    {done && <p role="status" className="df-note">Exercise complete.</p>}
    {overdue && <p role="status" className="df-note">Recommended practice time reached. Keep practicing or continue to the next exercise.</p>}
    <div className="df-actions">{(done || overdue) && <button className="df-primary" onClick={() => proceed(false)}>
      {overdue ? (attempt.index === 3 ? "Continue to session review" : "Continue to Next Exercise") : attempt.index === 3 ? "Review session" : "Next exercise"}<ChevronRight size={18} /></button>}
      {!confirmEnd && <button className="df-link" onClick={() => setConfirmEnd(true)}>End session early</button>}</div>
    {confirmEnd && <div className="df-confirm"><p>End this session and keep the progress you’ve earned?</p>
      <button onClick={() => setConfirmEnd(false)}>Keep practicing</button> <button onClick={() => proceed(true)}>End and review</button></div>}
  </>;
}

export default function DailyFundamentals() {
  const { data, error, pending, conflict, recoveryCopy } = useSyncExternalStore(dailyJournal.subscribe, dailyJournal.snapshot);
  const midi = useContext(AppMidiContext)!;
  const [screen, setScreen] = useState<"landing" | "practice" | "summary" | "history" | "detail">("landing");
  const [selected, setSelected] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState("");
  const position = data?.active?.position ?? data?.position ?? 0;
  const lesson = useMemo(() => lessonV1(Math.min(27, position)), [position]);
  const selectedAttempt = data?.history.find(a => a.id === selected);
  useEffect(() => { void dailyJournal.load(); }, []);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (dailyJournal.snapshot().pending) event.preventDefault(); };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  const practicing = data?.active && screen === "practice";
  const start = () => {
    if (!data?.active) dailyJournal.change(s => begin(s, crypto.randomUUID(), isoNow()));
    setScreen("practice");
  };
  const leave = (early: boolean) => {
    if (!data?.active) return;
    const id = data.active.id, token = exerciseToken(data.active);
    dailyJournal.change(state => leaveExercise(state, token, early, isoNow()));
    if (!dailyJournal.snapshot().data?.active) { setSelected(id); setScreen("summary"); }
  };
  return <section aria-label="Daily Fundamentals workspace" className="df-shell">
    <header className="df-header">{screen === "landing" ? <h1>Daily Fundamentals</h1> : <span><Piano size={19} aria-hidden="true" /> Daily Fundamentals</span>}
      <MidiStatus deviceName={midi.piano?.input ? midi.deviceName : "MIDI piano settings"} status={midi.status} error={midi.error} onConnect={midi.status === "connected" && midi.piano ? midi.piano.open : midi.connectMidi} /></header>
    {!practicing && midi.status === "connected" && !midi.piano?.input && <ChoosePiano />}
    {error && <div role="alert" className="df-note">{error} {conflict
      ? <button onClick={() => window.location.reload()}>Reopen saved journal</button>
      : recoveryCopy === null && <button onClick={() => data ? void dailyJournal.flush().catch(() => {}) : void dailyJournal.load()}>Retry {data ? "save" : "opening history"}</button>}</div>}
    {recoveryCopy !== null && <div className="df-note">
      <h2>Separate recovery copy</h2>
      <p>Your saved journal is shown below. This tab also has an unsaved copy that could not be applied safely.
        Download it to keep the evidence. Discard the tab’s copy to resume practice here.</p>
      <button onClick={() => {
        try {
          requestBrowserDownload(new Blob([recoveryCopy], { type: "application/json" }), "daily-fundamentals-recovery.json");
          setDownloadStatus("Recovery download requested.");
        } catch { setDownloadStatus("Download could not start. Your copy is still here."); }
      }}>Download recovery copy</button>
      {confirmDiscard ? <><p>Discard this tab’s unsaved recovery copy?</p>
        <button onClick={() => setConfirmDiscard(false)}>Keep copy</button>
        <button onClick={() => { dailyJournal.discardRecovery(); setConfirmDiscard(false); }}>Confirm discard</button></>
        : <button onClick={() => setConfirmDiscard(true)}>Discard recovery copy</button>}
      <p role="status">{downloadStatus}</p>
    </div>}
    {!practicing && <IdleInput />}
    {!data ? <p role="status">Opening Daily Fundamentals…</p> : practicing && data.active ?
      <Practice key={exerciseToken(data.active)} attempt={data.active} lesson={lesson} leave={leave} pause={() => setScreen("landing")} /> :
      (screen === "summary" || screen === "detail") && selectedAttempt ? <Summary attempt={selectedAttempt} history={screen === "detail"} close={() => setScreen(screen === "detail" ? "history" : "landing")} /> :
      screen === "history" ? <><h1>Session history</h1>{!data.history.length && <p>Your finished and interrupted sessions will appear here.</p>}
        <ol className="df-list">{data.history.slice().reverse().map(a => <li key={a.id}><div><h3>Week {Math.floor(a.position / 7) + 1} · Session {a.position % 7 + 1}</h3>
          <p>{new Date(a.started).toLocaleString()} · Cycle {a.cycle} · {a.advanced ? "Finished" : "Ended early"}</p></div>
          <button aria-label={`View session from ${new Date(a.started).toLocaleString()}`} onClick={() => { setSelected(a.id); setScreen("detail"); }}>View</button></li>)}</ol>
        <button onClick={() => setScreen("landing")}>Back to Daily Fundamentals</button></>
      : <>{data.position === 28 && <h2>Four weeks complete</h2>}
        {data.position === 28 ? <><p>You’ve reached the end of the four-week curriculum. Start another cycle and keep your earlier sessions in history.</p>
          <button className="df-primary" disabled={recoveryCopy !== null} onClick={() => dailyJournal.change(repeat)}>Repeat the curriculum</button></>
        : <><div className="df-lesson"><LessonLabel lesson={lesson} /><h2>{getMusicKeyDefinition(lesson.key).name}</h2>
          <span><Clock3 size={16} aria-hidden="true" /> About 10 minutes</span></div>
          <ol className="df-list">{lesson.assignments.map((a, i) => { const Icon = icons[i]; return <li key={a.id}><Icon className="df-icon" aria-hidden="true" />
            <div><p className="df-label">{categories[i]}</p><h3>{a.title}</h3></div><span>{a.seconds / 60} min</span></li>; })}</ol>
          {data.active && <p className="df-note">Session in progress · Exercise {data.active.index + 1} of 4. Resume with your earned progress.</p>}
          <button className="df-primary" disabled={recoveryCopy !== null} onClick={start}>{data.active ? "Resume Daily Fundamentals" : "Begin Daily Fundamentals"}<ChevronRight size={18} /></button></>}
        <button className="df-link" onClick={() => setScreen("history")}>Session history</button></>}
    {(screen === "summary" || screen === "detail") && <p role="status" className="df-evidence">{pending ? (error ? "Save pending." : "Saving session…") : "Saved on this device."}</p>}
  </section>;
}
