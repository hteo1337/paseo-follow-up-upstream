import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ACK_READ_MS, idleVerdict, median, PR_READ_MS, SEND_ROUNDS, SEND_SETTLE_MS, settleBoundMs, settleState } from "../scripts/scale-budget.mjs";
import { NO_PROGRESS_CAP, SETTLE_MS } from "../shared/send-decision";
import { POLL_IDLE_MS } from "../shared/poll";

/**
 * scale-budgets-judge-the-typical-cost (2026-11-13): #152 failed CI on "Worker idle RSS peaked at 279 MB, over 240 MB"
 * while four local A/B runs of main and the branch sat at 212–234 idle; main alone swung 17 MB between runs. The idle
 * budget reads the window's median; the peak is reported; only the lifetime cap (VmHWM) is judged on one sample.
 */
const BUDGET = 240;
// 90 s at one sample per 500 ms, like the check's idle window.
const flat = (mb: number, n = 181) => Array.from({ length: n }, () => mb);

/** tests/fixtures/ci-idle-rss.txt: one reading a line, "<idle MB> <runner image>" ("-" when the log had none). */
const idleFixture = (text: string) => text.split("\n").filter(Boolean).map(l => { const [mb, ...image] = l.split(" "); return { idleMb: Number(mb), image: image.join(" ") === "-" ? null : image.join(" ") }; });

test("scale budget: one GC sawtooth spike over the idle budget passes on a median under it", () => {
  const series = flat(216); series[40] = 279; series[41] = 262;
  const v = idleVerdict(series, BUDGET);
  assert.equal(v.peakMb, 279);
  assert.equal(v.medianMb, 216);
  assert.equal(v.over, false);
});

test("scale budget: sustained growth over the idle budget fails", () => {
  // Climbs from 200 to 290 MB across the window: most of it sits over 240.
  const series = Array.from({ length: 181 }, (_, i) => 200 + i / 2);
  const v = idleVerdict(series, BUDGET);
  assert.ok(v.medianMb > BUDGET, `median ${v.medianMb}`);
  assert.equal(v.over, true);
  assert.equal(idleVerdict(flat(246), BUDGET).over, true);
});

test("scale budget: no budget judges nothing; the median of an even count is the middle pair's mean", () => {
  assert.equal(idleVerdict(flat(400), 0).over, false);
  assert.equal(median([1, 4, 2, 3]), 2.5);
  assert.equal(median([]), 0);
});

/** Polls 5 s apart from `fromS` to `toS` (seconds after the worker loaded the seed), open until `quietFromS`. */
const polls = (fromS: number, toS: number, quietFromS = Infinity) =>
  Array.from({ length: Math.floor((toS - fromS) / 5) + 1 }, (_, i) => fromS + i * 5).map(s => ({ atMs: s * 1000, open: s >= quietFromS ? 0 : 2 }));

test("scale settle: the bound is the seed's send schedule plus a margin, from the worker's own constants", () => {
  // The script can't import TypeScript, so it keeps copies; they must match the worker's.
  assert.equal(SEND_SETTLE_MS, SETTLE_MS);
  assert.equal(PR_READ_MS, POLL_IDLE_MS);
  assert.equal(SEND_ROUNDS, NO_PROGRESS_CAP);
  assert.equal(ACK_READ_MS, 2 * POLL_IDLE_MS);
  // 2 rounds × (read 120 s + settle 60 s) + a last read 120 s + margin 60 s.
  assert.equal(settleBoundMs(), 540_000);
});

test("scale settle: a run that settles at 301 s, inside its schedule, passes; one that never settles fails", () => {
  // 2026-11-13's runs: second sends at 141–218 s, the last acknowledged condition read at ~294 s, quiet polls at 296
  // and 301 s. The old literal 300 s bound failed the run whose second quiet poll landed at 301 s.
  const run = polls(56, 400, 296);
  const v = settleState(run, settleBoundMs());
  assert.equal(v.settled, true);
  assert.equal(v.atMs, 301_000);
  assert.equal(settleState(run, 300_000).settled, false, "the old 300 s bound fails this run");
  // A send loop that never settles still fails, at the bound rather than never.
  const never = settleState(polls(55, 700), settleBoundMs());
  assert.deepEqual(never, { settled: false, expired: true });
  // One quiet poll between busy ones isn't settled.
  assert.equal(settleState([{ atMs: 60_000, open: 0 }, { atMs: 65_000, open: 1 }, { atMs: 70_000, open: 0 }], settleBoundMs()).settled, false);
});

test("the busy window is judged on growth: last fifth's median over the first fifth's, one spike decides nothing", async () => {
  const { busyVerdict, BUSY_GROWTH_BUDGET_MB } = await import("../scripts/scale-budget.mjs");
  const flat = Array.from({ length: 360 }, (_, i) => 220 + (i % 7) + (i === 200 ? 80 : 0));
  assert.equal(busyVerdict(flat, BUSY_GROWTH_BUDGET_MB).over, false, "a sawtooth with a spike isn't growth");
  // 2026-11-13, beta.4 on a live-sized load: 259 → 311 MB over the window.
  const climbing = Array.from({ length: 360 }, (_, i) => 259 + Math.round(i * 52 / 360));
  const v = busyVerdict(climbing, BUSY_GROWTH_BUDGET_MB);
  assert.ok(v.over && v.growthMb > BUSY_GROWTH_BUDGET_MB, `a steady climb fails (grew ${v.growthMb} MB)`);
});

test("memory-returns-after-a-burst: the settler's floor after the bursts is judged against its floor before them", async () => {
  const { burstBaselineMb, burstReturnVerdict, burstSettleMb, BURST_RETURN_GROWTH_MB } = await import("../scripts/scale-budget.mjs");
  // Harness 2026-11-16, live-sized, 3-minute bursts: 2.1.0-beta.2's gaps 320-369 MB over a ~190 MB settled floor.
  const kept = [Array.from({ length: 36 }, (_, i) => 325 + (i % 5)), Array.from({ length: 36 }, (_, i) => 329 + (i % 4))];
  const returned = [Array.from({ length: 36 }, (_, i) => (i < 12 ? 316 : 197) + (i % 3)), Array.from({ length: 36 }, (_, i) => (i < 12 ? 318 : 199) + (i % 3))];
  // The settler not running in the quiet gap (the bug): no settle after the last burst, and the gap's trough kept the burst.
  const bug = burstReturnVerdict(kept, { baselineMb: 190, settleMb: null });
  assert.ok(bug.over && bug.noSettle && bug.returnFrom === "trough", "no settle and memory kept fails");
  assert.equal(burstReturnVerdict(returned, { baselineMb: 190, settleMb: 199 }).over, false, "a settle back near the baseline passes");
  // Memory a burst keeps: the settle can't return it, so its floor sits over the baseline by what was kept.
  assert.equal(burstReturnVerdict(returned, { baselineMb: 190, settleMb: 190 + BURST_RETURN_GROWTH_MB + 1 }).over, true, "kept just over the budget fails");
  assert.equal(burstReturnVerdict(returned, { baselineMb: 190, settleMb: 190 + BURST_RETURN_GROWTH_MB }).over, false, "at the budget passes");
  // --retain-mb: a constant the worker holds from its start moves both settles alike, so it isn't growth.
  assert.equal(burstReturnVerdict(returned.map(g => g.map(x => x + 40)), { baselineMb: 230, settleMb: 241 }).over, false);
  // --leak-mb-per-min 3: CI's baseline settle lands 0.5-7 minutes before the first burst, the last gap's ~1 minute into
  // it (8 minutes after the first burst), so at least 8.5 minutes of leak on top of the median run's 13 MB.
  const leak = (perMin: number) => burstReturnVerdict(returned, { baselineMb: 200, settleMb: 200 + 13 + perMin * 8.5 });
  assert.equal(leak(3).over, true, "a 3 MB/min leak fails"); assert.equal(leak(8).over, true);
  // The floor and the gap medians are still reported.
  const v = burstReturnVerdict(returned, { baselineMb: 190, settleMb: 199 });
  assert.deepEqual([v.floorMb, v.gapMediansMb.length, v.returnMb], [200, 2, 9]);
  assert.equal(burstReturnVerdict([], { baselineMb: 190, settleMb: null }).over, false, "no cycles, no verdict");
  assert.equal(burstBaselineMb([{ s: -321, after: 188 }, { s: -40, after: 192 }, { s: 174, after: 203 }]), 192, "the last settle before the first burst");
  assert.equal(burstBaselineMb([{ s: -40, after: 192 }], [{ s: -19, floor: 185 }]), 192, "a settle before the bursts wins over the floor");
  assert.equal(burstBaselineMb([{ s: 174, after: 203 }]), null);
  assert.equal(burstSettleMb([{ s: -40, after: 192 }, { s: 174, after: 203 }, { s: 480, after: 226 }, { s: 600, after: 231 }], 420), 226, "the lowest settle from the last gap on");
  assert.equal(burstSettleMb([{ s: -40, after: 192 }, { s: 174, after: 203 }], 420), null);
});

