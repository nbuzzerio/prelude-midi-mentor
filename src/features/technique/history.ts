import { envelope, parameters, type Calibration } from "@/lib/technique/assessment";
import { maxAttacks, maxTargets } from "@/lib/technique/alignment";
import { buildExercise, parseSetup } from "./exercise";
import { eventLimit, type PerformanceRecord } from "./performance";

const prefix = "prelude-technique-v1";
const pending = prefix + "-pending-";
const calibrationKey = (input: string) => prefix + "-calibration-" + input;
function validCalibration(c: Calibration, input: string) {
  return c?.input === input && [c.soft, c.medium, c.loud, c.date].every(Number.isSafeInteger)
    && c.soft >= 1 && c.loud <= 127 && c.medium - c.soft >= 8 && c.loud - c.medium >= 8;
}
export function readCalibration(input: string): Calibration | null {
  try {
    const c = JSON.parse(localStorage.getItem(calibrationKey(input)) ?? "null");
    if (validCalibration(c, input)) return c;
  } catch { /* Unavailable calibration leaves relative exercise available. */ }
  return null;
}
export function saveCalibration(c: Calibration) {
  localStorage.setItem(calibrationKey(c.input), JSON.stringify(c));
}

const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
const nullable = (n: number | null) => n === null || Number.isFinite(n);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const reasons = ["Finished", "Stopped", "Restarted", "Input disconnected", "Left practice", "Audio interrupted", "Evidence limit"];
const marks = ["within", "near", "outside", "unknown"];

// Both stores are untrusted. Check the entire render boundary before accepting
// a record. Version 1 retains its original calibration and results, never a
// new assessment against the currently connected piano or current preferences.
function valid(r: PerformanceRecord) {
  try {
    const { input, setup, prescription: p, result, attacks, evidence, held } = r;
    if (typeof r.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(r.id)
      || !Number.isSafeInteger(r.started) || !Number.isSafeInteger(r.ended) || !reasons.includes(r.reason)
      || !Number.isFinite(r.cutoff) || !nullable(r.audioStart) || !same(r.parameters, parameters)
      || typeof input.id !== "string" || !input.id || !(input.name === null || typeof input.name === "string")
      || typeof r.pedalDown !== "boolean" || typeof r.pedal !== "boolean" || !integer(r.unmatched, 0, eventLimit)
      || !Array.isArray(held) || held.length > 2048 || !Array.from(held).every(k => integer(k, 0, 2047))
      || !parseSetup(setup).ok || !same(setup, p.objectives) || p.assessed !== (setup.feedback !== "off")
      || p.intervalMs !== (setup.guided ? 60000 / setup.bpm / setup.subdivision : null)
      || (p.calibration !== null && !validCalibration(p.calibration, input.id))) return false;
    const exercise = buildExercise(setup);
    const n = exercise.targets.length;
    if (n > maxTargets || !same(r.exercise, exercise) || !same(p.pitches, exercise.targets.map(t => t.midiNumber))
      || !same(p.targets, envelope(setup, exercise.targets.map(t => t.position), p.calibration))
      || !Array.isArray(evidence) || evidence.length > eventLimit || !Array.isArray(attacks) || attacks.length > maxAttacks
      || !integer(result.end, 0, n) || r.completed !== (r.reason === "Finished" && result.end === n)
      || !Array.isArray(result.rows) || result.rows.length !== (p.assessed ? attacks.length : 0)
      || !Array.isArray(result.changes) || result.changes.length > (p.assessed ? n : 0)) return false;

    let sequence = -1, index = 0;
    for (const e of evidence) {
      if (!Number.isSafeInteger(e.sequence) || e.sequence <= sequence || !Number.isFinite(e.at)
        || !Number.isFinite(e.received) || !nullable(e.source) || typeof e.reliable !== "boolean"
        || !Array.isArray(e.bytes) || e.bytes.length !== 3) return false;
      sequence = e.sequence;
      const [status, key, value] = e.bytes;
      if (!integer(key, 0, 127) || !integer(value, 0, 127)
        || !(integer(status, 128, 159) || (integer(status, 176, 191) && key === 64))) return false;
      if ((status >> 4) !== 9 || !value) continue;
      const a = attacks[index++];
      if (a.midi !== key || a.velocity !== value || a.at !== e.at || a.reliable !== e.reliable
        || (a.ambiguous !== undefined && typeof a.ambiguous !== "boolean")
        || (a.release !== undefined && !(Number.isFinite(a.release) && a.release > a.at))) return false;
    }
    if (index !== attacks.length) return false;
    for (const [i, row] of result.rows.entries()) {
      if ((row.index !== null && !integer(row.index, 0, result.end - 1))
        || !["correct", "wrong", "uncertain", "extra"].includes(row.pitch)
        || row.midi !== attacks[i].midi || row.velocity !== attacks[i].velocity
        || ![row.dynamic, row.steady, row.articulation, row.rhythm].every(mark => marks.includes(mark))
        || !nullable(row.spacing) || !nullable(row.offset) || !nullable(row.ratio) || typeof row.pause !== "boolean") return false;
    }
    return Array.from(result.changes).every(c => integer(c.first, 0, n - 1) && integer(c.last, c.first, n - 1)
      && Number.isFinite(c.observed) && Number.isFinite(c.expected) && ["rising", "falling", "level"].includes(c.direction));
  } catch { return false; }
}

