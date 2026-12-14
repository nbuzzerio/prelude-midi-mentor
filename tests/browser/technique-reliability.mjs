import assert from "node:assert/strict";

export async function verifyReliability({ url, evaluate, click, visible, until, pass, browser, endpoints, usePage,
  cdp, choose, check, play, begin, finish, back, count }) {
  const records = (ids = null) => evaluate(ids => new Promise((resolve, reject) => {
    const open = indexedDB.open("prelude-technique-v1");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("performances").objectStore("performances").index("started").getAll();
      read.onsuccess = () => resolve(ids ? { total: read.result.length, originals: read.result.filter(r=>ids.includes(r.id)) } : read.result);
      read.onerror = () => reject(read.error);
      db.close();
    };
  }), ids);
  const latest = n => until(async () => {
    const all = await records();
    return all.length === n && all.at(-1);
  }, "archived take " + n);

  const piano = async id => {
    await click("MIDI piano");
    await until(() => evaluate(id => {
      const select = document.querySelector("dialog[open] select");
      if (!select || select.disabled || ![...select.options].some(o => o.value === id)) return false;
      select.value = id;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }, id), "available port " + id);
    await click("Close piano settings");
  };
  await piano("keys");
  await click("Free Play");
  await evaluate(() => { keys.play([48]); midi("keys", 176, 64, 127); });
  await click("Scales & Technique");
  await visible("Lower tonic register");
  await choose("Articulation", "Legato");
  await check("Metronome");
  await choose("Tempo (bpm)", 160);
  await begin();
  await visible("Count in");
  await evaluate(async () => {
    keys.play([48], false);
    midi("keys", 176, 64, 0);
    keys.play([52]);
    const audio = window.readingAudio;
    const beat = audio.starts[0] + 1.5;
    const at = async offset => {
      while (audio.currentTime < beat + offset) await new Promise(requestAnimationFrame);
    };
    await at(0);
    keys.play([48]);
    await at(0.1875);
    keys.play([48], false);
    keys.play([50]);
    await at(0.36);
    keys.play([50, 52], false);
    keys.play([52]);
    await at(0.50);
    keys.play([52], false);
  });
  await finish();
  const guided = await latest(1);
  await back();
  await check("Metronome");
  await evaluate(() => { midi("other", 144, 48, 90); midi("other", 176, 64, 127); });
  await begin();
  await evaluate(() => {
    keys.play([48]);
    midi("other", 128, 48, 0);
    midi("other", 144, 72, 12);
    midi("other", 176, 64, 127);
    plug("other", false);
  });
  await visible("1 of 29");
  await evaluate(async () => {
    await new Promise(requestAnimationFrame);
    keys.play([48], false);
    keys.play([50]);
    await new Promise(requestAnimationFrame);
    keys.play([50], false);
  });
  await finish();
  const isolated = await latest(2);
  console.log("Count-in", guided.held, guided.pedalDown, guided.unmatched, guided.attacks, guided.result.rows[0].ratio);
  console.log("Other port", isolated.held, isolated.pedalDown, isolated.attacks);
  assert.deepEqual(guided.attacks.map(a => a.midi), [48, 50, 52]);
  assert.ok(guided.result.rows[0].ratio > 0);
  assert.equal(guided.unmatched, 0);
  assert.equal(guided.pedalDown, false);
  assert.deepEqual(guided.held, [52]);
  pass("count-in updates inherited key and pedal state, downbeat release pairs, preparation earns no credit");
  assert.deepEqual(isolated.held, []);
  assert.equal(isolated.pedalDown || isolated.pedal, false);
  assert.deepEqual(isolated.attacks.map(a => a.midi), [48, 50]);
  assert.ok(isolated.attacks[0].release > isolated.attacks[0].at);
  assert.equal(isolated.evidence.length, 4);
  pass("second port cannot add or release attacks, inherit keys or sustain, or end the take");

  await back();
  await evaluate(() => plug("other", true));
  await piano("other");
  await click("Calibrate velocity");
  await visible("Play three soft");
  await play([60,62,64]);
  await visible("0 of 3");
  await evaluate(() => {
    for (const velocity of [19,20,21,54,55,56,89,90,91]) {
      midi("other", 144, 60, velocity);
      midi("other", 144, 60, 0);
    }
  });
  await visible("Calibrated · 20 / 55 / 90");
  await begin();
  await evaluate(() => { midi("other",144,48,66); midi("other",176,64,127); });
  await visible("1 of 29");
  await click("Restart");
  await visible("0 of 29");
  await evaluate(() => {
    midi("other",128,48,0);
    midi("other",144,48,70);
    keys.play([48],false);
  });
  await visible("1 of 29");
  await evaluate(async () => {
    await new Promise(requestAnimationFrame);
    midi("other",128,48,0);
    midi("other",144,48,72);
    midi("other",128,48,0);
    plug("other",false);
  });
  await visible("Input disconnected");
  const restarted = await latest(4);
  const original = (await records())[2];
  assert.equal(original.reason, "Restarted");
  assert.notEqual(original.id, restarted.id);
  assert.equal(restarted.reason, "Input disconnected");
  assert.deepEqual(restarted.held, [48]);
  assert.equal(restarted.pedalDown, true);
  assert.equal(restarted.prescription.calibration.medium, 55);
  assert.deepEqual(restarted.attacks.map(a=>a.velocity), [70,72]);
  assert.ok(restarted.attacks[0].release > restarted.attacks[0].at);
  assert.ok(restarted.result.rows.every(r => r.ratio === null));
  pass("selected second port calibration, restart with key and pedal held, repeated pitch and selected disconnect");

  await back();
  await visible("Choose MIDI piano");
  await piano("keys");
  await visible("Approximate dynamics");
  await evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    const set = Storage.prototype.setItem;
    window.restoreWrites = () => { IDBObjectStore.prototype.add = add; Storage.prototype.setItem = set; };
    IDBObjectStore.prototype.add = function(...args) {
      if (this.name === "performances") { this.transaction.abort(); return; }
      return add.apply(this, args);
    };
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("prelude-technique-v1-pending-")) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, key, value);
    };
  });
  await begin();
  await play([48,50,52]);
  await click("Free Play");
  await click("Scales & Technique");
  await visible("Keep this tab open");
  assert.equal((await records()).length, 4);
  assert.equal(await evaluate(() => Object.keys(localStorage).some(k=>k.includes("technique-v1-pending-"))), false);
  await evaluate(() => window.restoreWrites());
  await click("Retry save");
  const recovered = await latest(5);
  assert.equal(recovered.reason, "Left practice");
  assert.deepEqual(recovered.attacks.map(a=>a.midi), [48,50,52]);
  await click("History");
  await visible("Recent performances");
  assert.equal(await count(), 5);
  pass("dual-store failure across navigation retains an unsaved take in the tab and retries exactly once");

  // Separate top-level windows keep both pages visible during contention.
  await back();
  await begin();
  const main = (await endpoints()).find(p => p.type === "page" && p.url === url);
  const { targetId } = await browser("Target.createTarget", { url: "about:blank", newWindow: true });
  const rival = await until(async () => (await endpoints()).find(p => p.id === targetId), "competing tab");
  await usePage(rival.webSocketDebuggerUrl);
  await cdp("Page.navigate", { url });
  await visible("Lower tonic register");
  await click("Connect MIDI");
  assert.ok(await evaluate(async () => (await navigator.locks.query()).held.some(l=>l.name==="prelude-technique:keys")));
  await click("Start exercise");
  await visible("in use in another Scales & Technique tab");
  await usePage(main.webSocketDebuggerUrl);
  await click("Stop");
  await visible("Performance review");
  await usePage(rival.webSocketDebuggerUrl);
  await begin();
  await play([48,50]);
  await finish();
  assert.equal((await latest(7)).attacks.length, 2);
  assert.equal(new Set((await records()).map(r=>r.id)).size, 7);
  pass("native Web Locks deny the competing tab and permit a new take after release");

  await visible("Saved in History");
  const before = await records();
  await evaluate(async () => {
    const db = await new Promise((resolve,reject) => {
      const open = indexedDB.open("prelude-technique-v1");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("performances", "readwrite");
    const store = tx.objectStore("performances");
    const read = store.getAll();
    read.onsuccess = () => {
      const record = read.result.find(r => r.attacks.length === 3);
      const pending = value => localStorage.setItem("prelude-technique-v1-pending-" + value.id, JSON.stringify(value));
      pending({ ...record, id: crypto.randomUUID(), reason: { invalid: true } });
      pending({ ...record, ended: record.ended + 1 });
      pending(read.result.find(r => r.id !== record.id));
      const invalid = { ...record, id: crypto.randomUUID(), reason: { invalid: true } };
      store.add(invalid);
      const cyclic = { ...record, id: crypto.randomUUID() };
      cyclic.prescription.objectives = cyclic;
      store.add(cyclic);
    };
    await new Promise((resolve,reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
  });
  await click("History");
  await visible("Recent performances");
  assert.equal(await count(), 7);
  assert.deepEqual(await records(before.map(r => r.id)), { total: 9, originals: before });
  assert.equal(await evaluate(() => Object.keys(localStorage).filter(k => k.includes("technique-v1-pending-")).length), 2);
  await evaluate(() => document.querySelector(".tc-record").click());
  await visible("Performance review");
  pass("invalid recovery and corrupt history are isolated, identical retry deduplicates, conflicting ID cannot replace history");
}
