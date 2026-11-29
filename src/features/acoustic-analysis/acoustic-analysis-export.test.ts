import { afterEach, describe, expect, it, vi } from "vitest";
import { createAcousticAnalysisCollector } from "./acoustic-analysis-collector";
import { createAcousticAnalysisBundle, isAcousticAnalysisBundle, serializeAcousticAnalysis, acousticAnalysisFilename } from "./acoustic-analysis-export";
import { readAnalysisPreference, saveAnalysisPreference, downloadAcousticAnalysis } from "./acoustic-analysis-browser";
import { version } from "../../../package.json";
import { createCalibrationSession, assessCalibration, advanceCalibration, changeCalibrationTolerance } from "@/features/instrument-learning/calibration-session";
import { createCalibrationStability } from "@/features/instrument-learning/pitch-stability";
import { VIOLIN_REFERENCES, emptyCalibrationMeasurement } from "@/features/instrument-learning/calibration-types";
import type { PitchObservationEnvelope } from "@/lib/audio/monophonic/pitch-analysis-types";

function source(at: number): PitchObservationEnvelope {
  return { observedAtMs: at, audioSeconds: at / 1000, captureGeneration: 1,
    observation: { frequencyHz: VIOLIN_REFERENCES[0].frequencyHz, quality: 0.99, levelDbfs: -20, reason: "usable" },
    snapshot: { state: "stable", fresh: true, ageMs: 0, pitch: { semitone: 55, frequencyHz: VIOLIN_REFERENCES[0].frequencyHz } } };
}
function collector() {
  return createAcousticAnalysisCollector({ id: "analysis", runId: "run", instrument: "violin", startedAt: "2026-10-07T12:00:00.000Z",
    startMeasureIndex: 0, endMeasureIndex: 1, focus: "upper", pitchToleranceCents: 25 }, 0);
}
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
describe("canonical analysis JSON", () => {
  it.each([[1, 4], [2, -18.64], [3, 8]] as const)("preserves historical policy v%s without adding acceptance overrides", (policyVersion, cents) => {
    const c = collector();
    const historical = advanceCalibration(assessCalibration({ ...createCalibrationSession("historical"), policyVersion }, {
      ...emptyCalibrationMeasurement(), status: "valid", tuning: "within-band", stable: true, cents, medianHz: VIOLIN_REFERENCES[0].frequencyHz * 2 ** (cents / 1200),
    }), "automatic");
    const before = structuredClone(historical); c.calibration(historical, 100); const bundle = createAcousticAnalysisBundle(c.snapshot(), 0);
    expect(isAcousticAnalysisBundle(bundle)).toBe(true); expect(bundle.schemaVersion).toBe(1); expect(historical).toEqual(before);
    expect(bundle.calibrations[0]).toMatchObject({ policyVersion, attempts: [{ disposition: "completed", measurement: { cents, tuning: "within-band" } }] });
    expect(bundle.calibrations[0]).not.toHaveProperty("acceptanceToleranceCents"); expect(bundle.calibrations[0].attempts[0]).not.toHaveProperty("acceptanceToleranceCents");
    expect(bundle.policies).not.toHaveProperty("adjustableBeginnerCalibration");
  });
  it("exports v4 effective session/attempt tolerances additively in scalar schema 1", () => {
    const c = collector();
    const completed = advanceCalibration(assessCalibration(createCalibrationSession("adjustable", null, 10), {
      ...emptyCalibrationMeasurement(), status: "valid", stable: true, tuning: "within-band", cents: 8, medianHz: 196,
    }), "automatic");
    const next = changeCalibrationTolerance(completed, 5); c.calibration(next, 100);
    const bundle = JSON.parse(serializeAcousticAnalysis(c.snapshot(), 0));
    expect(isAcousticAnalysisBundle(bundle)).toBe(true); expect(bundle.schemaVersion).toBe(1);
    expect(bundle.calibrations[0]).toMatchObject({ policyVersion: 4, acceptanceToleranceCents: 5 });
    expect(bundle.calibrations[0].attempts[0]).toMatchObject({ policyVersion: 4, acceptanceToleranceCents: 10, measurement: { cents: 8 } });
    expect(bundle.calibrations[0].attempts[1]).toMatchObject({ policyVersion: 4, acceptanceToleranceCents: 10, choice: "retry" });
    expect(bundle.policies.adjustableBeginnerCalibration).toMatchObject({ version: 4, defaultToleranceCents: 10, minimumToleranceCents: 1, maximumToleranceCents: 30, minimumSamples: 4, windowMs: 90 });
    expect(bundle.policies.calibration).toMatchObject({ version: 3, greenCents: 10 }); expect(bundle.session.pitchToleranceCents).toBe(25);
    expect(JSON.stringify(bundle)).not.toMatch(/PCM|waveform|MediaStream|rawAudio/);
    for (const invalid of [0, 31, 1.5, "5", undefined]) {
      const broken = structuredClone(bundle); broken.calibrations[0].acceptanceToleranceCents = invalid; expect(isAcousticAnalysisBundle(broken)).toBe(false);
      const brokenAttempt = structuredClone(bundle); brokenAttempt.calibrations[0].attempts[0].acceptanceToleranceCents = invalid; expect(isAcousticAnalysisBundle(brokenAttempt)).toBe(false);
    }
  });
  it("round trips deterministically with units, reference, provenance and honest uncertainty", () => {
    const c = collector(); c.observe(source(0), "o"); const snapshot = c.snapshot();
    const json = serializeAcousticAnalysis(snapshot, 0), parsed = JSON.parse(json);
    expect(serializeAcousticAnalysis(snapshot, 0)).toBe(json); expect(isAcousticAnalysisBundle(parsed)).toBe(true);
    expect(parsed.appVersion).toBe(version); expect(parsed.definitions.frequencyUnit).toBe("Hz");
    expect(parsed.definitions.cents).toContain("Positive is sharp"); expect(parsed.definitions.reference).toContain("A4 = 440 Hz");
    expect(parsed.definitions.quality).toContain("NOT pitch-identity probability");
    expect(parsed.definitions.provenance.observation).toContain("measured-estimate");
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.policies.calibration).toMatchObject({ version: 3, id: "violin-beginner-pluck-10c", minimumSamples: 4, windowMs: 90, idealCents: 5, greenCents: 10, yellowCents: 25 });
    expect(parsed.policies.preciseCalibration).toMatchObject({ version: 1, minimumSamples: 20, windowMs: 800 });
    expect(parsed.policies.legacyBeginnerCalibration).toMatchObject({ version: 2, greenCents: 20, yellowCents: 40 });
    expect(parsed.analyzer.effectiveSampleRateHz).toBeNull(); expect(parsed.locationAssumptions).toEqual([]);
    expect(json).not.toMatch(/deviceId|groupId|deviceName|userAgent|MediaStream|PCM/);
  });
  it("preserves a previously accepted v2 result without reclassifying it under v3", () => {
    const c = collector();
    const legacy = advanceCalibration(assessCalibration({ ...createCalibrationSession("old"), policyVersion: 2 }, {
      ...emptyCalibrationMeasurement(), status: "valid", stable: true, tuning: "within-band",
      medianHz: VIOLIN_REFERENCES[0].frequencyHz * 2 ** (-18.64 / 1200), cents: -18.64,
    }), "automatic");
    c.calibration(legacy, 200);
    const bundle = createAcousticAnalysisBundle(c.snapshot(), 0);
    expect(bundle.calibrations[0].policyVersion).toBe(2);
    expect(bundle.calibrations[0].attempts[0]).toMatchObject({ disposition: "completed", measurement: { cents: -18.64, tuning: "within-band" } });
    expect(bundle.policies.calibration.version).toBe(3);
    expect(bundle.policies.legacyBeginnerCalibration.greenCents).toBe(20);
  });
  it("exports selected raw calibration windows and retains retry revision meaning", () => {
    const c = collector(), tracker = createCalibrationStability(VIOLIN_REFERENCES[0]); let state = createCalibrationSession("cal");
    for (let at = 0; at <= 1000; at += 40) {
      const envelope = source(at); c.observe(envelope, `o-${at}`);
      state = assessCalibration(state, tracker.update({ id: `o-${at}`, envelope }));
    }
    c.calibration(state, 1000); state = advanceCalibration(state, "retry"); c.calibration(state, 1000);
    const bundle = createAcousticAnalysisBundle(c.snapshot(), 0);
    expect(bundle.calibrations[0].revision).toBe(2);
    expect(bundle.calibrations[0].policyVersion).toBe(3);
    expect(bundle.calibrations[0].attempts[0].measurement.samples.length).toBeGreaterThanOrEqual(4);
    expect(bundle.calibrations[0].attempts[0].measurement.supportingObservationIds[0]).toBe("o-80");
  });
  it("keeps target visits, attacks and current grading evidence linked", () => {
    const c = collector(); const visit = c.setTarget({ id: "t", measureIndex: 0, sourceMeasureId: "m", expectedSemitone: 55,
      expectedHz: VIOLIN_REFERENCES[0].frequencyHz, spelling: "G3" }, "t:first", 0)!;
    c.setContext({ phase: "practice", paused: false, targetVisitId: visit, referenceHz: VIOLIN_REFERENCES[0].frequencyHz, calibrationRevision: null });
    c.observe(source(0), "o");
    const attack = { source: "microphone" as const, captureGeneration: 1, sequence: 0, onsetObservedAtMs: 0, confirmedAtMs: 100,
      frequencyHz: VIOLIN_REFERENCES[0].frequencyHz, nearestSemitone: 55, articulation: "initial-acquisition" as const };
    const evidence = { source: "microphone" as const, sequence: 0, measureIndex: 0, sourceMeasureId: "m", targetId: "t", checkId: "check", occurredAtActiveMs: 100,
      expectedPitches: [], articulation: attack.articulation, confirmationDelayMs: 100, accepted: true, rejection: null,
      frequencyHz: attack.frequencyHz, nearestSemitone: 55, expectedSemitone: 55, centsFromExpected: 0, pitchToleranceCents: 25 };
    c.attempt(attack, evidence); const bundle = createAcousticAnalysisBundle(c.snapshot(), 0);
    expect(bundle.attempts[0].evidence).toEqual(evidence); expect(isAcousticAnalysisBundle(bundle)).toBe(true);
    expect(bundle.derivedSummaries[0].acquisitionTimeMs).toBeNull(); expect(bundle.derivedSummaries[0].postAcquisitionStability).toBe("unassignable");
    expect(bundle.derivedSummaries[0].firstDeviationCents).toBe(0);
    expect(isAcousticAnalysisBundle({ ...bundle, targetVisits: [] })).toBe(false);
  });
  it("rejects unknown schema, missing sections and nonfinite evidence", () => {
    const c = collector(); c.observe(source(0), "o"); const bundle = createAcousticAnalysisBundle(c.snapshot(), 0);
    expect(isAcousticAnalysisBundle({ ...bundle, schemaVersion: 2 })).toBe(false);
    expect(isAcousticAnalysisBundle({ ...bundle, trace: null })).toBe(false);
    expect(isAcousticAnalysisBundle({ ...bundle, coverage: { ...bundle.coverage, estimatedBytes: NaN } })).toBe(false);
    bundle.trace[0].observation = { ...bundle.trace[0].observation, frequencyHz: -1 };
    expect(isAcousticAnalysisBundle(bundle)).toBe(false);
  });
  it("keeps null frequency and truncation explicit", () => {
    const c = collector(), e = source(0);
    c.observe({ ...e, observation: { ...e.observation, frequencyHz: null, reason: "quiet" } }, "o"); c.stop("owner-test", 20);
    const parsed = JSON.parse(serializeAcousticAnalysis(c.snapshot(), 0));
    expect(parsed.trace[0].observation.frequencyHz).toBeNull(); expect(parsed.coverage.reason).toBe("owner-test");
  });
  it("generates a safe JSON filename and explicitly downloads only a JSON blob", () => {
    vi.useFakeTimers();
    expect(acousticAnalysisFilename("Étude")).toBe("étude_001.json");
    const create = vi.fn((blob: Blob) => { expect(blob.type).toBe("application/json"); return "blob:analysis"; }), revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    downloadAcousticAnalysis("{}", "2026-10-07"); expect(click).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0]).toBeInstanceOf(Blob); expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000); expect(revoke).toHaveBeenCalledWith("blob:analysis");
    vi.useRealTimers(); vi.unstubAllGlobals();
  });
});
describe("separate local preference", () => {
  it("defaults on and remembers off without storing evidence", () => {
    expect(readAnalysisPreference()).toBe(true); expect(saveAnalysisPreference(false)).toBe(true);
    expect(readAnalysisPreference()).toBe(false); expect(localStorage.length).toBe(1);
    expect(localStorage.getItem(localStorage.key(0)!)).toBe("off");
  });
  it("tolerates blocked browser storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("blocked"); });
    expect(readAnalysisPreference()).toBe(true); expect(saveAnalysisPreference(false)).toBe(false);
  });
});
describe("synthetic duration and serialized-size characterization (not device QA)", () => {
  it.for([5, 20, 60])("bounds a %s-minute scalar run", async (minutes, { annotate }) => {
    const c = collector(); const began = performance.now();
    for (let index = 0; index < minutes * 60 * 30; index++) c.observe(source(index * 1000 / 30), `o-${index}`);
    const snapshot = c.snapshot(), json = serializeAcousticAnalysis(snapshot, 0);
    await annotate(`Analysis ${minutes}m: ${snapshot.trace.length} bins, ${new TextEncoder().encode(json).length} UTF-8 bytes, ${Math.round(performance.now() - began)}ms collection+snapshot+export; ${snapshot.coverage.reason ?? "complete"}`);
    expect(snapshot.coverage.estimatedBytes).toBeLessThanOrEqual(16 * 1024 * 1024);
    expect(snapshot.trace.length).toBeLessThanOrEqual(minutes * 600);
  });
});
