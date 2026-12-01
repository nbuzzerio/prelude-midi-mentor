// The ordinary release build has no fixture or profiling hooks.
import assert from "node:assert/strict";
import { mkdir, readdir } from "node:fs/promises";
import { build } from "vite";

const outDir = process.argv[2];
assert.match(outDir ?? "", /^\.dev\/e5-[\w-]+\/profile$/);
await mkdir(outDir, { recursive: true });
assert.equal((await readdir(outDir)).length, 0, "Choose a fresh output directory.");
const measured = [
  ["practice-program-attempt.ts", "parseProgramHistoryRecord"],
  ["rolodex-model.ts", "parseEntry"],
];
await build({
  build: { outDir, emptyOutDir: false },
  plugins: [{ name: "measure-history", enforce: "pre", transform(source, id) {
    if (id.endsWith("/src/main.tsx")) return source + '\nimport "/tests/browser/fixtures/history-profile.mjs";';
    for (const [file, name] of measured) {
      if (!id.endsWith("/" + file)) continue;
      const declaration = "export function " + name + "(";
      assert.ok(source.includes(declaration), name);
      return source.replace(declaration, "function original_" + name + "(")
        + "\nexport function " + name + "(...args) { const p = globalThis.historyMeasurement; if (!p) return original_" + name + "(...args);"
        + " const start = performance.now(); try { return original_" + name + "(...args); } finally { p.validations++; p.validationMs += performance.now()-start; } }";
    }
  } }],
});
