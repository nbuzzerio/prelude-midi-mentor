import assert from "node:assert/strict";

// All fixture and transaction controls are injected solely into this disposable Chromium profile.
export async function journalDb(replacement) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("prelude-daily-fundamentals-v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("journal");
    open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("journal", replacement ? "readwrite" : "readonly"), store = tx.objectStore("journal");
      const request = replacement ? store.put(replacement, "sessions") : store.get("sessions");
      tx.oncomplete = () => resolve(request.result); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function fixture(pos, index) {
  const prefix = `fundamentals-v1-w${Math.floor(pos/7)+1}-s${pos%7+1}-`;
  const results = Array.from({ length: 4 }, (_, i) => ({
    assignmentId: prefix + (i+1), earned: 0, errors: 0, elapsedMs: i <= index ? 240000 : 0,
    outcome: i === index ? "Active" : i < index ? "Moved on" : "Not attempted", readings: [],
  }));
  return { version: 1, revision: 1, position: pos, cycle: 1, history: [], active: { id: "fixture-" + index, curriculum: "fundamentals-v1",
    position: pos, cycle: 1, started: "2026-12-10T10:00:00.000Z", ended: null, advanced: false, index, results } };
}

function holdCheckpoint(armed) {
  const put = IDBObjectStore.prototype.put;
  window.gate = { armed, held: false, release: false, sent: 0 };
  IDBObjectStore.prototype.put = function(value, ...args) {
    const request = put.call(this, value, ...args);
    const reading = value?.active?.results?.[3]?.readings.at(-1);
    if (this.name === "journal" && gate.armed && !gate.held && reading && !reading.finished && reading.observedMs >= 2000 && reading.played >= 2) {
      gate.held = true;
      gate.checkpoint = structuredClone(reading);
      const hold = () => {
        if (gate.abort) this.transaction.abort();
        else if (!gate.release) this.get("test-write-gate").onsuccess = hold;
      };
      hold();
    }
    return request;
  };
}

export async function verifyFundamentalsReliability(qa, departuresOnly) {
  const { evaluate, click, visible, navigate, reload, notes, until, pass } = qa;
  const closing = "prelude-daily-fundamentals-v1-closing-tab";
  const durable = () => evaluate(journalDb);
  async function seed(data) {
    await navigate(qa.url + "manifest.webmanifest");
    await until(() => evaluate(() => location.pathname.endsWith(".webmanifest")), "fixture origin");
    await evaluate(k => {
      sessionStorage.removeItem(k);
      localStorage.setItem("prelude-practice-setup-destination", JSON.stringify({ schemaVersion: 1, section: "daily-fundamentals" }));
    }, closing);
    await evaluate(journalDb, data);
    await navigate(qa.url);
  }
  async function resume() {
    await click("Resume Daily Fundamentals"); await click("Connect MIDI");
  }
  async function playPhrase(complete) {
    await visible("Count in · Beat");
    await evaluate(full => {
      const audio = window.readingAudio, downbeat = audio.starts[0] + 4;
      // Beat five lands between the four- and six-second checkpoints.
      const plan = full ? [[0,60],[1,64],[2,67],[4,65],[5,62],[6,60]] : [[0,60],[1,64],[5,62]];
      for (const [beat, midi] of plan) {
        function deliver() {
          const left = (downbeat + beat + .03 - audio.currentTime) * 1000;
          if (left > 0) { setTimeout(deliver, Math.min(left, 20)); return; }
          keys.play([midi]); keys.play([midi], false); gate.sent++;
        }
        deliver();
      }
    }, complete);
  }
  for (const departure of ["pagehide first","reload","move on","end early","leave mode","complete second","save failure"]) {
    const complete = departure === "complete second";
    await seed(fixture(0,3)); await resume(); await visible("Play any piano key");
    await evaluate(holdCheckpoint, !complete); await notes([60]); await click("Start count-in");
    if (complete) {
      await playPhrase(true); await visible("1 of 2 readings");
      await evaluate(() => { gate.sent = 0; gate.armed = true; });
      await click("Play again with count-in");
    }
    await playPhrase(complete);
    await until(() => evaluate(() => gate.held && gate.sent >= 3), "accepted attacks across held checkpoint");
    if (departure === "move on") await click("Continue to session review");
    if (departure === "end early") {
      await click("End session early"); await click("End and review"); await click("Finish");
      await click("Begin Daily Fundamentals"); await notes([60]); await visible("1 of 15 notes");
    }
    if (departure === "save failure") {
      await click("End session early"); await click("End and review");
      await evaluate(() => { gate.abort = true; });
      await visible("Progress is only in this tab."); await visible("3 pitches matched");
      await click("Retry save");
    }
    if (departure === "leave mode") { await click("Free Play"); await click("Daily Fundamentals"); await click("Resume Daily Fundamentals"); }
    if (complete) { await visible("2 of 2 readings"); await click("Review session"); }
    if (departure === "pagehide first") {
      // Exercise the pagehide-only path explicitly, before any visibilitychange or successful commit.
      const captured = await evaluate(key => {
        window.dispatchEvent(new PageTransitionEvent("pagehide"));
        return JSON.parse(sessionStorage.getItem(key)).latest.active.results[3].readings.at(-1);
      }, closing);
      assert.equal(captured.played, 3, "closing copy contains the post-checkpoint attack");
      await evaluate(() => { gate.release = true; });
    } else if (departure === "reload") {
      await reload(); await visible("Resume Daily Fundamentals");
      // A real navigation ends the old transaction and destroys its write gate.
    } else await evaluate(() => { gate.release = true; });
    const historical = !["leave mode","reload","pagehide first"].includes(departure);
    const row = await until(async () => {
      const j = await durable();
      const row = (historical ? j.history.at(-1) : j.active)?.results[3];
      return row?.readings.at(-1)?.played === (complete ? 6 : 3) && row;
    }, departure + " terminal evidence beyond checkpoint", 7000);
    assert.equal(row.readings.at(-1).matched, complete ? 6 : 3);
    assert.equal(row.readings.at(-1).finished, complete);
    assert.equal(row.earned, complete ? 2 : 0);
    if (complete) assert.deepEqual(row.readings.map(r => [r.finished, r.played, r.matched]), [[true,6,6],[true,6,6]]);
    if (departure === "end early") {
      const successor = (await durable()).active;
      assert.notEqual(successor.id, "fixture-3");
      assert.equal(successor.results[0].earned, 1); assert.deepEqual(successor.results[3].readings, []);
    }
    assert.equal(row.outcome, complete ? "Completed" : departure === "move on" ? "Moved on" : historical ? "Interrupted" : "Active");
    pass("delayed native reading checkpoint · " + departure);
  }
  if (departuresOnly) return;
  for (const draftAhead of [false, true]) await verifyConflict(qa, seed, durable, closing, draftAhead);
  await verifyNotationAndChords(qa, seed, resume, durable);
}

async function verifyConflict(qa, seed, durable, closing, draftAhead) {
  const { evaluate, click, visible, until, select, main, pass } = qa;
  const blank = { version: 1, revision: 0, cycle: 1, position: 0, active: null, history: [] };
  await seed(blank); await visible("Begin Daily Fundamentals");
  const second = await qa.newTab();
  await qa.navigate(qa.url); await visible("Begin Daily Fundamentals");
  await select(main); await click("Begin Daily Fundamentals"); await visible("End session early");
  async function playScaleOpening() {
    await click("Connect MIDI"); await visible("Play the dark note.");
    for (const n of [60,62,64,65,67,69,71,72]) await qa.notes([n]);
    await visible("8 of 15 notes");
  }
  if (!draftAhead) await playScaleOpening();
  const winner = await until(async () => (await durable()).active?.id, "first writer commit");
  await select(second); await click("Begin Daily Fundamentals");
  await visible("Another tab");
  if (draftAhead) await playScaleOpening();
  await qa.reload(); await visible("recovery copy");
  const raw = await evaluate(k => sessionStorage.getItem(k), closing);
  const draft = JSON.parse(raw), saved = await durable();
  assert.notEqual(draft.latest.active.id, winner);
  assert.ok(saved.revision > draft.base);
  assert.equal(saved.revision < draft.latest.revision, draftAhead);
  assert.equal(draft.latest.active.results[0].earned, draftAhead ? 8 : 0);
  await click("Session history"); await visible("Your finished and interrupted sessions"); await click("Back to Daily Fundamentals");
  assert.equal(await evaluate(k => sessionStorage.getItem(k), closing), raw);
  assert.equal((await durable()).active.id, winner);
  await click("Discard recovery copy"); await click("Keep copy");
  assert.equal(await evaluate(k => sessionStorage.getItem(k), closing), raw);
  if (draftAhead) {
    await click("Download recovery copy"); await visible("Recovery download requested.");
    assert.equal(await qa.readRecoveryDownload(), raw);
  }
  await click("Discard recovery copy"); await click("Confirm discard");
  await visible("Resume Daily Fundamentals"); assert.equal(await evaluate(k => sessionStorage.getItem(k), closing), null);
  assert.equal((await durable()).active.id, winner);
  pass("two live writers retain divergent evidence with the " + (draftAhead ? "closing draft" : "durable journal") + " ahead");
  await select(main);
}

async function verifyNotationAndChords(qa, seed, resume, durable) {
  const { evaluate, visible, click, notes, until, screenshot, pass } = qa;
  for (const [pos, name, symbol] of [[7,"g-major","♯"],[14,"f-major","♭"],[24,"a-harmonic-minor","♯"]]) {
    await seed(fixture(pos,0)); await resume(); await visible("Play the dark note.");
    if (pos === 24) {
      for (const midi of [57,59,60,62,64,65]) await notes([midi]);
      await until(() => evaluate(() => document.querySelector(".df-target")?.getAttribute("aria-label") === "treble clef, G♯4"), "raised seventh target");
    }
    await screenshot(name, 1100, 760);
    const glyphs = await evaluate(() => [...document.querySelectorAll(".df-target svg text")].filter(t => /[\uE260\uE262]/.test(t.textContent))
      .map(t => ({ symbol: t.textContent, signature: !!t.closest(".vf-keysignature") })));
    assert.deepEqual(glyphs, [{ symbol: symbol === "♯" ? "\uE262" : "\uE260", signature: pos !== 24 }], name);
    if (pos === 24) {
      await notes([67]); await visible("Try that target again."); await visible("6 of 30 notes");
      await notes([68]); await visible("7 of 30 notes");
    }
  }
  await seed(fixture(0,2)); await resume(); await visible("Play the target on the staff.");
  await evaluate(() => { keys.play([60,64,67]); keys.connect(false); });
  await visible("Connect your MIDI piano"); await evaluate(() => keys.connect(true));
  await visible("Play the target on the staff.");
  await evaluate(() => { keys.play([60,64,67]); window.dispatchEvent(new PageTransitionEvent("pagehide")); });
  await click("Resume Daily Fundamentals");
  await evaluate(() => { keys.play([60,64,67]); document.querySelector('nav button[aria-pressed="false"]').click(); });
  await click("Daily Fundamentals"); await click("Resume Daily Fundamentals");
  await until(async () => (await durable()).active.results[2].elapsedMs > 241000, "timer deadline after returning");
  assert.equal((await durable()).active.results[2].earned, 0);
  await notes([60,64,67]); await visible("1 of 4 chords");
  await evaluate(() => {
    keys.play([65,69,72]);
    [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Continue to Next Exercise").click();
  });
  await visible("Start count-in");
  await new Promise(resolve => setTimeout(resolve, 300));
  const active = (await durable()).active;
  assert.equal(active.results[2].earned, 1); assert.equal(active.results[3].earned, 0);
  pass("engraved key signatures, harmonic seventh and chord timers across disconnect, pause, leave, return and replacement");
}
