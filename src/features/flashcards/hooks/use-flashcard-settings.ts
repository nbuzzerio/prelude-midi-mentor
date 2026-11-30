import { usePracticePreference, useRememberChanges } from "@/hooks/use-practice-preference";
import { DEFAULT_FLASHCARD_CONFIG, flashcardConfigToSettings, flashcardSettingsToConfig, parseFlashcardConfig, type FlashcardConfig } from "../flashcard-config";
import { useCallback, useMemo, useState } from "react";
import type {
  PracticeClefMode,
  PracticeExerciseType,
  PracticeNoteCategory,
  PracticeTriadPosition,
  PracticeTriadQuality,
} from "@/types/practice";
import { toggleRequiredSetValue } from "@/lib/toggle-required-set-value";

export function useFlashcardSettings(initialConfig?: FlashcardConfig, standalone = true) {
  const preference = usePracticePreference("flashcards", parseFlashcardConfig, standalone && initialConfig === undefined);
  const [initial] = useState(() => flashcardConfigToSettings(initialConfig ?? preference.saved ?? DEFAULT_FLASHCARD_CONFIG));
  const [mode, setMode] = useState<PracticeClefMode>(initial.mode);
  const [showTargetName, setShowTargetName] = useState(initial.showTargetName);

  const [replayCorrectVirtualChords, setReplayCorrectVirtualChords] =
    useState(initial.replayCorrectVirtualChords);

  const [enabledExerciseTypes, setEnabledExerciseTypes] = useState<
    ReadonlySet<PracticeExerciseType>
  >(initial.enabledExerciseTypes);

  const [enabledNoteCategories, setEnabledNoteCategories] = useState<
    ReadonlySet<PracticeNoteCategory>
  >(initial.enabledNoteCategories);

  const [enabledTriadQualities, setEnabledTriadQualities] = useState<
    ReadonlySet<PracticeTriadQuality>
  >(initial.enabledTriadQualities);

  const [enabledTriadPositions, setEnabledTriadPositions] = useState<
    ReadonlySet<PracticeTriadPosition>
  >(initial.enabledTriadPositions);

  const toggleExerciseType = useCallback(
    (exerciseType: PracticeExerciseType) => {
      setEnabledExerciseTypes((currentTypes) =>
        toggleRequiredSetValue(currentTypes, exerciseType),
      );
    },
    [],
  );

  const toggleNoteCategory = useCallback((category: PracticeNoteCategory) => {
    setEnabledNoteCategories((currentCategories) =>
      toggleRequiredSetValue(currentCategories, category),
    );
  }, []);

  const toggleTriadQuality = useCallback((quality: PracticeTriadQuality) => {
    setEnabledTriadQualities((currentQualities) =>
      toggleRequiredSetValue(currentQualities, quality),
    );
  }, []);

  const toggleTriadPosition = useCallback((position: PracticeTriadPosition) => {
    setEnabledTriadPositions((currentPositions) =>
      toggleRequiredSetValue(currentPositions, position),
    );
  }, []);

  const config = useMemo(() => flashcardSettingsToConfig({
    mode, showTargetName, replayCorrectVirtualChords, enabledExerciseTypes,
    enabledNoteCategories, enabledTriadPositions, enabledTriadQualities,
  }), [
    mode, showTargetName, replayCorrectVirtualChords, enabledExerciseTypes,
    enabledNoteCategories, enabledTriadPositions, enabledTriadQualities,
  ]);
  useRememberChanges(config, preference.remember);

  return {
    hasSavedConfig: preference.saved !== undefined,
    enabledExerciseTypes,
    enabledNoteCategories,
    enabledTriadPositions,
    enabledTriadQualities,
    mode,
    replayCorrectVirtualChords,
    setMode,
    setReplayCorrectVirtualChords,
    setShowTargetName,
    showTargetName,
    toggleExerciseType,
    toggleNoteCategory,
    toggleTriadPosition,
    toggleTriadQuality,
  };
}
