import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ConfigParseResult } from "@/lib/config-validation";
import { clearPreferenceNotice, preferenceGeneration, readPracticePreference, updatePracticePreference, type PracticePreference } from "@/lib/practice-preferences";

/** Only the standalone workspace subtree opts in. The retained lesson host is outside it. */
export const StandalonePreferences = createContext(false);

export function usePracticePreference<T>(name: PracticePreference, parse: (value: unknown) => ConfigParseResult<T>, allowed = true) {
  const standalone = useContext(StandalonePreferences);
  const enabled = allowed && standalone;
  const [generation] = useState(() => preferenceGeneration(name));
  const [saved] = useState(() => enabled ? readPracticePreference(name, parse) : undefined);
  useEffect(() => {
    if (enabled) return () => clearPreferenceNotice(name);
  }, [enabled, name]);
  const update = useCallback((change: (current: T | undefined) => T) => {
    if (enabled) return updatePracticePreference(name, parse, change, generation);
  }, [enabled, name, parse, generation]);
  const remember = useCallback((value: T) => {
    return update(() => value);
  }, [update]);
  return { saved: enabled ? saved : undefined, remember, update };
}

/** Observe only a memoized configuration built from the setup controls. Skip mount and retries. */
export function useRememberChanges<T>(value: T, remember: (value: T) => void) {
  const previous = useRef(value);
  useEffect(() => {
    if (previous.current !== value) {
      const changed = JSON.stringify(previous.current) !== JSON.stringify(value);
      previous.current = value;
      if (changed) remember(value);
    }
  }, [value, remember]);
}
