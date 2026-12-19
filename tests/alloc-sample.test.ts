import test from "node:test";
import assert from "node:assert/strict";
import { kbPerCall } from "./support/alloc-sample";

// an-alloc-budget-reads-the-same-under-load (invariant 002). 2026-12-16: a-mutation-costs-what-it-changes' write budget
// (≤ 130 KB, idle reading 81-102) failed the captain's gate on every PR while the machine's load was 15-20, and passed
// on CI and alone. The sampling profiler counts the whole process, so work that isn't the measured call (a timer, code
// not yet optimized, another test's leftovers) adds to whichever rounds it lands in; a loaded machine stretches the
// rounds and more of them catch it. The median of 5 moved as soon as 3 did. Here a fixed-cost call meets foreign
// allocation in most rounds, as it does under load: the reading must stay the call's own cost.

const KB = 1024;
/** Allocates ~`kb` KB of short-lived arrays (the profiler counts garbage too). */
const allocate = (kb: number) => { let keep = 0; for (let i = 0; i < kb; i++) keep += new Array(KB / 8).fill(i).length; return keep; };
const holder: { sink: number } = { sink: 0 };

test("an-alloc-budget-reads-the-same-under-load: foreign allocation in most rounds leaves the reading at the call's own cost", async () => {
  const n = 20, rounds = 7;
  const quiet = await kbPerCall(async () => { holder.sink += allocate(30); }, n, rounds);
  // The load case: foreign work (2 MB a round, ~100 KB a call) lands in every round but the last.
  const noisy = await kbPerCall(async i => {
    holder.sink += allocate(30);
    const round = Math.floor(i / n) - 1;
    if (round >= 0 && round < rounds - 1 && i % n === 0) holder.sink += allocate(2048);
  }, n, rounds);
  assert.ok(noisy.kb < quiet.kb * 1.5, `the call's own cost is ${quiet}; with foreign work in 6 of 7 rounds it read ${noisy}`);
  assert.ok(Math.max(...noisy.rounds) > quiet.kb * 3, `the foreign work was in the rounds (${noisy})`);
});
