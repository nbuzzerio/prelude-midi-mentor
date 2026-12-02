import { resolveStaffBuilderMeasureContext } from "@/features/staff-builder/staff-builder-score";
import { durationToTicks } from "@/features/staff-builder/staff-builder-time";
import type { StaffBuilderEvent, StaffBuilderPitch, StaffBuilderScore, StaffBuilderStaff } from "@/features/staff-builder/staff-builder-types";
import { validateStaffBuilderStructure, staffBuilderPitchIssues } from "@/features/staff-builder/staff-builder-validation";
import { deriveStaffBuilderSoundingSpans } from "@/features/staff-builder/staff-builder-sounding-spans";
import { isPiecePracticeStaffAssessed, type PiecePracticeAssessmentFocus } from "./piece-practice-assessment";
import type {
  PiecePracticeAttackedPitch,
  PiecePracticeMeasure,
  PiecePracticePiece,
  PiecePracticeProjectionResult,
  PiecePracticeSourceEvent,
  PiecePracticeSourcePitch,
  PiecePracticeTarget,
} from "./piece-practice-types";

const STAFF_ORDER: Readonly<Record<StaffBuilderStaff, number>> = { treble: 0, bass: 1 };

function pitchEndpointKey(eventId: string, pitchId: string): string {
  return `${eventId}:${pitchId}`;
}

/** Keep authored score context intact while selecting assessable attacks before input grading. */
export function focusPiecePracticeProjection(piece: PiecePracticePiece, focus: PiecePracticeAssessmentFocus): PiecePracticePiece {
  if (focus === "both") return { ...piece, assessmentFocus: focus };
  return {
    ...piece,
    assessmentFocus: focus,
    measures: piece.measures.map((measure) => ({
      ...measure,
      targets: measure.targets.flatMap((target) => {
        const checks = target.checks.flatMap((check) => {
          const attackedPitches = check.attackedPitches.filter(({ staff }) => isPiecePracticeStaffAssessed(focus, staff));
          if (attackedPitches.length === 0) return [];
          return [{
            ...check,
            attackedPitches,
            sourceEventIds: [...new Set(attackedPitches.map(({ sourceEventId }) => sourceEventId))].sort(),
            expectedMidiNumbers: [...new Set(attackedPitches.map(({ midiNumber }) => midiNumber))].sort((left, right) => left - right),
          }];
        });
        if (checks.length === 0) return [];
        const attackedPitches = checks.flatMap(({ attackedPitches }) => attackedPitches);
        return [{
          ...target,
          checks,
          attackedPitches,
          sourceEventIds: [...new Set(attackedPitches.map(({ sourceEventId }) => sourceEventId))].sort(),
          expectedMidiNumbers: [...new Set(attackedPitches.map(({ midiNumber }) => midiNumber))].sort((left, right) => left - right),
        }];
      }),
    })),
  };
}

function compareEvents(left: StaffBuilderEvent, right: StaffBuilderEvent): number {
  return left.startTick - right.startTick
    || STAFF_ORDER[left.staff] - STAFF_ORDER[right.staff]
    || left.id.localeCompare(right.id);
}

function compareSourcePitches(left: StaffBuilderPitch, right: StaffBuilderPitch): number {
  return left.midiNumber - right.midiNumber || left.id.localeCompare(right.id);
}

function compareAttackedPitches(left: PiecePracticeAttackedPitch, right: PiecePracticeAttackedPitch): number {
  return left.midiNumber - right.midiNumber
    || STAFF_ORDER[left.staff] - STAFF_ORDER[right.staff]
    || left.sourceEventId.localeCompare(right.sourceEventId)
    || left.sourcePitchId.localeCompare(right.sourcePitchId);
}

export function projectStaffBuilderPieceForPractice(score: StaffBuilderScore): PiecePracticeProjectionResult {
  const issues = staffBuilderPitchIssues(score);
  return issues.length ? { ok: false, issues } : projectStoredPieceSnapshot(score);
}

