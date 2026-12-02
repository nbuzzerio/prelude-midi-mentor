import { describe, expect, it } from "vitest";
import { createPiecePracticeRun, parsePiecePracticeRun } from "../piece-practice/persistence/piece-practice-runs";
import { createPiecePracticeSession, endPiecePracticeEarly } from "../piece-practice/piece-practice-session";
import { projectStaffBuilderPieceForPractice, projectStoredPieceSnapshot } from "../piece-practice/piece-practice-projection";
import { CONTINUOUS_POLICY, projectContinuousPassage, reconstructStoredContinuousPassage } from "../piece-practice/continuous/continuous-projection";
import { assessContinuous } from "../piece-practice/continuous/continuous-assessment";
import { validateContinuousAttempt } from "../piece-practice/continuous/continuous-store";
import { attack, measure, note, TEST_DATE, TEST_INPUT, testScore } from "../piece-practice/continuous/continuous-test-fixtures";
import { createEntry, parseEntry, playablePassage } from "../piece-practice/rolodex/rolodex-model";
import { freezeLessonRepertoire } from "../practice-session/practice-lesson-repertoire";
import { parseStaffBuilderPieceFileText, serializeStaffBuilderPiece } from "./persistence/staff-builder-piece-file";
import { correctStaffBuilderPitch } from "./staff-builder-rhythm";
import { validateStaffBuilderScore } from "./staff-builder-validation";
import type { StaffBuilderPitch } from "./staff-builder-types";

const selection = { measureIndex: 1, eventId: "chord" };
function scoreWithPitch(letter: StaffBuilderPitch["letter"], accidental: StaffBuilderPitch["accidental"], octave: number, midiNumber: number) {
  const chord = { ...note("chord"), pitches: [note("g", 0, 67).pitches[0]!, { id: "inspect", letter, accidental, octave, midiNumber }] };
  return { ...testScore(), measures: [measure("first", [note("opening")]), measure("second", [chord])] };
}

