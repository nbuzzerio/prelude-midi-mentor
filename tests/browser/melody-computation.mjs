// Run in each source root with the same fixture. Hashing is outside the timing window.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "vite";

const [directory, referencePath] = process.argv.slice(2);
assert.match(directory ?? "", /^\.dev\/e10-[\w-]+$/);
const bundled = await build({ configFile: false, logLevel: "silent", resolve: { alias: { "@": path.resolve("src") } },
  build: { write: false, lib: { entry: "tests/browser/fixtures/melody-streams.mjs", formats: ["es"] }, minify: true } });
const code = (Array.isArray(bundled) ? bundled[0] : bundled).output.find(item => item.type === "chunk").code;
const { sampleMelody } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const golden = JSON.parse(await readFile(new URL("./fixtures/melody-2.9.41-reference.json", import.meta.url), "utf8"));
const reference = referencePath ? JSON.parse(await readFile(referencePath, "utf8")) : null;
const results = {};
for (const workload of ["ordinary", "mixed", "silence", 100, 1000, 5000, 10000, 20000]) {
  const times = [];
  let signature;
  for (let i = 0; i <= 5; i++) {
    global.gc?.();
    const sample = sampleMelody(workload);
    if (i === 0) {
      signature = Object.fromEntries(Object.entries(sample.evidence).map(([key, value]) =>
        [key, createHash("sha256").update(JSON.stringify(value)).digest("hex")]));
      assert.deepEqual(signature, golden[workload], `2.9.41 ${workload}`);
      if (reference) assert.deepEqual(signature, reference[workload].signature, String(workload));
      if (typeof workload === "number") assert.equal(sample.evidence.attacks.length, workload);
      results[workload] = { expected: sample.expected, accepted: sample.evidence.attacks.length, signature, times };
    } else times.push(sample.times);
  }
}
await mkdir(directory, { recursive: true });
const output = path.join(directory, "computation.json");
await writeFile(output, JSON.stringify(results, null, 2));
console.log("Melody computation:", output);
