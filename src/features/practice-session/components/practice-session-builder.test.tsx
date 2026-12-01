import * as runtime from "./practice-session-runtime";
import * as presetLibrary from "../practice-session-library";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRACTICE_SESSION_LIBRARY_STORAGE_KEY, type PracticeSessionStorage } from "../practice-session-library";
import { PRACTICE_SESSION_BUILDER_OPTIONS } from "../practice-session-builder-options";
import PracticeSessionBuilder from "./practice-session-builder";
import { MINIMAL_WEEKLY_PRACTICE_EXAMPLE } from "../import/weekly-practice-examples";
import type { ActivePracticeSessionRun, PracticeSessionRunEvent } from "../practice-session-runtime";

vi.mock("./practice-session-runtime", () => ({
  PracticeSessionRuntime: ({ run, dispatch }: { run: ActivePracticeSessionRun; dispatch: (event: PracticeSessionRunEvent) => void }) => {
    const scope = { runId: run.runId, exerciseToken: run.activeExerciseToken, exerciseId: run.snapshot.exercises[run.activeExerciseIndex]!.id };
    return <><p>Running {run.snapshot.presetName}</p><span>{run.completionPresentation}</span><button onClick={() => { dispatch({ type: "UNIT_COMPLETED", ...scope, at: 2 }); dispatch({ type: "UNIT_COMPLETED", ...scope, at: 2 }); }}>Test target reached</button><button onClick={() => dispatch({ type: "KEEP_PLAYING", ...scope, at: 3 })}>Test Bonus</button><button onClick={() => dispatch({ type: "END", ...scope, endedAt: 4 })}>Test End</button></>;
  },
  PracticeSessionSummary: () => <p>Summary</p>,
}));

afterEach(cleanup);
class MemoryStorage implements PracticeSessionStorage {
  values = new Map<string, string>();
  getItem = vi.fn((key: string) => this.values.get(key) ?? null);
  setItem = vi.fn((key: string, value: string) => { this.values.set(key, value); });
}
const ids = (...values: string[]) => vi.fn(() => values.shift() ?? `id-${Math.random()}`);
const readyLibrary = (lastUsedPresetId: string | null = null) => ({
  schemaVersion: 2 as const,
  presets: [{ schemaVersion: 1 as const, id: "p1", name: "Daily", exercises: [{ ...PRACTICE_SESSION_BUILDER_OPTIONS[0]!.createEntry("e1"), target: { kind: "correct-answers" as const, count: 2 } }] }],
  curricula: [],
  lastUsedPresetId,
});