// burst-return-has-a-baseline. 2026-12-18: with no settle before the bursts the check judged the gap's lower quartile
// against an absolute 260 MB. The settler settles only 48 MB over its floor, so whether a settle landed first was
// chance, and #978 failed at 263 while its base, back to back on the same host, read higher still. The baseline is now
// the settler's floor from the heartbeat (where it measures growth from), and a run with neither fails as unmeasured.
// The numbers below are invented, in that run's shape.
test("burst-return-has-a-baseline: with no settle before the bursts the settler's floor is the baseline, never a fixed level", async () => {
  const { burstBaselineMb, burstReturnVerdict, burstSettleMb, BURST_RETURN_GROWTH_MB } = await import("../scripts/scale-budget.mjs");
  // A base and a head with no settle before the bursts: V8 gave each burst back on its own (510 -> 240), then the
  // quiet worker regrew short of the settler's trigger, so the last gap has no settle either and sits over 260.
  const gap = (high: number, low: number) => Array.from({ length: 36 }, (_, i) => (i < 3 ? high : i === 3 ? low : low + 30 + (i % 5)));
  const gaps = (low: number) => [gap(500, low), gap(510, low + 4)];
  const runs = { base: { floor: 236, gapsMb: gaps(238) }, head: { floor: 229, gapsMb: gaps(230) } };
  for (const [id, r] of Object.entries(runs)) {
    const settles = [{ s: 196, after: r.floor + 2 }];
    const beats = [{ s: -79, floor: r.floor + 6 }, { s: -19, floor: r.floor }, { s: 41, floor: r.floor }];
    const baselineMb = burstBaselineMb(settles, beats); const settleMb = burstSettleMb(settles, 300);
    assert.equal(baselineMb, r.floor, `${id}: the last floor before the first burst`);
    const v = burstReturnVerdict(r.gapsMb, { baselineMb, settleMb });
    assert.ok(v.floorMb > 260, `${id}: the gap's lower quartile (${v.floorMb}) is over the old absolute 260, so both used to fail`);
    assert.ok(!v.over && !v.noBaseline && v.returnFrom === "trough", `${id}: memory came back (${v.returnMb} MB over the floor)`);
    // Memory kept is judged against the same floor: kept just over the budget, or the bug's 130 MB, fails.
    const last = r.gapsMb.at(-1)!;
    for (const kept of [BURST_RETURN_GROWTH_MB + 1, 130]) assert.equal(burstReturnVerdict([r.gapsMb[0]!, last.map(x => Math.max(x, r.floor + kept))], { baselineMb, settleMb }).over, true, `${id}: kept +${kept} fails`);
  }
  // Neither a settle nor a floor before the bursts: unmeasured fails, whatever the level.
  const none = burstReturnVerdict(runs.head.gapsMb, { baselineMb: burstBaselineMb([{ s: 196, after: 230 }], [{ s: 41, floor: 229 }]), settleMb: null });
  assert.ok(none.over && none.noBaseline && none.returnMb === null && none.returnFrom === null, "no baseline fails as unmeasured");
  assert.equal(burstReturnVerdict([], { baselineMb: null }).over, false, "no cycles, no verdict");
  // Under half a second before the first burst, `s` rounds to 0: `pre` (exact times) still makes it the baseline.
  assert.equal(burstBaselineMb([], [{ s: 0, pre: true, floor: 221 }]), 221, "a floor 0.1 s before the first burst");
  assert.equal(burstBaselineMb([{ s: 0, pre: true, after: 219 }], [{ s: -40, floor: 221 }]), 219, "a settle 0.1 s before the first burst");
  assert.equal(burstBaselineMb([{ s: 0, after: 219 }], [{ s: 0, floor: 221 }]), null, "at or after the first burst is never the baseline");
  // A forced settle 0.3 s before the last gap rounds into it; on exact offsets it stays in the burst.
  assert.equal(burstSettleMb([{ s: 420, ms: 419_700, after: 230 }], 420, 420_000), null, "a settle in the burst's last half second isn't the gap's");
  assert.equal(burstSettleMb([{ s: 420, ms: 419_700, after: 230 }, { s: 470, ms: 470_000, after: 236 }], 420, 420_000), 236);
  assert.equal(burstSettleMb([{ s: 420, after: 230 }], 420), 230, "without exact offsets, the rounded second as before");
  const checkSrc = await readFile("scripts/scale-check.mjs", "utf8");
  assert.equal(checkSrc.match(/\.\.\.\((m|x)\.at < cyclesFrom \|\| (beats|settles)\.get\(\1\.at\)\?\.pre \? \{ pre: true \} : \{\}\)/g)?.length, 2, "beats and settles carry pre from exact times, and a later read of the same entry keeps it");
  // That readBeat, run on a heartbeat stamped the bursts' very millisecond: read before them it stays pre; first read after, never.
  const fileAt = 1_000_000; let cyclesFrom = fileAt; const beats = new Map<number, { s: number; pre?: true; floor: number }>();
  const read = () => { const m = { at: fileAt, floorMb: 220 }; beats.set(m.at, { s: Math.round((m.at - cyclesFrom) / 1000), ...(m.at < cyclesFrom || beats.get(m.at)?.pre ? { pre: true as const } : {}), floor: m.floorMb }); };
  read(); for (const [, x] of beats) x.pre = true; read();
  assert.equal(burstBaselineMb([], [...beats.values()]), 220, "the pre-burst beat keeps pre on a later read");
  beats.clear(); read();
  assert.equal(burstBaselineMb([], [...beats.values()]), null, "a beat first read after the bursts started, at the same millisecond, isn't the baseline");
  // The burst's start is taken after the pre-burst read, and everything read by then is marked before it.
  const pre = checkSrc.indexOf("await cycleDiag.readBeat();"); const restart = checkSrc.indexOf("cyclesFrom = cycleDiag.from = Date.now();", pre);
  assert.ok(pre > 0 && restart > pre && restart < checkSrc.indexOf("for (let k = 1; k <= n; k++)", pre), "the bursts' start follows the pre-burst read");
  assert.match(checkSrc, /gapMs: gapFrom - cycleDiag\.from/); assert.match(checkSrc, /cycleDiag\.edges\.at\(-1\)\.gapS, cycleDiag\.edges\.at\(-1\)\.gapMs\)/);
  // scale-check reads the heartbeat once before the first burst, so a beat replaced in the burst's first moments can't lose the floor.
  const src = await readFile("scripts/scale-check.mjs", "utf8");
  const setup = src.indexOf("cycleDiag = { beats, settles, readBeat"); const first = src.indexOf("await cycleDiag.readBeat();", setup); const loop = src.indexOf("for (let k = 1; k <= n; k++)", setup);
  assert.ok(setup > 0 && first > setup && first < loop, "the pre-burst beat is read before the burst loop");
});

// settle-after-a-burst. 2026-12-18 scale-live on #978 (run 50214581935): a settle before the bursts (211 MB) and one in
// the first gap (225 MB); in the last gap V8 gave the burst back on its own (469 -> 255 MB) and the quiet worker regrew
// to 272, under the settler's growth trigger (225 + 48), so nothing settled and the check judged a trough no collection
// had touched: 255 MB, 44 over, "didn't come back". Replayed through HeapSettler, the old growth-only rule leaves the
// gap unsettled and fails; the first quiet minute after the burst now settles it, and the gap is judged settle to settle.
test("settle-after-a-burst: a last gap V8 half-returned on its own gets a settle, and is judged on it, not on its trough", async () => {
  const { burstReturnVerdict, burstSettleMb } = await import("../scripts/scale-budget.mjs");
  const { HeapSettler } = await import("../server/memory");
  // The first gap: V8's own drop, regrowth, the settle to 225 MB and regrowth again (its role here is only reported).
  const gap1 = Array.from({ length: 37 }, (_, i) => (i < 2 ? 420 : i === 12 ? 225 : 224 + Math.min(i, 30)));
  const last = [455, 469, 469, 255, 255, 255, 258, 264, 264, 258, 258, 258, 258, 258, 258, 259, 265, 265, 265, 269, 269, 269, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270];
  const baselineMb = 211; const lastGapS = 420; const compactedMb = 226;
  const replay = (opts: { burstMb?: number }) => {
    let now = 176_000; let rss = 225; const settles: { s: number; after: number }[] = [{ s: -24, after: 211 }, { s: 176, after: 225 }];
    const s = new HeapSettler({ growthMb: 48, minGapMs: 120_000, ...opts, now: () => now, rssMb: () => rss, cpuMs: () => 0, compact: () => { rss = compactedMb; return true; } });
    const feed = (mb: number, u: number) => { now += 5_000; rss = mb; const x = s.observe(mb, u); if (x) settles.push({ s: x.at / 1000, after: x.afterMb }); };
    s.observe(225, 0.002);
    for (let t = 181; t < 300; t += 5) feed(250, 0.002);
    for (let t = 300; t < lastGapS; t += 5) feed(420, 0.05);
    for (const mb of last) feed(mb, 0.002);
    return settles;
  };
  // Before: the growth trigger alone (burstMb off) never fires in the last gap, and the trough fails the run.
  const before = replay({ burstMb: Infinity });
  assert.equal(burstSettleMb(before, lastGapS), null, "the growth-only settler leaves the last gap unsettled");
  const old = burstReturnVerdict([gap1, last], { baselineMb, settleMb: null });
  assert.ok(old.over && old.returnFrom === "trough" && old.troughMb === 255, `judged on a trough no collection touched (${old.returnMb} over)`);
  // After: the first quiet minute after the burst settles, and the return is read settle to settle.
  const after = replay({});
  const settleMb = burstSettleMb(after, lastGapS);
  assert.equal(settleMb, compactedMb, "a settle in the last gap");
  const v = burstReturnVerdict([gap1, last], { baselineMb, settleMb });
  assert.ok(!v.over && v.returnFrom === "settle", `settle to settle: ${v.returnMb} MB`);
  // Memory a burst keeps still fails: a compaction that can't return it leaves the settle over the budget.
  assert.equal(burstReturnVerdict([gap1, last], { baselineMb, settleMb: 270 }).over, true);
});

// burst-return-reads-a-return-without-a-settle. 2026-12-16/17: scale-live failed "No HeapSettler settle in the quiet gap
// after the last burst" in 3 of ~30 runs, main with no PR code among them (49931034112). In each, V8 gave the burst back
// on its own within ~20 s of the last gap (473 -> 230 MB) and the gap never again reached the settler's trigger (its
// last settle's after + 48 MB), so the settler rightly had nothing to do; the check failed a daemon whose memory came back.
test("burst-return-reads-a-return-without-a-settle: CI's no-settle runs pass, and memory kept without a settle still fails", async () => {
  const { burstBaselineMb, burstReturnVerdict, burstSettleMb, BURST_RETURN_GROWTH_MB } = await import("../scripts/scale-budget.mjs");
  const { HeapSettler } = await import("../server/memory");
  const { runs } = JSON.parse(await readFile("tests/fixtures/ci-burst-no-settle.json", "utf8")) as { runs: Record<string, { edges: { gapS: number }[]; gapsMb: number[][]; settles: { s: number; after: number }[] }> };
  assert.equal(Object.keys(runs).length, 3);
  for (const [id, r] of Object.entries(runs)) {
    const lastGapS = r.edges.at(-1)!.gapS; const last = r.gapsMb.at(-1)!;
    const baselineMb = burstBaselineMb(r.settles); const settleMb = burstSettleMb(r.settles, lastGapS);
    assert.equal(settleMb, null, `${id}: no settle from the last gap on`);
    // The settler was right: from V8's own return on, even a fully quiet worker never reaches its trigger.
    const prior = r.settles.filter(x => x.s < lastGapS).at(-1)!.after;
    let fired = 0; let now = 0;
    const s = new HeapSettler({ growthMb: 48, minGapMs: 120_000, now: () => now, rssMb: () => prior, cpuMs: () => 0, compact: () => { fired++; return true; } });
    s.observe(prior); const returnedAt = last.findIndex(x => x < prior + 48);
    for (const mb of last.slice(returnedAt)) { now += 5_000; s.observe(mb, 0); }
    assert.equal(fired, 0, `${id}: nothing left for the settler after V8's return`);
    const v = burstReturnVerdict(r.gapsMb, { baselineMb, settleMb });
    assert.equal(v.over, false, `${id}: memory came back (trough ${v.troughMb} MB, ${v.returnMb} over ${baselineMb})`);
    assert.ok(v.noSettle && v.returnFrom === "trough", `${id}: the verdict says it read the trough`);
    // The same run with the burst kept (the 2.1.0-beta.2 bug: no settler, the gap held 130+ MB over) fails ...
    assert.equal(burstReturnVerdict([...r.gapsMb.slice(0, -1), last.map(x => Math.max(x, baselineMb! + 130))], { baselineMb, settleMb }).over, true, `${id}: kept fails`);
    // ... and so does memory kept just over the budget with no settle.
    assert.equal(burstReturnVerdict([...r.gapsMb.slice(0, -1), last.map(x => Math.max(x, baselineMb! + BURST_RETURN_GROWTH_MB + 1))], { baselineMb, settleMb }).over, true, `${id}: just over fails`);
  }
});

