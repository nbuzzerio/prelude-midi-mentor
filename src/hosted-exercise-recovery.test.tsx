import { useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { AppMidiContext, type AppMidiConsumer } from "./components/midi/midi-context";
import type { useMidi } from "./hooks/use-midi";
import { APP_UPDATES } from "./features/app-update/app-updates";
import { APP_UPDATE_STORAGE_KEY } from "./features/app-update/app-update-storage";
import { FakeImprovIndexedDb } from "./features/improv/persistence/improv-indexeddb-fake";
import { PRACTICE_SESSION_BUILDER_OPTIONS } from "./features/practice-session/practice-session-builder-options";
import { PRACTICE_SESSION_LIBRARY_STORAGE_KEY } from "./features/practice-session/practice-session-library";
import { IndexedDbPracticeAttempts } from "./features/practice-session/persistence/practice-attempt-indexeddb";
import { IndexedDbPracticePrograms } from "./features/practice-session/persistence/practice-program-indexeddb";
import { WEEKLY_PROGRAM_EXAMPLE } from "./features/practice-session/import/practice-program-specification";
import { validatePracticeProgram } from "./features/practice-session/practice-program-validation";

let transport: Parameters<typeof useMidi>[0];
const grants = new Set<symbol>(), registrations = vi.fn(), deliveries = vi.fn();
vi.mock("./hooks/use-midi", () => ({
  useMidi: (options: typeof transport) => {
    transport = options;
    return { status: "connected", deviceName: "Test piano", connectedInputs: [], connectMidi: async () => {}, error: null };
  },
}));

// Observe actual ownership notifications. The provider still arbitrates registration and delivery.
function ObserveMidi({ children }: { children: ReactNode }) {
  const midi = useContext(AppMidiContext)!;
  const register = midi.registerConsumer;
  const registerConsumer = useCallback((consumer: AppMidiConsumer) => {
    const id = Symbol(); registrations(id);
    return register({ ...consumer,
      onOwnershipChange: active => {
        if (active) grants.add(id); else grants.delete(id);
        consumer.onOwnershipChange?.(active);
      },
      onNotePlayed: (...args) => { deliveries(id); consumer.onNotePlayed?.(...args); },
    });
  }, [register]);
  return <AppMidiContext.Provider value={{ ...midi, registerConsumer }}>{children}</AppMidiContext.Provider>;
}
vi.mock(import("./components/midi/midi-provider"), async original => {
  const { MidiProvider } = await original();
  return { MidiProvider: ({ children }) => <MidiProvider><ObserveMidi>{children}</ObserveMidi></MidiProvider> };
});
vi.mock(import("./features/flashcards/components/flashcard-card"), async original => {
  const { default: Card } = await original();
  return { default: function FaultableCard(props) {
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      const fail = () => setFailed(true);
      window.addEventListener("fail-test-card", fail);
      return () => window.removeEventListener("fail-test-card", fail);
    }, []);
    if (failed) throw Error("Mounted card render fault");
    return <Card {...props} />;
  } };
});

beforeEach(() => {
  vi.stubGlobal("indexedDB", new FakeImprovIndexedDb().factory);
  const { id, sequence } = APP_UPDATES.at(-1)!;
  localStorage.setItem(APP_UPDATE_STORAGE_KEY, JSON.stringify({ id, sequence }));
});
afterEach(async () => {
  cleanup(); await act(async () => {});
  grants.clear(); vi.clearAllMocks(); vi.unstubAllGlobals(); localStorage.clear();
});
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const activeExercise = () => screen.getByRole("region", { name: "Active Practice Session" });
const failCard = () => act(() => { window.dispatchEvent(new Event("fail-test-card")); });

function playTarget() {
  const note = within(activeExercise()).getByText(/^[A-G][0-9]$/).textContent!;
  const pitch = 12 * (Number(note[1]) + 1) + ["C", "", "D", "", "E", "F", "", "G", "", "A", "", "B"].indexOf(note[0]);
  const [owner] = grants;
  expect(grants.size).toBe(1);
  deliveries.mockClear();
  act(() => {
    transport.onHeldNotesChanged?.(new Set([pitch]));
    transport.onNotePlayed(pitch, 96);
    transport.onHeldNotesChanged?.(new Set());
  });
  expect(deliveries.mock.calls).toEqual([[owner]]);
  expect(within(activeExercise()).getByText("Completed: 1")).toBeTruthy();
}

function verifyStandaloneInput() {
  click("Free Play");
  const c = screen.getByRole("button", { name: "C, MIDI 60" });
  act(() => transport.onHeldNotesChanged?.(new Set([60])));
  expect(c.getAttribute("aria-pressed")).toBe("true");
  act(() => transport.onHeldNotesChanged?.(new Set()));
  expect(c.getAttribute("aria-pressed")).toBe("false");
  click("Practice Sessions");
}