/** Reconstruct existing evidence using the original structural contract. */
export function projectStoredPieceSnapshot(score: StaffBuilderScore): PiecePracticeProjectionResult {
  const issues = validateStaffBuilderStructure(score);
  if (issues.length > 0) return { ok: false, issues };

  const incomingTies = new Map<string, string[]>();
  const outgoingTies = new Map<string, string[]>();
  for (const tie of [...score.ties].sort((left, right) => left.id.localeCompare(right.id))) {
    const incomingKey = pitchEndpointKey(tie.toEventId, tie.toPitchId);
    const outgoingKey = pitchEndpointKey(tie.fromEventId, tie.fromPitchId);
    incomingTies.set(incomingKey, [...(incomingTies.get(incomingKey) ?? []), tie.id]);
    outgoingTies.set(outgoingKey, [...(outgoingTies.get(outgoingKey) ?? []), tie.id]);
  }

  let pieceTick = 0;
  const measures: PiecePracticeMeasure[] = score.measures.map((measure, measureIndex) => {
    const context = resolveStaffBuilderMeasureContext(score, measureIndex);
    const measureAbsoluteStartTick = pieceTick;
    pieceTick += context.capacityTicks;
    const attackedByTick = new Map<number, PiecePracticeAttackedPitch[]>();
    const sourceEvents: PiecePracticeSourceEvent[] = [...measure.events].sort(compareEvents).map((event) => {
      if (event.rhythm.status !== "final") throw new Error("Validated Staff Builder events must have final rhythm.");
      const duration = event.rhythm.duration;
      const durationTicks = durationToTicks(duration);
      const base = {
        sourceEventId: event.id,
        staff: event.staff,
        startTick: event.startTick,
        absoluteStartTick: measureAbsoluteStartTick + event.startTick,
        duration,
        durationTicks,
      } as const;
      if (event.kind === "rest") return { ...base, kind: "rest" };

      const pitches: PiecePracticeSourcePitch[] = [...event.pitches].sort(compareSourcePitches).map((pitch) => {
        const endpoint = pitchEndpointKey(event.id, pitch.id);
        const incomingTieIds = [...(incomingTies.get(endpoint) ?? [])].sort();
        const outgoingTieIds = [...(outgoingTies.get(endpoint) ?? [])].sort();
        const requiresAttack = incomingTieIds.length === 0;
        if (requiresAttack) {
          const attackedPitch: PiecePracticeAttackedPitch = {
            sourceEventId: event.id,
            sourcePitchId: pitch.id,
            staff: event.staff,
            midiNumber: pitch.midiNumber,
            letter: pitch.letter,
            accidental: pitch.accidental,
            octave: pitch.octave,
            duration,
            durationTicks,
            incomingTieIds,
            outgoingTieIds,
          };
          attackedByTick.set(event.startTick, [...(attackedByTick.get(event.startTick) ?? []), attackedPitch]);
        }
        return {
          sourcePitchId: pitch.id,
          midiNumber: pitch.midiNumber,
          letter: pitch.letter,
          accidental: pitch.accidental,
          octave: pitch.octave,
          incomingTieIds,
          outgoingTieIds,
          requiresAttack,
        };
      });
      return { ...base, kind: "notes", pitches, ...(event.arpeggiation ? { arpeggiation: event.arpeggiation } : {}) };
    });

    const targets: PiecePracticeTarget[] = [...attackedByTick.entries()]
      .sort(([leftTick], [rightTick]) => leftTick - rightTick)
      .map(([startTick, collectedPitches]) => {
        const attackedPitches = [...collectedPitches].sort(compareAttackedPitches);
        const sourceEventIds = [...new Set(attackedPitches.map(({ sourceEventId }) => sourceEventId))].sort();
        const rolledEventIds = new Set(sourceEvents.filter((event) => event.kind === "notes" && event.startTick === startTick && event.arpeggiation === "up").map(({ sourceEventId }) => sourceEventId));
        const normalPitches = attackedPitches.filter(({ sourceEventId }) => !rolledEventIds.has(sourceEventId));
        const rolledChecks = [...rolledEventIds].map((sourceEventId) => {
          const eventPitches = attackedPitches.filter((pitch) => pitch.sourceEventId === sourceEventId);
          return {
            id: `${measure.id}:attack:${startTick}:rolled:${sourceEventId}`,
            kind: "rolled-chord" as const,
            direction: "up" as const,
            sourceEventIds: [sourceEventId],
            expectedMidiNumbers: [...new Set(eventPitches.map(({ midiNumber }) => midiNumber))].sort((left, right) => left - right),
            attackedPitches: eventPitches,
          };
        });
        const checks = [
          ...(normalPitches.length > 0 ? [{
            id: `${measure.id}:attack:${startTick}:normal`,
            kind: "normal" as const,
            sourceEventIds: [...new Set(normalPitches.map(({ sourceEventId }) => sourceEventId))].sort(),
            expectedMidiNumbers: [...new Set(normalPitches.map(({ midiNumber }) => midiNumber))].sort((left, right) => left - right),
            attackedPitches: normalPitches,
          }] : []),
          ...rolledChecks,
        ];
        return {
          id: `${measure.id}:attack:${startTick}`,
          measureIndex,
          sourceMeasureId: measure.id,
          startTick,
          absoluteStartTick: measureAbsoluteStartTick + startTick,
          checks,
          sourceEventIds,
          expectedMidiNumbers: [...new Set(attackedPitches.map(({ midiNumber }) => midiNumber))].sort((left, right) => left - right),
          attackedPitches,
        };
      });

    return {
      measureIndex,
      sourceMeasureId: measure.id,
      absoluteStartTick: measureAbsoluteStartTick,
      capacityTicks: context.capacityTicks,
      keySignatureId: context.keySignatureId,
      timeSignature: context.timeSignature,
      clefs: context.clefs,
      sourceEvents,
      restEventIds: sourceEvents.filter(({ kind }) => kind === "rest").map(({ sourceEventId }) => sourceEventId).sort(),
      targets,
    };
  });

  return {
    ok: true,
    piece: {
      sourceScoreId: score.id,
      sourceScoreUpdatedAt: score.updatedAt,
      title: score.title,
      tempoBpm: score.tempoBpm,
      measures,
      annotations: score.annotations.filter(({ kind }) => kind === "lyric-cue"),
      soundingSpans: deriveStaffBuilderSoundingSpans(score),
    },
  };
}
