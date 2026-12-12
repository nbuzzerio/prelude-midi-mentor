// pnpm build, then node tests/browser/daily-fundamentals.mjs --technique
import assert from "node:assert/strict";

export async function verifyTechnique({ reliability, url, evaluate, click, visible, until, screenshot, pass, browser, endpoints, usePage, offline, cdp }) {
  const choose = async (name, value) => {
    assert.equal(await evaluate((label, v) => {
      const select = document.querySelector('select[aria-label="' + label + '"]');
      if (!select) return null;
      select.value = String(v);
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return select.value;
    }, name, value), String(value), name);
  };
  const check = name => evaluate(label => [...document.querySelectorAll("label")].find(l => l.textContent === label).querySelector("input").click(), name);
  const play = (pitches, velocities = [], interval = 0, ratio = 0.9) => evaluate(async (pitches, velocities, interval, ratio) => {
    const scheduled = performance.now();
    const events = pitches.flatMap((n, i) => [[i, n, true, velocities[i]], [i + ratio, n, false, 0]]).sort(([a], [b]) => a - b);
    for (const [i, n, down, v] of events) {
      const at = scheduled + i * interval;
      if (interval && at > performance.now()) await new Promise(resolve => setTimeout(resolve, at - performance.now()));
      keys.play([n], down, undefined, v ?? 75);
    }
  }, pitches, velocities, interval, ratio);
  const begin = async () => {
    await click("Start exercise");
    await until(() => evaluate(() => !!document.querySelector(".tc-paper svg .tc-current")), "engraved cursor");
  };
  const finish = async () => { await click("Finish"); await visible("Performance review"); };
  const back = async () => { await click("Return to setup"); await visible("Lower tonic register"); };
  const count = () => evaluate(() => document.querySelectorAll(".tc-record").length);
  const both = ns => [...ns, ...ns.slice(0, -1).reverse()];
  const c = both([48,50,52,53,55,57,59,60,62,64,65,67,69,71,72]);
  await cdp("Page.navigate", { url });
  await click("Scales & Technique");
  await visible("Lower tonic register");
  await evaluate(async () => { await navigator.serviceWorker.ready; });
  if (await evaluate(() => [...document.querySelectorAll("button")].some(b => b.textContent === "Later"))) await click("Later");
  await click("Connect MIDI");
  if (reliability) {
    const { verifyReliability } = await import("./technique-reliability.mjs");
    return verifyReliability({ url, evaluate, click, visible, until, pass, browser, endpoints, usePage,
      cdp, choose, check, play, begin, finish, back, count });
  }
  await click("Calibrate velocity");
  await visible("Play three soft");
  await play(Array(9).fill(60), [29,30,33,65,68,64,98,101,100]);
  await visible("Calibrated · 30 / 65 / 100");
  await choose("Dynamics", "contour");
  await choose("Articulation", "Legato");
  await screenshot("setup", 1440, 900);
  await begin();
  assert.equal(await evaluate(() => document.querySelector(".tc-paper svg > text[font-weight=bold]").textContent), "1");
  await evaluate(() => { window.sheet = document.querySelector(".tc-paper svg"); });
  await play(c.slice(0,4), [44,47,50,53], 115);
  await visible("4 of 29");
  assert.ok(await evaluate(() => window.sheet === document.querySelector(".tc-paper svg")));
  await screenshot("legato", 1366, 768);
  await play(c.slice(4), c.slice(4).map((_, i) => Math.round(86 - 3 * Math.abs(10 - i))), 95);
  await visible("29 of 29"); await finish(); await visible("29 / 29"); await visible("Completed");
  assert.ok(await evaluate(() => document.querySelector(".tc-marks").innerText.includes("/ 28")));
  await visible("Velocity rising");
  await visible("Velocity falling");
  await screenshot("review", 1440, 900);
  pass("two-octave C scale, legato, calibrated arch, cached notation and separate review");
  await back(); await choose("Key", 1); await choose("Articulation", "Staccato");
  await begin();
  assert.deepEqual(await evaluate(() => Array.from(document.querySelectorAll(".tc-paper svg > text[font-weight=bold]")).slice(0,6).map(n => n.textContent)), ["2","3","1","2","3","4"]);
  await screenshot("flat-mobile", 390, 844);
  await screenshot("flat-narrow", 320, 720);
  await play(c.map(n => n+1), [], 105, 0.32);
  await finish(); await visible("29 / 29");
  assert.match(await evaluate(() => document.querySelector(".tc-marks").innerText), /Staccato\s+2[67-8] \/ 28/);
  pass("D-flat crossings, narrow layouts and short key releases");
  await back(); await choose("Key", 0); await click("Arpeggios"); await choose("Feedback","review");
  await begin();
  await play([48,52,54,55,60,65,67,72,67,64,60,55,48], [1,127,2,120]);
  await visible("13 of 13");
  assert.equal(await evaluate(() => document.querySelectorAll(".tc-marks,.tc-chart").length),0);
  await finish(); await visible("Completed"); await visible("1 wrong"); await visible("1 extra"); await visible("Skipped positions");
  pass("two-octave arpeggio with extra, substituted and omitted pitches, review only");
  await back(); await click("Scale Crawl"); await choose("Feedback","live");
  await screenshot("crawl-setup", 1366, 768);
  await begin();
  const crawl = both([48,52,53,55,57,55,53,52,50,53,55,57,59,57,55,53,52,55,57,59,60,59,57,55,53,57,59,60,62,60,59,57,55,59,60,62,64,62,60,59,57]);
  await play(crawl.slice(0,8),[],70); await visible("Play D3"); await screenshot("crawl",1366,768);
  await play(crawl.slice(8),[],60); await visible("81 of 81"); await finish(); await visible("81 / 81");
  await back(); await cdp("Page.reload"); await visible("Hand shifts"); await click("Connect MIDI"); await visible("Calibrated · 30 / 65 / 100");
  await click("History"); await visible("Recent performances"); assert.equal(await count(),4);
  pass("exact 81-note owner crawl, rapid MIDI, settings, calibration and history after reload");
  await back(); await begin(); await play([48,52]); await visible("2 of 81");
  await click("Restart"); await visible("0 of 81");
  await evaluate(() => keys.play([48],true,1));
  await play([48]); await visible("1 of 81");
  await evaluate(() => keys.connect(false)); await visible("Input disconnected");
  await evaluate(() => keys.connect(true)); await visible("Repeat");
  await back(); await begin(); await play([48]); await click("Free Play");
  await play([52,53,55]); await click("Scales & Technique"); await click("History");
  await visible("Left practice"); assert.equal(await count(),7);
  pass("restart cutoff, MIDI disconnect and reconnect, navigation ownership, no duplicate writes");
  await back(); await click("Scales"); await choose("Octaves",1); await choose("Direction","up"); await choose("Feedback","off");
  await begin(); await play(c.slice(0,8)); await finish(); await visible("Unassessed practice");
  assert.equal(await evaluate(() => document.querySelectorAll(".tc-marks,.tc-chart").length),0);
  await back(); await choose("Feedback","live"); await check("Metronome"); await choose("Tempo (bpm)",160);
  await begin(); await visible("Count in");
  await evaluate(async () => {
    const a = window.readingAudio;
    const start = a.starts[0] + 1.5;
    for (const [i,n] of [48,50,56,53,55,57,59,60].entries()) {
      const time = start + i * 0.1875;
      while (a.currentTime < time) await new Promise(requestAnimationFrame);
      keys.play([n]); keys.play([n],false);
    }
  });
  await visible("8 of 8");
  assert.ok(await evaluate(() => window.readingAudio.starts.length >= 8));
  await finish(); await visible("1 wrong");
  await back(); await check("Metronome");
  pass("unassessed practice and real scheduled count-in with eighth notes through a wrong pitch");
  await evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(...args) {
      if (this.name === "performances") { this.transaction.abort(); return; }
      return add.apply(this, args);
    };
  });
  await begin(); await play(c.slice(0,8)); await finish(); await visible("History write pending");
  await cdp("Page.reload"); await visible("Lower tonic register"); await click("History"); await visible("Recent performances");
  assert.equal(await count(),10);
  assert.equal(await evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("prelude-technique-v1-pending-")).length),0);
  pass("failed IndexedDB save recovered once from synchronous copy on reload");
  await browser("PWA.install", { manifestId: url, installUrlOrBundleUrl: url });
  await browser("PWA.changeAppUserSettings", { manifestId: url, displayMode: "standalone" });
  const before = new Set((await endpoints()).map(p => p.id));
  offline(); await browser("PWA.launch", { manifestId: url });
  const app = await until(async () => (await endpoints()).find(p => p.type === "page" && p.url === url && !before.has(p.id)), "installed window");
  await usePage(app.webSocketDebuggerUrl);
  assert.ok(await evaluate(() => matchMedia("(display-mode: standalone)").matches && !!navigator.serviceWorker.controller));
  await cdp("Network.enable"); await cdp("Network.setCacheDisabled", { cacheDisabled:true });
  await cdp("Network.emulateNetworkConditions", { offline:true, latency:0, downloadThroughput:0, uploadThroughput:0 });
  await cdp("Page.reload"); await visible("Lower tonic register"); await click("Connect MIDI");
  await begin(); await play(c.slice(0,8)); await finish(); await visible("8 / 8");
  await click("History"); await visible("Recent performances"); assert.equal(await count(),11);
  pass("installed standalone launch, origin unavailable, offline MIDI and local history");
  await back();
  await choose("Lower tonic register", 7);
  await choose("Octaves", 4);
  await visible("Outside your keyboard");
  assert.ok(await evaluate(() => document.querySelector(".tc-primary").disabled));
  await choose("Lower tonic register", 2);
  await choose("Key", 6);
  await choose("Hand", "Left");
  await choose("Direction", "both");
  await begin();
  assert.deepEqual(await evaluate(() => Array.from(document.querySelectorAll(".tc-paper svg > text[font-weight=bold]"))
    .filter(t=>/^\d$/.test(t.textContent)).slice(0,6).map(n => n.textContent)), ["4","3","2","1","3","2"]);
  await evaluate(() => document.querySelector(".tc button").focus());
  await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
  await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
  assert.ok(await evaluate(() => document.activeElement.textContent === "Restart" && document.activeElement.matches(":focus-visible")
    && parseFloat(getComputedStyle(document.activeElement).outlineWidth) >= 2));
  await screenshot("sharp-left",1440,900);
  const sharp = both(Array.from({length:29},(_,i)=>42 + 12*Math.floor(i/7) + [0,2,4,5,7,9,11][i%7]));
  await play(sharp,[],75);
  await visible("57 of 57"); await finish(); await visible("57 / 57");
  await back(); await choose("Scale", "melodic-minor"); await choose("Key", 8);
  await choose("Octaves", 1); await choose("Lower tonic register",3);
  await begin();
  assert.ok(await evaluate(() => document.querySelector(".tc-paper [role=img]").ariaLabel.includes("A♭3, B♭3, C♭4, D♭4, E♭4, F4")));
  await play([56,58,59,61,63,65,67,68,66,64,63,61,59,58,56],[],90);
  await finish(); await visible("15 / 15");
  pass("range guard, visible keyboard focus, left-hand F-sharp four octaves and A-flat melodic minor spelling");
  await back();
  await choose("Scale","major");
  await choose("Key",0);
  await choose("Hand","Right");
  await choose("Octaves",2);
  await begin(); await play([48,50,52]); await visible("3 of 29");
  await cdp("Page.reload"); await visible("Lower tonic register");
  await click("History"); await visible("Recent performances");
  assert.equal(await count(),14);
  assert.match(await evaluate(() => document.querySelector(".tc-record").textContent), /Interrupted.*Left practice/);
  await evaluate(() => document.querySelector(".tc-record").click());
  await visible("3 of 29 positions reached"); await visible("26 unreached");
  pass("active offline reload archives an interrupted prefix with no invented tail");
}
