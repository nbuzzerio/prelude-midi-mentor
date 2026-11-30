import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FLASHCARD_CONFIG } from "@/features/flashcards/flashcard-config";
import {
  EMPTY_PRACTICE_SESSION_LIBRARY,
  addPracticeExercise,
  addPracticeSessionPreset,
  createPracticeSessionPreset,
  deletePracticeSessionPreset,
  duplicatePracticeExercise,
  duplicatePracticeSessionPreset,
  loadPracticeSessionLibrary,
  movePracticeExercise,
  PRACTICE_SESSION_LIBRARY_STORAGE_KEY,
  removePracticeExercise,
  renamePracticeSessionPreset,
  savePracticeSessionLibrary,
  setLastUsedPracticeSessionPreset,
  updatePracticeExercise,
  updatePracticeSessionPreset,
  type PracticeSessionStorage,
} from "./practice-session-library";
import type { FlashcardPracticeExercise, PracticeSessionLibrary, PracticeSessionPreset } from "./practice-session-types";

class MemoryStorage implements PracticeSessionStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const exercise = (id: string, label = id): FlashcardPracticeExercise => ({ id, label, engine: "flashcards", config: DEFAULT_FLASHCARD_CONFIG, target: { kind: "correct-answers", count: 10 } });
const preset = (id = "p1", exercises = [exercise("e1"), exercise("e2")]): PracticeSessionPreset => ({ schemaVersion: 1, id, name: "Daily", exercises });
const library = (presets = [preset()], lastUsedPresetId: string | null = null): PracticeSessionLibrary => ({ schemaVersion: 2, presets, curricula: [], lastUsedPresetId });

function value<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) throw new Error("operation failed");
  return result.value;
}

describe("Practice Session domain operations", () => {
  it("creates, adds, and renames presets without changing identity", () => {
    const created = value(createPracticeSessionPreset("Morning", () => "new-preset"));
    const added = value(addPracticeSessionPreset(library([]), created));
    const renamed = value(renamePracticeSessionPreset(added, created.id, "Week 3"));
    expect(renamed.presets[0]).toMatchObject({ id: "new-preset", name: "Week 3", exercises: [] });
    expect(addPracticeSessionPreset(renamed, created)).toEqual({ ok: false, reason: "id-collision" });
    const replaced = value(updatePracticeSessionPreset(renamed, created.id, { ...created, name: "Replacement" }));
    expect(replaced.presets[0]).toMatchObject({ id: "new-preset", name: "Replacement" });
    expect(updatePracticeSessionPreset(renamed, created.id, { ...created, id: "changed" })).toEqual({ ok: false, reason: "invalid-value" });
  });

  it("adds, updates, removes, and moves entries immutably", () => {
    const original = library();
    const added = value(addPracticeExercise(original, "p1", exercise("e3"), 1));
    expect(added.presets[0]!.exercises.map(({ id }) => id)).toEqual(["e1", "e3", "e2"]);
    const updated = value(updatePracticeExercise(added, "p1", "e3", exercise("e3", "Custom")));
    expect(updated.presets[0]!.exercises[1]).toMatchObject({ id: "e3", label: "Custom" });
    const moved = value(movePracticeExercise(updated, "p1", "e3", 2));
    expect(moved.presets[0]!.exercises.map(({ id }) => id)).toEqual(["e1", "e2", "e3"]);
    const removed = value(removePracticeExercise(moved, "p1", "e2"));
    expect(removed.presets[0]!.exercises.map(({ id }) => id)).toEqual(["e1", "e3"]);
    expect(original.presets[0]!.exercises.map(({ id }) => id)).toEqual(["e1", "e2"]);
    expect(movePracticeExercise(original, "p1", "e1", 2)).toEqual({ ok: false, reason: "invalid-index" });
    expect(updatePracticeExercise(original, "p1", "e1", exercise("changed"))).toEqual({ ok: false, reason: "invalid-value" });
  });

  it("duplicates an exercise with a new ID and detached config", () => {
    const duplicated = value(duplicatePracticeExercise(library(), "p1", "e1", () => "copy"));
    expect(duplicated.presets[0]!.exercises.map(({ id }) => id)).toEqual(["e1", "copy", "e2"]);
    expect(duplicated.presets[0]!.exercises[1]!.config).not.toBe(duplicated.presets[0]!.exercises[0]!.config);
    expect(duplicatePracticeExercise(library(), "p1", "e1", () => "e2")).toEqual({ ok: false, reason: "id-collision" });
  });

  it("duplicates a preset with a new preset ID and all-new local exercise IDs", () => {
    const ids = vi.fn().mockReturnValueOnce("p2").mockReturnValueOnce("x1").mockReturnValueOnce("x2");
    const duplicated = value(duplicatePracticeSessionPreset(library(), "p1", ids));
    expect(duplicated.presets.map(({ id }) => id)).toEqual(["p1", "p2"]);
    expect(duplicated.presets[1]).toMatchObject({ name: "Daily — Copy", exercises: [{ id: "x1" }, { id: "x2" }] });
    expect(duplicated.presets[1]!.exercises[0]!.config).not.toBe(duplicated.presets[0]!.exercises[0]!.config);
    expect(duplicatePracticeSessionPreset(library(), "p1", () => "p1")).toEqual({ ok: false, reason: "id-collision" });
  });

  it("owns last-used behavior at the library boundary", () => {
    const selected = value(setLastUsedPracticeSessionPreset(library(), "p1"));
    expect(deletePracticeSessionPreset(selected, "p1")).toEqual({ ok: true, value: { schemaVersion: 2, presets: [], curricula: [], lastUsedPresetId: null } });
    expect(setLastUsedPracticeSessionPreset(library(), "missing")).toEqual({ ok: false, reason: "not-found" });
  });
});

