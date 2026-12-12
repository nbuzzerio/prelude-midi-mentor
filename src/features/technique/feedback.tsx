import { getFullNoteName } from "@/lib/music/note-utils";
import type { Mark, Prescription, Report } from "@/lib/technique/assessment";
import { pitch } from "./exercise";
import type { PerformanceRecord } from "./performance";
import { description, objectives } from "./exercise";

const marks = { within: "✓ Within", near: "≈ Near", outside: "× Outside", unknown: "– Pending" };
const colors = { within: "#86efac", near: "#fde047", outside: "#fda4af", unknown: "#d4d4d8" };
type Row = Report["rows"][number];
type Dimension = "dynamic" | "steady" | "articulation" | "rhythm";
function dimensions(p: Prescription): [Dimension, string][] {
  const result: [Dimension, string][] = [];
  const o = p.objectives;
  if (o.dynamic !== "free") result.push(["dynamic", "Dynamics"]);
  if (o.velocity) result.push(["steady", "Velocity evenness"]);
  if (o.articulation !== "Natural") result.push(["articulation", o.articulation]);
  if (o.rhythm) result.push(["rhythm", "Rhythm"]);
  return result;
}
function Chart({ p, report, release = false }: { p: Prescription; report: Report; release?: boolean }) {
  const x = (i: number) => 10 + i * 700 / Math.max(1, p.targets.length - 1);
  const y = (v: number) => 90 - 80 * v / 127;
  const label = release ? "Key duration as a fraction of the next onset interval" : "MIDI velocity";
  const last = report.rows.at(-1);
  return <figure className="tc-chart">
    <figcaption>{label} {release ? " · line at 100%" : <>
      {last && <strong>{last.velocity}</strong>} {p.targets[0] !== null && " · blue line = target"} · {p.calibration ? "calibrated" : "approximate"}
    </>}</figcaption>
    <svg viewBox="0 0 720 100" role="img" aria-label={label}>
      {[10, 50, 90].map(v => <path key={v} d={"M10 " + v + " H710"} stroke="#3f3f46"/>)}
      {!release && p.targets[0] !== null && <polyline points={p.targets.map((v, i) => x(i) + "," + y(v!)).join(" ")}
        stroke="#7dd3fc" strokeWidth={3} fill="none" />}
      {release && <path d="M10 50 H710" stroke="#7dd3fc" strokeWidth="2" />}
      {report.end < p.targets.length && !release && <path d={"M" + x(report.end) + " 4 v92"} stroke="white" strokeDasharray="4 3" />}
      {report.rows.map((r, i) => {
        if (r.index === null || r.pitch === "uncertain" || (release && r.ratio === null)) return null;
        const status = release ? r.articulation : r.dynamic === "unknown" ? r.steady : r.dynamic;
        const cx = x(r.index);
        const cy = release ? 90 - Math.min(2, r.ratio!) * 40 : y(r.velocity);
        return <g key={i} transform={"translate(" + cx + " " + cy + ")"} fill={colors[status]}>
          <title>Note {r.index + 1} · {release ? Math.round(r.ratio! * 100) + "%" : r.velocity} · {status}</title>
          {status === "outside" ? <path d="M-4 -4 L4 4 M-4 4 L4 -4" stroke={colors[status]} strokeWidth={3}/> :
            status === "near" ? <path d="M0 -6 L6 0 L0 6 L-6 0 Z"/> : <circle r={p.targets.length > 100 ? 2 : 4} />}
        </g>;
      })}
    </svg>
  </figure>;
}
function pitchMark(r?: Row): Mark {
  return !r || r.pitch === "uncertain" ? "unknown" : r.pitch === "correct" ? "within" : "outside";
}
export function Live({ p, report }: { p: Prescription; report: Report }) {
  const last = report.rows.at(-1);
  return <>
    <div className="tc-marks" aria-label="Live feedback">
      <div>Pitch<strong style={{ color: colors[pitchMark(last)] }}>{last?.pitch ?? "– Pending"}</strong></div>
      {dimensions(p).map(([key, name]) => {
        const row = report.rows.at(key === "articulation" ? -2 : -1);
        const mark = row?.[key] ?? "unknown";
        return <div key={key}>{name}{key === "articulation" && " · previous"}
          <strong style={{ color: colors[mark] }}>{row?.pause && key === "rhythm" ? "× Pause" : marks[mark]}</strong></div>;
      })}
    </div>
    {(p.objectives.velocity || p.targets[0] !== null) && <Chart p={p} report={report}/>}
  </>;
}