function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (result: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(prefix, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("performances", { keyPath: "id" }).createIndex("started", "started");
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(Error("History blocked"));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("performances", mode);
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error);
        work(tx.objectStore("performances"), value => { result = value; });
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export const archive = {
  put: (record: PerformanceRecord) => transaction<void>("readwrite", (store, done) => {
    const read = store.get(record.id);
    read.onsuccess = () => {
      try {
        if (read.result === undefined) store.add(record);
        else if (!valid(read.result) || !same(read.result, record)) { store.transaction.abort(); return; }
        done();
      } catch { store.transaction.abort(); }
    };
  }),
  recent: () => transaction<PerformanceRecord[]>("readonly", (store, done) => {
    const cursor = store.index("started").openCursor(null, "prev");
    const results: PerformanceRecord[] = [];
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row || results.length >= 30) { done(results); return; }
      if (valid(row.value)) results.push(row.value);
      row.continue();
    };
  }),
};

// Synchronous per-take recovery copy before the first await, including pagehide.
// Never replace a shared list from a stale tab or replay an active exercise.
const memory = new Map<string, PerformanceRecord>();
export async function save(record: PerformanceRecord) {
  const key = pending + record.id;
  const encoded = JSON.stringify(record);
  const existing = memory.get(key);
  if (existing && !same(existing, record)) return "memory";
  memory.set(key, record);
  let backed = false;
  try {
    const copy = localStorage.getItem(key);
    if (copy === null) localStorage.setItem(key, encoded);
    backed = copy === null || copy === encoded;
  } catch { /* Try IndexedDB independently. */ }
  try { await archive.put(record); }
  catch { return backed ? "pending" : "memory"; }
  memory.delete(key);
  try { if (localStorage.getItem(key) === encoded) localStorage.removeItem(key); } catch { /* Replay is idempotent. */ }
  return "saved";
}
export async function recover() {
  const items = new Map(memory);
  let unreadable = false;
  try {
    for (const key of Object.keys(localStorage).filter(k => k.startsWith(pending))) {
      try {
        const item = JSON.parse(localStorage.getItem(key) ?? "null");
        const existing = items.get(key);
        if (!valid(item) || pending + item.id !== key || (existing && !same(existing, item))) unreadable = true;
        else if (!existing) items.set(key, item);
      } catch { unreadable = true; }
    }
  } catch { unreadable = true; }
  const states = await Promise.all([...items.values()].map(save));
  return states.includes("memory") ? "memory" : states.includes("pending") ? "pending" : unreadable ? "unreadable" : "saved";
}
