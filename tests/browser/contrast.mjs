import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { installKeyboard } from "./retained-midi.mjs";

// In-page. Resolve computed OKLCH/color-mix values in Chromium's sRGB canvas.
// Paint the foreground and its background separately, applying group opacity
// after each element's children. Don't treat an unmodelled layer as opaque.
export function measure(selector, kind) {
  const el = window.control ? window.control(selector) : document.querySelector(selector);
  const style = getComputedStyle(el);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  function rgba(css) {
    if (!CSS.supports("color", css)) throw Error("Unsupported color " + css);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  }
  function over(top, bottom) {
    const a = top[3], b = bottom[3] * (1 - a);
    if (!a && !b) return [0, 0, 0, 0];
    return [...[0, 1, 2].map(i => (top[i] * a + bottom[i] * b) / (a + b)), a + b];
  }
  const property = { text: "color", border: "borderTopColor", focus: "outlineColor", fill: "fill", surface: "backgroundColor" }[kind];
  const ink = style[property];
  const outer = kind === "focus" && parseFloat(style.outlineOffset) >= 0;
  function paint(foreground) {
    let pixel = rgba(foreground ? ink : "transparent");
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (node !== el || !(outer || kind === "surface" || (kind === "border" && !foreground))) {
        if (pixel[3] < 1 && s.backgroundImage !== "none") throw Error("Layered background " + selector);
        pixel = over(pixel, rgba(s.backgroundColor));
      }
      if (s.filter.startsWith("brightness(")) {
        const factor = parseFloat(s.filter.slice(11));
        for (let i = 0; i < 3; i++) pixel[i] = Math.min(255, pixel[i] * factor);
      } else if (s.filter.startsWith("invert(")) {
        for (let i = 0; i < 3; i++) pixel[i] = 255 - pixel[i];
      } else if (s.filter !== "none") throw Error("Unsupported filter " + s.filter);
      pixel[3] *= Number(s.opacity);
    }
    if (pixel[3] < 1) throw Error("No opaque canvas for " + selector);
    return pixel.slice(0, 3).map(Math.round);
  }
  const large = parseFloat(style.fontSize) >= (Number(style.fontWeight) >= 700 ? 56 / 3 : 24);
  const inactive = el.matches(":disabled, [aria-disabled=true]");
  return { fg: paint(true), bg: paint(false), ink, required: inactive ? null : kind === "text" && !large ? 4.5 : 3,
    ...(kind === "focus" && { outline: style.outlineStyle, width: parseFloat(style.outlineWidth), visible: el.matches(":focus-visible") }),
    ...(kind === "border" && { width: parseFloat(style.borderTopWidth) }),
    ...(inactive && { opacity: style.opacity }) };
}