// burst-return-is-settle-to-settle. 2026-12-15: the gap's lower quartile against the baseline settle read 31-79 MB on
// main (45 runs, 11-28 to 12-15) and failed #827 (docs and scripts only) at 81 against 75: after the gap's settle the
// worker regrows 60-90 MB in ~2 minutes of quiet periodic work, so the quartile moved with the settle's timing. Settle to
// settle, the same runs read 2-22 MB (tests/fixtures/ci-burst-settle.txt, 43 main runs); the budget is derived from them.
test("burst-return-is-settle-to-settle: the budget is derived from main's recorded runs, every one passes, and memory kept fails", async () => {
  const { burstReturnVerdict, BURST_RETURN_GROWTH_MB, BURST_SETTLE_SDS, CI_BURST_SETTLE_P50_MB, CI_BURST_SETTLE_SD_MB, MIN_READINGS } = await import("../scripts/scale-budget.mjs");
  const runs = (await readFile("tests/fixtures/ci-burst-settle.txt", "utf8")).split("\n").filter(l => l && !l.startsWith("#")).map(l => { const [, , base, settle] = l.split(" "); return { baselineMb: Number(base), settleMb: Number(settle) }; });
  assert.ok(runs.length >= MIN_READINGS, `${runs.length} recorded runs`);
  const growth = runs.map(r => r.settleMb - r.baselineMb).sort((a, b) => a - b);
  const p50 = growth.length % 2 ? growth[growth.length >> 1]! : (growth[growth.length / 2 - 1]! + growth[growth.length / 2]!) / 2;
  const mean = growth.reduce((a, b) => a + b, 0) / growth.length;
  const sd = Math.sqrt(growth.reduce((a, b) => a + (b - mean) ** 2, 0) / (growth.length - 1));
  assert.equal(CI_BURST_SETTLE_P50_MB, p50, "the median is the fixture's"); assert.ok(Math.abs(CI_BURST_SETTLE_SD_MB - sd) < 0.01, `the SD is the fixture's (${sd.toFixed(2)})`);
  assert.equal(BURST_RETURN_GROWTH_MB, Math.ceil(p50 + BURST_SETTLE_SDS * sd));
  assert.ok(BURST_RETURN_GROWTH_MB < 75, "tighter than the quartile gate's 75");
  const gap = [Array.from({ length: 36 }, (_, i) => 240 + (i % 9))];
  assert.deepEqual(runs.filter(r => burstReturnVerdict(gap, r).over), [], "no recorded run fails");
  assert.ok(BURST_RETURN_GROWTH_MB - growth.at(-1)! >= 8, `the worst run (+${growth.at(-1)} MB) is at least 8 MB inside the budget`);
  // The bug's retention (130+ MB over the settled floor) fails every one of them, and so does a third of it.
  assert.ok(runs.every(r => burstReturnVerdict(gap, { baselineMb: r.baselineMb, settleMb: r.baselineMb + 45 }).over));
});

/**
 * scale-gate-never-reports-only (2026-11-13): the live-sized busy window (`test:scale:live`) reports its budgets until
 * their derived values land, so the memory fix could merge. The gate in `verify` keeps failing on every budget, and
 * the report-only run still runs in PR CI, so its numbers stay visible.
 */
test("scale gate: test:scale fails on its budgets; test:scale:live reports them and runs in PR CI", async () => {
  const { readFile } = await import("node:fs/promises");
  const pkg = JSON.parse(await readFile("package.json", "utf8")) as { scripts: Record<string, string> };
  const gate = pkg.scripts["test:scale"]!, live = pkg.scripts["test:scale:live"]!;
  assert.ok(pkg.scripts.verify!.includes("npm run test:scale &&"), "verify runs the gate");
  assert.ok(!gate.includes("--budgets-report-only"), "the gate fails on its budgets");
  for (const flag of ["--request-budget 2"]) {
    assert.ok(gate.includes(flag), `test:scale keeps ${flag}`);
    assert.ok(live.includes(flag), `test:scale:live reports ${flag}`);
  }
  assert.ok(gate.includes("--cpu-budget realistic"), "test:scale's CPU budget is the derived REALISTIC_CPU_BUDGET_PCT, not a typed-in number");
  assert.ok(live.includes("--cpu-budget 3"), "test:scale:live reports its CPU against 3 %");
  assert.ok(gate.includes("--rss-budget realistic"), "test:scale's peak budget is the derived REALISTIC_PEAK_BUDGET_MB, not a typed-in number");
  assert.ok(live.includes("--rss-budget 300"), "test:scale:live reports its peak against 300 MB");
  assert.ok(gate.includes("--idle-rss-budget realistic"), "test:scale's idle budget is the derived REALISTIC_IDLE_BUDGET_MB, not a typed-in number");
  assert.ok(live.includes("--live-sized") && live.includes("--busy 180"), "test:scale:live is the live-sized busy window");
  // Its own workflow (scale-live.yml, scale-live-waits-for-ready), so the ~20-minute run goes alongside verify instead of after it.
  const job = await readFile(".github/workflows/scale-live.yml", "utf8");
  assert.match(job, /^\s+- run: npm run test:scale:live$/m, "scale-live.yml runs test:scale:live");
});

/**
 * realistic-idle-budget-matches-ci (2026-11-13): test:scale's idle budget is CI's median plus IDLE_SPREAD_SDS standard
 * deviations of CI's own readings. #174 read 243 over the old 240 on a PR that changed no product code: the budget sat
 * inside the runner's noise. The constants must match the readings they came from (tests/fixtures/ci-idle-rss.txt, in
 * the order CI read them).
 */
test("scale budget: the realistic idle budget is computed from its named terms, which match CI's readings", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  assert.equal(b.REALISTIC_IDLE_BUDGET_MB, b.CI_IDLE_P50_MB + b.IDLE_SPREAD_SDS * b.CI_IDLE_UPPER_SD_MB, "the total is the sum of its terms");
  assert.match(await readFile("scripts/scale-budget.mjs", "utf8"), /REALISTIC_IDLE_BUDGET_MB = CI_IDLE_P50_MB \+ IDLE_SPREAD_SDS \* CI_IDLE_UPPER_SD_MB;/, "computed, not typed in");
  assert.equal(b.idleBudgetMb("realistic"), b.REALISTIC_IDLE_BUDGET_MB);
  const xs = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8")).map(r => r.idleMb);
  assert.ok(xs.length >= b.MIN_READINGS && xs.every(Number.isFinite), `at least ${b.MIN_READINGS} CI readings, numbers only`);
  assert.ok(Math.abs(median(xs) - b.CI_IDLE_P50_MB) <= 1, `CI_IDLE_P50_MB ${b.CI_IDLE_P50_MB} vs the readings' median ${median(xs)}`);
  assert.ok(Math.abs(b.upperSpreadMb(xs) - b.CI_IDLE_UPPER_SD_MB) <= 0.5, `CI_IDLE_UPPER_SD_MB ${b.CI_IDLE_UPPER_SD_MB} vs the readings' ${b.upperSpreadMb(xs).toFixed(2)}`);
  const rate = (readings: number[], step: number) => b.stepFailRate(readings, step, 1, b.REALISTIC_IDLE_BUDGET_MB);
  // over-budget-is-paired (2026-12-16): at IDLE_SPREAD_SDS 2 about 1 plain run in 30 reads over (the fixture: 1 of 36,
  // 237). It doesn't fail verify by itself: it goes to one same-runner round against the PR's base (tests/scale-paired.test.ts).
  assert.ok(rate(xs, 0) <= 0.05, `the readings it came from read over at most 1 run in 20: ${rate(xs, 0).toFixed(3)}`);
  // ci-measures-a-capped-young-generation: a planted +10 MB (scale-check --retain-mb 10) is the step the capped gate
  // must catch; +15 and +20 (scale-retain.cjs's synthetic regression) every run.
  assert.ok(rate(xs, 10) >= 0.9, `a +10 MB step fails nearly every run: ${rate(xs, 10).toFixed(2)}`);
  assert.equal(rate(xs, 15), 1, "+15 MB fails every run");
  assert.equal(rate(xs, 20), 1, "+20 MB fails every run");
  // Per runner image (idle-is-judged-per-runner-image), the per-run budget is one number for every image; under the cap
  // the images read 2 MB apart and a +15 MB step fails every run on each.
  const fixture = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8"));
  for (const image of new Set(fixture.map(r => r.image))) {
    const ys = fixture.filter(r => r.image === image).map(r => r.idleMb);
    assert.equal(rate(ys, 15), 1, `${image}: +15 MB fails every run`);
  }
  for (const [image, c] of Object.entries(b.CI_IDLE_IMAGES)) {
    const ys = fixture.filter(r => r.image === image).map(r => r.idleMb);
    assert.ok(ys.length >= b.MIN_READINGS, `${image}: an image gets its own entry only with at least MIN_READINGS readings (${ys.length})`);
    assert.ok(Math.abs(median(ys) - c.p50Mb) <= 1, `${image}: p50Mb ${c.p50Mb} vs its readings' ${median(ys)}`);
    assert.ok(Math.abs(b.robustSdMb(ys) - c.robustSdMb) <= 0.5, `${image}: robustSdMb ${c.robustSdMb} vs its readings' ${b.robustSdMb(ys).toFixed(2)}`);
  }
  for (const image of new Set(fixture.map(r => r.image)))
    if (image && !b.CI_IDLE_IMAGES[image]) assert.ok(fixture.filter(r => r.image === image).length < b.MIN_READINGS, `${image} has MIN_READINGS readings: give it its own entry`);
});

/**
 * idle-budget-measures-the-side-it-guards (2026-12-10): the idle gate fails only high readings, and a HeapSettler settle
 * in or just before the window only pulls a reading down (40-60 MB). Main's plain SD grew 5.7 to 7.6 from such runs
 * alone while the readings above the median tightened, and the plain-SD rule would have raised the budget 248 to 261,
 * where a +20 MB regression fails 1 run in 10. The budget's spread is the readings' spread above their median, so more
 * settled runs move it only through the median (10 % more: under 1 MB, where the plain rule moves 15), and the drift
 * limit's spread is 1.4826 × MAD, which a tail under ~20 % of the readings doesn't move.
 */
