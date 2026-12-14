import { FeatureBoundary } from "@/components/feature-boundary";
import { retryableLazy } from "@/components/retryable-lazy";
import { StandalonePreferences } from "./hooks/use-practice-preference";
import { preferenceNotice, readPracticeDestination, rememberPracticeDestination, subscribePreferenceNotice } from "./lib/practice-preferences";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";

import FreeplaySession from "./features/freeplay/freeplay-session";
import type { ScoreDestination } from "./features/staff-builder/components/staff-builder-session";
import type { RolodexEntry } from "./features/piece-practice/rolodex/rolodex-types";
import { useFocusMode } from "./hooks/use-focus-mode";
import { PianoButton } from "./components/midi/piano-control";
import { MidiProvider } from "./components/midi/midi-provider";
import type { ImprovDepartureGuard } from "./features/improv/components/improv-workspace";
import { version } from "../package.json";
import { RUNNING_BUILD } from "./lib/build-identity";
import type { PwaUpdateController } from "./lib/pwa/register-service-worker";
import { AppUpdateNotices } from "./features/app-update/components/app-update-notices";
import { ExportSettingsDialog } from "./components/export-settings-dialog";

type PracticeSection = ScoreDestination | "flashcards" | "sequence" | "freeplay" | "ear-training" | "melody" | "practice-session" | "midi-diagnostic" | "tuner" | "improv" | "daily-fundamentals" | "technique";
const opening = (name: string) => <p role="status" className="p-4 text-white">Opening {name}…</p>;
const DailyFundamentals = retryableLazy(() => import("./features/daily-fundamentals/daily-fundamentals"), opening("Daily Fundamentals"));
const FlashcardSession = retryableLazy(() => import("./features/flashcards/components/flashcard-session"), opening("Flashcards"));
const SequenceSession = retryableLazy(() => import("./features/sequences/components/sequence-session"), opening("Sequences"));
const EarTrainingSession = retryableLazy(() => import("./features/ear-training/components/ear-training-session"), opening("Ear Training"));
const StaffBuilderSession = retryableLazy(() => import("./features/staff-builder/components/staff-builder-session"), opening("score workspace"));
const MelodySession = retryableLazy(() => import("./features/melody/components/melody-session"), opening("Melody"));
const PracticeSessionBuilder = retryableLazy(() => import("./features/practice-session/components/practice-session-builder"), opening("Practice Sessions"));
const MidiDiagnostic = retryableLazy(() => import("./components/midi/midi-diagnostic"), opening("MIDI Diagnostic"));
const TunerSession = retryableLazy(() => import("./features/tuner/components/tuner-session"), opening("Chromatic Tuner"));
const ImprovWorkspace = retryableLazy(() => import("./features/improv/components/improv-workspace"), opening("Improv"));
const Technique = retryableLazy(() => import("./features/technique/technique"), opening("Scales & Technique"));
const modeNames: Record<PracticeSection, string> = {
  "daily-fundamentals": "Daily Fundamentals",
  technique: "Scales & Technique",
  "staff-builder": "Staff Builder", "piece-library": "Piece Library", "piano-rolodex": "Piano Rolodex",
  flashcards: "Flashcards", sequence: "Sequences", freeplay: "Free Play", "ear-training": "Ear Training",
  melody: "Melody", "practice-session": "Practice Sessions", "midi-diagnostic": "MIDI Diagnostic", tuner: "Chromatic Tuner", improv: "Improv",
};

function PracticePreferenceStatus() {
  const message = useSyncExternalStore(subscribePreferenceNotice, preferenceNotice);
  return <div role="status" aria-label="Practice preference storage" className="mx-auto mb-2 max-w-7xl text-sm text-amber-200 empty:sr-only">{message}</div>;
}

