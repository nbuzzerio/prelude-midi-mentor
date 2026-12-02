import assert from "node:assert/strict";
import { migrationFixture, presetsKey, setLegacyFixture } from "./library-migration.mjs";

export async function verifyAudioControls({ tab, until, baseline }) {
  const page = await tab();
  await page.protocol("Page.bringToFront", {});
  await page.protocol("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.atOrigin();
  const fixture = await migrationFixture();
  const library = JSON.parse(fixture[presetsKey]);
  library.presets[0].exercises[0].target.count = 2;
  library.lastUsedPresetId = library.presets[0].id;
  await setLegacyFixture(page, { [presetsKey]: JSON.stringify(library) });
  await page.navigate();
  const replay = () => page.evaluate(() => {
    const box = [...document.querySelectorAll("label")].find(label => label.checkVisibility() && label.textContent.includes("Replay completed chords"))?.control;
    if (!box) return null;
    const before = box.checked;
    box.click();
    return [before, box.checked];
  });
  for (const mode of ["Free Play", "Sequences"]) {
    await page.click(mode);
    await page.waitText("Instrument volume");
    assert.deepEqual(await replay(), baseline ? [false, false] : null, mode);
  }
  await page.click("Flashcards");
  await page.waitText("Replay completed chords");
  const [initial, changed] = await replay();
  assert.notEqual(initial, changed);
  assert.deepEqual(await replay(), [changed, initial]);
  await page.click("Practice Sessions");
  await page.waitText("Legacy Practice Sessions (V1)");
  await page.evaluate(() => { document.querySelector('[aria-label="Selected preset"]').closest("details").open = true; });
  await page.click("Start Practice");
  await page.waitText("Instrument volume");
  assert.equal(await replay(), null, "hosted Flashcards uses its exercise configuration");
  await page.evaluate(() => { window.legacyHost = document.querySelector('[aria-label="Active Practice Session"]'); });
  for (const mode of ["Free Play", "Ear Training"]) {
    await page.click(mode);
    await page.waitText("Instrument volume");
    assert.ok(await page.evaluate(() => window.legacyHost.isConnected && !window.legacyHost.checkVisibility()));
    const names = mode === "Free Play" ? ["Instrument volume"] : ["Instrument volume", "Feedback volume"];
    if (!baseline) {
      const { nodes } = await page.protocol("Accessibility.getFullAXTree", {});
      const sliders = nodes.filter(node => !node.ignored && node.role.value === "slider");
      for (const name of names) assert.equal(sliders.filter(node => node.name.value === name).length, 1);
      assert.ok(!nodes.some(node => !node.ignored && node.role.value === "checkbox" && node.name?.value.includes("Replay completed chords")));
    }
    for (const name of names) {
      const association = await page.evaluate(name => {
        const labels = [...document.querySelectorAll("label")].filter(el => el.textContent.trim() === name);
        const visible = labels.find(el => el.checkVisibility());
        return { count: labels.length, unique: new Set(labels.map(el => el.htmlFor)).size,
          own: visible.control === visible.closest("section").querySelector("input[type=range]") };
      }, name);
      assert.deepEqual([association.count, association.unique], [2, baseline ? 1 : 2]);
      console.log(mode, name, association);
      if (baseline) continue;
      assert.ok(association.own);
      const before = await page.evaluate(name => {
        const label = [...document.querySelectorAll("label")].find(el => el.checkVisibility() && el.textContent.trim() === name);
        label.click();
        if (label.control !== document.activeElement) throw Error("Label focus: " + name);
        return Number(label.control.value);
      }, name);
      for (const type of ["keyDown", "keyUp"]) await page.protocol("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
      await until(() => page.evaluate(n => Number(document.activeElement.value) === n && document.activeElement.closest("section").innerText.includes(n + "%"), before + 1), "keyboard volume feedback");
      const point = await page.evaluate(() => {
        document.activeElement.scrollIntoView({ block: "center" });
        const rect = document.activeElement.getBoundingClientRect();
        const fraction = Number(document.activeElement.value) < 50 ? 0.8 : 0.2;
        return { x: rect.x + rect.width * fraction, y: rect.y + rect.height / 2 };
      });
      for (const type of ["mousePressed", "mouseReleased"]) await page.protocol("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
      await until(() => page.evaluate(n => Number(document.activeElement.value) !== n && document.activeElement.closest("section")?.innerText.includes(document.activeElement.value + "%"), before + 1), "pointer volume feedback");
    }
    await page.click("Practice Sessions");
    await until(() => page.evaluate(() => window.legacyHost.checkVisibility()), "same legacy host returned");
  }
  if (!baseline) {
    await page.protocol("Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 2, mobile: true });
    for (const mode of ["Free Play", "Sequences"]) {
      await page.click(mode);
      await page.waitText("Instrument volume");
      assert.equal(await replay(), null);
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('input[type=range]')].filter(el => el.checkVisibility()).every(el => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && el.labels.length === 1;
      })));
    }
  }
}
