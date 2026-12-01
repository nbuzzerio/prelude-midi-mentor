import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";

function observe() {
  for (const cls of [IDBObjectStore, IDBIndex]) {
    for (const method of ["get", "getAll", "getAllKeys", "count", "put", "delete"]) {
      const original = cls.prototype[method];
      if (!original) continue;
      cls.prototype[method] = function(...args) {
        const sample = window.historyMeasurement;
        const request = original.apply(this, args);
        const store = this.objectStore ?? this;
        if (!sample || !["prelude-practice-attempts", "prelude-practice-rolodex-v1"].includes(store.transaction.db.name)) return request;
        sample.requests++;
        if (!["get", "getAll", "getAllKeys", "count"].includes(method)) return request;
        const issued = performance.now();
        request.addEventListener("success", () => {
          sample.readWaitMs += performance.now() - issued;
          const result = request.result;
          if (result === undefined || method === "count") return;
          if (method === "getAllKeys") sample.keys += result.length;
          else sample.rows += method === "getAll" ? result.length : 1;
          // Serialize only in the separate volume run.
          if (sample.volume) sample.bytes += new TextEncoder().encode(JSON.stringify(result)).byteLength;
        });
        return request;
      };
    }
  }
  const long = [];
  new PerformanceObserver(list => long.push(...list.getEntries())).observe({ type: "longtask" });
  window.startHistorySample = volume => {
    window.historyMeasurement = { volume, requests: 0, rows: 0, keys: 0, validations: 0, readWaitMs: 0, validationMs: 0, bytes: 0, start: performance.now() };
  };
  window.endHistorySample = async () => {
    const finish = performance.now(), sample = window.historyMeasurement;
    window.historyMeasurement = null;
    await new Promise(resolve => setTimeout(resolve, 75));
    const blockingMs = long.filter(t => t.startTime < finish && t.startTime + t.duration > sample.start)
      .reduce((n, t) => n + Math.max(0, Math.min(finish, t.startTime + t.duration) - Math.max(sample.start, t.startTime + 50)), 0);
    return { ...sample, ms: finish - sample.start, blockingMs };
  };
}

async function selectProgram(page) {
  await page.click("Practice Sessions");
  await page.waitText("View saved programs");
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.click("View saved programs");
  const title = await page.evaluate(() => window.historyFixture.title);
  await page.click(title + " · Revision 1");
}

function waitForCoverage(page, until) {
  return until(() => page.evaluate(() => {
    const history = document.querySelector('[aria-label="Saved weekly progress"]');
    return history && /[0-9]+ distinct pool exercises attempted/.test(history.textContent);
  }), "acknowledged weekly coverage");
}

export async function verifyHistory({ tab, until, profile, large, goOffline, checkWriters }) {
  const page = await tab(), rows = large ? 9600 : 12, entries = large ? 248 : 4;
  await page.atOrigin();
  await page.evaluate(() => localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 })));
  await page.preload(observe);
  await page.navigate();
  await page.protocol("Page.bringToFront", {});
  const call = (method, ...args) => page.evaluate((name, values) => window.historyFixture[name](...values), method, args);
  await call("initialize");
  for (let i = 0; i < rows; i += 500) await call("seedWeekly", i, Math.min(i + 500, rows));
  await call("seedPassages", entries);
  const original = await call("evidence");
  await page.protocol("Emulation.setCPUThrottlingRate", { rate: 4 });
  await selectProgram(page);
  const result = { rows, entries, operations: {}, heap: [] };
  let expected;
  for (let round = 0; round < 4; round++) {
    for (const operation of ["recover", "orphan", "ui", "acceptance", "update", "remove"]) {
      if (operation === "orphan") await call("setOrphan", true);
      if (operation === "update") await call("resetTarget");
      await page.evaluate(volume => window.startHistorySample(volume), round === 0);
      if (operation === "ui") {
        await page.click("Practice current revision");
        await waitForCoverage(page, until);
      } else {
        const outcome = await call(operation === "orphan" ? "recover" : operation);
        if (operation === "recover") {
          expected ??= outcome;
          assert.deepEqual(outcome, expected);
          assert.equal(outcome.count, rows - Math.floor(rows / 5));
          assert.equal(outcome.recent.length, Math.min(50, outcome.totals.reduce((sum, [, item]) => sum + item.attempts, 0)));
        }
        if (operation === "update") assert.equal(outcome, "Changed");
        if (operation === "orphan") {
          assert.equal(outcome.count, expected.count);
          const complete = data => data.totals.reduce((sum, [, item]) => sum + item.completed, 0);
          assert.equal(complete(outcome), complete(expected) - 1);
        }
      }
      const sample = await page.evaluate(() => window.endHistorySample());
      (result.operations[operation] ??= []).push(sample);
      if (operation === "orphan") await call("setOrphan", false);
      if (operation === "ui") await page.click("Back to definitions");
    }
    await page.protocol("HeapProfiler.collectGarbage", {});
    result.heap.push({ ...(await page.protocol("Runtime.getHeapUsage", {})), ...(await page.protocol("Memory.getDOMCounters", {})) });
  }
  const after = await call("evidence");
  assert.deepEqual(after, { ...original, target: null });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  goOffline();
  const offline = await tab();
  await offline.navigate();
  await offline.protocol("Page.bringToFront", {});
  assert.ok(await offline.evaluate(() => Boolean(navigator.serviceWorker.controller)));
  await selectProgram(offline);
  await offline.click("Practice current revision");
  await waitForCoverage(offline, until);
  assert.deepEqual(await offline.evaluate(() => window.historyFixture.recover()), expected);
  assert.deepEqual(await offline.evaluate(() => window.historyFixture.evidence()), after);
  if (checkWriters) {
    const volume = name => result.operations[name][0];
    assert.equal(volume("recover").rows, expected.count);
    assert.equal(volume("orphan").validations, expected.count + 3);
    assert.equal(volume("orphan").keys, expected.count);
    assert.equal(volume("acceptance").rows, 0);
    assert.equal(volume("remove").rows, 1);
    const races = await offline.evaluate((rows, entries) => window.historyFixture.checkWriters(rows, entries), rows, entries);
    assert.deepEqual(races, { duplicate: [false, true], edits: 1, weeklyAdds: 1, weeklyCount: 10000, passageAdds: 1, passageCount: 256 });
  }
  await offline.close();
  result.expected = expected;
  const file = path.join(profile, "history.json");
  await writeFile(file, JSON.stringify(result, null, 2));
  console.log("History samples and independent-reader checks:", file);
  await page.close();
}
