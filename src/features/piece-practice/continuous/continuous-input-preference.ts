// Keep the original preference key and API for existing Continuous clients and tests.
export {
  CONTINUOUS_INPUT_PREFERENCE_KEY,
  loadPianoPreference as loadContinuousInputPreference,
  savePianoPreference as saveContinuousInputPreference,
  resolvePiano as resolveContinuousInput,
} from "@/lib/midi/piano-preference";