export function ratio(a, b) {
  const luminance = rgb => rgb.reduce((sum, byte, i) => {
    const c = byte / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

export async function verifyContrast({ tab, until, score, profile, baseline, zoom }) {
  const page = await tab();
  const { click, waitText, evaluate, protocol } = page;
  console.log("Contrast evidence:", profile);
  await protocol("Page.bringToFront");
  await page.atOrigin();
  const fixture = JSON.parse(await readFile(new URL("./fixtures/library-2.9.33.json", import.meta.url), "utf8"));
  await evaluate((piece, legacy) => {
    localStorage.setItem("prelude-app-updates-last-seen-v1", JSON.stringify({ id: "qa", sequence: 1000 }));
    localStorage.setItem("prelude-staff-builder-introduction-dismissed", "true");
    localStorage.setItem("prelude-staff-builder-library-v1", JSON.stringify({ schemaVersion: 4, pieces: [piece], practiceMetadataByPieceId: {} }));
    const library = JSON.parse(legacy);
    library.lastUsedPresetId = library.presets[0].id;
    library.presets[0].exercises[0].target.count = 1;
    library.presets[0].exercises[0].config.showTargetName = true;
    localStorage.setItem("prelude-practice-session-library-v1", JSON.stringify(library));
  }, score, fixture["prelude-practice-session-library-v1"]);
  await page.preload(installKeyboard);
  // Inspect a controlled launch, without a first-install notice covering phone actions.
  await page.navigate();
  await evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.atOrigin();
  await page.navigate();
  await evaluate(() => {
    window.control = selector => [...document.querySelectorAll(selector.startsWith("@") ? "button" : selector)]
      .find(el => el.checkVisibility() && (!selector.startsWith("@") || (el.ariaLabel ?? el.textContent.trim()) === selector.slice(1)));
  });
  const rows = [];
  const settle = () => evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished));
  });
  const ready = selector => until(() => evaluate(s => !!window.control(s), selector), selector);
  async function record(surface, selector, kind = "text", adjacent) {
    await ready(selector);
    await settle();
    const row = await evaluate(measure, selector, kind);
    if (adjacent) row.bg = (await evaluate(measure, adjacent, kind)).fg;
    // Native auto rings can paint two colours even with one computed outline.
    const manual = row.outline === "auto";
    const contrast = manual ? null : ratio(row.fg, row.bg);
    const ok = !manual && contrast >= (row.required ?? 0) && (kind !== "focus" || (row.visible && row.width >= 2 && row.outline !== "none"))
      && (kind !== "border" || row.width > 0);
    rows.push({ surface, kind, ...row, ratio: manual ? null : +contrast.toFixed(3), ok });
    console.log(ok ? " " : "!", surface, kind, contrast?.toFixed(2) ?? "native", row.fg.join(","), row.bg.join(","));
    return row;
  }
  async function shot(name) {
    await settle();
    const { data } = await protocol("Page.captureScreenshot", { format: "png" });
    await writeFile(path.join(profile, name + ".png"), Buffer.from(data, "base64"));
    return data;
  }
  // Native progress internals aren't exposed as ordinary computed backgrounds.
  async function progress() {
    await scroll(".df-progress progress");
    const [fg, bg] = await evaluate(async png => {
      const img = new Image();
      img.src = "data:image/png;base64," + png;
      await img.decode();
      const box = document.querySelector(".df-progress progress").getBoundingClientRect();
      const ctx = document.createElement("canvas").getContext("2d");
      return [.03, .7].map(f => {
        ctx.drawImage(img, -Math.floor(box.x + box.width * f), -Math.floor(box.y + box.height / 2));
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      });
    }, await shot("progress"));
    rows.push({ surface: "Daily progress", kind: "pixels", fg, bg, required: 3, ratio: +ratio(fg, bg).toFixed(3), ok: ratio(fg, bg) >= 3 });
  }
  const scroll = selector => evaluate(s => window.control(s).scrollIntoView({ block: "center", inline: "nearest" }), selector);
  const fit = async label => {
    const layout = await evaluate(() => ({
      width: innerWidth, scroll: document.documentElement.scrollWidth,
      over: [...document.querySelectorAll("main > :not(nav) button, .music-staff svg")].filter(el => el.checkVisibility()
        && el.getBoundingClientRect().right > innerWidth).map(el => el.tagName + el.textContent.trim().slice(0, 20)),
    }));
    if (layout.width < layout.scroll) console.log(label, layout);
    if (!baseline) assert.ok(layout.width >= layout.scroll, label + " page overflow");
    assert.ok(!layout.over.some(el => el.startsWith("BUTTON")), label + " controls overflow");
  };
  const size = (width, height) => protocol("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  async function staffFits(label) {
    await ready(".music-staff-freeplay .vf-notehead");
    const geometry = await evaluate(() => {
      const staff = control(".music-staff-freeplay").getBoundingClientRect();
      // Bravura's text box includes the full font ascent/descent. The engraved
      // note sits at the transformed glyph origin, not the top of that box.
      const note = control(".music-staff-freeplay .vf-notehead text");
      const anchor = new DOMPoint(note.x.baseVal[0].value, note.y.baseVal[0].value).matrixTransform(note.getScreenCTM());
      const hint = control(".practice-stage p + p")?.getBoundingClientRect();
      const top = control(".music-staff-freeplay .vf-stave").getBoundingClientRect().top;
      return { noteVisible: anchor.x >= staff.left && anchor.x < staff.right && anchor.y >= staff.top && anchor.y <= staff.bottom,
        gap: hint ? top - hint.bottom : null };
    });
    console.log(label, geometry);
    if (!baseline) assert.ok(geometry.noteVisible && (geometry.gap === null || geometry.gap >= 0), label + " staff overlap");
  }
  const move = (x, y) => protocol("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  async function states(label, selector) {
    await move(1, 1);
    const normal = await record(label + " default", selector);
    assert.ok(normal.required, label + " must be enabled");
    await scroll(selector);
    await settle();
    const point = await evaluate(s => {
      const r = window.control(s).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, selector);
    const hit = await evaluate((s, p) => window.control(s).contains(document.elementFromPoint(p.x, p.y)), selector, point);
    if (!hit && baseline && label === "Mobile entry") {
      console.log("Baseline mobile entry obscured", point);
      return;
    }
    assert.ok(hit, label + " is obscured");
    await move(point.x, point.y);
    await until(() => evaluate(s => window.control(s).matches(":hover"), selector), label + " hover");
    await record(label + " hover", selector);
    await protocol("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
    assert.ok(await evaluate(s => window.control(s).matches(":active"), selector));
    await record(label + " active", selector);
    await move(1, 1);
    await protocol("Input.dispatchMouseEvent", { type: "mouseReleased", x: 1, y: 1, button: "left", clickCount: 1 });
    // Move off and back with real Tab keys to exercise keyboard modality.
    await evaluate(s => window.control(s).focus(), selector);
    for (const modifiers of [0, 8]) for (const type of ["rawKeyDown", "keyUp"]) {
      await protocol("Input.dispatchKeyEvent", { type, modifiers, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    }
    await until(() => evaluate(s => window.control(s) === document.activeElement, selector), label + " Tab return");
    await record(label + " focus", selector);
    await record(label + " focus", selector, "focus");
  }
  async function mode(name) {
    await click(name);
    await until(() => evaluate(n => window.control("@" + n)?.ariaPressed === "true", name), name);
    await record(name + " selected", "@" + name);
    if (!baseline) assert.ok(await evaluate(n => getComputedStyle(window.control("@" + n)).textDecorationLine.includes("underline"), name), name);
  }
  const notes = (...pitches) => evaluate(ns => {
    for (const n of ns) { keyboard.note(n, true); keyboard.note(n, false); }
  }, pitches);
  await size(1440, 900);
  await waitText("Currently held notes");
  console.log(await evaluate(() => [navigator.userAgent, innerWidth, innerHeight, devicePixelRatio]));
  if (zoom) {
    assert.equal(await evaluate(() => devicePixelRatio), 2);
    await fit("Zoom");
    await states("Zoom MIDI", "@Connect MIDI");
    await shot("zoom-midi");
    await click("Connect MIDI");
    await waitText("Legacy QA keys");
    await evaluate(() => keyboard.note(60, true));
    await scroll(".music-staff-freeplay");
    await staffFits("Zoom");
    await shot("zoom-staff");
    await evaluate(() => keyboard.note(60, false));
    await mode("Daily Fundamentals");
    await states("Zoom begin", "@Begin Daily Fundamentals");
    await fit("Zoom daily");
    await shot("zoom-daily");
  } else {
    await states("Free Play selected", "@Free Play");
    await record("Mode selected", "@Free Play", "border");
    await states("Mode unselected", "@Flashcards");
    await record("Version", ".prelude-mode-nav span[title]");
    await record("Free Play hint", ".practice-stage p + p");
    await shot("free-play");
    await states("Connect MIDI", "@Connect MIDI");
    await record("Key selector", "main select", "border");
    await record("Volume help", "main p.text-xs");
    await record("Focus Staff", "@Focus Staff", "border");
    await click("Focus Staff");
    await states("Focused exit", "@Exit Focus Staff");
    await click("Exit Focus Staff");
    await click("Connect MIDI");
    await waitText("Legacy QA keys");
    await record("MIDI connected", "@Legacy QA keys");
    await evaluate(() => keyboard.note(60, true));
    await ready('.piano-keyboard [aria-pressed="true"]');
    if (!baseline) assert.ok(await evaluate(() => getComputedStyle(window.control('.piano-keyboard [aria-pressed="true"]'), "::after").content !== "none"));
    await shot("held");
    for (const [w, h] of [[1440,900], [1366,768], [768,1024], [390,844], [320,844]]) {
      await size(w, h);
      await evaluate(() => window.scrollTo(0, 0));
      await shot("free-" + w);
      await fit("Free " + w);
      await staffFits("Free " + w);
      if (w === 390) {
        await states("Mobile entry", "@Mobile Play");
        await click("Mobile Play");
        await states("Mobile exit", "@Exit Mobile Play");
        await staffFits("Mobile Play");
        await shot("mobile-play");
        await click("Exit Mobile Play");
      }
    }
    await evaluate(() => keyboard.note(60, false));
    await size(1440, 900);
    await mode("Flashcards");
    await record("Stats on white", ".flashcard-stats p");
    await record("Flashcards legend", "fieldset legend");
    const on = 'fieldset button[aria-pressed="true"]', off = 'fieldset button[aria-pressed="false"]';
    await states("Selected setting", on);
    await record("Selected setting", on, "border");
    await record("Unselected setting", off);
    await record("Unselected setting", off, "border");
    if (!baseline) assert.ok(await evaluate((yes, no) => getComputedStyle(control(yes)).textDecorationLine === "underline"
      && getComputedStyle(control(no)).textDecorationLine === "none", on, off));
    await shot("settings");
    await mode("Sequences");
    await record("Sequence selected", on, "border");
    await record("Sequence legend", "fieldset legend");
    await record("Sequence active", ".sequence-notation .vf-notehead text", "fill");
    await record("Sequence inactive", ".sequence-notation .vf-stavenote + .vf-stavenote .vf-notehead text", "fill");
    await shot("sequences");
    await mode("Ear Training");
    await states("Play prompt", "@Play Prompt");
    await record("Ear statistics", '[aria-label="Ear Training session statistics"] p');
    await shot("ear");
    await mode("Melody");
    await waitText("Continuous Practice");
    await evaluate(() => {
      const option = [...document.querySelectorAll("label")].find(el => el.textContent.includes("Continuous Practice")).control;
      if (!option.checked) option.click();
    });
    await states("Melody count-in", "@Ready — Begin Count-in");
    await shot("melody");
    // Let the real first phrase elapse in silence. Missed note outlines
    // are on light paper, unlike the corresponding legend on the dark UI.
    for (const type of ["rawKeyDown", "keyUp"]) await protocol("Input.dispatchKeyEvent",
      { type, key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await waitText("Count-in");
    await waitText("Try Another");
    await record("Pitch score", ".melody-results-grid article strong");
    await record("Movement score", ".melody-results-grid article:nth-child(2) strong");
    await record("Timing score", ".melody-results-grid article:nth-child(3) strong");
    await record("Missed legend", ".melody-result-swatch-missed", "border");
    await record("Missed on paper", '[data-highlight-status="missed"]', "border");
    await states("Try Another", "@Try Another");
    await shot("melody-result");
    await click("Try Another");
    await waitText("Count-in");
    await click("Stop Playing");
    await waitText("Needs pitch review");
    await record("Review filter", '.melody-review-trial button[aria-pressed="true"]', "border");
    await click("Needs pitch review");
    await scroll("@Needs pitch review");
    await record("Needs review", "@Needs pitch review");
    if (!baseline) assert.ok(await evaluate(() => control("@Needs pitch review").ariaPressed === "true"
      && getComputedStyle(control("@Needs pitch review")).textDecorationLine === "underline"));
    await shot("melody-filter");
    await mode("Chromatic Tuner");
    await record("Tuner start", "@Start Listening");
    await mode("MIDI Diagnostic");
    await record("Copy capture", "@Copy Capture");
    await record("Diagnostic view", "@Musical Events");
    await mode("Staff Builder");
    await record("Staff field", ".staff-builder-input", "border");
    await states("Create Piece", "@Create Piece");
    await click("About Staff Builder");
    await states("Staff introduction", "@Begin");
    await shot("staff-dialog");
    await click("Begin");
    await mode("Piano Rolodex");
    await waitText("Filter passages");
    await evaluate(() => [...document.querySelectorAll("summary")].find(s => s.textContent === "Filter passages").click());
    await record("Rolodex filter", "details select");
    await record("Rolodex filter", "details select", "border");
    await mode("Piece Library");
    await states("Library practice", "@Practice Writer study");
    await click("Practice Writer study");
    await states("Piece Practice", "@Start Practice");
    await evaluate(() => [...document.querySelectorAll("label")].find(l => l.textContent.trim() === "Continuous tempo").control.click());
    await ready('select:has(option[value="legacy-keys"])');
    await evaluate(() => {
      const select = document.querySelector('option[value="legacy-keys"]').parentElement;
      select.value = "legacy-keys";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await states("Continuous tempo", "@Prepare Range");
    await click("Exit Piece Practice");
    await mode("Improv");
    await waitText("Create collection");
    await evaluate(() => {
      const field = document.querySelector(".improv-workspace form input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "Evening");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Create collection");
    await waitText("New collection");
    await evaluate(() => {
      const select = document.querySelector('option[value="legacy-keys"]').parentElement;
      select.value = "legacy-keys";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await until(() => evaluate(() => !window.control("@Start Take").disabled), "enabled take");
    await states("Improv take", "@Start Take");
    await mode("Practice Sessions");
    await click("Import Weekly Program");
    const disabled = await record("Weekly save disabled", "@Save program");
    assert.ok(!disabled.required && Number(disabled.opacity) < 1);
    await evaluate(() => {
      const text = JSON.stringify({ format: "prelude-weekly-practice", schemaVersion: 2, programId: "contrast", revision: 1,
        title: "Contrast study", instructions: "Read notes.", week: { startsOn: "sunday", datePolicy: "local-at-attempt-start" },
        exercises: [{ id: "notes", type: "note-recognition", label: "Read notes", staff: "treble", noteCategories: ["naturals"], showTargetName: true, target: { correctAnswers: 2 } }],
        suggestedRotation: [{ day: "monday", exerciseIds: ["notes"] }] });
      const field = document.querySelector("dialog textarea");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Validate and preview");
    await waitText("Contrast study");
    await states("Weekly save", "@Save program");
    await shot("weekly-modal");
    await click("Save program");
    await click("Contrast study · Revision 1");
    await states("Weekly practice", "@Practice current revision");
    await evaluate(() => { document.querySelector('[aria-label="Selected preset"]').closest("details").open = true; });
    await record("Legacy preset", 'button[aria-current="page"]', "border");
    await states("Legacy start", "@Start Practice");
    await click("Start Practice");
    await ready(".flashcard-practice-stage .music-staff svg");
    await notes(await evaluate(() => targetPitch()));
    await states("Legacy completion", "@Finish Session");
    await shot("legacy-completion");
    await click("Finish Session");
    await click("Back to Practice Sessions");
    await mode("Daily Fundamentals");
    await states("Daily begin", "@Begin Daily Fundamentals");
    await shot("daily");
    await click("Begin Daily Fundamentals");
    await waitText("Play the dark note.");
    await record("Daily exercise track", '.df-track [data-reached="true"]', "surface", '.df-track [data-reached="false"]');
    await record("Daily elapsed", ".df-progress span");
    await record("Daily active", ".df-target .vf-notehead text", "fill");
    await record("Daily inactive", ".df-target .vf-stavenote + .vf-stavenote .vf-notehead text", "fill");
    await notes(61);
    await waitText("Try that target again.");
    await record("Daily correction", ".df-accuracy p");
    await notes(60);
    await waitText("1 of 15 notes");
    await progress();
    for (const [w, h] of [[1440,900], [1366,768], [768,1024], [390,844], [320,844]]) {
      await size(w, h);
      await scroll(".df-target");
      await shot("daily-" + w);
      await fit("Daily " + w);
    }
    await size(1366, 768);
    for (const n of [62,64,65,67,69,71,72,71,69,67,65,64,62,60]) await notes(n);
    await states("Daily next", "@Next exercise");
    await click("Next exercise");
    await waitText("0 of 10 notes");
    for (const n of [60,64,62,65,64,67,65,62,60,64]) await notes(n);
    await click("Next exercise");
    await waitText("0 of 4 chords");
    await notes(60,64,68);
    await waitText("Try that target again.");
    await record("Chord correction", ".df-accuracy p");
    await notes(60,64,67);
    await waitText("1 of 4 chords");
    await record("Chord correct", ".df-accuracy p");
    await shot("chord");
    await click("End session early");
    await record("Daily end", "@End and review");
    await click("End and review");
    await record("Daily outcome", ".df-list strong");
    await record("Daily summary", ".df-evidence");
    await shot("summary");
  }
  await writeFile(path.join(profile, "contrast.json"), JSON.stringify(rows, null, 2));
  const failures = rows.filter(r => !r.ok);
  console.log(rows.length, "samples,", failures.length, "failures or native rings for inspection");
  if (!baseline) assert.deepEqual(failures, []);
}
