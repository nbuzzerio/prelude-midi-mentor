import { notesMatchTarget } from "@/lib/practice/answer-validation";
import type { ContinuousAttempt } from "@/features/piece-practice/continuous/continuous-types";
import { assessContinuous } from "@/features/piece-practice/continuous/continuous-assessment";
import { lessonV1, type Assignment } from "./curriculum-v1";

export type Outcome = "Completed" | "Moved on" | "Interrupted" | "Not attempted";
export type Reading = {
  id: string; revision: number; finished: boolean; observedMs: number; played: number;
  matched: number; wrong: number; missing: number; extras: number; onTime: number; early: number; late: number; uncertain: number;
};
export type Result = { assignmentId: string; outcome: Outcome | "Active"; earned: number; errors: number; elapsedMs: number; readings: Reading[] };
export type Attempt = { id: string; curriculum: "fundamentals-v1"; position: number; cycle: number;
  started: string; ended: string | null; advanced: boolean; index: number; results: Result[] };
export type Journal = { version: 1; revision: number; position: number; cycle: number; active: Attempt | null; history: Attempt[] };
export const emptyJournal = (): Journal => ({ version: 1, revision: 0, position: 0, cycle: 1, active: null, history: [] });

export function begin(state: Journal, id: string, now: string): Journal {
  if (state.active || state.position >= 28) return state;
  const lesson = lessonV1(state.position);
  return { ...state, active: { id, curriculum: "fundamentals-v1", position: state.position, cycle: state.cycle,
    started: now, ended: null, advanced: false, index: 0, results: lesson.assignments.map((a, i) => ({
      assignmentId: a.id, outcome: i === 0 ? "Active" : "Not attempted", earned: 0, errors: 0, elapsedMs: 0, readings: [],
    })) } };
}

// All external callbacks bind both the attempt and the presented category.
export function updateResult(state: Journal, token: string, change: (result: Result) => Result, closeClock = false): Journal {
  const a = state.active;
  if (!a || token !== exerciseToken(a)) return state;
  const previous = a.results[a.index];
  if (previous.outcome !== "Active" && !(closeClock && previous.outcome === "Completed")) return state;
  const next = change(previous);
  if (next === previous) return state;
  const results = [...a.results];
  results[a.index] = next;
  return { ...state, active: { ...a, results } };
}
export const exerciseToken = (a: Attempt) => a.id + "/" + a.index;
export function gradeTarget(state: Journal, token: string, assignment: Assignment, unit: number, notes: ReadonlySet<number>) {
  return updateResult(state, token, result => {
    if (assignment.id !== result.assignmentId || unit !== result.earned || !assignment.targets[unit]) return result;
    if (!notesMatchTarget(notes, assignment.targets[unit])) return { ...result, errors: result.errors + 1 };
    const earned = unit + 1;
    return { ...result, earned, outcome: earned === assignment.units ? "Completed" : "Active" };
  });
}

export function recordReading(state: Journal, token: string, assignment: Assignment, attempt: ContinuousAttempt) {
  return updateResult(state, token, result => {
    if (!assignment.score || result.assignmentId !== assignment.id || attempt.passage.score.id !== assignment.score.id) return result;
    const previous = result.readings.find(r => r.id === attempt.id);
    if (previous && previous.revision >= attempt.revision) return result;
    const evidence = attempt.assessment ?? assessContinuous(attempt.passage, attempt.attacks, attempt.observedThroughMs);
    const reading: Reading = { id: attempt.id, revision: attempt.revision, finished: attempt.status === "completed" && attempt.attacks.length > 0,
      observedMs: attempt.observedThroughMs, played: attempt.attacks.length, matched: evidence.matched, wrong: evidence.wrong, missing: evidence.missing,
      extras: evidence.extras.length, onTime: evidence.onTime, early: evidence.early, late: evidence.late, uncertain: evidence.uncertain };
    const readings = [...result.readings.filter(r => r.id !== attempt.id), reading];
    const earned = readings.filter(r => r.finished).length;
    return { ...result, readings, earned, outcome: earned >= assignment.units ? "Completed" : "Active" };
  });
}

export function leaveExercise(state: Journal, token: string, endEarly: boolean, now: string): Journal {
  const a = state.active;
  if (!a || token !== exerciseToken(a)) return state;
  const results = a.results.map(r => ({ ...r }));
  const current = results[a.index];
  if (current.outcome !== "Completed") {
    if (!endEarly && current.elapsedMs < lessonV1(a.position).assignments[a.index].seconds * 1000) return state;
    current.outcome = endEarly ? "Interrupted" : "Moved on";
  }
  const advanced = a.index === 3 && (!endEarly || current.outcome === "Completed");
  if (endEarly || advanced) return { ...state, position: state.position + Number(advanced), active: null,
    history: [...state.history, { ...a, results, ended: now, advanced }] };
  results[a.index + 1].outcome = "Active";
  return { ...state, active: { ...a, index: a.index + 1, results } };
}

export const repeat = (state: Journal): Journal => state.position === 28 && !state.active
  ? { ...state, position: 0, cycle: state.cycle + 1 } : state;