test("scale budget: the low tail barely moves the idle budget or the drift limit; the plain SD would", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  const xs = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8")).map(r => r.idleMb);
  const budget = (r: number[]) => median(r) + b.IDLE_SPREAD_SDS * b.upperSpreadMb(r);
  const plain = (r: number[]) => { const m = r.reduce((n, x) => n + x, 0) / r.length; return median(r) + b.IDLE_SPREAD_SDS * Math.sqrt(r.reduce((n, x) => n + (x - m) ** 2, 0) / r.length); };
  // As many more settled runs, each 40-60 MB under the median. Adding them moves the median down a little, which is all
  // the one-sided budget sees; the plain-SD rule takes the whole tail as noise to absorb.
  const settled = (share: number) => [...xs, ...Array.from({ length: Math.round(xs.length * share) }, (_, i) => median(xs) - 40 - (i % 21))];
  const tenth = settled(0.1);
  assert.ok(budget(tenth) - budget(xs) <= 1, `10 % more settled runs: budget ${budget(xs).toFixed(1)} -> ${budget(tenth).toFixed(1)}`);
  assert.ok(plain(tenth) - plain(xs) >= 10, `the plain-SD rule would loosen it: ${plain(xs).toFixed(1)} -> ${plain(tenth).toFixed(1)}`);
  // The drift limits: a known image's is sized on its robust spread, which 10 % more settled runs move under 1 MB
  // (2026-12-10: 3.7 -> 4.5, its limit 3.6 -> 4.3; fewer readings than the old pooled fixture, so the MAD moves more).
  const fixture = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8"));
  for (const image of Object.keys(b.CI_IDLE_IMAGES)) {
    const ys = fixture.filter(r => r.image === image).map(r => r.idleMb);
    const more = [...ys, ...Array.from({ length: Math.round(ys.length * 0.1) }, (_, i) => median(ys) - 40 - (i % 21))];
    assert.ok(b.robustSdMb(more) - b.robustSdMb(ys) <= 1, `${image}: the drift limit's spread holds: ${b.robustSdMb(ys).toFixed(2)} -> ${b.robustSdMb(more).toFixed(2)}`);
  }
  const quarter = settled(0.25);
  assert.ok(budget(quarter) - budget(xs) <= 5 && plain(quarter) - plain(xs) >= 25, `a quarter: ${(budget(quarter) - budget(xs)).toFixed(1)} vs the plain rule's ${(plain(quarter) - plain(xs)).toFixed(1)}`);
  // The high side still counts: readings spread wider above the median make a wider budget.
  const wider = xs.map(x => x >= median(xs) ? x + (x - median(xs)) : x);
  assert.ok(budget(wider) > budget(xs) + 5, "a wider high side widens the budget");
  assert.equal(b.imageDriftLimitMb(3.7), Math.round(3 * 1.25 * 3.7 / Math.sqrt(b.DRIFT_WINDOW) * 10) / 10, "an image's limit: 3 standard errors of a window's median, from its robust spread");
  assert.equal(b.DRIFT_LIMIT_MB, Math.round((b.CI_IDLE_IMAGE_GAP_MB + b.CI_IDLE_MIX_WINDOW_SD_MB) * 10) / 10, "the pooled limit: the two-image gap plus the mix's window spread");
});

/**
 * idle-budget-follows-main (2026-12-02): the idle budget was derived once (2026-11-25, median 217), then main's level
 * stepped to 222 (2026-11-28, the scale seed's Progress runs) and 230 (2026-11-30, agent cards), each step under the
 * noise of one PR's run, so each passed. Main then sat one standard deviation under the budget and PRs that changed no
 * runtime code failed it by chance (#424 237, #435 238, #462 236). A budget whose median no longer describes main is
 * stale: idleDriftVerdict judges main's latest DRIFT_WINDOW readings (CI's scale-drift job, on every push to main),
 * so a step fails loudly on main the day it lands, where its commits are, and is fixed or re-derived there.
 */
test("scale budget: the idle budget's median must describe main's latest readings", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  const rows = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8")); const now = rows.map(r => r.idleMb);
  // 2026-11-25's fixture: main's 36 readings behind the 217 budget.
  const before = [213, 220, 223, 219, 215, 221, 216, 215, 211, 220, 214, 217, 212, 225, 218, 211, 217, 216, 215, 217, 211, 214, 221, 221, 219, 211, 215, 219, 221, 216, 223, 217, 217, 214, 217, 199];
  const stale = b.idleDriftVerdict(now, { p50Mb: 217 });
  assert.equal(stale.over, true, `main at ${stale.medianMb} against a 217 budget is drift: ${JSON.stringify(stale)}`);
  assert.equal(stale.shiftMb, stale.medianMb - 217);
  assert.equal(b.idleDriftVerdict(before, { p50Mb: 217 }).over, false, "the readings a budget came from never drift from it");
  // Noise never trips it: every run of DRIFT_WINDOW consecutive readings of the fixture, every verdict, today's constants.
  for (let i = 0; i + b.DRIFT_WINDOW <= rows.length; i++)
    for (const v of b.idleDriftVerdicts(rows.slice(0, i + b.DRIFT_WINDOW)))
      assert.equal(v.over, false, `readings ${i}..${i + b.DRIFT_WINDOW}: ${JSON.stringify(v)}`);
  assert.equal(b.idleDriftVerdict(now.slice(0, b.DRIFT_WINDOW - 1).map(x => x + 30)).over, false, "fewer than a window's readings judge nothing");
  assert.ok(b.DRIFT_LIMIT_MB < b.REALISTIC_IDLE_BUDGET_MB - b.CI_IDLE_P50_MB, "drift is caught before main reaches the budget");
});

/**
 * idle-is-judged-per-runner-image (2026-12-10): scale-drift failed at -10 on main with no code step. CI's pool runs two
 * images ~10 MB apart at idle (v24.22.3 on 7.0.0-1020-azure ~236.5, every other image ~228), and main's 15 latest runs
 * drew the lower one often enough to pull the mix's median to 228. Paired probes read every tree alike. A known image
 * (MIN_READINGS in the fixture) is judged against its own level at its own limit; the pooled window, every image
 * together, at a limit sized from the two-image gap. An image with too few readings has no verdict of its own.
 */
test("scale budget: idle drift is judged per runner image, so which image main draws never fails it", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  const rows = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8"));
  // The fixture's known image (CI_IDLE_IMAGES); when a re-derivation leaves none with MIN_READINGS, the verdict still
  // runs here on the fixture's largest image with its own level and spread, as an entry would carry them.
  const known = Object.keys(b.CI_IDLE_IMAGES)[0] ?? "v24.22.3 7.0.0-1020-azure";
  const knownRows = rows.filter(r => r.image === known); const others = rows.filter(r => r.image !== known);
  const images: Record<string, { p50Mb: number; robustSdMb: number }> = b.CI_IDLE_IMAGES[known] ? { ...b.CI_IDLE_IMAGES } : { [known]: { p50Mb: median(knownRows.map(r => r.idleMb)), robustSdMb: Math.round(b.robustSdMb(knownRows.map(r => r.idleMb)) * 10) / 10 } };
  const over = (rs: { idleMb: number; image: string | null }[]) => b.idleDriftVerdicts(rs, { images }).filter(v => v.over).map(v => v.image ?? "pooled");
  assert.deepEqual(b.runnerImage({ node: "v24.22.3", kernel: "7.0.0-1020-azure" }), "v24.22.3 7.0.0-1020-azure");
  assert.equal(b.runnerImage({ node: "v24.22.3" }), null, "no kernel, no image");
  // A window drawn wholly from the lower images: the mix's median moves, no verdict fires.
  assert.deepEqual(over([...rows, ...others.slice(-b.DRIFT_WINDOW)]), [], "every reading on the lower images");
  assert.deepEqual(over([...rows, ...knownRows.slice(-b.DRIFT_WINDOW)]), [], "every reading on the known image");
  // A new image rolling out starts quiet: its readings count only in the pooled window.
  const third = others.slice(-b.DRIFT_WINDOW).map(r => ({ idleMb: r.idleMb, image: "v26.0.0 8.0.0-1001-azure" }));
  assert.deepEqual(over([...rows, ...third]), [], "a third image at another image's level");
  // A step on the known image trips its own verdict at its own limit, which the mix's would hide.
  const step = (rs: typeof rows, mb: number) => rs.map(r => ({ ...r, idleMb: r.idleMb + mb }));
  // An image's limit is its own, floored at the pooled one (imageLimitMb): whole-MB capped readings give a MAD of 1 MB
  // and an own limit of 1.5 MB, which measures rounding (#929 review).
  const limit = b.imageLimitMb(images[known].robustSdMb);
  assert.ok(limit >= b.DRIFT_LIMIT_MB && limit === Math.max(b.imageDriftLimitMb(images[known].robustSdMb), b.DRIFT_LIMIT_MB), `the known image's limit (${limit}) is its own, never under the pooled one (${b.DRIFT_LIMIT_MB})`);
  assert.equal(b.imageLimitMb(1.5, 3.8), 3.8, "a MAD of 1 MB is floored"); assert.equal(b.imageLimitMb(4.5, 3.8), b.imageDriftLimitMb(4.5), "a wide image keeps its own");
  // The step is planted 6 MB from the image's own median, not on top of the fixture's last window, which reads +2.5
  // or under by itself (2026-12-15): ±6 means the same both ways.
  const win = knownRows.slice(-b.DRIFT_WINDOW); const off = median(win.map(r => r.idleMb)) - images[known].p50Mb;
  assert.ok(over([...rows, ...step(win, 6 - off)]).includes(known), "+6 MB on the known image trips its own verdict (and, under the cap, the pooled one too)");
  assert.ok(over([...rows, ...step(win, -6 - off)]).includes(known), "-6 MB on the known image trips its own verdict (and, under the cap, the pooled one too)");
  // A step on every image trips the pooled window too.
  assert.ok(over([...rows, ...step(rows.slice(-2 * b.DRIFT_WINDOW), 12)]).includes("pooled"), "+12 MB on every image");
  assert.ok(over([...rows, ...step(rows.slice(-2 * b.DRIFT_WINDOW), -12)]).includes("pooled"), "-12 MB on every image");
});

test("scale budget: CI's scale-diag lines read back as readings, in log order", async () => {
  const b = await import("../scripts/scale-budget.mjs");
  const diag = (idle: number, peak: number, cap?: number) => `2026-12-01T18:51:32.4098836Z scale-diag ${JSON.stringify({ youngCapMb: cap, peakMb: 471, coldPeaksMb: [peak], judgedPeakMb: peak, idleMedianMb: idle, runner: { model: "AMD EPYC 7763 64-Core Processor", arenas: 2 } })}`;
  const log = ["2026-12-01T18:44:00.0266148Z ✔ scale budget: something", diag(228, 317), "2026-12-01T18:51:33Z     idleMedianRssMb: 228,", "scale-diag {not json", diag(231, 320, 8)].join("\n");
  assert.deepEqual(b.scaleDiagReadings(log), [{ idleMb: 228, peakMb: 317, roundPeakMb: 317, cpu: "AMD EPYC 7763 64-Core Processor", image: null, youngCapMb: null }, { idleMb: 231, peakMb: 320, roundPeakMb: 320, cpu: "AMD EPYC 7763 64-Core Processor", image: null, youngCapMb: 8 }], "a reading carries its young-generation cap, null before the cap");
  const imaged = `scale-diag ${JSON.stringify({ judgedPeakMb: 330, idleMedianMb: 229, runner: { model: "Some CPU", node: "v24.23.0", kernel: "7.0.0-1024-azure" } })}`;
  assert.equal(b.scaleDiagReadings(imaged)[0]?.image, "v24.23.0 7.0.0-1024-azure", "each reading names its runner image");
  assert.deepEqual(b.scaleDiagReadings(""), []);
});

