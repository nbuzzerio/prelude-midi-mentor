import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MidiProvider } from "@/components/midi/midi-provider";
import { PianoButton } from "@/components/midi/piano-control";
import { CONTINUOUS_INPUT_PREFERENCE_KEY, savePianoPreference } from "@/lib/midi/piano-preference";
import DailyFundamentals from "./daily-fundamentals";
import { JournalWriter } from "./journal";
import { begin, emptyJournal } from "./session";

let journal: JournalWriter;
vi.mock("./journal", async importOriginal => {
  const actual = await importOriginal<typeof import("./journal")>();
  return { ...actual, get dailyJournal() { return journal; } };
});
afterEach(() => {
  cleanup();
  localStorage.removeItem(CONTINUOUS_INPUT_PREFERENCE_KEY);
  Reflect.deleteProperty(navigator, "requestMIDIAccess");
});

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = async (name: string) => act(async () => { fireEvent.click(button(name)); });
const selector = () => screen.getByLabelText<HTMLSelectElement>("Physical MIDI Input");
async function choose(id: string) {
  expect(selector().disabled).toBe(false);
  fireEvent.change(selector(), { target: { value: id } });
  await click("Close piano settings");
}
async function checkChoice(id: string, locked: boolean) {
  await click("MIDI piano");
  expect(selector().value).toBe(id);
  expect(selector().disabled).toBe(locked);
  await click("Close piano settings");
}

async function practice(index = 0) {
  const stored = begin(emptyJournal(), "attempt", "2026-12-13T10:00:00Z");
  stored.active!.index = index;
  stored.active!.results.forEach((r, i) => {
    if (i < index) { r.outcome = "Moved on"; r.elapsedMs = 240000; }
    if (i === index) r.outcome = "Active";
  });
  journal = new JournalWriter({ read: async () => stored, write: async () => {} });
  const port = (id: string, name = "Piano") => Object.assign(new EventTarget(), { id, name, state: "connected" });
  const a = port("A"), b = port("B");
  const access = Object.assign(new EventTarget(), { inputs: new Map([[a.id, a], [b.id, b]]) });
  Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async () => access });
  await act(async () => { render(<StrictMode><MidiProvider><PianoButton /><DailyFundamentals /></MidiProvider></StrictMode>); });
  await click("Resume Daily Fundamentals");
  await click("Connect MIDI");
  await click("Choose MIDI piano");
  await choose("B");
  const peer = async () => act(async () => {
    savePianoPreference(a);
    window.dispatchEvent(new StorageEvent("storage", { key: CONTINUOUS_INPUT_PREFERENCE_KEY,
      newValue: localStorage.getItem(CONTINUOUS_INPUT_PREFERENCE_KEY), storageArea: localStorage }));
  });
  const change = async (next?: typeof b) => act(async () => {
    if (next) access.inputs.set("B", next);
    else access.inputs.delete("B");
    access.dispatchEvent(new Event("statechange"));
  });
  const tap = async (id: string, pitch: number) => act(async () => {
    for (const velocity of [90, 0]) {
      const event = new Event("midimessage");
      Object.defineProperties(event, { data: { value: Uint8Array.of(159, pitch, velocity) }, timeStamp: { value: performance.now() } });
      access.inputs.get(id)!.dispatchEvent(event);
    }
  });
  return { peer, change, tap, port, result: () => journal.snapshot().data!.active!.results[index] };
}

it("binds on first selection, keeps the source through loss and applies a waiting peer choice only on completion", async () => {
  const { tap, change, peer, result, port } = await practice();
  await tap("B", 60); await peer(); await checkChoice("B", true);
  await change(); await tap("A", 62);
  expect(result()).toMatchObject({ earned: 1, errors: 0 });
  await checkChoice("", true);
  await change(port("B", "Renamed")); await tap("B", 62);
  expect(result().earned).toBe(1);
  await change(port("B")); await checkChoice("B", true);
  for (const pitch of [62,64,65,67,69,71,72,71,69,67,65,64,62,60]) await tap("B", pitch);
  expect(result()).toMatchObject({ earned: 15, outcome: "Completed" });
  await checkChoice("A", false);
  await click("Next exercise"); await checkChoice("A", true);
});

it("keeps later peer changes out while missing and supports explicit replacement without losing progress", async () => {
  const { tap, change, peer, result } = await practice();
  await tap("B", 60); await change(); await peer();
  await checkChoice("", true);
  await click("Pause and change piano");
  expect(selector().value).toBe("A");
  await choose("A");
  await click("Resume Daily Fundamentals");
  await tap("A", 62);
  expect(result()).toMatchObject({ earned: 2, errors: 0 });
  expect(journal.snapshot().data!.active!.id).toBe("attempt");
  await click("End session early"); await click("End and review");
  await checkChoice("A", false);
});

it("discards the reading readiness check on detach and requires a fresh attack on the same piano", async () => {
  const { tap, change, peer, port, result } = await practice(3);
  await tap("B", 60);
  expect(button("Start count-in").disabled).toBe(false);
  await peer(); await change();
  expect(screen.queryByRole("button", { name: "Start count-in" })).toBeNull();
  await change(port("B")); await tap("A", 60);
  expect(button("Start count-in").disabled).toBe(true);
  await tap("B", 60);
  expect(button("Start count-in").disabled).toBe(false);
  expect(result()).toMatchObject({ earned: 0, readings: [] });
});
