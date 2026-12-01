import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { StrictMode, type PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StandalonePreferences } from "@/hooks/use-practice-preference";
import { useFlashcardSettings } from "@/features/flashcards/hooks/use-flashcard-settings";
import { DEFAULT_FLASHCARD_CONFIG } from "@/features/flashcards/flashcard-config";
import { useSequenceSettings } from "@/features/sequences/hooks/use-sequence-settings";
import { useEarTrainingSettings } from "@/features/ear-training/hooks/use-ear-training-settings";
import { usePassagePreference } from "@/features/piece-practice/piece-practice-preferences";
import { CONTINUOUS_INPUT_PREFERENCE_KEY } from "@/features/piece-practice/continuous/continuous-input-preference";
import { ExportSettingsDialog } from "@/components/export-settings-dialog";
import { readVolume, rememberVolume } from "./audio/volume-storage";
import { getInstrumentVolume, setInstrumentVolume, subscribeInstrumentVolume } from "./audio/instrument-volume";
import { getFeedbackVolume, setFeedbackVolume } from "./audio/feedback";
import { preferenceNotice, readPracticeDestination, rememberPracticeDestination, resetPracticePreferences, subscribePreferenceNotice } from "./practice-preferences";

const wrapper = ({ children }: PropsWithChildren) => <StrictMode><StandalonePreferences.Provider value={true}>{children}</StandalonePreferences.Provider></StrictMode>;
const flashKey = "prelude-practice-setup-flashcards";
afterEach(() => { cleanup(); vi.restoreAllMocks(); resetPracticePreferences(); localStorage.clear(); });

