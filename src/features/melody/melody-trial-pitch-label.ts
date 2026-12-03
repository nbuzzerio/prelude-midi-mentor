import {
  isMelodyContinuousTrialInitiallyPitchPerfect,
  isMelodyContinuousTrialMastered,
  type MelodyContinuousDiagnosticTrial,
} from "./melody-continuous-practice";
import { shouldTryAnotherFromPedal } from "./melody-pedal-result-action";

export function melodyTrialPitchLabel(trial: MelodyContinuousDiagnosticTrial): string {
  if (isMelodyContinuousTrialInitiallyPitchPerfect(trial)) return "Pitch mastered on first reading";
  if (isMelodyContinuousTrialMastered(trial)) return "Pitch mastered on a retry";
  return "Needs pitch review";
}

export function melodyRetryScoreHeading(trial: MelodyContinuousDiagnosticTrial): string {
  const latest = trial.retryResults.at(-1);
  if (latest && !shouldTryAnotherFromPedal(latest) && isMelodyContinuousTrialMastered(trial)) {
    return "Latest retry scores (earlier pitch mastery retained)";
  }
  return "Latest retry scores";
}
