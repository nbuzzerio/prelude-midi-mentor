import { lessonV1, type Assignment } from "./curriculum-v1";
import type { Attempt, Journal, Reading, Result } from "./session";

const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const elapsed = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const id = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const date = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const position = (v: unknown): v is number => count(v) && v < 28;
const unique = (items: readonly { id: string }[]) => new Set(items.map(item => item.id)).size === items.length;
const lessons = Array.from({ length: 28 }, (_, i) => lessonV1(i));

function isReading(value: unknown): value is Reading {
  if (!record(value) || !id(value.id) || !elapsed(value.observedMs) || typeof value.finished !== "boolean") return false;
  for (const k of ["revision", "played", "matched", "wrong", "missing", "extras", "early", "late", "onTime", "uncertain"]) {
    if (!count(value[k])) return false;
  }
  const r = value as Reading;
  return r.matched + r.wrong + r.extras === r.played && r.matched === r.early + r.late + r.onTime + r.uncertain
    && (!r.finished || r.played > 0);
}

function isResult(r: unknown, assignment: Assignment): r is Result {
  if (!record(r) || r.assignmentId !== assignment.id || !count(r.errors) || !elapsed(r.elapsedMs)
    || !count(r.earned) || r.earned > assignment.units || !Array.isArray(r.readings) || !Array.from(r.readings).every(isReading)
    || !unique(r.readings) || typeof r.outcome !== "string"
    || !["Active", "Interrupted", "Moved on", "Completed", "Not attempted"].includes(r.outcome)) return false;
  if (assignment.score ? r.earned !== r.readings.filter(reading => reading.finished).length : r.readings.length !== 0) return false;
  if (r.outcome === "Not attempted" && (r.elapsedMs || r.earned || r.errors || r.readings.length)) return false;
  return (r.outcome === "Completed") === (r.earned === assignment.units);
}

function isAttempt(a: unknown, active: boolean): a is Attempt {
  if (!record(a) || !id(a.id) || a.curriculum !== "fundamentals-v1" || !position(a.position) || !count(a.cycle) || a.cycle < 1
    || !date(a.started) || !(active ? a.ended === null : date(a.ended)) || typeof a.advanced !== "boolean"
    || !count(a.index) || a.index > 3 || !Array.isArray(a.results) || a.results.length !== 4) return false;
  const index = a.index, assignments = lessons[a.position].assignments;
  if (a.advanced && (active || index !== 3)) return false;
  return Array.from(a.results).every((r, i) => {
    if (!isResult(r, assignments[i])) return false;
    if (i < index || (i === index && a.advanced)) return r.outcome === "Completed" || r.outcome === "Moved on";
    if (i > index) return r.outcome === "Not attempted";
    return r.outcome === "Completed" || r.outcome === (active ? "Active" : "Interrupted");
  });
}

export function isJournal(j: unknown): j is Journal {
  if (!record(j) || j.version !== 1 || !count(j.revision) || !count(j.position) || j.position > 28 || !count(j.cycle) || j.cycle < 1
    || !Array.isArray(j.history) || !Array.from(j.history).every(a => isAttempt(a, false)) || !unique(j.history)) return false;
  return j.active === null || (isAttempt(j.active, true) && j.active.position === j.position && j.active.cycle === j.cycle
    && !j.history.some(a => a.id === (j.active as Attempt).id));
}

export type ClosingDraft = { base: number; predecessor?: Journal; writing: Journal | null; latest: Journal };
export function isClosingDraft(d: unknown): d is ClosingDraft {
  if (!record(d) || !count(d.base) || !isJournal(d.latest) || d.latest.revision <= d.base) return false;
  if (d.predecessor !== undefined && (!isJournal(d.predecessor) || d.predecessor.revision !== d.base)) return false;
  return d.writing === null || (isJournal(d.writing) && d.writing.revision > d.base && (d.writing.revision < d.latest.revision || sameJournal(d.writing, d.latest)));
}

// Compare complete snapshots. An unfamiliar encoding can safely fall back to explicit recovery.
export function sameJournal(a: Journal, b: Journal | null | undefined) {
  if (!b || a.revision !== b.revision) return false;
  try { return JSON.stringify(a) === JSON.stringify(b); }
  catch { return false; }
}
