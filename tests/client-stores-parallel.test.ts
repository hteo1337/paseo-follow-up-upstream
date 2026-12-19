import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";

/**
 * tests/client-stores.ts bundleStores runs in many test files at once (node --test, one process each). 2026-12-16, CI
 * on #921: with one shared output file, a process imported it while another had just truncated it, and three
 * feed-bandwidth tests failed with "createLiveStore is not a function". Every process gets whole stores, every time.
 */
test("bundleStores gives every parallel process whole stores", async () => {
  const root = join(import.meta.dirname, "..");
  const script = `import("./tests/client-stores.ts").then(m => m.bundleStores()).then(s => { const ok = ["createLiveStore", "createHomeExtras", "createInboxStore"].every(n => typeof s[n] === "function"); process.stdout.write(ok ? "ok" : "missing"); process.exit(0); }, e => { process.stdout.write("error " + e.message); process.exit(0); });`;
  const run = () => new Promise<string>(resolve => execFile(process.execPath, ["--import", "tsx", "-e", script], { cwd: root, timeout: 120_000 }, (_e, out) => resolve(String(out))));
  for (let round = 0; round < 3; round++) {
    const results = await Promise.all(Array.from({ length: 6 }, run));
    assert.deepEqual(results, Array(6).fill("ok"), `round ${round}: ${results.join(", ")}`);
  }
});