/** CI's scale-drift job runs the drift check on every push to main, after verify, with read access to Actions logs only. */
test("ci.yml checks main's idle drift after every push to main", async () => {
  const { readFile } = await import("node:fs/promises");
  const job = (await readFile(".github/workflows/ci.yml", "utf8")).split(/^  scale-drift:$/m)[1]?.split(/^  \S/m)[0] ?? "";
  assert.match(job, /if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
  assert.match(job, /needs: tests/);
  assert.match(job, /actions: read/);
  assert.match(job, /- run: node scripts\/scale-readings\.mjs --drift$/m);
});

test("scale budget: the realistic peak budget is computed from its named terms, which match CI's readings", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  assert.equal(b.REALISTIC_PEAK_BUDGET_MB, b.CI_PEAK_P50_MB + b.PEAK_SPREAD_SDS * b.CI_PEAK_MEDIAN_SD_MB, "the total is the sum of its terms");
  assert.match(await readFile("scripts/scale-budget.mjs", "utf8"), /REALISTIC_PEAK_BUDGET_MB = CI_PEAK_P50_MB \+ PEAK_SPREAD_SDS \* CI_PEAK_MEDIAN_SD_MB;/, "computed, not typed in");
  assert.equal(b.peakBudgetMb("realistic"), b.REALISTIC_PEAK_BUDGET_MB);
  assert.equal(b.peakBudgetMb("300"), 300); assert.equal(b.peakBudgetMb(undefined), 0);
  assert.throws(() => b.peakBudgetMb("roomy"), /Unknown peak budget/);
  const xs = (await readFile("tests/fixtures/ci-peak-rss.txt", "utf8")).split("\n").filter(Boolean).map(Number).sort((x, y) => x - y);
  assert.ok(xs.length >= b.MIN_READINGS && xs.every(Number.isFinite), `at least ${b.MIN_READINGS} CI readings, numbers only`);
  const mean = xs.reduce((n, x) => n + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((n, x) => n + (x - mean) ** 2, 0) / xs.length);
  assert.ok(Math.abs(median(xs) - b.CI_PEAK_P50_MB) <= 1, `CI_PEAK_P50_MB ${b.CI_PEAK_P50_MB} vs the readings' median ${median(xs)}`);
  assert.ok(Math.abs(sd - b.CI_PEAK_SD_MB) <= 1, `CI_PEAK_SD_MB ${b.CI_PEAK_SD_MB} vs the readings' ${sd.toFixed(2)}`);
  // ONE_START_PEAK_MB judges only scale-check --title-index's one start. 2026-12-10: one first start of 505 read 355,
  // 0.2 MB over it (the first start's tail is the heaviest); more than one in 500 would mean the limit no longer fits.
  const overOne = xs.filter(x => x > b.ONE_START_PEAK_MB);
  assert.ok(overOne.length <= Math.max(1, Math.floor(xs.length / 500)), `at most one start in 500 over one start's limit (${b.ONE_START_PEAK_MB}): ${overOne.join(", ")}`);
  assert.ok(Math.abs(b.medianSpreadMb(xs, 1) - sd) < 0.01, "one start's spread is the readings' own");
  // Independent starts are a lower bound: starts in one run share their runner, so CI's judged medians spread wider
  // (CI_PEAK_MEDIAN_SD_MB is read from them, tests/fixtures/ci-judged-peak.txt; checked in the test below).
  // 2026-12-16 later: under the cap the judged medians spread less (1.3) than independent starts' would (1.8), so the
  // constant is the larger of the two (checked against the judged medians in the test below).
  assert.ok(Math.abs(b.medianSpreadMb(xs, b.PEAK_COLD_STARTS) - b.CI_PEAK_MEDIAN_SD_MB) <= 0.3 || b.medianSpreadMb(xs, b.PEAK_COLD_STARTS) <= b.CI_PEAK_MEDIAN_SD_MB, `CI_PEAK_MEDIAN_SD_MB ${b.CI_PEAK_MEDIAN_SD_MB} vs independent starts' ${b.medianSpreadMb(xs, b.PEAK_COLD_STARTS).toFixed(2)}`);
  const rate = (step: number) => b.stepFailRate(xs, step, b.PEAK_COLD_STARTS, b.REALISTIC_PEAK_BUDGET_MB);
  const once = (step: number) => b.stepFailRate(xs, step, 1, b.CI_PEAK_P50_MB + b.SPREAD_SDS * b.CI_PEAK_SD_MB);
  // over-budget-is-paired: at PEAK_SPREAD_SDS 2 a few runs in 100 read over on noise; they go to the same-runner round.
  assert.ok(rate(0) <= 0.05, `the readings themselves read over at most 1 run in 20: ${rate(0)}`);
  assert.ok(rate(18) > 0.95 && rate(20) > 0.99, `a +18-20 MB step fails (nearly) every run: ${rate(18).toFixed(2)}, ${rate(20).toFixed(2)}`);
  // More than twice as often, or (nearly) every run where one start already caught most (2026-12-06: +18 fails 100 % on five, 65 % on one).
  for (const step of [12, 15, 18]) assert.ok(rate(step) > 2 * once(step) || rate(step) > 0.99, `+${step} MB fails more than twice as often as one start did (${rate(step).toFixed(2)} vs ${once(step).toFixed(2)})`);
});

/**
 * peak-is-judged-on-several-cold-starts (2026-11-30): CI's peak gate judged one start's VmHWM, and one start is allocator
 * luck (one run's five starts read 314-324 MB). It never failed at a steady level, but caught a real +13 MB step in 7 of
 * 58 runs, so a regression looked like a flake and passed on rerun. The median of five starts: one bad start decides
 * nothing, a step moves every start.
 */
test("scale budget: the peak is the median of several cold starts, so one start decides nothing and a step fails", async () => {
  const b = await import("../scripts/scale-budget.mjs");
  const budget = b.REALISTIC_PEAK_BUDGET_MB;
  assert.ok(b.PEAK_COLD_STARTS >= 5 && b.PEAK_COLD_STARTS % 2 === 1, "an odd count, at least five");
  const steady = [246, 247, 243, 245, 244]; // one capped run's five starts, 2026-12-16 (tests/fixtures/ci-capped-runs.txt)
  assert.equal(b.peakVerdict(steady, budget).over, false);
  assert.equal(b.peakVerdict([246, 247, 270, 245, 244], budget).over, false, "one outlier start passes (over ONE_START_PEAK_MB)");
  assert.equal(b.peakVerdict([246, 262, 270, 245, 244], budget).over, false, "two outliers still pass");
  const step = steady.map(x => x + 15);
  assert.equal(b.peakVerdict(step, budget).over, true, "a +15 MB step moves every start and fails");
  assert.deepEqual(b.peakVerdict(step, budget).peaksMb, step, "every start is reported");
  assert.equal(b.peakVerdict(step, 0).over, false, "budget 0 reports only");
  // The script judges coldPeaks, never the lifetime VmHWM alone.
  const src = await (await import("node:fs/promises")).readFile("scripts/scale-check.mjs", "utf8");
  assert.match(src, /const c = worker\.coldPeaks;.*if \(c\.over\)/, "the peak leg judges the cold starts' verdict");
  assert.doesNotMatch(src, /lifetimePeakRssMb > budget\.rssMb/);
});

/** seed-dates-are-ages (2026-11-30): fixed dates in the seed aged a day per day, so the measured cold start moved with the calendar. */
test("scale seed: every date is an age from the run, none is a fixed day", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const f of ["scripts/scale-check.mjs", "scripts/scale-github.mjs", "scripts/scale-seed.ts", "scripts/scale-progress.mjs"]) {
    const code = (await readFile(f, "utf8")).split("\n").filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
    assert.doesNotMatch(code, /["'`]20\d\d-\d\d-\d\d/, `${f} seeds a fixed date`);
  }
});

test("the idle window starts drained: no awake agent running and no timeline read for a tick plus a margin", async () => {
  const { DRAIN_BOUND_MS, DRAIN_QUIET_MS, drainState, ENGINE_TICK_MS } = await import("../scripts/scale-budget.mjs");
  const { TICK_MS } = await import("../shared/poll");
  assert.equal(ENGINE_TICK_MS, TICK_MS, "the script's copy of the engine tick");
  assert.ok(DRAIN_QUIET_MS > TICK_MS, "a whole tick's rescan fits in the quiet span");
  const at = (s: number, running: number, reads: number) => ({ atMs: s * 1000, running, reads });
  // 2026-11-14: turns still running and their reads landing in the idle window scattered CI's idle rate 5.3–8.7/min.
  assert.deepEqual(drainState([at(2, 2, 10), at(4, 1, 12), at(6, 0, 13)]), { settled: false, expired: false }, "reads just moved");
  const quiet = [at(2, 0, 13), at(10, 0, 13), at(20, 0, 14), at(30, 0, 14), at(40, 0, 14)];
  assert.deepEqual(drainState(quiet), { settled: true, expired: false, atMs: 40_000 }, "quiet from the last read at 20 s");
  assert.equal(drainState([at(2, 1, 1), at(30, 1, 1)]).settled, false, "a running agent is never drained, however quiet");
  assert.deepEqual(drainState([at(2, 1, 1), at(DRAIN_BOUND_MS / 1000 + 2, 1, 1)]), { settled: false, expired: true, atMs: DRAIN_BOUND_MS + 2_000 }, "bounded");
  // The busy window's dirty directory re-read (6 requests, 4 a minute in a 90 s window) lands before the idle window.
  const relist = (s: number, relisted: boolean) => ({ ...at(s, 0, 13), relisted });
  assert.equal(drainState([relist(2, false), relist(30, false), relist(50, false)]).settled, false, "quiet, but the due re-read hasn't happened");
  assert.deepEqual(drainState([relist(2, false), relist(30, false), relist(62, true)]), { settled: true, expired: false, atMs: 62_000 });
});

