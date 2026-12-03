import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

async function press(page, key, modifiers = 0) {
  const code = { Tab: 9, Escape: 27, " ": 32 }[key];
  for (const type of ["rawKeyDown", "keyUp"]) {
    await page.protocol("Input.dispatchKeyEvent", { type, key, code: key === " " ? "Space" : key, modifiers, windowsVirtualKeyCode: code });
  }
}

async function verifyNativeNesting(tab, until) {
  const [bundle] = await build({
    configFile: false, logLevel: "error", define: { "process.env.NODE_ENV": '"production"' },
    resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
    build: { write: false, lib: { entry: fileURLToPath(new URL("./fixtures/nested-dialogs.tsx", import.meta.url)), name: "DialogFixture", formats: ["iife"] } },
  });
  const page = await tab();
  try {
    await page.protocol("Page.bringToFront", {});
    await page.evaluate(source => {
      const script = document.createElement("script");
      script.textContent = source;
      document.head.append(script);
    }, bundle.output[0].code);
    await until(() => page.evaluate(() => {
      const opener = document.querySelector("main > button");
      opener?.focus();
      return !!opener;
    }), "nested dialog fixture");
    const active = () => page.evaluate(() => document.activeElement.textContent);
    await press(page, " ");
    assert.equal(await active(), "Parent options");
    await press(page, "Tab");
    assert.equal(await active(), "Open child");
    await press(page, " ");
    assert.equal(await active(), "Child options");
    const references = await page.evaluate(() => [...document.querySelectorAll("dialog:modal")].map(dialog =>
      ["aria-labelledby", "aria-describedby"].map(attr => {
        const id = dialog.getAttribute(attr), element = document.getElementById(id);
        return { id, text: element?.textContent, local: element?.closest("dialog") === dialog };
      })));
    assert.deepEqual(references.map(pair => pair.map(ref => ref.text)), [["Parent options", "Parent description"], ["Child options", "Child description"]]);
    assert.ok(references.flat().every(ref => ref.local));
    assert.equal(new Set(references.flat().map(ref => ref.id)).size, 4);
    await press(page, "Tab", 8);
    assert.equal(await active(), "Close child");
    await press(page, "Escape");
    assert.equal(await page.evaluate(() => document.querySelectorAll("dialog:modal").length), 1);
    assert.equal(await active(), "Open child");
    await press(page, "Escape");
    assert.equal(await page.evaluate(() => document.querySelectorAll("dialog:modal").length), 0);
    assert.equal(await active(), "Open parent");
    console.log("Two native modal layers had four distinct local references. Each Escape restored its immediate opener.");
  } finally { await page.close(); }
}

