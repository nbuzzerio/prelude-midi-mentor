import { testAttempt, testProgram } from "@/features/practice-session/practice-program-test-fixtures";
import { IndexedDbPracticePrograms } from "@/features/practice-session/persistence/practice-program-indexeddb";
import { IndexedDbPracticeAttempts, PRACTICE_ATTEMPT_DATABASE } from "@/features/practice-session/persistence/practice-attempt-indexeddb";
import { PracticeAttemptOwnership } from "@/features/practice-session/persistence/practice-attempt-ownership";
import { programCalendarNow, weeklyProgramProgress } from "@/features/practice-session/practice-program-attempt";
import { createEntry, editEntry } from "@/features/piece-practice/rolodex/rolodex-model";
import { ROLODEX_DB, rolodexStore } from "@/features/piece-practice/rolodex/rolodex-store";
import { testScore } from "@/features/piece-practice/continuous/continuous-test-fixtures";

async function table(dbName, storeName, mode, work) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = work(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
const weekly = (mode, work) => table(PRACTICE_ATTEMPT_DATABASE, "records", mode, work);
const passages = (mode, work) => table(ROLODEX_DB, "passages", mode, work);
const program = testProgram();
const current = programCalendarNow(Date.now());
const earlier = programCalendarNow(Date.now() - 14 * 86400000);
const templates = [testAttempt(0), testAttempt(1)];
const base = createEntry(testScore("4/4", 4), "piano");
function row(i) {
  const id = "history-" + String(i).padStart(5, "0"), calendar = i % 3 ? earlier : current;
  return { ...templates[i % 2], recordId: id, attemptId: id, occurrenceId: id, programRevision: 1 + i % 2,
    programId: i % 5 === 4 ? "another-program" : program.programId, calendar, closed: true,
    writeVersion: 1, leaseUntilMs: 0, endedAt: calendar.utcStartedAt, updatedAt: calendar.utcStartedAt,
    outcome: i % 2 ? "interrupted" : "completed", prescribedUnits: 1 };
}
// Four distinct measure ranges and 81 legal tempi give every prescription its own key.
function entry(i) {
  const start = Math.floor(i / 81);
  return { ...base, id: "passage-" + i, bpm: 40 + i % 81, start, end: start,
    measureIds: [base.score.measures[start].id], measureNumbers: [start + 1] };
}
const attempts = new IndexedDbPracticeAttempts();
let edit = entry(0);
window.historyFixture = {
  title: program.program.title, programId: program.programId,
  async initialize() {
    const programs = new IndexedDbPracticePrograms();
    try { await programs.save(program, null); } finally { programs.close(); }
    await attempts.list(program.programId);
    await rolodexStore.list();
  },
  seedWeekly(from, to) { return weekly("readwrite", store => { for (let i = from; i < to; i++) store.add(row(i)); }); },
  setOrphan(active) {
    const original = row(0);
    return weekly("readwrite", store => store.put(active ? { ...original, outcome: "in-progress", closed: false,
      endedAt: null, leaseUntilMs: 0 } : original));
  },
  seedPassages(count) { return passages("readwrite", store => { for (let i = 0; i < count; i++) store.add(entry(i)); }); },
  resetTarget() { edit = entry(0); return passages("readwrite", store => store.put(edit)); },
  async recover() {
    const rows = await new PracticeAttemptOwnership().recover(attempts, program.programId, Date.now());
    const progress = weeklyProgramProgress(rows, program.programId, current.weekStartLocalDate);
    return { count: rows.length, recent: progress.recent.map(r => r.recordId), totals: [...progress.exercises] };
  },
  acceptance() { return rolodexStore.readAcceptance ? rolodexStore.readAcceptance() : rolodexStore.list().then(list => list.acceptance); },
  async update() { const result = await rolodexStore.save(editEntry(edit, { nickname: "Changed" }), edit.revision); edit = result.entry; return edit.nickname; },
  remove() { return rolodexStore.remove(edit.id, edit.revision); },
  // Race independent connections with one slot left. The target was removed by the timed workload.
  async checkWriters(rows, entries) {
    const proposal = entry(0);
    const saves = await Promise.all([rolodexStore.save(proposal, null), rolodexStore.save({ ...proposal, id: "second-id" }, null)]);
    const winner = saves[0].entry;
    const successes = async jobs => (await Promise.allSettled(jobs)).filter(result => result.status === "fulfilled").length;
    const edits = await successes(["first edit", "second edit"].map(nickname => rolodexStore.save(editEntry(winner, { nickname }), winner.revision)));
    await passages("readwrite", store => { for (let i = entries; i < 255; i++) store.add(entry(i)); });
    const passageAdds = await successes([255, 256].map(i => rolodexStore.save(entry(i), null)));
    for (let from = rows; from < 9999; from += 500) await this.seedWeekly(from, Math.min(from + 500, 9999));
    const other = new IndexedDbPracticeAttempts();
    try {
      const weeklyAdds = await successes([attempts.save(testAttempt(0, "last-slot-a"), null), other.save(testAttempt(1, "last-slot-b"), null)]);
      return { duplicate: saves.map(result => result.duplicate).sort(), edits, weeklyAdds, weeklyCount: await weekly("readonly", store => store.count()),
        passageAdds, passageCount: await passages("readonly", store => store.count()) };
    } finally { other.close(); }
  },
  async evidence() {
    const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value))))).join(",");
    return { weekly: await hash(await weekly("readonly", store => store.getAll())),
      others: await hash((await passages("readonly", store => store.getAll())).filter(item => item.id !== edit.id)),
      target: (await passages("readonly", store => store.get(edit.id)))?.nickname ?? null };
  },
};