test("plain test:scale drains after its send phase too: nothing running, no timeline read and no directory re-read for a re-read's whole wait", async () => {
  const { DIRTY_REFRESH_MS: script, DRAIN_BOUND_MS, DRAIN_QUIET_MS, ENGINE_TICK_MS, SEND_DRAIN_QUIET_MS, drainPlan, drainState } = await import("../scripts/scale-budget.mjs");
  const { DIRTY_REFRESH_MS } = await import("../server/directory");
  assert.equal(script, DIRTY_REFRESH_MS, "the script's copy of the directory's dirty re-read wait");
  // 2026-11-16 (#211, local): a 7th send late in the send phase; its turn, turn-end reads and the directory re-read after
  // them landed in the idle window: 5.3 requests a minute against 2. Only --busy drained before the idle window.
  assert.deepEqual(drainPlan({ busyMs: 180_000 }), { quietMs: DRAIN_QUIET_MS, awaitRelist: true, awaitClean: true }, "the busy window keeps its drain");
  assert.deepEqual(drainPlan({ busyMs: 0 }), { quietMs: SEND_DRAIN_QUIET_MS, awaitRelist: false, awaitClean: true }, "the send phase drains too");
  // Without the busy window's known re-read, quiet must outlast one: a dirty directory re-reads within DIRTY_REFRESH_MS
  // of its last read, on the next tick.
  assert.ok(SEND_DRAIN_QUIET_MS >= DIRTY_REFRESH_MS + ENGINE_TICK_MS, "quiet outlasts a due re-read");
  assert.ok(SEND_DRAIN_QUIET_MS < DRAIN_BOUND_MS, "and fits inside the bound");
  const q = SEND_DRAIN_QUIET_MS / 1000;
  const at = (s: number, running: number, reads: number, lists: number) => ({ atMs: s * 1000, running, reads, lists });
  assert.deepEqual(drainState([at(2, 0, 5, 3), at(q + 2, 0, 5, 3)], drainPlan({ busyMs: 0 })), { settled: true, expired: false, atMs: (q + 2) * 1000 }, "quiet from the start");
  assert.equal(drainState([at(2, 0, 5, 3), at(60, 0, 5, 4), at(q + 2, 0, 5, 4)], drainPlan({ busyMs: 0 })).settled, false, "a directory re-read is activity: quiet restarts from it");
  assert.equal(drainState([at(2, 0, 5, 3), at(60, 0, 5, 4), at(q + 60, 0, 5, 4)], drainPlan({ busyMs: 0 })).settled, true);
  const src = await (await import("node:fs/promises")).readFile("scripts/scale-check.mjs", "utf8");
  assert.ok(!/if \(BUSY_MS > 0\) \{\s*const from = Date\.now\(\); const polls/.test(src), "scale-check drains whether or not it ran a busy window");
  assert.match(src, /drainPlan\(\{ busyMs: BUSY_MS \}\)/, "with the plan for the phase it ran");
});

/**
 * scale-runner-facts (2026-11-23): the peak gate failed on runner noise (#284, #285, #286, #287, then the 2.4.0-beta.3
 * publish twice at 345 and 330 MB) while local runs of the same trees read ~300. The difference was glibc's malloc
 * arenas: CI ran the daemon without the live host's MALLOC_* lines, local runs inherited them from Paseo's env. On ten
 * CI runners, back to back on each, plain read 312-335 MB (9-12 arenas), the live env 299-312 (1-6 arenas).
 * test:scale now always runs the daemon with the live env, and its budgets come from readings taken with it.
 */
test("scale-runner-facts: test:scale runs the daemon with the live host's allocator env, whatever the caller's shell has", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs") as Record<string, unknown>;
  assert.deepEqual(b.LIVE_MALLOC_ENV, { MALLOC_ARENA_MAX: "2", MALLOC_MMAP_THRESHOLD_: "131072", MALLOC_TRIM_THRESHOLD_: "131072" }, "the three lines in Paseo's env file on the live host");
  const src = await readFile("scripts/scale-check.mjs", "utf8");
  assert.match(src, /const env = harnessEnv\(root, \{[^\n]*set: \{ \.\.\.LIVE_MALLOC_ENV,/, "the daemon's env sets them (set wins over the inherited shell)");
  const { resolve } = await import("node:path");
  const { harnessEnv } = await import(resolve("scripts/harness-env.mjs"));
  const env = harnessEnv("/tmp/scale-env-check", { set: { ...(b.LIVE_MALLOC_ENV as object) }, base: { PATH: "/usr/bin", MALLOC_ARENA_MAX: "8" } });
  assert.equal(env.MALLOC_ARENA_MAX, "2", "a shell's own value doesn't leak into the measured worker");
  // The run says what it ran on: the runner, the worker's arenas and the peak's anonymous/file split.
  assert.match(src, /console\.log\(`scale-diag \$\{JSON\.stringify\(/);
  assert.match(src, /arenas/);
  assert.match(src, /peakSplit/);
});

test("scale-runner-facts: --retain-mb holds a synthetic regression in the plugin process only, half heap and half native", async () => {
  const { execFileSync } = await import("node:child_process");
  const run = (argv: string) => JSON.parse(execFileSync(process.execPath, ["--require", "./scripts/scale-retain.cjs", "-e",
    "console.log(JSON.stringify({ held: (globalThis.__scaleRetained || []).length, heapMb: process.memoryUsage().heapUsed / 1048576 }))", argv],
    { env: { ...process.env, SCALE_RETAIN_MB: "20", NODE_OPTIONS: "" }, encoding: "utf8" }));
  const plugin = run("plugin-process"); const other = run("daemon");
  assert.equal(plugin.held, 20, "20 one-MB blocks"); assert.ok(plugin.heapMb >= 10, `half on V8's heap: ${plugin.heapMb}`);
  assert.equal(other.held, 0, "the daemon and agents hold nothing extra");
});

test("pagedReplyVerdict: a panel read over its page budget is named; under it passes", async () => {
  const { pagedReplyVerdict, PAGED_REPLY_BUDGET_BYTES } = await import("../scripts/scale-budget.mjs");
  const ok = pagedReplyVerdict([{ method: "follow.get", label: "big", bytes: 1000 }, { method: "follow.activity", label: "p1", bytes: 20_000 }]);
  assert.deepEqual(ok.over, []);
  const bad = pagedReplyVerdict([{ method: "follow.get", label: "big", bytes: PAGED_REPLY_BUDGET_BYTES["follow.get"] + 1 }]);
  assert.equal(bad.over.length, 1);
  assert.match(bad.over[0], /follow\.get big/);
});

test("the scale check holds workspace_status to the agent tools' own TOOL_BUDGET", async () => {
  const { PAGED_REPLY_BUDGET_BYTES } = await import("../scripts/scale-budget.mjs");
  const { TOOL_BUDGET } = await import("../shared/paged");
  assert.equal(PAGED_REPLY_BUDGET_BYTES["follow.agent-status"], TOOL_BUDGET);
});

test("read-stamps-never-count: the idle feed budget passes a stamps push a minute and fails whole-workspace churn", async () => {
  const { feedIdleVerdict, FEED_IDLE_BUDGET_KB } = await import("../scripts/scale-budget.mjs");
  // After the fix, live-sized seed: one stamps-only push (~40 KB) a minute.
  const quiet = feedIdleVerdict([{ bytes: 40_000, full: false }, { bytes: 40_000, full: false }], 90_000);
  assert.equal(quiet.over, false, `${quiet.kbPerMin} KB a minute`);
  // 2026-11-27 before it: 342 KB every ~15 s plus 2 MB about once a minute.
  const churn = feedIdleVerdict([...Array.from({ length: 6 }, () => ({ bytes: 342_000, full: false })), { bytes: 2_000_000, full: false }], 90_000);
  assert.equal(churn.over, true); assert.ok(churn.kbPerMin > 10 * FEED_IDLE_BUDGET_KB);
  assert.equal(feedIdleVerdict([{ bytes: 2_000_000, full: true }], 90_000).over, false, "a full answer (a resubscribe) isn't idle churn");
});

test("read-stamps-never-count: on a host without plugin subscriptions the list poll's first full answer counts as answered, its stamps apart", async () => {
  const { feedIdleVerdict, listPollEvent } = await import("../scripts/scale-budget.mjs");
  const entry = { id: "w1", title: "One", prs: [] };
  const stamps = { w1: { "example/app#1": ["2026-11-27T12:00:00.000Z"] } };
  // 2026-11-27 CI (Paseo 0.15.2): the window's first poll is the full list, then diffs carrying stamps alone.
  const polls = [{ revision: 1, full: true, workspaces: [entry], removed: [], reads: stamps }, ...Array.from({ length: 5 }, (_, i) => ({ revision: 1, full: false, workspaces: [], removed: [], reads: i ? {} : stamps }))].map(listPollEvent);
  assert.deepEqual(polls[0]!.full, true); assert.ok(polls[1]!.readsBytes > 2, "stamps are reported apart");
  const quiet = feedIdleVerdict(polls, 90_000);
  assert.equal(quiet.fullPushes, 1, "the first full answer is an answer"); assert.equal(quiet.pushes, 5); assert.equal(quiet.over, false);
  assert.ok(quiet.kbPerMin < 1, `stamps never count as resent entries (${quiet.kbPerMin} KB a minute)`);
  // A poll that resends the 153-PR workspace every 15 s is churn.
  const big = { ...entry, prs: Array.from({ length: 153 }, (_, i) => ({ key: `example/app#${i}`, snapshot: { title: "x".repeat(1000) } })) };
  const churn = feedIdleVerdict([polls[0]!, ...Array.from({ length: 6 }, () => listPollEvent({ full: false, workspaces: [big], removed: [] }))], 90_000);
  assert.equal(churn.over, true);
  assert.equal(feedIdleVerdict([], 90_000).fullPushes, 0, "no answer at all is still caught");
});

/**
 * readings-count-every-attempt (2026-12-04): the fixture a budget is derived from read only each run's latest attempt,
 * so a re-run that passed hid the attempt that failed (#492: 248 failed, its re-run read 236). Every attempt counts,
 * and probe/* branches (deliberate regressions) never do.
 */
/**
 * superseded-push-runs-never-queue (2026-12-15): ci.yml's push group was one per run, so every merge to main queued its
 * own run (37 in a day on a 20-runner pool) and a v* tag's publish waited behind them. Push runs share a group per
 * branch and never cancel a started run (main's readings need it to finish); a newer push replaces only the queued one,
 * and --drift skips those cancelled runs so they don't take its run window.
 */
test("scale budget: main's push runs replace only a queued run, and --drift skips cancelled runs", async () => {
  const ci = await readFile(".github/workflows/ci.yml", "utf8");
  const group = ci.match(/^concurrency:\n\s+group: (.+)\n\s+cancel-in-progress: (.+)$/m);
  assert.ok(group, "ci.yml has a workflow-level concurrency group");
  assert.match(group[1], /format\('push-\{0\}', github\.ref\)/, "push runs share one group per branch");
  assert.doesNotMatch(group[1], /run_id/, "not one group per run");
  assert.equal(group[2].trim(), "${{ github.event_name == 'pull_request' }}", "only PR runs cancel a run in progress");
  const b = await import("../scripts/scale-budget.mjs");
  const run = { status: "completed", conclusion: "success", head_branch: "main" };
  assert.equal(b.runCountsForReadings(run), true);
  assert.equal(b.runCountsForReadings({ ...run, conclusion: "failure" }), true, "a failed run's readings still count");
  assert.equal(b.runCountsForReadings({ ...run, conclusion: "cancelled" }), false, "a superseded run carries no readings");
  assert.equal(b.runCountsForReadings({ ...run, status: "in_progress", conclusion: null }), false);
  assert.equal(b.runCountsForReadings({ ...run, head_branch: "probe/idle-1" }), false);
  const src = await readFile("scripts/scale-readings.mjs", "utf8");
  assert.match(src, /got\.filter\(runCountsForReadings\)/, "scale-readings picks runs with runCountsForReadings");
});

test("scale budget: CI readings count every attempt of a run, never probe branches", async () => {
  const b = await import("../scripts/scale-budget.mjs");
  assert.deepEqual(b.runAttempts({ run_attempt: 3 }), [1, 2, 3], "a re-run's earlier attempts are read too");
  assert.deepEqual(b.runAttempts({ run_attempt: 1 }), [1]);
  assert.deepEqual(b.runAttempts({}), [1]);
  assert.equal(b.isProbeBranch("probe/scale-retain-20"), true);
  assert.equal(b.isProbeBranch("main"), false);
  assert.equal(b.isProbeBranch("fix/probe-names"), false);
  const src = await (await import("node:fs/promises")).readFile("scripts/scale-readings.mjs", "utf8");
  assert.match(src, /runAttempts\(run\)/, "scale-readings reads every attempt");
  assert.doesNotMatch(src, /attempts\/\$\{run\.run_attempt\}/, "not only the latest attempt");
});

/** idle-reading-names-its-settles: the scale-diag line says where the worker's settles fell around the idle window. */
test("scale budget: settles around the idle window, in seconds from its start", async () => {
  const b = await import("../scripts/scale-budget.mjs");
  const window = { from: 100_000, to: 190_000 };
  const settles = [{ at: 280_000, beforeMb: 233, afterMb: 193 }, { at: 40_000, beforeMb: 250, afterMb: 205 }, { at: 160_400, beforeMb: 231, afterMb: 192 }];
  assert.deepEqual(b.settlesAround(settles, window), [{ s: -60, dropMb: 45 }, { s: 60, dropMb: 39 }], "after the window is left out; before is negative");
  assert.deepEqual(b.settlesAround(undefined, window), []);
  assert.deepEqual(b.settlesAround(settles, null), []);
});

/**
 * gates-never-fail-their-own-readings (2026-12-09): two runs that changed nothing failed on noise in one day. The
 * v2.7.4 publish read idle CPU 3.2 % against a typed-in 3 % (608 CI readings 2026-12-04 to 12-09: median 2.0, SD 0.36,
 * flat by day: no creep), and #636 judged its peak 337 MB against 336.4, then 326 on the same commit. The peak budget
 * took the judged median's spread from one start's (medianSpreadMb, starts taken as independent: 2.1), but starts in one
 * run share their runner: CI's judged medians spread 3.0 (151 runs from 2026-12-08), so 336.4 sat 2.5 SD over main and
 * failed ~1 run in 150. Each budget's spread is the spread of the very statistic it judges, read from CI.
 */
test("scale budget: CI's own steady readings never fail their gates: the judged peak and idle CPU", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  const read = async (f: string) => (await readFile(`tests/fixtures/${f}`, "utf8")).split("\n").filter(Boolean).map(Number);
  const sd = (xs: number[]) => { const m = xs.reduce((n, x) => n + x, 0) / xs.length; return Math.sqrt(xs.reduce((n, x) => n + (x - m) ** 2, 0) / xs.length); };
  const judged = await read("ci-judged-peak.txt");
  assert.ok(judged.length >= b.MIN_READINGS, "enough judged peaks");
  // CI_PEAK_MEDIAN_SD_MB: the larger of the judged medians' own spread and independent starts' (medianSpreadMb), so it
  // never sits under the spread of the statistic it judges.
  const starts = (await read("ci-peak-rss.txt"));
  const wider = Math.max(sd(judged), b.medianSpreadMb(starts, b.PEAK_COLD_STARTS));
  assert.ok(b.CI_PEAK_MEDIAN_SD_MB >= sd(judged) && Math.abs(wider - b.CI_PEAK_MEDIAN_SD_MB) <= 0.3, `CI_PEAK_MEDIAN_SD_MB ${b.CI_PEAK_MEDIAN_SD_MB} is the larger of the judged medians' spread ${sd(judged).toFixed(2)} and independent starts' ${b.medianSpreadMb(starts, b.PEAK_COLD_STARTS).toFixed(2)}`);
  assert.ok(Math.abs(median(judged) - b.CI_PEAK_P50_MB) <= 1, `CI_PEAK_P50_MB ${b.CI_PEAK_P50_MB} vs the judged medians' ${median(judged)}`);
  assert.deepEqual(judged.filter(x => b.peakVerdict([x], b.REALISTIC_PEAK_BUDGET_MB).over), [], "no judged peak CI read fails the peak budget");
  const cpu = await read("ci-idle-cpu.txt");
  assert.ok(cpu.length >= b.MIN_READINGS && cpu.every(Number.isFinite), "enough idle CPU readings");
  assert.equal(b.REALISTIC_CPU_BUDGET_PCT, b.CI_CPU_P50_PCT + b.SPREAD_SDS * b.CI_CPU_SD_PCT, "computed, not typed in");
  assert.ok(Math.abs(median(cpu) - b.CI_CPU_P50_PCT) <= 0.1 && Math.abs(sd(cpu) - b.CI_CPU_SD_PCT) <= 0.05, `CI_CPU_* vs the readings' median ${median(cpu)}, SD ${sd(cpu).toFixed(3)}`);
  assert.deepEqual(cpu.filter(x => x > b.REALISTIC_CPU_BUDGET_PCT), [], "no idle CPU CI read fails the CPU budget");
  assert.equal(b.cpuBudgetPct("realistic"), b.REALISTIC_CPU_BUDGET_PCT);
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.match(pkg.scripts["test:scale"], /--cpu-budget realistic/, "test:scale judges the derived CPU budget, not a typed-in one");
});

/**
 * peak-follows-main (2026-12-09): with the peak's spread honest, small steps hide under one run's noise, as idle's did.
 * Main's judged peak stepped 328 → 333 on 2026-12-06 and nobody saw it until runs failed at 339. peakDriftVerdict judges
 * main's latest DRIFT_WINDOW judged peaks against CI_PEAK_P50_MB, in the scale-drift job, like idleDriftVerdict.
 */
test("scale budget: the peak budget's median must describe main's latest judged peaks", async () => {
  const b = await import("../scripts/scale-budget.mjs");
  const at = (i: number) => new Date(Date.UTC(2026, 11, 7, 0, 40 * i)).toISOString();
  const steady = [329, 327, 331, 328, 330, 326, 329, 332, 328, 330, 327, 329, 331, 328, 329].map((x, i) => ({ at: at(i), peakMb: x - 329 + b.CI_PEAK_P50_MB }));
  assert.equal(b.peakDriftVerdict(steady).over, false);
  assert.equal(b.peakDriftVerdict(steady.map(r => ({ ...r, peakMb: r.peakMb + 5 }))).over, true, "a +5 MB step on main fails the drift check");
  assert.equal(b.peakDriftVerdict(steady.slice(0, 5).map(r => ({ ...r, peakMb: r.peakMb + 9 }))).over, false, "too few readings judge nothing");
  const { readFile } = await import("node:fs/promises");
  const src = await readFile("scripts/scale-readings.mjs", "utf8");
  assert.match(src, /peakDriftVerdict\(/, "scale-readings --drift checks the peak too");
  assert.deepEqual(b.scaleDiagReadings(`x scale-diag ${JSON.stringify({ judgedPeakMb: 330, idleMedianMb: 231, cpuPct: 2.1 })}`), [{ idleMb: 231, peakMb: 330, roundPeakMb: 330, cpu: null, image: null, youngCapMb: null, cpuPct: 2.1 }], "the scale-diag line carries idle CPU");
});

/**
 * budgets-are-constants (2026-12-09, lead's check before #645): a budget read from rolling CI history at run time would
 * rise with a slow creep and never fail it. The budgets are numbers in the repo, computed from named constants only,
 * and only a PR moves them (with this pin and the fixtures). scale-budget.mjs imports nothing and reads nothing.
 */
test("scale budget: the gates' budgets are repo constants, never read from CI at run time", async () => {
  const { readFile } = await import("node:fs/promises");
  const b = await import("../scripts/scale-budget.mjs");
  assert.equal(b.REALISTIC_PEAK_BUDGET_MB, 247.6);
  assert.equal(b.REALISTIC_CPU_BUDGET_PCT, 3.44);
  assert.equal(b.REALISTIC_IDLE_BUDGET_MB, 231);
  assert.equal(b.peakBudgetMb("realistic"), 247.6); assert.equal(b.cpuBudgetPct("realistic"), 3.44);
  const src = await readFile("scripts/scale-budget.mjs", "utf8");
  assert.doesNotMatch(src, /^\s*import\b|\bimport\(|\brequire\(|readFile|execFile|fetch\(/m, "scale-budget.mjs is pure: no imports, no reads, no network");
  const check = await readFile("scripts/scale-check.mjs", "utf8");
  assert.doesNotMatch(check, /scale-readings|ci-(judged-peak|idle-cpu|idle-rss|peak-rss)\.txt/, "scale-check never reads CI history or the fixtures");
});

/**
 * peak-follows-main, what someone sees (2026-12-09): main's 328 → 333 step went unnoticed because nothing judged main's
 * level. When peakDriftVerdict trips, scale-readings --drift exits 1 with an ::error:: annotation, and CI's scale-drift
 * job (every push to main, no continue-on-error) goes red on main's commit. Run on recorded readings (--from).
 */
test("scale drift: a peak step on main fails the scale-drift job (exit 1, ::error::); a steady main passes", async () => {
  const { writeFile, mkdtemp, readFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { CI_IDLE_P50_MB, CI_PEAK_P50_MB } = await import("../scripts/scale-budget.mjs");
  const dir = await mkdtemp(join(tmpdir(), "drift-"));
  const run = async (peak: (i: number) => number) => {
    const f = join(dir, `r${Math.random()}.jsonl`);
    await writeFile(f, Array.from({ length: 20 }, (_, i) => JSON.stringify({ youngCapMb: 8, at: `2026-12-07T${String(i).padStart(2, "0")}:00:00Z`, sha: `c0ffee${String(i).padStart(2, "0")}`, idleMb: CI_IDLE_P50_MB, peakMb: peak(i) })).join("\n") + "\n");
    return spawnSync(process.execPath, ["scripts/scale-readings.mjs", "--drift", "--from", f], { encoding: "utf8", timeout: 20_000, env: { ...process.env, GH_TOKEN: "" } });
  };
  const steady = await run(i => CI_PEAK_P50_MB - 2 + (i % 5));
  assert.equal(steady.status, 0, steady.stderr);
  assert.match(steady.stdout, new RegExp(`judged peaks \\(since [^)]*; the last \\d+ h, at least \\d+, at most \\d+\\): median \\d+ MB, CI_PEAK_P50_MB ${CI_PEAK_P50_MB} `));
  const step = await run(i => i < 8 ? CI_PEAK_P50_MB - 1 + (i % 3) : CI_PEAK_P50_MB + 4 + (i % 3));
  assert.equal(step.status, 1, "the job fails");
  assert.match(step.stderr, /::error::main's test:scale judged peak moved up \d+ MB/);
  const job = (await readFile(".github/workflows/ci.yml", "utf8")).split(/^  scale-drift:$/m)[1]?.split(/^  \S/m)[0] ?? "";
  assert.doesNotMatch(job, /continue-on-error/, "a failing drift check is a red job on main, not a warning");
});

/**
 * idle-is-judged-per-runner-image, what someone sees (2026-12-10): a red idle drift named no runner, so a -10 that was
 * the runner mix read like a code step. scale-readings --drift prints each judged reading with its image, one verdict
 * line per known image plus the pooled one, and a note for an image too new for its own entry. Run on recorded readings.
 */
test("scale drift: the job log names each reading's runner image, and a red idle verdict names the image that moved", async () => {
  const { writeFile, mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const b = await import("../scripts/scale-budget.mjs");
  // An image without its own entry (CI_IDLE_IMAGES) is judged in the pooled window only, and the log says so; a known
  // image also gets its own verdict line.
  const level = b.CI_IDLE_P50_MB; const known = "v24.22.3 7.0.0-1020-azure";
  const dir = await mkdtemp(join(tmpdir(), "drift-image-"));
  const run = async (reading: (i: number) => { idleMb: number; image: string }) => {
    const f = join(dir, `r${Math.random()}.jsonl`);
    await writeFile(f, Array.from({ length: 40 }, (_, i) => JSON.stringify({ youngCapMb: 8, at: `2026-12-07T${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}:00Z`, sha: `c0ffee${String(i).padStart(2, "0")}`, peakMb: b.CI_PEAK_P50_MB, ...reading(i) })).join("\n") + "\n");
    return spawnSync(process.execPath, ["scripts/scale-readings.mjs", "--drift", "--from", f], { encoding: "utf8", timeout: 20_000, env: { ...process.env, GH_TOKEN: "" } });
  };
  // Main draws two images at the capped level (they read 2 MB apart): nothing fires, and the log says which read what.
  const newcomer = "v26.0.0 8.0.0-1001-azure";
  const mixed = await run(i => i % 2 ? { idleMb: level + 2, image: newcomer } : { idleMb: level + (i % 3) - 1, image: known });
  assert.equal(mixed.status, 0, mixed.stderr);
  assert.match(mixed.stdout, new RegExp(`idle ${level + 2} MB \\[${newcomer}\\]`), "each reading names its image");
  for (const image of [newcomer, known].filter(i => !b.CI_IDLE_IMAGES[i])) assert.match(mixed.stdout, new RegExp(`runner image ${image.replace(/\./g, "\\.")}: \\d+ of the last ${b.DRIFT_WINDOW}; fewer than MIN_READINGS`), `${image} is judged only in the pooled window, and the log says so`);
  assert.match(mixed.stdout, /idle medians pooled \(every runner image\)/);
  if (b.CI_IDLE_IMAGES[known]) assert.match(mixed.stdout, new RegExp(`idle medians on runner image ${known.replace(/\./g, "\\.")}: median ${level} MB`), "a known image gets its own verdict line");
  // A step on every image: red, and the error says the pooled level moved.
  const step = await run(i => ({ idleMb: level + (i < 20 ? 0 : 6) + (i % 3) - 1, image: i % 2 ? newcomer : known }));
  assert.equal(step.status, 1, "the job fails");
  assert.match(step.stderr, /::error::main's test:scale idle level pooled \(every runner image\) moved up \d+ MB/);
});

/**
 * #929 review (2026-12-16): the known image's own limit came out at 1.5 MB from whole-MB readings (MAD 1), so it is
 * floored at the pooled limit (imageLimitMb). Replayed through scale-readings --drift on the fixture's own readings:
 * the fixture as it was stays green, and a +5 MB level step on that image alone goes red and names it.
 */
test("scale drift: with the floor, a +5 MB step on the known image still goes red, and the fixture's own readings don't", async t => {
  const { writeFile, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tempDir } = await import("./support/store-temp-dir.ts");
  const { spawnSync } = await import("node:child_process");
  const b = await import("../scripts/scale-budget.mjs");
  const rows = idleFixture(await readFile("tests/fixtures/ci-idle-rss.txt", "utf8"));
  const [known] = Object.keys(b.CI_IDLE_IMAGES);
  assert.ok(known, "the fixture has a known image");
  const dir = await tempDir(t, "drift-floor-");
  const replay = async (readings: { idleMb: number; image: string | null }[]) => {
    const f = join(dir, `r${Math.random()}.jsonl`);
    await writeFile(f, readings.map((r, i) => JSON.stringify({ youngCapMb: 8, at: new Date(Date.UTC(2026, 11, 16, 0, 0) + i * 1_800_000).toISOString(), sha: `c0ffee${String(i).padStart(2, "0")}`, peakMb: b.CI_PEAK_P50_MB, idleMb: r.idleMb, image: r.image })).join("\n") + "\n");
    return spawnSync(process.execPath, ["scripts/scale-readings.mjs", "--drift", "--from", f], { encoding: "utf8", timeout: 20_000, env: { ...process.env, GH_TOKEN: "" } });
  };
  const plain = await replay(rows);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, new RegExp(`on runner image ${known.replace(/\./g, "\\.")}: median \\d+ MB, budget median ${b.CI_IDLE_IMAGES[known].p50Mb} \\([+-]\\d+, limit ±${b.DRIFT_LIMIT_MB}\\)`), "the image is judged at the pooled floor");
  // The image's last DRIFT_WINDOW readings stepped 5 MB above its own median; every other reading as read.
  const own = rows.filter(r => r.image === known).slice(-b.DRIFT_WINDOW);
  const off = median(own.map(r => r.idleMb)) - b.CI_IDLE_IMAGES[known].p50Mb;
  const stepped = rows.map(r => own.includes(r) ? { ...r, idleMb: r.idleMb + 5 - off } : r);
  const red = await replay(stepped);
  assert.equal(red.status, 1, "a +5 MB step on the known image fails scale-drift");
  assert.match(red.stderr, new RegExp(`::error::main's test:scale idle level on runner image ${known.replace(/\./g, "\\.")} moved up 5 MB`));
});

/**
 * idle-reading-waits-out-a-settle (2026-12-15): a settle in or within SETTLE_CLEAR_MS before the idle window pulled
 * a fifth of CI's readings 4-20 MB low, and that noise forced #800's pins down. The window waits out a settle; the budget
 * reads in-phase readings only.
 */
test("idle phase: a settle inside the window or SETTLE_CLEAR_MS before it puts the reading out of phase", async () => {
  const { idleInPhase, SETTLE_CLEAR_MS } = await import("../scripts/scale-budget.mjs");
  const clear = SETTLE_CLEAR_MS / 1000;
  assert.equal(idleInPhase([], 90), true, "no settle");
  assert.equal(idleInPhase([{ s: -clear - 1, dropMb: 41 }], 90), true, "long enough before");
  assert.equal(idleInPhase([{ s: -clear + 10, dropMb: 44 }], 90), false, "RSS still climbing back");
  assert.equal(idleInPhase([{ s: -clear, dropMb: 76 }], 90), true, "a window started SETTLE_CLEAR_MS after a settle (phasedWindowStart) is in phase");
  assert.equal(idleInPhase([{ s: 30, dropMb: 52 }], 90), false, "inside the window");
  assert.equal(idleInPhase(undefined, 90), null, "a line without settles can't say");
});

test("idle phase: the window starts SETTLE_CLEAR_MS after the latest settle, never before the phase starts", async () => {
  const { phasedWindowStart, SETTLE_CLEAR_MS } = await import("../scripts/scale-budget.mjs");
  assert.equal(phasedWindowStart(1_000_000, []), 1_000_000);
  assert.equal(phasedWindowStart(1_000_000, [700_000]), 1_000_000, "an old settle is already cleared");
  assert.equal(phasedWindowStart(1_000_000, [990_000, 1_040_000, NaN]), 1_040_000 + SETTLE_CLEAR_MS);
});

test("idle phase: an RSS drop of SETTLE_DROP_MB is a settle, counted once; small wobbles are not", async () => {
  const { settleDrops, distinctSettles, SETTLE_DROP_MB } = await import("../scripts/scale-budget.mjs");
  const mbs = [231, 233, 232, 234, 233, 233 - SETTLE_DROP_MB - 23, 189, 191, 193, 194, 196, 197];
  const timed = mbs.map((mb, i) => ({ at: 50_000 + i * 500, mb }));
  assert.deepEqual(settleDrops(timed), [52_500]);
  assert.deepEqual(settleDrops(timed.map(t => ({ ...t, mb: 230 + (t.at % 3) }))), []);
  assert.deepEqual(distinctSettles([52_500, 51_000, 90_000, NaN]), [51_000, 90_000], "the heartbeat's time and the drop scale-check saw are one");
});

test("idle phase: scale-diag readings carry inPhase, from scale-check's verdict or from the settles", async () => {
  const { scaleDiagReadings } = await import("../scripts/scale-budget.mjs");
  const line = (d: object) => `2026-12-15T10:00:00Z scale-diag ${JSON.stringify({ idleMedianMb: 237, ...d })}`;
  const r = scaleDiagReadings([line({ idleInPhase: false, idleSettles: [] }), line({ idleSettles: [{ s: 40, dropMb: 47 }], idleWindowS: 90 }), line({ idleSettles: [] }), line({})].join("\n"));
  assert.deepEqual(r.map(x => x.inPhase), [false, false, true, undefined]);
});

test("idle phase: scale-readings leaves out-of-phase readings out of the idle numbers, never the peak's", async () => {
  const { writeFile, mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { CI_IDLE_P50_MB, CI_PEAK_P50_MB } = await import("../scripts/scale-budget.mjs");
  const f = join(await mkdtemp(join(tmpdir(), "phase-")), "r.jsonl");
  await writeFile(f, Array.from({ length: 20 }, (_, i) => JSON.stringify({ youngCapMb: 8, at: `2026-12-15T${String(i).padStart(2, "0")}:00:00Z`, sha: `beef${String(i).padStart(2, "0")}`, idleMb: i % 4 === 0 ? CI_IDLE_P50_MB - 30 : CI_IDLE_P50_MB, peakMb: CI_PEAK_P50_MB, ...(i % 4 === 0 ? { inPhase: false } : {}) })).join("\n") + "\n");
  const out = spawnSync(process.execPath, ["scripts/scale-readings.mjs", "--drift", "--from", f], { encoding: "utf8", timeout: 20_000, env: { ...process.env, GH_TOKEN: "" } });
  assert.equal(out.status, 0, out.stderr + out.stdout);
  assert.match(out.stdout, /5 of 20 readings out of phase/);
  assert.match(out.stdout, new RegExp(`judged peaks \\(since [^)]*\\): median ${CI_PEAK_P50_MB} MB`));
});

test("idle phase: scale-check waits out a settle in its plain idle window and says so on the scale-diag line", async () => {
  const src = await readFile("scripts/scale-check.mjs", "utf8");
  assert.match(src, /phasedWindowStart\(/, "the window restarts past a settle");
  assert.match(src, /IDLE_EXTRA_WINDOWS/, "and at most so many times");
  assert.match(src, /scale-diag \$\{JSON\.stringify\(\{[^\n]*idleInPhase: worker\.idleInPhase/);
});
