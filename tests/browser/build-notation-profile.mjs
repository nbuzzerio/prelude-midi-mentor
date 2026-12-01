// A production build with timers around the five synchronous engraving entry points.
// The release build never imports this plugin. Run on each source revision separately.
import assert from "node:assert/strict";
import { mkdir, readdir } from "node:fs/promises";
import { build } from "vite";

const outDir = process.argv[2];
assert.match(outDir ?? "", /^\.dev\/e4-[a-zA-Z0-9-]+\/profile$/);
await mkdir(outDir, { recursive: true });
assert.equal((await readdir(outDir)).length, 0, "Choose a fresh profile output directory so Workbox sees only this build.");
const renderers = {
  "/src/lib/music/vexflow.ts": ["renderPracticeTarget", "renderSequenceTarget", "renderGrandStaffHeldNotes"],
  "/src/features/staff-builder/notation/render-staff-builder-measure.ts": ["renderStaffBuilderMeasure"],
  "/src/features/staff-builder/notation/render-staff-builder-system.ts": ["renderStaffBuilderSystem"],
};
await build({
  build: { outDir, emptyOutDir: false },
  plugins: [{ name: "time-notation-in-browser", enforce: "pre", transform(source, id) {
    const file = Object.keys(renderers).find(path => id.replaceAll("\\", "/").endsWith(path));
    if (!file) return;
    for (const name of renderers[file]) {
      const original = "export function " + name + "(";
      assert.ok(source.includes(original), name);
      source = source.replace(original, "function timed_" + name + "(")
        + `\nexport function ${name}(...args) {
          const start = performance.now();
          try { return timed_${name}(...args); }
          finally { globalThis.reportNotationTiming?.("${name}", performance.now() - start); }
        }\n`;
    }
    return { code: source, map: null };
  } }],
});