describe("standalone practice preferences", () => {
  it("keeps both volumes usable behind a denied getter and clears only the setting that saves", () => {
    localStorage.setItem("prelude-instrument-volume", "0.42");
    localStorage.setItem("prelude-feedback-volume", "0.17");
    const denied = vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new DOMException("Denied", "SecurityError"); });
    expect(readPracticeDestination()).toBe("freeplay");
    expect(getInstrumentVolume()).toBe(0.5);
    expect(getFeedbackVolume()).toBe(0.25);
    const notice = vi.fn(), volume = vi.fn();
    const unsubscribe = subscribePreferenceNotice(notice), stop = subscribeInstrumentVolume(volume);
    try {
      setInstrumentVolume(0.7);
      setInstrumentVolume(0.8);
      expect(notice).toHaveBeenCalledTimes(1);
      expect(volume).toHaveBeenCalledTimes(2);
      setFeedbackVolume(0.3);
      expect(getInstrumentVolume()).toBe(0.8);
      expect(getFeedbackVolume()).toBe(0.3);
      denied.mockRestore();
      expect(localStorage.getItem("prelude-instrument-volume")).toBe("0.42");
      expect(localStorage.getItem("prelude-feedback-volume")).toBe("0.17");
      vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("Full", "QuotaExceededError"); });
      setFeedbackVolume(0.6);
      expect(preferenceNotice()).toContain("Check available storage");
      setInstrumentVolume(0.8);
      expect(preferenceNotice()).not.toContain("instrument volume");
      expect(preferenceNotice()).toContain("feedback volume");
      expect(readVolume("prelude-feedback-volume", 0.25)).toBe(0.17);
      setFeedbackVolume(0.6);
      expect(preferenceNotice()).toBe("");
      expect(readVolume("prelude-feedback-volume", 0.25)).toBe(0.6);
    } finally { unsubscribe(); stop(); }
  });

  it.each([[" ", 0.5], ["not a volume", 0.5], ["0", 0], ["0.375", 0.375]])("reads historical volume %j without rewriting it", (raw, expected) => {
    localStorage.setItem("volume", String(raw));
    expect(readVolume("volume", 0.5)).toBe(expected);
    expect(localStorage.getItem("volume")).toBe(String(raw));
  });

  it("keeps failed reset bytes and reports success only after a successful removal", () => {
    const original = '{"schemaVersion":99}';
    localStorage.setItem(flashKey, original);
    const remove = Storage.prototype.removeItem;
    const denied = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function(this: Storage, key) {
      if (key === flashKey) throw new DOMException("Denied", "SecurityError");
      remove.call(this, key);
    });
    render(<ExportSettingsDialog onClose={() => {}} />);
    const reset = screen.getByRole("button", { name: "Reset practice preferences" });
    fireEvent.click(reset);
    expect(screen.getByText(/Some preferences could not be reset/)).toBeTruthy();
    expect(localStorage.getItem(flashKey)).toBe(original);
    denied.mockRestore();
    fireEvent.click(reset);
    expect(screen.getByText("Practice preferences reset.")).toBeTruthy();
    expect(screen.queryByText(/Some preferences could not be reset/)).toBeNull();
    expect(localStorage.getItem(flashKey)).toBeNull();
  });
  it("distinguishes read denial, incompatible data, write failure and a successful retry without repeating notices", () => {
    const notified = vi.fn();
    const unsubscribe = subscribePreferenceNotice(notified);
    try {
      const denied = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw Error("denied"); });
      expect(rememberPracticeDestination("melody")).toBe("unavailable");
      expect(rememberPracticeDestination("sequence")).toBe("unavailable");
      expect(notified).toHaveBeenCalledTimes(1);
      expect(preferenceNotice()).toContain("Allow site storage");
      denied.mockRestore();

      const key = "prelude-practice-setup-destination";
      localStorage.setItem(key, '{"schemaVersion":9}');
      expect(rememberPracticeDestination("melody")).toBe("incompatible");
      expect(preferenceNotice()).toContain("Reset practice preferences");
      expect(localStorage.getItem(key)).toBe('{"schemaVersion":9}');
      resetPracticePreferences();
      const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("quota"); });
      expect(rememberPracticeDestination("tuner")).toBe("write-failed");
      expect(preferenceNotice()).toContain("Check available storage");
      full.mockRestore();
      expect(rememberPracticeDestination("tuner")).toBe("saved");
      expect(preferenceNotice()).toBe("");
      expect(readPracticeDestination()).toBe("tuner");
    } finally { unsubscribe(); }
  });

  it("fences an already open mode and passage after reset, including a late edit after a fresh setup saves", () => {
    const open = () => renderHook(() => ({
      flash: useFlashcardSettings(),
      range: usePassagePreference("continuous-passages", "piece", ["a", "b"]),
    }), { wrapper });
    const stale = open();
    act(() => stale.result.current.flash.setMode("treble"));
    stale.result.current.range.remember(1, 1, 100);
    resetPracticePreferences();
    act(() => stale.result.current.flash.setShowTargetName(true));
    expect(stale.result.current.flash.mode).toBe("treble");
    expect(localStorage.getItem(flashKey)).toBeNull();
    expect(stale.result.current.range.remember(1, 1, 110)).toBe("reset");
    const fresh = open();
    expect(fresh.result.current.flash.mode).toBe(DEFAULT_FLASHCARD_CONFIG.mode);
    expect(fresh.result.current.range.saved).toBeUndefined();
    expect(fresh.result.current.range.remember(0, 1, 75)).toBe("saved");
    expect(stale.result.current.range.remember(1, 1, 90)).toBe("reset");
    expect(open().result.current.range.saved).toEqual({ start: 0, end: 1, bpm: 75 });
  });
  it("writes only changed settings and restores independent successive choices across remounts", () => {
    const open = () => renderHook(() => ({
      flash: useFlashcardSettings(), sequence: useSequenceSettings(), ear: useEarTrainingSettings(),
    }), { wrapper });
    const first = open();
    expect(localStorage.length).toBe(0);
    expect(readPracticeDestination()).toBe("freeplay");
    act(() => first.result.current.flash.setMode("treble"));
    act(() => first.result.current.flash.toggleExerciseType("triads"));
    act(() => first.result.current.sequence.setMode("bass"));
    act(() => first.result.current.sequence.setExerciseType("arpeggios"));
    act(() => first.result.current.ear.toggleDirection("descending"));
    first.unmount();
    const second = open().result.current;
    expect(second.flash.mode).toBe("treble");
    expect(second.flash.enabledExerciseTypes.has("triads")).toBe(true);
    expect(second.sequence).toMatchObject({ mode: "bass", exerciseType: "arpeggios" });
    expect(second.ear.enabledDirections).toEqual(new Set(["ascending", "descending"]));
  });

  it("keeps prescribed and hosted configurations isolated in both directions", () => {
    const first = renderHook(() => useFlashcardSettings(), { wrapper });
    act(() => first.result.current.setMode("treble"));
    first.unmount();
    const original = localStorage.getItem(flashKey);
    const prescribed = renderHook(() => useFlashcardSettings(DEFAULT_FLASHCARD_CONFIG), { wrapper });
    expect(prescribed.result.current.mode).toBe("bass");
    act(() => prescribed.result.current.setShowTargetName(true));
    const host = renderHook(() => useFlashcardSettings(undefined, false), { wrapper });
    expect(host.result.current.mode).toBe("bass");
    act(() => host.result.current.toggleTriadQuality("minor"));
    expect(localStorage.getItem(flashKey)).toBe(original);
  });

  it("does not persist an equivalent reconstructed configuration", () => {
    const write = vi.spyOn(Storage.prototype, "setItem");
    const view = renderHook(() => useSequenceSettings(), { wrapper });
    act(() => view.result.current.changeScaleRepertoire([...view.result.current.scaleRepertoire]));
    expect(write).not.toHaveBeenCalled();
  });

  it("honors removal of a remembered setup from another open Prelude window", () => {
    const unsubscribe = subscribePreferenceNotice(() => {});
    try {
      const view = renderHook(() => useFlashcardSettings(), { wrapper });
      act(() => view.result.current.setMode("treble"));
      const oldValue = localStorage.getItem(flashKey);
      localStorage.removeItem(flashKey);
      window.dispatchEvent(new StorageEvent("storage", { key: flashKey, oldValue, newValue: null, storageArea: localStorage }));
      act(() => view.result.current.setShowTargetName(true));
      expect(view.result.current.mode).toBe("treble");
      expect(localStorage.getItem(flashKey)).toBeNull();
      expect(preferenceNotice()).toContain("Reopen the mode");
    } finally { unsubscribe(); }
  });

  it.each(["{", '{"schemaVersion":99}', JSON.stringify({ ...DEFAULT_FLASHCARD_CONFIG, mode: "retired" })])("uses defaults and preserves unreadable records on edit", raw => {
    localStorage.setItem(flashKey, raw);
    const view = renderHook(() => useFlashcardSettings(), { wrapper });
    expect(view.result.current.mode).toBe(DEFAULT_FLASHCARD_CONFIG.mode);
    act(() => view.result.current.setMode("treble"));
    expect(view.result.current.mode).toBe("treble");
    expect(localStorage.getItem(flashKey)).toBe(raw);
  });

  it("continues with usable in-memory controls when storage is denied or full", () => {
    const deny = () => { throw new DOMException("Denied", "SecurityError"); };
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(deny);
    expect(readPracticeDestination()).toBe("freeplay");
    expect(readVolume("volume", 0.5)).toBe(0.5);
    const view = renderHook(() => useEarTrainingSettings(), { wrapper });
    act(() => view.result.current.toggleDirection("descending"));
    expect(view.result.current.enabledDirections.has("descending")).toBe(true);
    read.mockRestore();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(deny);
    act(() => view.result.current.toggleDirection("ascending"));
    expect(view.result.current.enabledDirections).toEqual(new Set(["descending"]));
    rememberVolume("volume", 0.8);
    rememberPracticeDestination("sequence");
    expect(readPracticeDestination()).toBe("freeplay");
  });

  it("resolves current measure identities and evicts only old setup records", () => {
    const open = (piece: string, measures = ["a", "b", "c"]) =>
      renderHook(() => usePassagePreference("continuous-passages", piece, measures), { wrapper });
    for (let i = 0; i < 17; i++) {
      const view = open(String(i));
      view.result.current.remember(0, 1, 77);
      view.unmount();
    }
    expect(open("0").result.current.saved).toBeUndefined();
    expect(open("16", ["x", "a", "b"]).result.current.saved).toEqual({ start: 1, end: 2, bpm: 77 });
    expect(open("16", ["a", "c"]).result.current.saved).toBeUndefined();
    expect(open("16", ["b", "a"]).result.current.saved).toBeUndefined();
    const view = open("16");
    view.result.current.remember(2, 0, 77);
    view.result.current.remember(0, 1, 0);
    expect(open("16").result.current.saved).toEqual({ start: 0, end: 1, bpm: 77 });
  });

  it("resets only practice preferences and retains saved work", () => {
    localStorage.setItem(flashKey, '{"schemaVersion":99}');
    rememberPracticeDestination("melody");
    localStorage.setItem(CONTINUOUS_INPUT_PREFERENCE_KEY, '{"version":1,"input":null}');
    const library = '{"pieces":["my score"]}';
    localStorage.setItem("prelude-staff-builder-library-v1", library);
    render(<ExportSettingsDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Reset practice preferences" }));
    expect(screen.getByText("Practice preferences reset.")).toBeTruthy();
    expect(localStorage.getItem("prelude-staff-builder-library-v1")).toBe(library);
    expect(localStorage.getItem(CONTINUOUS_INPUT_PREFERENCE_KEY)).toBeNull();
    expect(localStorage.getItem(flashKey)).toBeNull();
    expect(readPracticeDestination()).toBe("freeplay");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw Error("denied"); });
    expect(resetPracticePreferences()).toBe(false);
  });
});
