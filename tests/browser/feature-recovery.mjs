import assert from "node:assert/strict";
import { databaseRows, holdTransactions, piecesKey, primaryKey, setLegacyFixture } from "./library-migration.mjs";

export async function verifyFeatureRecovery({ tab, until, score, baseline, setImprovFault, goOffline }) {
  for (const fault of ["import", "missing", "render"]) {
    const page = await tab();
    await page.atOrigin();
    await setLegacyFixture(page, { [piecesKey]: JSON.stringify({ schemaVersion: 4, pieces: [score], practiceMetadataByPieceId: {} }) });
    await page.preload(() => Object.defineProperty(navigator, "serviceWorker", { value: undefined }));
    await page.protocol("Page.bringToFront", {});
    await page.protocol("Network.enable", {});
    await page.protocol("Network.setCacheDisabled", { cacheDisabled: true });
    if (fault === "import") await page.protocol("Network.setBlockedURLs", { urls: ["*improv-workspace-*.js"] });
    else setImprovFault(fault);
    await page.navigate();
    await page.click("Practice Sessions");
    await page.waitText("Legacy Practice Sessions (V1)");
    await page.evaluate(() => { [...document.querySelectorAll("summary")].find(el => el.textContent === "Legacy Practice Sessions (V1)").click(); });
    await page.click("New Preset");
    await page.waitText("Unsaved changes");
    if (fault === "render") {
      await page.evaluate(() => {
        const noteRecognition = [...document.querySelectorAll('[aria-label="Selected preset"] button strong')].find(el => el.textContent === "Note Recognition");
        noteRecognition.closest("button").click();
      });
      await page.evaluate(() => {
        const target = document.querySelector('[aria-label="Selected preset"] input[type="number"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(target, "2");
        target.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.click("Start Practice");
      await until(() => page.evaluate(() => {
        window.originalExercise = document.querySelector('[aria-label="Active Practice Session"]');
        return !!window.originalExercise;
      }), "retained live exercise");
    }
    await page.evaluate(() => { window.failImprovRender = true; window.originalDocument = document; });
    if (fault === "import") await page.protocol("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.click("Improv");
    if (baseline) {
      await until(() => page.evaluate(() => !document.querySelector("#root").childElementCount), "empty application root");
      console.log("2.9.36", fault, "failure removed the navigation and the unsaved preset editor.");
    } else {
      await page.waitText("Improv encountered an error");
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Improv encountered an error");
      const fallback = await page.evaluate(() => document.body.innerText);
      if (fault === "import") assert.match(fallback, /could not load this feature offline/i);
      else if (fault === "missing") assert.match(fallback, /version’s files are no longer available/);
      else assert.doesNotMatch(fallback, /could not load/i);
      const press = async (key, code, windowsVirtualKeyCode) => {
        for (const type of ["rawKeyDown", "keyUp"])
          await page.protocol("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode });
      };
      await press("Tab", "Tab", 9);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Retry");
      await press(" ", "Space", 32);
      await until(() => page.evaluate(() => document.activeElement.textContent === "Improv encountered an error"), "repeat failure with focus");
      if (fault === "render") {
        await page.evaluate(() => { window.failImprovRender = false; });
        await page.click("Retry");
        await page.waitText("Its MIDI input remains with that session.");
      } else {
        const freshLink = await page.evaluate(() => {
          const link = [...document.links].find(el => el.textContent === "Open Prelude in a new tab");
          return link && [link.target, link.href === location.href];
        });
        assert.deepEqual(freshLink, ["_blank", true]);
        setImprovFault(null);
        const fresh = await tab();
        await fresh.preload(() => Object.defineProperty(navigator, "serviceWorker", { value: undefined }));
        await fresh.navigate(); await fresh.click("Improv"); await fresh.waitText("Play first. Explore details second.");
        await fresh.close();
        if (fault === "missing") await page.click("Return to Free Play");
        else {
          await page.protocol("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
          await page.protocol("Network.setBlockedURLs", { urls: [] });
          await page.click("Retry");
          await page.waitText("Play first. Explore details second.");
          console.log("A fresh document could load the feature independently. Reconnecting restored the original tab on Retry.");
        }
      }
      await page.click("Practice Sessions");
      if (fault === "render") {
        assert.ok(await page.evaluate(() => window.originalExercise.isConnected && window.originalExercise.checkVisibility()));
        await page.click("End Session");
        await page.click("Back to Practice Sessions");
        await page.evaluate(() => { [...document.querySelectorAll("summary")].find(el => el.textContent === "Legacy Practice Sessions (V1)").parentElement.open = true; });
      }
      await page.waitText("Unsaved changes");
      assert.equal(await page.evaluate(() => document.querySelector('[aria-label="Selected preset"] input').value), "New Practice Session");
      assert.equal(await page.evaluate(() => document === window.originalDocument), true);
      console.log(fault, "failure contained. The retained unsaved preset survived retry and navigation.");
    }
    await page.close();
    setImprovFault(null);
  }
  if (baseline) return;
  const reader = await tab(), editor = await tab();
  await reader.atOrigin();
  await editor.preload(() => Object.defineProperty(navigator, "serviceWorker", { value: undefined }));
  await editor.protocol("Network.enable", {});
  await editor.protocol("Network.setBlockedURLs", { urls: ["*staff-builder-study-view-*.js"] });
  await editor.protocol("Page.bringToFront", {});
  await editor.navigate();
  await editor.click("Piece Library");
  await editor.click("Edit " + score.title + " in Staff Builder");
  await until(() => editor.evaluate(() => !!document.getElementById("staff-builder-workspace-title")), "score editor");
  await holdTransactions(reader, until);
  try {
    await editor.click("Insert Measure After Measure 1");
    await editor.waitText("Saving draft");
    await editor.click("Study View");
    await editor.waitText("Study View encountered an error");
    await editor.click("Free Play");
    assert.ok(await editor.visible("Study View encountered an error"), "pending edit still guards navigation");
    await editor.click("Return to score");
    await until(() => editor.evaluate(() => document.activeElement.textContent === "Study View"), "editor focus restoration");
  } finally { await reader.evaluate(() => { window.releaseLibrary = true; }); }
  await until(async () => {
    const raw = (await reader.evaluate(databaseRows))[primaryKey];
    return raw && JSON.parse(raw).score.id === score.id && JSON.parse(raw).score.measures.length === 2;
  }, "edited recovery draft committed to IndexedDB");
  await editor.close();
  console.log("A pending score edit survived a Study View failure, retained its navigation guard and committed its two-measure draft.");
  const online = await tab();
  await online.navigate();
  await online.evaluate(async () => { await navigator.serviceWorker.ready; });
  goOffline();
  const offline = await tab();
  await offline.protocol("Network.enable", {});
  await offline.protocol("Network.setCacheDisabled", { cacheDisabled: true });
  await offline.navigate();
  assert.ok(await offline.evaluate(() => !!navigator.serviceWorker.controller));
  await offline.click("Improv");
  await offline.waitText("Play first. Explore details second.");
  console.log("Offline cold document loaded the cached application and Improv chunk.");
}