export default function App({ pwaUpdate }: Readonly<{ pwaUpdate?: PwaUpdateController }> = {}) {
  const [practiceSection, setPracticeSection] =
    useState<PracticeSection>(readPracticeDestination);
  const [awaitingStart, setAwaitingStart] = useState(practiceSection === "flashcards" || practiceSection === "sequence");
  const [visitedPractice, setVisitedPractice] = useState(practiceSection === "practice-session");
  const [practiceRunActive, setPracticeRunActive] = useState(false);
  const [scoreVisit, setScoreVisit] = useState(0);
  const [passageDraft, setPassageDraft] = useState<RolodexEntry>();
  const [featureFailed, setFeatureFailed] = useState(false);
  const [exportsOpen, setExportsOpen] = useState(false);
  const audioDepartureGuard = useRef<((proceed?: () => void, leavingScores?: boolean) => boolean) | null>(null);
  const registerAudioDepartureGuard = useCallback((guard: ((proceed?: () => void, leavingScores?: boolean) => boolean) | null) => { audioDepartureGuard.current = guard; }, []);
  const improvDepartureGuard = useRef<ImprovDepartureGuard | null>(null);
  const registerImprovGuard = useCallback((guard: ImprovDepartureGuard | null) => { improvDepartureGuard.current = guard; }, []);
  const scoreWorkspace = practiceSection === "staff-builder" || practiceSection === "piece-library" || practiceSection === "piano-rolodex";
  const changeSection = (next: PracticeSection, draft?: RolodexEntry) => {
    if (!awaitingStart && next === practiceSection && next !== "piece-library" && next !== "piano-rolodex") return;
    const proceed = () => {
      rememberPracticeDestination(next);
      setAwaitingStart(false);
      exitFocusMode();
      setFeatureFailed(false);
      setPassageDraft(draft);
      if (next === practiceSection) setScoreVisit(visit => visit + 1);
      if (next === "practice-session") setVisitedPractice(true);
      setPracticeSection(next);
    };
    const leavingScores = next !== "staff-builder" && next !== "piece-library" && next !== "piano-rolodex";
    if (scoreWorkspace && audioDepartureGuard.current && !audioDepartureGuard.current(proceed, leavingScores)) return;
    if (practiceSection === "improv" && improvDepartureGuard.current) {
      improvDepartureGuard.current(proceed); return;
    }
    proceed();
  };
  const { exitFocusMode, isFocusMode, toggleFocusMode } = useFocusMode(
    !featureFailed && !awaitingStart && practiceSection !== "ear-training" && !scoreWorkspace && practiceSection !== "melody" && practiceSection !== "practice-session" && practiceSection !== "tuner" && practiceSection !== "improv" && practiceSection !== "daily-fundamentals" && practiceSection !== "technique",
  );

  let content;

  switch (practiceSection) {
    case "technique":
      content = <Technique />;
      break;
    case "daily-fundamentals":
      content = <DailyFundamentals />;
      break;
    case "flashcards":
      content = (
        <FlashcardSession
          isFocusMode={isFocusMode}
          onToggleFocusMode={toggleFocusMode}
        />
      );
      break;

    case "sequence":
      content = (
        <SequenceSession
          isFocusMode={isFocusMode}
          onToggleFocusMode={toggleFocusMode}
        />
      );
      break;

    case "freeplay":
      content = (
        <FreeplaySession
          isFocusMode={isFocusMode}
          onToggleFocusMode={toggleFocusMode}
        />
      );
      break;

    case "ear-training":
      content = <EarTrainingSession />;
      break;

    case "staff-builder":
    case "piece-library":
    case "piano-rolodex":
      content = <StaffBuilderSession destination={practiceSection} visit={scoreVisit} passageDraft={passageDraft} onNavigate={changeSection} microphoneAvailable={!practiceRunActive} onAudioGuardChange={registerAudioDepartureGuard} />;
      break;

    case "melody":
      content = <MelodySession />;
      break;

    case "practice-session":
      content = null;
      break;

    case "midi-diagnostic":
      content = <MidiDiagnostic />;
      break;

    case "tuner":
      content = <TunerSession available={!practiceRunActive} />;
      break;

    case "improv":
      content = <ImprovWorkspace available={!practiceRunActive} onGuardChange={registerImprovGuard} />;
      break;

    default:
      content = null;
  }

  return (
    <MidiProvider><main className="min-h-screen bg-zinc-950 p-2 sm:p-5 lg:p-10">
      <nav
        aria-label="Prelude modes"
        className="prelude-mode-nav mx-auto mb-4 flex w-full max-w-7xl flex-nowrap gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible"
        hidden={isFocusMode}
        onFocus={(event) => {
          const focusedButton = (event.target as HTMLElement).closest("button");
          focusedButton?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        }}
      >
        <button
          aria-pressed={practiceSection === "freeplay"}
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${
            practiceSection === "freeplay"
              ? "border-white bg-sky-700 font-bold text-white"
              : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => changeSection("freeplay")}
          type="button"
        >
          Free Play
        </button>

        {(["daily-fundamentals", "technique", "piece-library", "piano-rolodex"] as const).map(section => (
          <button key={section} type="button" aria-pressed={practiceSection === section} onClick={() => changeSection(section)}
            className={`prelude-mode-button shrink-0 rounded border px-2 py-2 transition sm:px-3 ${practiceSection === section
              ? "border-white bg-sky-700 font-bold text-white" : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}>
            {modeNames[section]}
          </button>
        ))}

        <button aria-pressed={practiceSection === "improv"} className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${practiceSection === "improv" ? "border-white bg-sky-700 font-bold text-white" : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`} onClick={() => changeSection("improv")} type="button">Improv</button>

        <button
          aria-pressed={practiceSection === "staff-builder"}
          aria-label="Staff Builder"
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${
            practiceSection === "staff-builder"
              ? "border-white bg-sky-700 font-bold text-white"
              : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => changeSection("staff-builder")}
          type="button"
        >
          <span className="sm:hidden">Staff</span>
          <span className="hidden sm:inline">Staff Builder</span>
        </button>

        <button
          aria-pressed={practiceSection === "practice-session"}
          aria-label="Practice Sessions"
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${practiceSection === "practice-session" ? "border-white bg-sky-700 font-bold text-white" : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}
          onClick={() => changeSection("practice-session")}
          type="button"
        >
          <span className="sm:hidden">Sessions</span>
          <span className="hidden sm:inline">Practice Sessions</span>
        </button>

        <button
          aria-pressed={practiceSection === "flashcards"}
          className={`prelude-mode-button prelude-mode-group-start shrink-0 rounded border px-3 py-2 transition sm:px-4 ${
            practiceSection === "flashcards"
              ? "border-white bg-sky-700 font-bold text-white"
              : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => changeSection("flashcards")}
          type="button"
        >
          Flashcards
        </button>

        <button
          aria-pressed={practiceSection === "sequence"}
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${
            practiceSection === "sequence"
              ? "border-white bg-sky-700 font-bold text-white"
              : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => changeSection("sequence")}
          type="button"
        >
          Sequences
        </button>

        <button
          aria-pressed={practiceSection === "ear-training"}
          aria-label="Ear Training"
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${
            practiceSection === "ear-training"
              ? "border-white bg-sky-700 font-bold text-white"
              : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => changeSection("ear-training")}
          type="button"
        >
          <span className="sm:hidden">Ear</span>
          <span className="hidden sm:inline">Ear Training</span>
        </button>

        <button
          aria-pressed={practiceSection === "melody"}
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${practiceSection === "melody" ? "border-white bg-sky-700 font-bold text-white" : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}
          onClick={() => changeSection("melody")}
          type="button"
        >
          Melody
        </button>

        <button
          aria-label="Chromatic Tuner"
          aria-pressed={practiceSection === "tuner"}
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${practiceSection === "tuner" ? "border-white bg-sky-700 font-bold text-white" : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}
          onClick={() => changeSection("tuner")}
          type="button"
        >
          Tuner
        </button>

        <button
          aria-label="MIDI Diagnostic"
          aria-pressed={practiceSection === "midi-diagnostic"}
          className={`prelude-mode-button shrink-0 rounded border px-3 py-2 transition sm:px-4 ${practiceSection === "midi-diagnostic" ? "border-white bg-sky-700 font-bold text-white" : "border-transparent bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}
          onClick={() => changeSection("midi-diagnostic")}
          type="button"
        >
          <span className="sm:hidden">MIDI</span>
          <span className="hidden sm:inline">MIDI Diagnostic</span>
        </button>

        <PianoButton />
        <button type="button" className="prelude-mode-button shrink-0 rounded border border-transparent bg-zinc-800 px-3 py-2 text-zinc-300 hover:bg-zinc-700" aria-haspopup="dialog" onClick={() => setExportsOpen(true)}>Settings</button>
        <span
          aria-label={`Prelude v${version}`}
          className="shrink-0 self-center px-1 text-xs text-zinc-400"
          title={`Prelude v${version}`}
        >
          Prelude v{version}
        </span>
        <details className="shrink-0 self-center text-xs text-zinc-400">
          <summary className="cursor-pointer rounded px-1 py-2 focus-visible:outline focus-visible:outline-sky-300">Build details</summary>
          <p aria-label="Running build" title={RUNNING_BUILD.detail} className="max-w-xs break-words p-2">{RUNNING_BUILD.label}. {RUNNING_BUILD.detail}</p>
        </details>
      </nav>

      <PracticePreferenceStatus />
      {visitedPractice && <div hidden={practiceSection !== "practice-session"}>
        <FeatureBoundary name="Practice Sessions" active={practiceSection === "practice-session"} onFailure={() => setPracticeRunActive(false)}
          exitLabel="Return to Free Play" onExit={() => changeSection("freeplay")}>
          <PracticeSessionBuilder active={practiceSection === "practice-session"} onActiveRunChange={setPracticeRunActive} />
        </FeatureBoundary>
      </div>}
      <StandalonePreferences.Provider value={true}>
        {awaitingStart ? <section className="mx-auto grid max-w-xl gap-4 rounded-xl bg-zinc-900 p-5 text-white">
          <h1 className="text-2xl font-bold">{practiceSection === "flashcards" ? "Flashcards" : "Sequences"}</h1>
          <button className="min-h-11 rounded bg-sky-700 px-4 font-semibold" type="button" onClick={() => changeSection(practiceSection)}>
            Start {practiceSection === "flashcards" ? "Flashcards" : "Sequences"}
          </button>
        </section> : <FeatureBoundary key={scoreWorkspace ? "scores" : practiceSection} name={modeNames[practiceSection]}
          onFailure={() => { exitFocusMode(); setFeatureFailed(true); }} onRetry={() => setFeatureFailed(false)}
          exitLabel={practiceSection === "freeplay" ? "Open Flashcards" : "Return to Free Play"}
          onExit={() => changeSection(practiceSection === "freeplay" ? "flashcards" : "freeplay")}>{content}</FeatureBoundary>}
      </StandalonePreferences.Provider>
      <FeatureBoundary name="App updates" recovery="You can keep using this tab and check for updates again later."><AppUpdateNotices controller={pwaUpdate} /></FeatureBoundary>
      {exportsOpen && <FeatureBoundary name="Settings" recovery="You can close Settings and continue working." exitLabel="Close Settings" onExit={() => setExportsOpen(false)}>
        <ExportSettingsDialog onClose={() => setExportsOpen(false)} />
      </FeatureBoundary>}
    </main></MidiProvider>
  );
}
