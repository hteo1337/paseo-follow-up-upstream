import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as b from "../scripts/scale-budget.mjs";

/**
 * incomplete-reads-more (2026-12-18, #1009): a base read out of phase left the same-runner round 1 pair of 2. The round
 * called it incomplete and let the PR's own over-budget reading stand, so the PR failed although every pair it could
 * read put the head under its base. An incomplete round reads another base/head batch, as a split one does, and is
 * incomplete (failing) only once it is out of reads. Numbers are invented in the shape of that run.
 */
type Tree = "base" | "head";
const read = (tree: Tree, idleMb: number, inPhase = true) => ({ tree, idleMb, peakMb: 240, inPhase });
const MAX_READS = 2 * b.SPLIT_PAIRS;

test("incomplete-reads-more: one base out of phase reads another batch, and a head under its base passes", () => {
  const first = [read("base", 196, false), read("head", 225), read("base", 236), read("head", 224)];
  const v = b.pairedVerdict(first, { leg: "idle" });
  assert.deepEqual([v.state, v.pairs, v.more, v.over], ["incomplete", 1, true, true], "it reads more before it fails");
  assert.match(b.pairedLine(v), /so far .* so the round reads more pairs/);
  const round = [...first, read("base", 233), read("head", 226), read("base", 235), read("head", 223)];
  const done = b.pairedVerdict(round, { leg: "idle" });
  assert.deepEqual([done.state, done.over, done.diffsMb], ["noise", false, [-11, -9]], JSON.stringify(done));
});

test("incomplete-reads-more: a real step still fails after the extra batch", () => {
  const round = [read("base", 196, false), read("head", 248), read("base", 236), read("head", 247),
    read("base", 235), read("head", 246), read("base", 234), read("head", 245)];
  const v = b.pairedVerdict(round, { leg: "idle" });
  assert.deepEqual([v.state, v.over], ["step", true], JSON.stringify(v));
  assert.match(b.pairedLine(v), /a real step/);
});

test("incomplete-reads-more: readings out of phase past the cap stay incomplete and fail", () => {
  const round = Array.from({ length: MAX_READS }, (_, i) => i % 2 === 0 ? read("base", 197, false) : read("head", 224));
  for (const n of [4, 6]) assert.equal(b.pairedVerdict(round.slice(0, n), { leg: "idle" }).more, true, `${n} reads: more to read`);
  const v = b.pairedVerdict(round, { leg: "idle" });
  assert.deepEqual([v.state, v.more, v.over, v.pairs], ["incomplete", false, true, 0], "out of reads: incomplete, failing");
  assert.match(b.pairedLine(v), /reading stands/);
  assert.equal(b.pairedVerdict([], { leg: "idle" }).over, true, "no readings never pass");
});

test("incomplete-reads-more: the round reads one more batch on `more`, which brings it to the cap", () => {
  const src = readFileSync("scripts/scale-paired.mjs", "utf8");
  assert.match(src, /if \(verdicts\.some\(v => v\.more\)\) \{[\s\S]*?await read\(pairOrder\(\)/, "any leg's `more` reads another batch");
  assert.equal(b.pairOrder().length * 2, MAX_READS, "the first batch and the extra one are the cap pairedVerdict counts to");
});
