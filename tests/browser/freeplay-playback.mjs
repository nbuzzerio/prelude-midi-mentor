import assert from "node:assert/strict";

export async function verifyFreeplayPlayback({ tab, baseline }) {
  const page = await tab();
  await page.protocol("Page.bringToFront", {});
  await page.atOrigin();
  await page.evaluate(() => localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 })));
  await page.preload(() => {
    const play = HTMLMediaElement.prototype.play;
    window.attacks = [];
    HTMLMediaElement.prototype.play = function () {
      window.attacks.push(new URL(this.src).pathname.split("/").pop().split("-")[0]);
      return play.call(this);
    };
  });
  await page.navigate();
  await page.waitText("Instrument volume");
  const workload = async (events, expected) => {
    const receipt = await page.evaluate(async inputs => {
      const start = window.attacks.length;
      const immediate = [];
      for (const [type, pitch, pointerId] of inputs) {
        const key = document.querySelector('button[aria-label$=", MIDI ' + pitch + '"]');
        if (type === "click") key.click();
        else key.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: "touch" }));
        immediate.push(window.attacks.length - start);
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { immediate, samples: window.attacks.slice(start) };
    }, events);
    assert.deepEqual(receipt.samples, expected);
    console.log(events.map(([type, pitch]) => type + " " + pitch).join(", "), receipt);
    return receipt.immediate;
  };
  for (const expected of [["C4"], [], ["C4"]]) {
    const counts = await workload([["click", 60]], expected);
    if (!baseline) assert.deepEqual(counts, [expected.length]);
  }
  const rapid = await workload([61, 66, 61, 61].map(pitch => ["click", pitch]), ["Cs4", "Fs4", "Cs4"]);
  if (!baseline) assert.deepEqual(rapid, [1, 2, 2, 3]);
  const touches = await workload([
    ["pointerdown", 64, 1], ["pointerdown", 64, 2], ["pointerup", 64, 1],
    ["pointerup", 64, 2], ["pointerdown", 64, 3], ["pointercancel", 64, 3],
  ], ["E4", "E4"]);
  if (!baseline) assert.deepEqual(touches, [1, 1, 1, 1, 2, 2]);
  await page.click("Ear Training");
  await page.waitText("Feedback volume");
  await page.click("Free Play");
  await page.waitText("Instrument volume");
  assert.deepEqual(await page.evaluate(() => ({
    selected: document.querySelectorAll('button[aria-label*=", MIDI "][aria-pressed=true]').length,
    plays: window.attacks.length,
  })), { selected: 0, plays: 7 });
  if (!baseline) {
    const held = () => page.evaluate(() => [...document.querySelectorAll('button[aria-label*=", MIDI "][aria-pressed=true]')]
      .map(key => Number(key.getAttribute("aria-label").split(", MIDI ")[1])));
    await page.protocol("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await workload([["click", 60]], ["C4"]);
    await page.click("Focus Staff");
    await page.click("Exit Focus Staff");
    assert.deepEqual(await held(), [60]);
    await page.click("Mobile Play");
    await workload([["pointerdown", 64, 1], ["pointerdown", 64, 2], ["pointerdown", 67, 3]], ["E4", "G4"]);
    assert.deepEqual(await held(), [60, 64, 67]);
    await workload([["pointercancel", 64, 1], ["pointerup", 67, 3]], []);
    assert.deepEqual(await held(), [60, 64]);
    await page.click("Exit Mobile Play");
    assert.deepEqual(await held(), [60]);
    await workload([["pointerup", 64, 2], ["pointerdown", 64, 2], ["pointercancel", 64, 2]], ["E4"]);
    assert.deepEqual(await held(), [60]);

    const volume = await page.evaluate(() => Number(document.querySelector('input[type="range"]').value));
    assert.ok(volume > 0);
    const changeVolume = async percent => {
      await page.evaluate(value => {
        const slider = document.querySelector('input[type="range"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(slider, String(value));
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }, percent);
      assert.equal(await page.evaluate(() => document.querySelector('input[type="range"]').closest("section").querySelector("span").textContent), percent + "%");
    };
    await changeVolume(0);
    await workload([["pointerdown", 69, 4]], []);
    assert.deepEqual(await held(), [60, 69]);
    await changeVolume(volume);
    await workload([["pointerup", 69, 4], ["pointerdown", 69, 4], ["pointerup", 69, 4]], ["A4"]);
    assert.deepEqual(await held(), [60]);
    await page.protocol("Emulation.clearDeviceMetricsOverride", {});
    await workload([["pointerdown", 67, 5]], ["G4"]);
    await page.click("Ear Training");
    await page.waitText("Feedback volume");
    await page.click("Free Play");
    await page.waitText("Instrument volume");
    assert.deepEqual(await held(), []);
    await workload([["pointerdown", 67, 5], ["pointerup", 67, 5]], ["G4"]);
    assert.deepEqual(await held(), []);
    assert.deepEqual(await page.evaluate(() => window.attacks.slice(7)), ["C4", "E4", "G4", "E4", "A4", "G4", "G4"]);
  }
  await page.close();
}
