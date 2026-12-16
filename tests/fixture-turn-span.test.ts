// The fixture provider's scripted turns span a plausible time under the shot clock, so no render reads
// "Worked for 0s" (scripts/fixture-provider.ts spanTurn, #868). Outside renders it does nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileTempDir } from "./support/store-temp-dir";
import { FIXTURE_TURN_SECONDS, spanTurn } from "../scripts/fixture-provider";

const dir = fileTempDir("fixture-turn-span-");

test("under the shot clock, a scripted turn moves it on by FIXTURE_TURN_SECONDS before its last item", async () => {
  const file = join(dir, "clock.json");
  const real = Date.now();
  await writeFile(file, JSON.stringify({ fake: 1_000_000, real, rate: 0.001 }));
  process.env.FOLLOW_SHOTS_CLOCK = file;
  try { await spanTurn(); } finally { delete process.env.FOLLOW_SHOTS_CLOCK; }
  const after = JSON.parse(await readFile(file, "utf8"));
  const moved = after.fake - 1_000_000;
  assert.ok(moved >= FIXTURE_TURN_SECONDS * 1000 && moved < FIXTURE_TURN_SECONDS * 1000 + 50, `moved ${moved} ms`);
  assert.equal(after.rate, 0.001, "keeps the clock's rate");
  assert.ok(after.real >= real, "re-anchors on real time");
});

test("outside renders (no shot clock) it changes nothing and returns at once", async () => {
  delete process.env.FOLLOW_SHOTS_CLOCK;
  const t = Date.now(); await spanTurn();
  assert.ok(Date.now() - t < 50);
});