describe("Practice Session guarded storage", () => {
  it("returns a clean empty library without writing when storage is empty", () => {
    const storage = new MemoryStorage();
    const setItem = vi.spyOn(storage, "setItem");
    expect(loadPracticeSessionLibrary(storage)).toEqual({ ok: true, value: { schemaVersion: 2, presets: [], curricula: [], lastUsedPresetId: null } });
    expect(setItem).not.toHaveBeenCalled();
  });

  it("round trips JSON and preserves order", async () => {
    const storage = new MemoryStorage();
    const input = library([preset("p1"), preset("p2", [exercise("other")])], "p2");
    expect(await savePracticeSessionLibrary(storage, input, EMPTY_PRACTICE_SESSION_LIBRARY)).toEqual({ ok: true, value: input });
    expect(loadPracticeSessionLibrary(storage)).toEqual({ ok: true, value: input });
  });

  it("normalizes stale last-used identity in memory without rewriting raw storage", () => {
    const storage = new MemoryStorage();
    const raw = JSON.stringify(library([preset()], "missing"));
    storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, raw);
    expect(loadPracticeSessionLibrary(storage)).toMatchObject({ ok: true, value: { lastUsedPresetId: null, presets: [{ id: "p1" }] } });
    expect(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe(raw);
  });

  it("preserves corrupt and unsupported storage content", () => {
    const storage = new MemoryStorage();
    for (const raw of ["not-json", JSON.stringify({ schemaVersion: 3, presets: [], curricula: [], lastUsedPresetId: null })]) {
      storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, raw);
      expect(loadPracticeSessionLibrary(storage)).toMatchObject({ ok: false });
      expect(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe(raw);
    }
  });

  it("reports unavailable reads, failed writes, and refuses invalid libraries", async () => {
    const throwing: PracticeSessionStorage = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } };
    expect(loadPracticeSessionLibrary(throwing)).toMatchObject({ ok: false, reason: "unavailable" });
    expect(await savePracticeSessionLibrary(throwing, library(), EMPTY_PRACTICE_SESSION_LIBRARY)).toMatchObject({ ok: false, reason: "unavailable" });
    expect(await savePracticeSessionLibrary({ ...throwing, getItem: () => null }, library(), EMPTY_PRACTICE_SESSION_LIBRARY)).toMatchObject({ ok: false, reason: "write-failed" });
    expect(await savePracticeSessionLibrary(new MemoryStorage(), { ...library(), presets: [preset(), preset()] }, EMPTY_PRACTICE_SESSION_LIBRARY)).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("migrates v1 in memory without writing and serializes v2 only on explicit save", async () => {
    const storage = new MemoryStorage();
    const legacy = { schemaVersion: 1, presets: [preset()], lastUsedPresetId: "p1" };
    const raw = JSON.stringify(legacy); storage.values.set(PRACTICE_SESSION_LIBRARY_STORAGE_KEY, raw);
    const loaded = loadPracticeSessionLibrary(storage);
    expect(loaded).toEqual({ ok: true, value: { schemaVersion: 2, presets: legacy.presets, curricula: [], lastUsedPresetId: "p1" } });
    expect(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)).toBe(raw);
    if (!loaded.ok) throw new Error("legacy fixture must load");
    expect(await savePracticeSessionLibrary(storage, loaded.value, loaded.value)).toEqual({ ok: true, value: loaded.value });
    expect(JSON.parse(storage.values.get(PRACTICE_SESSION_LIBRARY_STORAGE_KEY)!)).toMatchObject({ schemaVersion: 2, curricula: [] });
  });

  it("removes a deleted preset's practice day while retaining an empty curriculum", () => {
    const source: PracticeSessionLibrary = { ...library(), curricula: [{ id: "c1", title: "Week", instructions: "Keep going.", days: [{ day: "monday", kind: "practice", presetId: "p1", notes: "Notes", estimatedDurationMinutes: 20 }] }] };
    expect(deletePracticeSessionPreset(source, "p1")).toEqual({ ok: true, value: { schemaVersion: 2, presets: [], curricula: [{ id: "c1", title: "Week", instructions: "Keep going.", days: [] }], lastUsedPresetId: null } });
  });
});

