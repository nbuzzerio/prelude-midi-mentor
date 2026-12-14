import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MidiProvider } from "@/components/midi/midi-provider";
import DailyFundamentals from "./daily-fundamentals";
import { dailyJournal } from "./journal";
import type { Journal } from "./session";

vi.mock("./journal", async importOriginal => {
  const actual = await importOriginal<typeof import("./journal")>();
  const { emptyJournal } = await import("./session");
  let stored: Journal = emptyJournal();
  return { ...actual, dailyJournal: new actual.JournalWriter({ read: async () => stored, write: async next => { stored = structuredClone(next); } }) };
});
afterEach(() => { cleanup(); vi.useRealTimers(); Reflect.deleteProperty(navigator, "requestMIDIAccess"); });

it("keeps input live across the exact soft boundary and reports a partial session through the real practice screen", async () => {
  vi.useFakeTimers();
  const piano = Object.assign(new EventTarget(), { id: "piano", name: "Practice piano", state: "connected" });
  const access = Object.assign(new EventTarget(), { inputs: new Map([[piano.id, piano]]) });
  Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async () => access });
  const tap = (n: number, timestamp = performance.now()) => {
    for (const status of [0x90, 0x80]) {
      const event = new Event("midimessage");
      Object.defineProperties(event, { data: { value: Uint8Array.of(status, n, 64) }, timeStamp: { value: timestamp } });
      piano.dispatchEvent(event);
    }
  };
  await act(async () => { render(<MidiProvider><DailyFundamentals /></MidiProvider>); });
  const click = async (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
  expect(screen.queryByRole("combobox")).toBeNull();
  await click("Begin Daily Fundamentals"); await click("Connect MIDI");
  await act(async () => { vi.advanceTimersByTime(250); });
  await act(async () => { tap(60); vi.advanceTimersByTime(119749); });
  expect(screen.queryByRole("button", { name: "Continue to Next Exercise" })).toBeNull();
  await act(async () => { vi.advanceTimersByTime(1); });
  expect(screen.getByText(/Recommended practice time reached/)).toBeTruthy();
  await act(async () => { tap(62); });
  expect(screen.getByText("2 of 15 notes")).toBeTruthy();
  await click("Continue to Next Exercise");
  await act(async () => { tap(60, 10); });
  expect(screen.getByText("0 of 10 notes")).toBeTruthy();
  await act(async () => { tap(60); });
  await click("End session early"); await click("End and review");
  const rows = screen.getAllByRole("listitem");
  expect(within(rows[0]).getByText("Moved on")).toBeTruthy();
  expect(within(rows[1]).getByText("Interrupted")).toBeTruthy();
  expect(within(rows[2]).getByText("Not attempted")).toBeTruthy();
  await click("Finish"); await click("Session history"); await click(screen.getByRole("button", { name: /View session from/ }).getAttribute("aria-label")!);
  expect(screen.getByText(/2 of 15 notes/)).toBeTruthy();
  expect(dailyJournal.snapshot().data?.position).toBe(0);
});