it("releases a hidden legacy exercise without moving foreground focus or completing the partial run", async () => {
  const entry = PRACTICE_SESSION_BUILDER_OPTIONS[0].createEntry("notes");
  const preset = { schemaVersion: 1, id: "daily", name: "Daily notes", exercises: [{ ...entry,
    config: { ...entry.config, showTargetName: true }, target: { kind: "correct-answers", count: 2 } }] };
  localStorage.setItem(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify({ schemaVersion: 2, presets: [preset], curricula: [], lastUsedPresetId: preset.id }));
  render(<App />, { onCaughtError: () => {} });
  click("Practice Sessions");
  fireEvent.change(await screen.findByRole("textbox", { name: "Preset name" }, { timeout: 10000 }), { target: { value: "Local daily notes" } });
  click("Start Practice");
  const staff = activeExercise().querySelector(".music-staff svg");
  expect(staff).toBeTruthy();
  click("Chromatic Tuner");
  expect(staff?.closest("[hidden]")).toBeTruthy();
  expect(await screen.findByText("End the active Practice Session before listening.")).toBeTruthy();
  click("Practice Sessions");
  expect(activeExercise().querySelector(".music-staff svg")).toBe(staff);
  playTarget();
  const [firstOwner] = grants;
  const tuner = screen.getByRole("button", { name: "Chromatic Tuner" });
  fireEvent.click(tuner); tuner.focus();
  expect(await screen.findByText("End the active Practice Session before listening.")).toBeTruthy();
  failCard();
  expect(document.activeElement).toBe(tuner);
  expect(grants.size).toBe(0);
  expect(screen.queryByText("End the active Practice Session before listening.")).toBeNull();
  verifyStandaloneInput();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Practice exercise encountered an error" }));
  click("Return to preset editor");
  expect(screen.getByDisplayValue("Local daily notes")).toBeTruthy();
  expect(JSON.parse(localStorage.getItem(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!).presets).toEqual([preset]);
  const before = registrations.mock.calls.length;
  click("Start Practice");
  expect(registrations).toHaveBeenCalledTimes(before + 1);
  expect(grants.has(firstOwner)).toBe(false);
  expect(within(activeExercise()).getByText("Completed: 0")).toBeTruthy();
  playTarget();
});

it("releases a mounted weekly exercise, retains its definition and records only the interrupted attempt", async () => {
  const definition = structuredClone(WEEKLY_PROGRAM_EXAMPLE);
  Object.assign(definition.exercises[0], { showTargetName: true, target: { correctAnswers: 2 } });
  const candidate = validatePracticeProgram(definition);
  if (!candidate.ok) throw Error("Invalid weekly fixture");
  const programs = new IndexedDbPracticePrograms(), attempts = new IndexedDbPracticeAttempts();
  try {
    await programs.save(candidate.value, null);
    render(<App />, { onCaughtError: () => {} });
    click("Practice Sessions"); fireEvent.click(await screen.findByRole("button", { name: "View saved programs" }, { timeout: 10000 }));
    fireEvent.click(await screen.findByRole("button", { name: "Flexible foundations · Revision 1" }));
    const start = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Practice current revision" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Treble natural notes" }));
      click("Prepare selected exercises"); click("Start selected exercise");
      await screen.findByRole("region", { name: "Active Practice Session" });
    };
    await start(); playTarget();
    const [firstOwner] = grants;
    failCard();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Weekly practice encountered an error" }));
    expect(grants.size).toBe(0);
    await waitFor(async () => expect(await attempts.list(candidate.value.programId)).toEqual([
      expect.objectContaining({ closed: true, outcome: "interrupted", prescribedUnits: 1, bonusUnits: 0 }),
    ]));
    click("Chromatic Tuner");
    expect(screen.queryByText("End the active Practice Session before listening.")).toBeNull();
    verifyStandaloneInput();
    click("Return to programs");
    const legacy = screen.getByRole("button", { name: "New Preset" });
    expect(legacy.closest("[hidden], [inert]")).toBeNull();
    expect(await programs.list()).toEqual([candidate.value]);
    const before = registrations.mock.calls.length;
    await start();
    expect(registrations).toHaveBeenCalledTimes(before + 1);
    expect(grants.has(firstOwner)).toBe(false);
    playTarget();
    const history = await attempts.list(candidate.value.programId);
    expect(history.map(row => row.kind === "attempt" && row.outcome).sort()).toEqual(["in-progress", "interrupted"]);
    // V2 retains the queue and checkpoints the interrupted exercise on departure.
    const queue = screen.getByRole("region", { name: "Weekly program practice" });
    click("Chromatic Tuner");
    expect(await screen.findByRole("button", { name: "Start Listening" })).toHaveProperty("disabled", false);
    expect(grants.size).toBe(0);
    click("Practice Sessions");
    expect(screen.getByRole("region", { name: "Weekly program practice" })).toBe(queue);
    expect(screen.queryByRole("region", { name: "Active Practice Session" })).toBeNull();
    await waitFor(async () => expect((await attempts.list(candidate.value.programId)).filter(row =>
      row.kind === "attempt" && row.closed && row.outcome === "interrupted" && row.prescribedUnits === 1)).toHaveLength(2));
  } finally { attempts.close(); programs.close(); }
});
