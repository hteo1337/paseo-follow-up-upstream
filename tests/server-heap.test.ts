/**
 * The worker's young generation stays small: an idle worker otherwise lets V8 grow its semi-space step by step
 * (1 -> 64 MB), so idle RSS climbs and peaks high. Hosts that read the manifest's `serverHeap` start the worker
 * with --max-semi-space-size; older hosts ignore unknown top-level fields, so the floor stays where it is.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile("paseo-plugin.json", "utf8"));

test("the manifest caps the worker's semi-space at 8 MB and nothing else", () => {
  assert.deepEqual(manifest.serverHeap, { maxSemiSpaceMb: 8 });
});

test("the cap is a whole number inside the host's 1-64 MB range", () => {
  const { maxSemiSpaceMb } = manifest.serverHeap;
  assert.ok(Number.isInteger(maxSemiSpaceMb) && maxSemiSpaceMb >= 1 && maxSemiSpaceMb <= 64);
});