describe("written and sounding evidence", () => {
  it.each([
    ["E", "natural", 4, 64], ["C", "sharp", 4, 61], ["D", "flat", 4, 61],
    ["B", "sharp", 3, 60], ["C", "flat", 4, 59], ["B", "sharp", -2, 0], ["G", "natural", 9, 127],
  ] as const)("accepts written %s %s %i at MIDI %i", (letter, accidental, octave, midi) => {
    expect(validateStaffBuilderScore(scoreWithPitch(letter, accidental, octave, midi))).toEqual([]);
  });

  it("preserves the imported document and explicitly corrects either field for the same score ID", () => {
    const original = scoreWithPitch("E", "natural", 4, 60);
    expect(parseStaffBuilderPieceFileText(serializeStaffBuilderPiece(original))).toEqual({ ok: true, score: original });
    expect(projectStaffBuilderPieceForPractice(original)).toMatchObject({ ok: false, issues: [{
      target: { ...selection, pitchId: "inspect" }, message: expect.stringContaining("written E4 does not match MIDI 60 (C4)"),
    }] });
    for (const choice of ["keep-written", "keep-midi"] as const) {
      const edit = correctStaffBuilderPitch(original, selection, "inspect", choice);
      if (!edit.ok) throw Error(edit.error);
      expect(edit.score.id).toBe(original.id);
      const revised = { ...edit.score, updatedAt: original.updatedAt };
      const projection = projectStaffBuilderPieceForPractice(revised);
      if (!projection.ok) throw Error("revised score must project");
      expect(projection.piece.measures[1]?.targets[0]?.expectedMidiNumbers).toEqual([choice === "keep-written" ? 64 : 60, 67]);
    }
    expect(validateStaffBuilderScore(original)).toHaveLength(1);
  });

  it.each([["G", 4], ["C", 10]] as const)("preserves recoverability when written %s%i would collide or exceed MIDI", (letter, octave) => {
    const score = scoreWithPitch(letter, "natural", octave, 60);
    expect(validateStaffBuilderScore(score)[0]?.corrections.map(c => c.kind)).toEqual(["keep-midi"]);
    expect(correctStaffBuilderPitch(score, selection, "inspect", "keep-written")).toMatchObject({ ok: false, score });
  });

  it("retains tied endpoints and offers structural correction after changing one sounding pitch", () => {
    const first = note("from"), last = note("to", 480);
    const writtenE = { ...first, pitches: [{ ...first.pitches[0]!, letter: "E" as const }] };
    const tie = { id: "sustain", fromEventId: first.id, fromPitchId: first.pitches[0]!.id, toEventId: last.id, toPitchId: last.pitches[0]!.id };
    const score = { ...testScore(), measures: [measure("tied", [writtenE, last])], ties: [tie] };
    expect(validateStaffBuilderScore(score).map(issue => issue.code)).toEqual(["pitch-inconsistent"]);
    const repair = correctStaffBuilderPitch(score, { measureIndex: 0, eventId: first.id }, tie.fromPitchId, "keep-written");
    if (!repair.ok) throw Error(repair.error);
    expect(repair.score.ties).toEqual(score.ties);
    expect(repair.score.measures[0]!.events.slice(1)).toEqual(score.measures[0]!.events.slice(1));
    expect(validateStaffBuilderScore(repair.score)).toMatchObject([{ code: "tie-pitch-mismatch", corrections: [{ kind: "remove-tie", tieId: tie.id }] }]);
    expect(projectStaffBuilderPieceForPractice(repair.score).ok).toBe(false);
    const keepMidi = correctStaffBuilderPitch(score, { measureIndex: 0, eventId: first.id }, tie.fromPitchId, "keep-midi");
    expect(keepMidi.ok && validateStaffBuilderScore(keepMidi.score)).toEqual([]);
  });

  it("reads the original frozen Rolodex entry but blocks standalone and hosted preparation outside the defective measure", () => {
    const score = scoreWithPitch("E", "natural", 4, 60);
    const entry = createEntry(score, "piano", 0, 0);
    expect(parseEntry(JSON.parse(JSON.stringify(entry)))).toEqual(entry);
    expect(() => projectContinuousPassage(score, 0, 0, 60)).toThrow(/written E4/);
    expect(() => playablePassage(entry)).toThrow(/written E4/);
    expect(() => freezeLessonRepertoire(entry)).toThrow(/written E4/);
  });

  it("reconstructs original pitch-first and continuous history without changing reported evidence", () => {
    const score = scoreWithPitch("E", "natural", 4, 60);
    const projected = projectStoredPieceSnapshot(score);
    if (!projected.ok) throw Error("invalid fixture");
    const created = createPiecePracticeSession(projected.piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!created.ok) throw Error("invalid session");
    const row = createPiecePracticeRun(score, endPiecePracticeEarly(created.state, 200), 200);
    const wire = JSON.stringify(row);
    expect(parsePiecePracticeRun(JSON.parse(wire))).toMatchObject({ ok: true, record: JSON.parse(wire) });
    const passage = reconstructStoredContinuousPassage(score, 0, 1, 60, CONTINUOUS_POLICY);
    const attacks = [attack(1, 60, 0)];
    const attempt = { version: 1, id: "historical", revision: 1, passage, input: TEST_INPUT, status: "completed",
      startedAt: TEST_DATE, endedAt: TEST_DATE, performanceStartedAt: TEST_DATE, observedThroughMs: passage.durationMs + passage.tailMs,
      reason: null, attacks, assessment: assessContinuous(passage, attacks), terminalSaveAttempts: 1 } as const;
    const bytes = JSON.stringify(attempt);
    expect(() => validateContinuousAttempt(attempt)).not.toThrow();
    expect(JSON.stringify(attempt)).toBe(bytes);
  });
});