export function Review({ record: r }: { record: PerformanceRecord }) {
  const { prescription: p, result, exercise, setup } = r;
  const { rows, end } = result;
  const expected = exercise.targets;
  const dims = dimensions(p);
  const count = (kind: Row["pitch"]) => rows.filter(row => row.pitch === kind).length;
  const assigned = new Set(rows.map(row => row.index));
  const omitted = expected.slice(0, end).flatMap((t, i) => assigned.has(i) ? [] : [(i + 1) + " " + pitch(t)]);
  return <>
    <div><h2>{exercise.title} · {r.completed ? "Completed" : "Interrupted"}</h2>
      <p>{description(setup)} · {objectives(setup)}</p>
      <p>{r.reason} · {new Date(r.started).toLocaleString()} · {((r.ended - r.started) / 1000).toFixed(1)} s · {end} of {expected.length} positions reached</p>
    </div>
    {!p.assessed ? <p>Unassessed practice · {r.attacks.length} attacks recorded.</p> : <>
      <div className="tc-marks">
        <div>Pitch accuracy<strong>{count("correct")} / {end || "–"}</strong></div>
        {dims.map(([key, label]) => {
          const measured = rows.filter(row => row[key] !== "unknown");
          return <div key={key}>{label}<strong>{measured.length ? measured.filter(row => row[key] === "within").length + " / " + measured.length : "Unavailable"}</strong></div>;
        })}
      </div>
      <p>Correct pitches per position reached. Technique shows attacks within target out of those measured.
        {" "}{count("wrong")} wrong · {count("extra")} extra · {count("uncertain")} uncertain · {expected.length - end} unreached.</p>
      {!!omitted.length && <p>Skipped positions{count("uncertain") ? " (estimated)" : ""} · {omitted.join(", ")}</p>}
      {result.changes.map(change => <p key={change.first}>Notes {change.first + 1}–{change.last + 1} · Velocity {change.direction}.
        {" "}Median change {change.observed > 0 ? "+" : ""}{change.observed} against a target of {change.expected > 0 ? "+" : ""}{change.expected}.</p>)}
      <div className="tc-pair">
        {(setup.velocity || setup.dynamic !== "free") && <Chart p={p} report={result}/>}
        {rows.some(row => row.ratio !== null) && <Chart p={p} report={result} release/>}
      </div>
      <p>{r.pedal || r.pedalDown ? "Sustain pedal observed." : "No sustain observed."} {r.unmatched} unmatched releases.
        {" "}{r.attacks.filter(a => !a.reliable).length} uncertain attack times. Final notes, gaps and ambiguous releases have no connection measurement.</p>
      <details><summary>Note by note · {rows.length} attacks</summary>
        <p>Velocity shown against target. Key duration uses the time to the next attack. Timing shows deviation from {setup.guided ? "the scheduled pulse" : "recent pace"}. A dash means unavailable.</p>
        <div className="tc-scroll"><table><thead><tr><th>Position</th><th>Played</th><th>Pitch</th><th>Velocity</th><th>Key held</th><th>Timing</th>
          {dims.map(([k, name]) => <th key={k}>{name}</th>)}</tr></thead><tbody>
          {rows.map((row, i) => <tr key={i}>
            <td>{row.index === null || row.pitch === "uncertain" ? "–" : (row.index + 1) + " " + pitch(expected[row.index])}</td>
            <td>{getFullNoteName(row.midi)}</td><td>{row.pitch}</td>
            <td>{row.velocity} / {row.index === null || row.pitch === "uncertain" ? "–" : p.targets[row.index] ?? "–"}</td>
            <td>{row.ratio === null ? "–" : Math.round(row.ratio * 100) + "%"}</td>
            <td>{row.offset === null ? "–" : row.pause ? "Pause" : Math.round(row.offset) + " ms"}</td>
            {dims.map(([k]) => <td key={k} style={{color:colors[row[k]]}}>{row[k] === "unknown" ? "–" : marks[row[k]]}</td>)}
          </tr>)}
        </tbody></table></div>
      </details>
    </>}
  </>;
}