describe("Practice Session builder", () => {
  it("keeps an unsaved V1 preset mounted when legacy setup is collapsed", () => {
    const storage = new MemoryStorage(); render(<PracticeSessionBuilder storage={storage} />);
    const summary = screen.getByText("Legacy Practice Sessions (V1)");
    expect(summary.closest("details")!.open).toBe(false); fireEvent.click(summary);
    fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
    const input = screen.getByRole("textbox", { name: "Preset name" }); fireEvent.change(input, { target: { value: "Unsaved piano draft" } });
    const writes = storage.setItem.mock.calls.length;
    fireEvent.click(summary); fireEvent.click(summary);
    expect((screen.getByRole("textbox", { name: "Preset name" }) as HTMLInputElement).value).toBe("Unsaved piano draft");
    expect(storage.setItem.mock.calls).toHaveLength(writes);
  });
  it("reports active ownership through hidden, target-complete and Bonus states, then releases it at summary", () => {
    const storage = new MemoryStorage(); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary()));
    const onActiveRunChange = vi.fn();
    const view = render(<PracticeSessionBuilder onActiveRunChange={onActiveRunChange} storage={storage} />);
    expect(onActiveRunChange).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" })); expect(onActiveRunChange).toHaveBeenLastCalledWith(true);
    view.rerender(<PracticeSessionBuilder active={false} onActiveRunChange={onActiveRunChange} storage={storage} />);
    expect(onActiveRunChange.mock.calls).toEqual([[false], [true]]);
    fireEvent.click(screen.getByRole("button", { name: "Test target reached" })); expect(screen.getByText("target-complete")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Test Bonus" })); expect(screen.getByText("bonus")).toBeTruthy();
    expect(onActiveRunChange.mock.calls).toEqual([[false], [true]]);
    fireEvent.click(screen.getByRole("button", { name: "Test End" })); expect(screen.getByText("Summary")).toBeTruthy();
    expect(onActiveRunChange.mock.calls).toEqual([[false], [true], [false]]);
  });
  it("releases input after a hosted exercise crashes and returns to the unsaved preset", () => {
    const storage = new MemoryStorage();
    storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary()));
    const ownership = vi.fn();
    const exercise = vi.spyOn(runtime, "PracticeSessionRuntime").mockImplementation(() => { throw Error("Exercise fault"); });
    try {
      render(<PracticeSessionBuilder onActiveRunChange={ownership} storage={storage} />, { onCaughtError: () => {} });
      fireEvent.change(screen.getByRole("textbox", { name: "Preset name" }), { target: { value: "Local exercise" } });
      fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
      expect(screen.getByRole("heading", { name: "Practice exercise encountered an error" })).toBeTruthy();
      expect(ownership).toHaveBeenLastCalledWith(false);
      fireEvent.click(screen.getByRole("button", { name: "Return to preset editor" }));
      expect(screen.getByDisplayValue("Local exercise")).toBeTruthy();
      expect(screen.getByText("Unsaved changes")).toBeTruthy();
      expect(storage.setItem).not.toHaveBeenCalled();
    } finally { exercise.mockRestore(); }
  });

  it("opens the adjacent AI guide without storage changes and restores its own trigger focus", async () => {
    const storage = new MemoryStorage(); render(<PracticeSessionBuilder storage={storage} />);
    const help = screen.getByRole("button", { name: "How to generate a Weekly Practice plan with AI" });
    const importButton = screen.getByRole("button", { name: "Import Weekly Plan" });
    expect(help.parentElement).toBe(importButton.parentElement);
    fireEvent.click(help); expect(screen.getByRole("dialog", { name: "Generate a plan with AI" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Generate a plan with AI" })).toBeNull(); expect(storage.setItem).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(help)); expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("imports into working state only, selects the imported preset, and leaves explicit Save authoritative", () => {
    const storage = new MemoryStorage(); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary("p1")));
    render(<PracticeSessionBuilder createId={ids("curriculum", "imported-preset", "imported-exercise")} storage={storage} />);
    fireEvent.click(screen.getByRole("button", { name: "Import Weekly Plan" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Weekly Practice JSON" }), { target: { value: JSON.stringify(MINIMAL_WEEKLY_PRACTICE_EXAMPLE) } });
    fireEvent.click(screen.getByRole("button", { name: "Validate and preview" })); fireEvent.click(screen.getByRole("button", { name: "Import weekly plan" }));
    expect(screen.queryByRole("dialog")).toBeNull(); expect(screen.getByDisplayValue(MINIMAL_WEEKLY_PRACTICE_EXAMPLE.days[0].name)).toBeTruthy();
    expect(screen.getByText("Unsaved changes")).toBeTruthy(); expect(screen.getByRole("status").textContent).toContain("not saved yet");
    expect(storage.setItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = JSON.parse(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!);
    expect(saved.presets.map(({ id }: { id: string }) => id)).toEqual(["p1", "imported-preset"]); expect(saved.lastUsedPresetId).toBe("p1");
  });

  it("restores a blank preset name from the committed library on blur", () => {
    const storage = new MemoryStorage();
    storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, presets: [{ schemaVersion: 1, id: "p1", name: "Committed Name", exercises: [] }], lastUsedPresetId: null }));
    render(<PracticeSessionBuilder storage={storage} />);
    const name = screen.getByRole("textbox", { name: "Preset name" }) as HTMLInputElement;
    fireEvent.change(name, { target: { value: "" } });
    expect(name.value).toBe("");
    fireEvent.blur(name);
    expect(name.value).toBe("Committed Name");
    expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("loads empty storage cleanly without writing, then creates and explicitly saves", async () => {
    const storage = new MemoryStorage();
    render(<PracticeSessionBuilder createId={ids("p1")} storage={storage} />);
    expect(await screen.findByText("Saved")).toBeTruthy(); expect(storage.setItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start Practice" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Preset name" }), { target: { value: "Week 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(storage.setItem).toHaveBeenCalledTimes(1); expect(await screen.findByText("Saved")).toBeTruthy();
  });

  it("adds, configures, reorders, duplicates, and removes exercises", () => {
    render(<PracticeSessionBuilder createId={ids("p1", "e1", "e2", "copy")} storage={new MemoryStorage()} />);
    fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
    fireEvent.click(screen.getByRole("button", { name: /Note Recognition/ }));
    expect(screen.getAllByText("Choose a target").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByRole("spinbutton", { name: /^Target/ }), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: /Ear Intervals/ }));
    fireEvent.click(screen.getByRole("button", { name: "Move Ear Intervals up" }));
    const list = screen.getByRole("heading", { name: "Exercises" }).nextElementSibling as HTMLElement;
    expect(within(list).getAllByRole("listitem")[0]!.textContent).toContain("Ear Intervals");
    fireEvent.click(screen.getByRole("button", { name: "Duplicate Ear Intervals" }));
    expect(screen.getAllByRole("button", { name: "Remove Ear Intervals" })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove Ear Intervals" })[0]!);
    expect(screen.getByText("Removed Ear Intervals.")).toBeTruthy();
  });

  it("retains the local backup and permits retry after an unexpected rejected save", async () => {
    const storage = new MemoryStorage();
    const save = vi.spyOn(presetLibrary, "savePracticeSessionLibrary").mockRejectedValueOnce(Error("Interrupted"));
    try {
      render(<PracticeSessionBuilder createId={ids("local")} storage={storage} />);
      fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText(/could not confirm that your presets were saved/)).toBeTruthy();
      const backup = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Local practice library JSON" });
      expect(JSON.parse(backup.value).presets[0].id).toBe("local");
      expect(storage.values.has(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Practice Sessions saved.")).toBeTruthy();
      expect(save).toHaveBeenCalledTimes(2);
    } finally { save.mockRestore(); }
  });

  it("keeps conflicting preset work copyable until the user confirms reopening saved presets", async () => {
    const storage = new MemoryStorage();
    storage.setItem(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary()));
    const a = within(render(<PracticeSessionBuilder storage={storage} />).container);
    const b = within(render(<PracticeSessionBuilder storage={storage} />).container);
    fireEvent.change(a.getByRole("textbox", { name: "Preset name" }), { target: { value: "First edit" } });
    fireEvent.change(b.getByRole("textbox", { name: "Preset name" }), { target: { value: "Second edit" } });
    fireEvent.click(a.getByRole("button", { name: "Save" }));
    await a.findByText("Practice Sessions saved.");
    fireEvent.click(b.getByRole("button", { name: "Save" }));
    const json = await b.findByRole<HTMLTextAreaElement>("textbox", { name: "Local practice library JSON" });
    expect(JSON.parse(json.value).presets[0].name).toBe("Second edit");
    expect(JSON.parse(storage.getItem(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!).presets[0].name).toBe("First edit");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(b.getByRole("button", { name: "Reopen saved presets" }));
      expect(b.getByDisplayValue("Second edit")).toBeTruthy();
      confirm.mockReturnValue(true);
      fireEvent.click(b.getByRole("button", { name: "Reopen saved presets" }));
      expect(b.getByDisplayValue("First edit")).toBeTruthy();
    } finally { confirm.mockRestore(); }
  });

  it.each(["unchanged", "modified", "repaired"])("keeps Start Fresh tied to the inspected bytes through New Preset and Edit (%s)", async outcome => {
    const storage = new MemoryStorage();
    const key = PRACTICE_SESSION_LIBRARY_STORAGE_KEY;
    storage.values.set(key, "{broken");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      const view = render(<PracticeSessionBuilder storage={storage} />);
      fireEvent.click(screen.getByRole("button", { name: "Start Fresh" }));
      fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Preset name" }), { target: { value: "Replacement study" } });
      expect(storage.values.get(key)).toBe("{broken");
      if (outcome !== "unchanged") storage.values.set(key, outcome === "modified" ? "{other" : JSON.stringify(readyLibrary()));
      const before = storage.values.get(key);
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      if (outcome === "unchanged") {
        await screen.findByText("Practice Sessions saved.");
        view.unmount();
        render(<PracticeSessionBuilder storage={storage} />);
        expect(screen.getByDisplayValue("Replacement study")).toBeTruthy();
      } else {
        await screen.findByRole("button", { name: "Reopen saved presets" });
        fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
        expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true);
        expect(screen.getByText(/changed elsewhere/i)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Download local preset library" })).toBeTruthy();
        const backup = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Local practice library JSON" });
        expect(JSON.parse(backup.value).presets.map((p: {name: string}) => p.name)).toEqual(["Replacement study", "New Practice Session"]);
        expect(storage.values.get(key)).toBe(before);
        if (outcome === "modified") {
          fireEvent.click(screen.getByRole("button", { name: "Reopen saved presets" }));
          fireEvent.click(screen.getByRole("button", { name: "Start Fresh" }));
          fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
          fireEvent.click(screen.getByRole("button", { name: "Save" }));
          await screen.findByText("Practice Sessions saved.");
          expect(JSON.parse(storage.values.get(key)!).presets).toHaveLength(1);
        }
      }
    } finally { confirm.mockRestore(); }
  });

  it("duplicates and confirms deletion of a preset", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PracticeSessionBuilder createId={ids("p1", "p2")} storage={new MemoryStorage()} />);
    fireEvent.click(screen.getByRole("button", { name: "New Preset" })); fireEvent.click(screen.getByRole("button", { name: "Duplicate preset" }));
    expect(screen.getByDisplayValue("New Practice Session — Copy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete preset" }));
    expect(confirm).toHaveBeenCalled(); confirm.mockRestore();
  });

  it("blocks corrupt storage until confirmed Start Fresh and saves an empty replacement", () => {
    const storage = new MemoryStorage(); const raw = "not-json"; storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, raw);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PracticeSessionBuilder storage={storage} />);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull(); expect(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe(raw);
    fireEvent.click(screen.getByRole("button", { name: "Start Fresh" }));
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false); expect(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe(raw);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(JSON.parse(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!)).toEqual({ schemaVersion: 2, presets: [], curricula: [], lastUsedPresetId: null });
    confirm.mockRestore();
  });

  it("keeps failed saves dirty and suppresses inactive announcements", async () => {
    const storage = new MemoryStorage(); storage.setItem.mockImplementation(() => { throw new Error(); });
    const view = render(<PracticeSessionBuilder active={false} createId={ids("p1")} storage={storage} />);
    fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
    expect(screen.queryByRole("status")).toBeNull();
    view.rerender(<PracticeSessionBuilder active createId={ids()} storage={storage} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("unsaved changes remain")); expect(screen.getByText("Unsaved changes")).toBeTruthy();
  });

  it("starts a ready preset immediately and persists last-used from a clean baseline", () => {
    const storage = new MemoryStorage(); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary()));
    render(<PracticeSessionBuilder createExerciseToken={() => "token"} createRunId={() => "run"} now={() => 1} storage={storage} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByText("Running Daily")).toBeTruthy();
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!).lastUsedPresetId).toBe("p1");
  });

  it("starts the current unsaved ready preset without writing unrelated edits", () => {
    const storage = new MemoryStorage(); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary()));
    render(<PracticeSessionBuilder createExerciseToken={() => "token"} createRunId={() => "run"} now={() => 1} storage={storage} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Preset name" }), { target: { value: "Unsaved Daily" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByText("Running Unsaved Daily")).toBeTruthy();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(JSON.parse(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!).presets[0].name).toBe("Daily");
  });

  it("does not cancel start when a clean last-used preference write fails", async () => {
    const storage = new MemoryStorage(); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, JSON.stringify(readyLibrary()));
    storage.setItem.mockImplementation(() => { throw new Error(); });
    render(<PracticeSessionBuilder createExerciseToken={() => "token"} createRunId={() => "run"} now={() => 1} storage={storage} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByText("Running Daily")).toBeTruthy();
    expect((await screen.findByRole("status")).textContent).toContain("could not be saved");
  });

  it("does not write storage when starting after authorized recovery", () => {
    const storage = new MemoryStorage(); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, "not-json");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PracticeSessionBuilder createExerciseToken={() => "token"} createId={ids("p1", "e1")} createRunId={() => "run"} now={() => 1} storage={storage} />);
    fireEvent.click(screen.getByRole("button", { name: "Start Fresh" }));
    fireEvent.click(screen.getByRole("button", { name: "New Preset" }));
    fireEvent.click(screen.getByRole("button", { name: /Note Recognition/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: /^Target/ }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByText("Running New Practice Session")).toBeTruthy();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe("not-json");
    confirm.mockRestore();
  });
});
