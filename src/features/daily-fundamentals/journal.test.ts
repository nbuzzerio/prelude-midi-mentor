import { expect, it, vi } from "vitest";
import { JournalWriter } from "./journal";
import { begin, emptyJournal, updateResult, type Journal } from "./session";

const date = "2026-12-10T12:00:00.000Z";
const key = "prelude-daily-fundamentals-v1-closing-tab";
const advance = (s: Journal) => updateResult(s, s.active!.id + "/0", r => ({ ...r, elapsedMs: r.elapsedMs + 1000 }));
function tabStorage() {
  const items = new Map<string,string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, value: string) => { items.set(k, value); },
    removeItem: (k: string) => { items.delete(k); } };
}

it.each([[1,1],[2,1],[1,3]])("keeps competing content at durable revision %i and draft revision %i", async (saved, draft) => {
  let data = emptyJournal();
  const storage = { read: async () => data, write: async (next: Journal) => { data = next; } };
  const recovery = tabStorage(), held = Promise.withResolvers<void>();
  const a = new JournalWriter(storage);
  const b = new JournalWriter({ ...storage, write: () => held.promise }, recovery);
  await Promise.all([a.load(), b.load()]);
  b.change(s => begin(s, "unsaved-piano", date));
  for (let i=1; i<draft; i++) b.change(advance);
  b.checkpointForReload();
  const original = recovery.getItem(key);
  a.change(s => begin(s, "saved-piano", date));
  for (let i=1; i<saved; i++) a.change(advance);
  await a.flush();
  const returned = new JournalWriter(storage, recovery); await returned.load();
  expect(returned.snapshot().data?.active?.id).toBe("saved-piano");
  expect(recovery.getItem(key)).toBe(original);
  expect(returned.snapshot().data).toEqual(data);
  expect(returned.snapshot().recoveryCopy).toBe(original);
  returned.change(advance);
  expect(returned.snapshot().data).toEqual(data);
  returned.discardRecovery();
  expect(recovery.getItem(key)).toBeNull();
  expect(returned.snapshot().data).toEqual(data);
});

const started = (name: string, revision: number) => ({ ...begin(emptyJournal(), name, date), revision });

it.each(["predecessor", "writing", "latest"] as const)("recognizes the exact %s snapshot on recovery", async stage => {
  const predecessor = started("piano", 5);
  const writing = { ...advance(predecessor), revision: 6 };
  const latest = { ...advance(writing), revision: 7 };
  const storage = { read: async () => ({ predecessor, writing, latest })[stage], write: vi.fn(async () => {}) };
  const recovery = tabStorage();
  recovery.setItem(key, JSON.stringify({ base: 5, predecessor, writing, latest }));
  const writer = new JournalWriter(storage, recovery);
  await writer.load(); await writer.flush();
  expect(writer.snapshot()).toMatchObject({ data: latest, pending: false, recoveryCopy: null });
  expect(storage.write).toHaveBeenCalledTimes(stage === "latest" ? 0 : 1);
  expect(recovery.getItem(key)).toBeNull();
});

it("requires content proof for a nonempty predecessor in an older closing draft", async () => {
  const storage = { read: async () => started("winner", 5), write: vi.fn() };
  const recovery = tabStorage(), copy = JSON.stringify({ base: 5, writing: null, latest: started("loser", 6) });
  recovery.setItem(key, copy);
  const writer = new JournalWriter(storage, recovery); await writer.load();
  expect(writer.snapshot()).toMatchObject({ recoveryCopy: copy, data: await storage.read() });
  expect(storage.write).not.toHaveBeenCalled();
});

it("acknowledges durable evidence even if clearing the closing copy needs a retry", async () => {
  const latest = started("piano", 1), storage = { read: async () => latest, write: vi.fn() };
  const recovery = tabStorage(), remove = recovery.removeItem;
  recovery.setItem(key, JSON.stringify({ base: 0, writing: null, latest }));
  recovery.removeItem = () => { throw Error("Storage unavailable"); };
  const writer = new JournalWriter(storage, recovery); await writer.load();
  expect(writer.snapshot()).toMatchObject({ pending: false, data: latest });
  expect(writer.snapshot().error).toContain("Progress is saved");
  recovery.removeItem = remove; await writer.flush();
  expect(writer.snapshot().error).toBeNull(); expect(recovery.getItem(key)).toBeNull();
  expect(storage.write).not.toHaveBeenCalled();
});

it.each([
  ["unsupported version", (j: Journal) => ({ ...j, version: 2 })],
  ["bad cycle", (j: Journal) => ({ ...j, cycle: 0 })],
  ["past final lesson", (j: Journal) => ({ ...j, position: 29 })],
  ["bad date", (j: Journal) => { j.active!.started = ""; return j; }],
  ["unknown curriculum", (j: Journal) => ({ ...j, active: { ...j.active, curriculum: "future" } })],
  ["wrong category", (j: Journal) => { j.active!.index = 4; return j; }],
  ["missing results", (j: Journal) => { j.active!.results.length = 2; return j; }],
  ["sparse results", (j: Journal) => { delete j.active!.results[0]; return j; }],
  ["unknown assignment", (j: Journal) => { j.active!.results[0].assignmentId = "missing"; return j; }],
  ["negative errors", (j: Journal) => { j.active!.results[0].errors = -1; return j; }],
  ["unsupported earned count", (j: Journal) => { j.active!.results[0].earned = 20; return j; }],
  ["invalid elapsed time", (j: Journal) => { j.active!.results[0].elapsedMs = Infinity; return j; }],
  ["missing reading counts", (j: Journal) => { Object.assign(j.active!.results[3], { readings: [{ id: "phrase" }] }); return j; }],
  ["unfinished history", (j: Journal) => ({ ...j, active: null, history: [j.active] })],
] as const)("protects a durable journal with %s", async (_, corrupt) => {
  const storage = { read: async () => corrupt(started("a", 2)), write: vi.fn() };
  const writer = new JournalWriter(storage); await writer.load(); writer.change(advance);
  expect(writer.snapshot().data).toBeNull(); expect(writer.snapshot().error).toBeTruthy();
  expect(storage.write).not.toHaveBeenCalled();
});

it.each(["broken JSON", "", JSON.stringify({ base: 0, latest: started("a", 1) }),
  JSON.stringify({ base: -1, writing: null, latest: started("a", 1) }),
  JSON.stringify({ base: 0, writing: null, predecessor: started("other", 1), latest: started("a", 1) }),
  JSON.stringify({ base: 0, writing: started("other", 1), latest: started("a", 1) })])("preserves unreadable closing evidence verbatim (%#)", async copy => {
  const storage = { read: async () => emptyJournal(), write: vi.fn() }, recovery = tabStorage();
  recovery.setItem(key, copy); const writer = new JournalWriter(storage, recovery); await writer.load();
  expect(writer.snapshot()).toMatchObject({ data: emptyJournal(), recoveryCopy: copy });
  writer.checkpointForReload();
  expect(recovery.getItem(key)).toBe(copy); expect(storage.write).not.toHaveBeenCalled();
});