export async function verifyReportDialogs({ tab, until, score, baseline }) {
  const page = await tab();
  const { evaluate, protocol, click, waitText } = page;
  console.log((await protocol("Browser.getVersion", {})).product);
  await protocol("Page.bringToFront", {});
  const key = (key, modifiers) => press(page, key, modifiers);
  const open = async label => {
    await until(() => evaluate(name => {
      const scope = document.querySelector("dialog:modal") ?? document;
      const button = [...scope.querySelectorAll("button")].find(el => !el.disabled && el.checkVisibility() &&
        (el.getAttribute("aria-label") === name || el.textContent.trim() === name));
      button?.focus();
      return !!button && document.activeElement === button;
    }, label), label);
    await key(" ");
  };
  const focus = () => evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent.trim());
  const inside = () => evaluate(() => !!document.activeElement?.closest('[role="dialog"],dialog'));
  const fits = () => evaluate(() => {
    const d = document.querySelector("dialog:modal");
    const r = d.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && d.scrollWidth <= d.clientWidth + 1;
  });
  const study = "Study View " + score.title, print = "Print / Save PDF", download = "Download " + score.title;
  await page.atOrigin();
  const legacy = JSON.parse(await readFile(new URL("./fixtures/library-2.9.33.json", import.meta.url), "utf8"));
  const presetLibrary = JSON.parse(legacy["prelude-practice-session-library-v1"]);
  presetLibrary.presets[0].exercises[0].target.count = 1;
  presetLibrary.presets[0].exercises[0].config.showTargetName = true;
  await evaluate((piece, presets) => {
    localStorage.setItem("prelude-practice-session-library-v1", presets);
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
    localStorage.setItem("prelude-staff-builder-library-v1", JSON.stringify({ schemaVersion: 4, pieces: [piece], practiceMetadataByPieceId: {} }));
  }, score, JSON.stringify(presetLibrary));
  await page.navigate();
  await click("Staff Builder");
  for (const [width, height, font = 100] of [[1280, 800], [768, 1024], [320, 360], [640, 320, 200]]) {
    await protocol("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await evaluate(percent => { document.documentElement.style.fontSize = percent + "%"; }, font);
    await open(study);
    await open(print);
    await waitText("Measures to print");
    if (baseline) {
      assert.equal(await inside(), false, "baseline focus stays behind print options");
      await key("Escape");
      await until(async () => !(await page.visible("Exit Study View")), "baseline Escape closes Study View");
      await until(async () => await focus() === study, "baseline library focus after leaving Study View");
      console.log("2.9.34: Print opened with focus on the background; Escape exited Study View.");
      break;
    }
    assert.equal(await evaluate(() => document.activeElement.tagName), "H2");
    assert.ok(await evaluate(() => !!document.querySelector("dialog:modal")));
    const { nodes } = await protocol("Accessibility.getFullAXTree", {});
    assert.ok(nodes.some(node => !node.ignored && node.role.value === "dialog" && node.name.value === print &&
      node.description?.value && node.properties.some(property => property.name === "modal" && property.value.value === true)));
    assert.ok(!nodes.some(node => !node.ignored && node.name?.value === "Exit Study View"));
    // Even explicit programmatic focus cannot reach the lower layer.
    await evaluate(() => [...document.querySelectorAll("button")].find(b => b.textContent === "Exit Study View").focus());
    assert.ok(await inside());
    if (width === 1280) {
      const point = await evaluate(() => {
        const exit = [...document.querySelectorAll("button")].find(b => b.textContent === "Exit Study View").getBoundingClientRect();
        return { x: exit.x + exit.width / 2, y: exit.y + exit.height / 2 };
      });
      for (const type of ["mousePressed", "mouseReleased"]) {
        await protocol("Input.dispatchMouseEvent", { ...point, type, button: "left", clickCount: 1 });
      }
      assert.ok(await page.visible("Exit Study View"));
      assert.ok(await evaluate(() => !!document.querySelector("dialog:modal")));
      await evaluate(() => document.querySelector("dialog:modal h2").focus());
    }
    await key("Tab", 8);
    assert.equal(await focus(), "Cancel");
    assert.ok(await evaluate(() => {
      const d = document.querySelector("dialog:modal"), r = d.getBoundingClientRect(), b = document.activeElement.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 &&
        d.scrollWidth <= d.clientWidth + 1 && b.bottom <= r.bottom + 1 && b.top >= r.top;
    }), "Cancel is visible and the panel fits");
    if (font === 200) assert.ok(await evaluate(() => document.querySelector("dialog:modal").scrollTop > 0), "Tab brought the last action into view by scrolling the dialog");
    for (let i = 0; i < 12; i++) { await key("Tab"); assert.ok(await inside()); }
    await key("Escape");
    assert.equal(await focus(), print);
    assert.ok(await page.visible("Exit Study View"));
    await key("Escape");
    await until(async () => await focus() === study, "Study View opener restored");
    console.log(width + "x" + height + ": heading, modal inertness, Tab loop, scrolled actions, nested Escape and focus return passed.");
  }
  await evaluate(() => { document.documentElement.style.fontSize = ""; });
  if (!baseline) {
    await protocol("Emulation.setDeviceMetricsOverride", { width: 320, height: 568, deviceScaleFactor: 1, mobile: false });
    await open("Print / PDF " + score.title);
    await waitText("Measures to print");
    await key("Escape");
    assert.equal(await focus(), "Print / PDF " + score.title);
    for (let i = 0; i < 2; i++) {
      await open(download);
      assert.ok(await fits(), "filename controls fit at 320px");
      assert.ok(await evaluate(() => document.activeElement.labels?.[0]?.textContent === "Name"));
      await key("Escape");
      assert.equal(await focus(), download);
    }
    await open(download);
    await evaluate(() => {
      window.originalDownloadClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = () => { throw Error("test delivery failure"); };
    });
    await open("Download");
    await waitText("Prelude could not request this download.");
    assert.ok(await inside());
    await evaluate(() => { HTMLAnchorElement.prototype.click = window.originalDownloadClick; });
    await open("Download");
    await waitText("Download requested:");
    assert.equal(await focus(), download);
  }
  await open("Practice " + score.title);
  await click("Start Practice");
  await click("End Practice Early");
  await waitText("Early-stop result saved.");
  await open("Generate Report");
  await waitText("Report scope");
  await key("Tab", 8);
  if (baseline) {
    assert.equal(await inside(), false, "2.9.34 backwards Tab leaves the report from its heading");
    console.log("2.9.34: Shift+Tab from the Piece Practice report heading moved to the page behind it.");
    return;
  }
  assert.ok(await fits(), "early-stop report fits at 320px");
  assert.equal(await focus(), "Cancel");
  await key("Escape");
  assert.equal(await focus(), "Generate Report");
  await evaluate(() => {
    window.printTitles = [];
    const print = window.print.bind(window);
    window.print = () => { window.printTitles.push(document.title); print(); };
  });
  await evaluate(() => localStorage.setItem("prelude-repertoire-print-appearance-v1", "ink-saver"));
  async function checkReportPaper(selector) {
    await protocol("Emulation.setEmulatedMedia", { media: "print" });
    try {
      const colors = await evaluate(css => {
        const report = document.querySelector(css);
        return [getComputedStyle(report).backgroundColor, getComputedStyle(report.querySelector("h1")).color];
      }, selector);
      assert.deepEqual(colors, ["rgb(255, 255, 255)", "rgb(0, 0, 0)"]);
    } finally {
      await protocol("Emulation.setEmulatedMedia", { media: "" });
    }
  }
  for (let i = 0; i < 2; i++) {
    await open("Generate Report");
    await open(print);
    try {
      await until(() => evaluate(count => window.printTitles.length === count, i + 1), "native print call");
      if (i === 1) await checkReportPaper(".piece-practice-report-document");
      // Headless print can return without a preview or afterprint. Resume via
      // ordinary input routed to the app, as a user returning to it would.
      for (const type of ["rawKeyDown", "keyUp"]) await protocol("Input.dispatchKeyEvent", { type, key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 });
      await until(() => evaluate(count => window.printTitles.length === count && !document.querySelector(".piece-practice-report-document"), i + 1), "native print and cleanup");
    } catch (error) {
      console.error(await evaluate(() => ({ titles: window.printTitles, active: document.activeElement?.outerHTML.slice(0, 260), printDocument: !!document.querySelector(".piece-practice-report-document") })));
      throw error;
    }
    assert.equal(await focus(), "Generate Report");
  }
  const titles = await evaluate(() => window.printTitles);
  assert.equal(titles[0], titles[1]);
  assert.equal(titles[0], "writer_study_001_early_stop_msgr_01");
  await evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await open("Copy Report");
  await waitText("Copy the selected report below manually.");
  assert.ok(await evaluate(() => {
    const area = document.activeElement;
    return area instanceof HTMLTextAreaElement && area.selectionStart === 0 && area.selectionEnd === area.value.length && /measure 1/i.test(area.value);
  }));
  await click("Practice Sessions");
  await until(() => evaluate(() => {
    const details = [...document.querySelectorAll("details")].find(el => el.querySelector("summary")?.textContent.includes("Legacy Practice Sessions"));
    if (details) details.open = true;
    return !!details;
  }), "legacy presets");
  await click("New Practice Session");
  await click("Start Practice");
  await until(() => evaluate(() => {
    const target = [...document.querySelectorAll(".flashcard-practice-stage p")].map(p => p.textContent.trim()).find(t => /^[A-G]\d$/.test(t));
    if (!target) return false;
    const pitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[target[0]] + 12 * (Number(target.slice(1)) + 1);
    const button = document.querySelector(`button[aria-label="${target[0]}, MIDI ${pitch}"]`);
    button?.focus();
    return !!button;
  }), "displayed legacy exercise target on the virtual keyboard");
  await key(" ");
  await waitText("Practice Complete");
  for (let i = 0; i < 2; i++) {
    await key("Escape");
    assert.equal(await focus(), "Finish Session");
    assert.ok(await evaluate(() => !!document.querySelector("dialog:modal")));
  }
  await open("Finish Session");
  await open("Generate Report");
  await key("Tab", 8);
  assert.equal(await focus(), "Cancel");
  await key("Tab");
  assert.equal(await evaluate(() => document.activeElement.labels[0].textContent), "Session summary");
  await key("Escape");
  assert.equal(await focus(), "Generate Report");
  await open("Generate Report");
  await open("Generate printable report");
  await until(() => evaluate(() => window.printTitles.length === 3), "legacy native print call");
  await checkReportPaper(".practice-session-print-document");
  for (const type of ["rawKeyDown", "keyUp"]) await protocol("Input.dispatchKeyEvent", { type, key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 });
  await until(() => evaluate(() => !document.querySelector(".practice-session-print-document")), "legacy print cleanup");
  assert.equal(await focus(), "Generate Report");
  await open("Settings");
  // Hold only the picker promise. Focus, close requests and the owner's busy state are native application behavior.
  await evaluate(() => {
    window.showDirectoryPicker = () => new Promise((resolve, reject) => {
      window.finishFolderChoice = () => reject(new DOMException("Canceled in picker", "AbortError"));
    });
  });
  await open("Choose Preferred Folder");
  const busy = () => evaluate(() => !!document.querySelector("dialog:modal") &&
    [...document.querySelectorAll("dialog button")].some(b => b.textContent === "Close Settings" && b.disabled));
  assert.ok(await busy());
  await key("Escape");
  assert.ok(await busy());
  await evaluate(() => document.querySelector("dialog:modal").requestClose());
  assert.ok(await busy());
  await evaluate(() => window.finishFolderChoice());
  await waitText("Folder selection canceled.");
  await key("Escape");
  assert.equal(await focus(), "Settings");
  console.log("Mandatory Practice Complete and pending export-folder choice survived Escape. The picker settled before Settings closed.");
  await verifyNativeNesting(tab, until);
  console.log("Legacy Practice Sessions report heading, first and last controls and return focus passed.");
  console.log("Library print, canceled/failed/retried download, early-stop report, repeated print and selected clipboard fallback passed.");
}