describe("legacy library competing saves", () => {
  it("saves independent additions and edits while acknowledging exact retries without a second write", async () => {
    const store = new MemoryStorage(), empty = library([]);
    const first = library([preset("left", [])]), second = library([preset("right", [])]);
    await savePracticeSessionLibrary(store, first, empty);
    await savePracticeSessionLibrary(store, second, empty);
    const saved = loadPracticeSessionLibrary(store);
    if (!saved.ok) throw Error(saved.message);
    expect(saved.value.presets.map(p => p.id)).toEqual(["left", "right"]);
    const a = value(renamePracticeSessionPreset(saved.value, "left", "Left edit"));
    const b = value(renamePracticeSessionPreset(saved.value, "right", "Right edit"));
    await savePracticeSessionLibrary(store, a, saved.value);
    await savePracticeSessionLibrary(store, b, saved.value);
    const put = vi.spyOn(store, "setItem");
    const retry = await savePracticeSessionLibrary(store, b, saved.value);
    expect(retry).toMatchObject({ ok: true, value: { presets: [{ name: "Left edit" }, { name: "Right edit" }] } });
    expect(put).not.toHaveBeenCalled();
  });
  it("rejects stale preset rename and deletion, including a delayed Start Fresh after repair", async () => {
    const store = new MemoryStorage(), original = library();
    await savePracticeSessionLibrary(store, original, library([]));
    const winner = value(renamePracticeSessionPreset(original, "p1", "Changed externally"));
    await savePracticeSessionLibrary(store, winner, original);
    for (const desired of [value(renamePracticeSessionPreset(original, "p1", "Stale")), value(deletePracticeSessionPreset(original, "p1"))]) {
      expect(await savePracticeSessionLibrary(store, desired, original)).toMatchObject({ ok: false, reason: "conflict" });
    }
    expect(await savePracticeSessionLibrary(store, library([]), library([]), "old broken bytes")).toMatchObject({ ok: false, reason: "conflict" });
    // An authorized replacement is bound to the unreadable document, even after a matching repair.
    expect(await savePracticeSessionLibrary(store, winner, library([]), "old broken bytes")).toMatchObject({ ok: false, reason: "conflict" });
    expect(loadPracticeSessionLibrary(store)).toEqual({ ok: true, value: winner });
  });
  it("rejects a competing last-used selection and accepts an exact retry", async () => {
    const store = new MemoryStorage(), base = library([preset("one", []), preset("two", [])]);
    await savePracticeSessionLibrary(store, base, library([]));
    const first = { ...base, lastUsedPresetId: "one" };
    expect((await savePracticeSessionLibrary(store, first, base)).ok).toBe(true);
    expect(await savePracticeSessionLibrary(store, { ...base, lastUsedPresetId: "two" }, base)).toMatchObject({ ok: false, reason: "conflict" });
    const put = vi.spyOn(store, "setItem");
    expect(await savePracticeSessionLibrary(store, first, base)).toMatchObject({ ok: true, value: first });
    expect(put).not.toHaveBeenCalled();
  });

  it("preserves a newer last-used selection when another tab deletes its previous selection", async () => {
    const store = new MemoryStorage(), base = library([preset("left", []), preset("right", [])], "left");
    await savePracticeSessionLibrary(store, base, library([]));
    await savePracticeSessionLibrary(store, { ...base, lastUsedPresetId: "right" }, base);
    const result = await savePracticeSessionLibrary(store, value(deletePracticeSessionPreset(base, "left")), base);
    expect(result).toMatchObject({ ok: true, value: { lastUsedPresetId: "right", presets: [{ id: "right" }] } });
  });

});
