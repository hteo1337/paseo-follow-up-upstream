import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import * as b from "../scripts/scale-budget.mjs";

// over-budget-is-paired and ci-measures-a-capped-young-generation. tests/fixtures/ci-capped-runs.txt: test:scale under
// the cap, one run a line ("run job kind idleMb inPhase judgedPeakMb image coldPeaks"), several runs per job on one runner.
type Run = { run: string; job: string; kind: string; idleMb: number; inPhase: boolean; peakMb: number };
const runs: Run[] = (await readFile("tests/fixtures/ci-capped-runs.txt", "utf8")).split("\n").filter(l => l.trim() && !l.startsWith("#"))
  .map(l => { const [run, job, kind, idle, inPhase, peak] = l.trim().split(/\s+/); return { run, job, kind, idleMb: Number(idle), inPhase: inPhase === "true", peakMb: Number(peak) }; });
const jobs = [...new Set(runs.map(r => `${r.run} ${r.job}`))].map(k => runs.filter(r => `${r.run} ${r.job}` === k));
const plainOf = (job: Run[]) => job.filter(r => r.kind === "plain");
const pooledSd = (key: "idleMb" | "peakMb") => {
  let ss = 0, df = 0;
  for (const job of jobs) { const v = plainOf(job).map(r => r[key]); const m = v.reduce((n, x) => n + x, 0) / v.length; ss += v.reduce((n, x) => n + (x - m) ** 2, 0); df += v.length - 1; }
  return Math.sqrt(ss / df);
};
/**
 * tests/fixtures/ci-round-peaks.txt: real same-runner reads with every cold-start peak ("source job tree mb cold,..."):
 * CI's own rounds (each tree read twice on its job's runner) and the planted runs. One group per (job, tree or plain/+10).
 */
type ColdRead = { source: string; job: string; tree: string; mb: number; cold: number[] };
const coldReads: ColdRead[] = (await readFile("tests/fixtures/ci-round-peaks.txt", "utf8")).split("\n").filter(l => l.trim() && !l.startsWith("#"))
  .map(l => { const [source, job, tree, mb, cold] = l.trim().split(/\s+/); return { source: source!, job: job!, tree: tree!, mb: Number(mb), cold: cold!.split(",").map(Number) }; });
const groupKey = (r: ColdRead) => (r.source === "ci" ? `${r.job} ${r.tree}` : `${r.job} ${r.mb}`);
const roundPeakSd = (() => {
  let ss = 0, df = 0;
  const plain = coldReads.filter(r => r.mb === 0);
  for (const k of new Set(plain.map(groupKey))) {
    const v = plain.filter(r => groupKey(r) === k).map(r => b.roundPeakMb({ coldPeaksMb: r.cold })!);
    if (v.length < 2) continue;
    const m = v.reduce((n, x) => n + x, 0) / v.length; ss += v.reduce((n, x) => n + (x - m) ** 2, 0); df += v.length - 1;
  }
  return Math.sqrt(ss / df);
})();
/** A round as the fallback reads it: base, head, base, head, all fresh. */
const round = (h1: Partial<Run>, b1: Partial<Run>, b2: Partial<Run>, h2: Partial<Run>, step = 0) => [
  { tree: "base" as const, idleMb: b1.idleMb, peakMb: b1.peakMb, inPhase: true },
  { tree: "head" as const, idleMb: h1.idleMb! + step, peakMb: h1.peakMb! + step, inPhase: true },
  { tree: "base" as const, idleMb: b2.idleMb, peakMb: b2.peakMb, inPhase: true },
  { tree: "head" as const, idleMb: h2.idleMb! + step, peakMb: h2.peakMb! + step, inPhase: true },
];

test("scale paired: the limits come from the fixture's same-runner spread, as the code comment says", () => {
  assert.ok(jobs.length >= 12 && jobs.every(j => plainOf(j).length >= 3), `${jobs.length} jobs, 3 plain runs each`);
  assert.ok(Math.abs(b.CI_SAME_RUNNER_IDLE_SD_MB - pooledSd("idleMb")) <= 0.05, `idle ${b.CI_SAME_RUNNER_IDLE_SD_MB} vs ${pooledSd("idleMb").toFixed(2)}`);
  // The peak's SD is the round's own measure, the cold-start mean, read from real same-runner reads (round-peak-is-the-cold-start-mean).
  assert.ok(Math.abs(b.CI_SAME_RUNNER_PEAK_SD_MB - roundPeakSd) <= 0.05, `peak ${b.CI_SAME_RUNNER_PEAK_SD_MB} vs ${roundPeakSd.toFixed(2)} (tests/fixtures/ci-round-peaks.txt)`);
  assert.equal(b.PAIRED_IDLE_LIMIT_MB, Math.round(b.PAIR_SDS * b.CI_SAME_RUNNER_IDLE_SD_MB * 10) / 10);
  assert.equal(b.PAIRED_PEAK_LIMIT_MB, Math.round(b.PAIR_SDS * b.CI_SAME_RUNNER_PEAK_SD_MB * 10) / 10);
  assert.equal(b.PAIRS, 2);
});

test("scale paired: a run over budget on runner level alone passes the round, on either leg", () => {
  // Every job's own plain runs as base and head (one tree, one runner): the round reads noise.
  for (const job of jobs) {
    const [p1, p2, p3] = plainOf(job);
    for (const [h1, b1, b2, h2] of [[p1, p2, p3, p1], [p2, p1, p3, p3], [p3, p1, p2, p2]])
      for (const leg of ["idle", "peak"] as const) {
        const v = b.pairedVerdict(round(h1, b1, b2, h2), { leg });
        assert.equal(v.over, false, `${leg} ${job[0].job}: ${JSON.stringify(v)}`);
      }
  }
});

test("scale paired: a real step fails the round: the fixture's planted +10 MB on most runners, +15 nearly always, +20 always", () => {
  let caught = 0, planted = 0; const fifteen: boolean[] = [];
  for (const job of jobs) {
    const [p1, p2, p3] = plainOf(job);
    for (const r of job.filter(x => x.kind === "retain")) {
      planted++;
      // The planted run is the PR's head; the round's second head is planted too (same tree), here the planted run again.
      if (b.pairedVerdict([{ tree: "head", idleMb: r.idleMb, inPhase: true }, { tree: "base", idleMb: p1.idleMb, inPhase: true }, { tree: "base", idleMb: p2.idleMb, inPhase: true }, { tree: "head", idleMb: r.idleMb, inPhase: true }], { leg: "idle" }).over) caught++;
    }
    for (const leg of ["idle", "peak"] as const) {
      // Each of the job's plain runs as the head in turn, the other two as base: +15 on one runner's noise, and +20.
      for (const [h, b1, b2] of [[p1, p2, p3], [p2, p1, p3], [p3, p1, p2]]) {
        fifteen.push(b.pairedVerdict(round(h, b1, b2, h, 15), { leg }).over);
        assert.equal(b.pairedVerdict(round(h, b1, b2, h, 20), { leg }).over, true, `${leg} +20 on ${job[0].job}`);
      }
    }
  }
  assert.ok(planted >= 12 && caught / planted >= 0.75, `planted +10 MB confirmed by the round in ${caught} of ${planted} runs`);
  assert.ok(fifteen.filter(Boolean).length / fifteen.length >= 0.95, `+15 MB confirmed in ${fifteen.filter(Boolean).length} of ${fifteen.length} rounds`);
  const flat = { idleMb: 230, peakMb: 248 };
  assert.equal(b.pairedVerdict(round(flat, flat, flat, flat, b.PAIRED_IDLE_LIMIT_MB + 0.1), { leg: "idle" }).over, true, "just over the limit fails");
  assert.equal(b.pairedVerdict(round(flat, flat, flat, flat, b.PAIRED_IDLE_LIMIT_MB), { leg: "idle" }).over, false, "the limit itself passes");
});

test("scale paired: too few pairs never passes an over-budget reading; one round, one order", () => {
  const flat = { idleMb: 230, peakMb: 248 };
  const r = round(flat, flat, flat, flat);
  assert.equal(b.pairedVerdict(r.map((x, i) => (i === 2 ? { ...x, inPhase: false } : x)), { leg: "idle" }).state, "incomplete");
  assert.equal(b.pairedVerdict(r.map((x, i) => (i === 2 ? { ...x, inPhase: false } : x)), { leg: "peak" }).state, "noise", "a settle doesn't move the peak");
  assert.equal(b.pairedVerdict(r.map((x, i) => (i === 3 ? { ...x, peakMb: null } : x)), { leg: "peak" }).over, true);
  assert.equal(b.pairedVerdict([], { leg: "idle" }).over, true);
  assert.deepEqual(b.pairOrder(), ["base", "head", "base", "head"]);
});

test("scale paired: the check says the budget, the measured value and the paired step in plain words", () => {
  assert.equal(b.budgetLine({ leg: "idle", mb: 238, budgetMb: 236.4 }), "Worker idle memory (median of the idle window): 238 MB, budget 236.4 MB: over by 1.6 MB.");
  assert.match(b.budgetLine({ leg: "peak", mb: 247, budgetMb: 253 }), /peak memory .*: 247 MB, budget 253 MB: within\.$/);
  const flat = { idleMb: 230, peakMb: 248 };
  assert.match(b.pairedLine(b.pairedVerdict(round(flat, flat, flat, flat, 1), { leg: "idle" })), /reads \+1 MB against its base on this runner \(pairs \+1 MB, \+1 MB\), limit [\d.]+ MB: within/);
  assert.match(b.pairedLine(b.pairedVerdict(round(flat, flat, flat, flat, 12), { leg: "peak" })), /\(peak\): this PR reads \+12 MB .* a real step/);
  assert.match(b.pairedLine(b.pairedVerdict([], { leg: "idle" })), /only 0 of 2 base\/head pairs/);
});

test("scale paired: creep under the paired limit, PR after PR, still turns main's scale-drift red", () => {
  const step = Math.floor(b.PAIRED_IDLE_LIMIT_MB) - 1; const flat = { idleMb: 230, peakMb: 248 };
  assert.equal(b.pairedVerdict(round(flat, flat, flat, flat, step), { leg: "idle" }).over, false, "each PR passes the round");
  const readings: number[] = []; let level = b.CI_IDLE_P50_MB; let red = -1;
  for (let merge = 0; merge < 6 && red < 0; merge++) {
    for (let k = 0; k < b.DRIFT_WINDOW; k++) readings.push(level + [0, 1, -1][k % 3]);
    if (b.idleDriftVerdicts(readings.map(idleMb => ({ idleMb, image: null }))).some(v => v.over)) red = merge;
    level += step;
  }
  assert.ok(red > 0, `red after ${red} steps of ${step} MB (limit ${b.DRIFT_LIMIT_MB})`);
});

test("scale paired: only PR CI's verify pairs; test:scale is capped and test:scale:live, the users' path, is not", async () => {
  const readings = await readFile("scripts/scale-readings.mjs", "utf8");
  assert.match(readings, /idleDriftVerdicts\(all\)/, "--drift judges against the absolute CI_IDLE_P50_MB, never a base");
  assert.match(readings, /peakDriftVerdict\(read\)/);
  const ci = await readFile(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /- run: npm run verify\n\s+env:\n\s+SCALE_PAIRED_FALLBACK: \$\{\{ runner\.temp \}\}\/scale-over-budget\.json/);
  assert.match(ci, /node scripts\/scale-paired\.mjs "\$READING"/);
  assert.doesNotMatch(await readFile(".github/workflows/publish-npm.yml", "utf8"), /SCALE_PAIRED_FALLBACK/, "a release's gate is the plain budget");
  const check = await readFile("scripts/scale-check.mjs", "utf8");
  assert.match(check, /process\.env\.SCALE_PAIRED_FALLBACK && !REPORT_ONLY/);
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.match(pkg.scripts["test:scale"], new RegExp(`--young-cap ${b.CI_YOUNG_CAP_MB}\\b`));
  assert.doesNotMatch(pkg.scripts["test:scale:live"], /--young-cap/, "the users' path stays uncapped");
  const paired = await readFile("scripts/scale-paired.mjs", "utf8");
  assert.doesNotMatch(paired, /\bwhile\s*\(|retry/i, "one round, no retries");
});

test("scale planted: the planted runs parse per job and the table reads over budget, confirmed and caught", () => {
  const diag = (idle: number, peak: number) => `scale-diag ${JSON.stringify({ idleMedianMb: idle, judgedPeakMb: peak, idleInPhase: true, youngCapMb: 8 })}`;
  const log = ["PLANTED-RUN 0", diag(230, 248), "PLANTED-RUN 10", diag(241, 258), "PLANTED-RUN 15", diag(245, 263), "PLANTED-RUN 20", diag(250, 268), "PLANTED-RUN 0", diag(231, 247)].join("\n");
  const job = b.plantedRuns(log);
  assert.deepEqual(job.map(r => [r.mb, r.idleMb, r.peakMb]), [[0, 230, 248], [10, 241, 258], [15, 245, 263], [20, 250, 268], [0, 231, 247]]);
  const rows = b.plantedTable([job], { idleBudgetMb: 236.4, peakBudgetMb: 253 });
  assert.deepEqual(rows.map(r => [r.mb, r.leg, r.caughtRate]), [[10, "idle", 1], [10, "peak", 1], [15, "idle", 1], [15, "peak", 1], [20, "idle", 1], [20, "peak", 1]]);
  assert.equal(b.plantedTable([job], { idleBudgetMb: 260, peakBudgetMb: 280 })[0].caughtRate, 0, "under budget is not caught");
});

test("scale planted: with today's budgets the fixture's planted +10 MB fails the PR on most runs and no plain run fails it", () => {
  // The fixture's +10 MB runs (scale-check --retain-mb 10), read as the planted workflow reads them: over the leg's budget
  // AND over the paired limit against the job's own plain runs. A PR fails when either leg is both.
  const planted = jobs.map(job => job.map(r => ({ mb: r.kind === "retain" ? 10 : 0, idleMb: r.idleMb, peakMb: r.peakMb, inPhase: r.inPhase })));
  const rows = b.plantedTable(planted, { idleBudgetMb: b.REALISTIC_IDLE_BUDGET_MB, peakBudgetMb: b.REALISTIC_PEAK_BUDGET_MB }).filter(r => r.mb === 10);
  for (const r of rows) assert.ok(r.runs >= 12 && r.caughtRate! >= 0.75, `${r.leg}: +10 MB caught in ${r.caughtRate} of ${r.runs}`);
  let caught = 0, n = 0;
  for (const job of planted) {
    const plain = job.filter(r => r.mb === 0); const mean = (k: "idleMb" | "peakMb") => plain.reduce((t, r) => t + r[k], 0) / plain.length;
    for (const r of job.filter(r => r.mb === 10)) {
      n++;
      if ((r.idleMb > b.REALISTIC_IDLE_BUDGET_MB && r.idleMb - mean("idleMb") > b.PAIRED_IDLE_LIMIT_MB) || (r.peakMb > b.REALISTIC_PEAK_BUDGET_MB && r.peakMb - mean("peakMb") > b.PAIRED_PEAK_LIMIT_MB)) caught++;
    }
  }
  assert.ok(caught / n >= 0.9, `+10 MB fails the PR in ${caught} of ${n} runs`);
  // Plain runs: at most 1 in 20 over a budget, and those go to the round, where noise passes (tests above).
  const plain = runs.filter(r => r.kind === "plain");
  assert.ok(plain.filter(r => r.idleMb > b.REALISTIC_IDLE_BUDGET_MB || r.peakMb > b.REALISTIC_PEAK_BUDGET_MB).length / plain.length <= 0.05, "plain runs rarely read over");
});

test("scale-probe.yml caps both trees, so a base older than --young-cap is read under the same cap", async () => {
  const wf = await readFile(".github/workflows/scale-probe.yml", "utf8");
  assert.match(wf, new RegExp(`NODE_OPTIONS: --max-semi-space-size=${b.CI_YOUNG_CAP_MB}\\n`));
});

/**
 * 2026-12-16 review of #919: ci.yml runs verify on pushes to main and release/** too, where the commit is a squash merge
 * or a cherry-pick with one parent and its merge base with origin/main is itself. Base == head reads ~0, which would
 * pass an over-budget reading unconfirmed. pairedBase picks a tree that isn't HEAD, or the round fails and says why.
 */
test("scale paired: the base is never the commit itself, on a PR merge ref, a main push and a release push", async () => {
  const [H, P, M, B, T] = ["h".repeat(40), "p".repeat(40), "m".repeat(40), "b".repeat(40), "t".repeat(40)];
  // A PR: CI's merge ref has two parents; the first is main as the merge saw it.
  assert.deepEqual(b.pairedBase({ event: "pull_request", ref: "refs/pull/7/merge", head: H, parents: [M, P] }).base, M);
  // A push to main: the tip before the push when it's an ancestor (a push of several commits is judged whole), else HEAD^.
  assert.deepEqual(b.pairedBase({ event: "push", ref: "refs/heads/main", head: H, parents: [P], before: B, beforeIsAncestor: true }).base, B);
  assert.deepEqual(b.pairedBase({ event: "push", ref: "refs/heads/main", head: H, parents: [P], before: B, beforeIsAncestor: false }).base, P, "a force-pushed before is not a base");
  assert.deepEqual(b.pairedBase({ event: "push", ref: "refs/heads/main", head: H, parents: [P], before: "0".repeat(40) }).base, P);
  // Never the merge base with origin/main on a push: that is HEAD itself.
  assert.notEqual(b.pairedBase({ event: "push", ref: "refs/heads/main", head: H, parents: [P], mergeBase: H }).base, H);
  // A release/** push: its tip before the push; a new release branch: the stable tag it was cut from, so every
  // cherry-pick on it is judged, not only the last; HEAD^ when no tag is found.
  assert.deepEqual(b.pairedBase({ event: "push", ref: "refs/heads/release/v2.8.1", head: H, parents: [P], before: B, beforeIsAncestor: true, releaseTag: T }).base, B);
  assert.deepEqual(b.pairedBase({ event: "push", ref: "refs/heads/release/v2.8.1", head: H, parents: [P], before: "0".repeat(40), releaseTag: T }).base, T);
  assert.deepEqual(b.pairedBase({ event: "push", ref: "refs/heads/release/v2.8.1", head: H, parents: [P], before: "0".repeat(40) }).base, P);
  // The guard: a base equal to the head, or none, fails the round with a plain line.
  const same = b.pairedBase({ event: "push", ref: "refs/heads/main", head: H, parents: [H] });
  assert.equal(same.base, null); assert.match(same.error!, /no base to compare with \(the previous commit on this branch \(HEAD\^\) is this commit itself\), so the over-budget reading stands\./);
  assert.match(b.pairedBase({ event: "workflow_dispatch", head: H, parents: [P], mergeBase: H }).error!, /is this commit itself/);
  assert.match(b.pairedBase({ event: "push", ref: "refs/heads/main", head: H, parents: [] }).error!, /is missing/);
  // The wiring: CI hands the script the push's before, and the script stops on the guard before building anything.
  const ci = await readFile(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /PAIRED_BEFORE: \$\{\{ github\.event\.before \}\}/);
  const paired = await readFile("scripts/scale-paired.mjs", "utf8");
  assert.ok(paired.indexOf("if (error)") > 0 && paired.indexOf("if (error)") < paired.indexOf('git("worktree", "add"'), "the guard runs before the base is built");
});

test("scale paired: verify's over-budget head, picked for reading high, never enters the round's mean", () => {
  // 2026-12-16, #929's planted run on c45082638: a plain run (no change) read idle 233 on 9V74 against a 231 budget, and
  // that job's other plain run read 224. The round ran because 233 was high, so reusing it biased the step toward a
  // failure (233 - 224 alone is 9, over the 6.9 limit). The round reads base, head, base, head fresh and judges only those.
  const tree = { idleMb: 224, peakMb: 243, inPhase: true };
  assert.deepEqual(b.pairOrder(), ["base", "head", "base", "head"]);
  const reads = b.pairOrder().map(t => ({ tree: t, ...tree }));
  const readings = b.roundReadings({ idleMb: 233, peakMb: 260, inPhase: true }, reads);
  assert.equal(readings.length, 4, "only the round's own four reads");
  for (const leg of ["idle", "peak"] as const) {
    const v = b.pairedVerdict(readings, { leg });
    assert.equal(v.stepMb, 0, `${leg}: the high head reading is not in the mean`);
    assert.equal(v.over, false);
  }
  // A real step still reads in the fresh heads.
  const stepped = b.roundReadings({ idleMb: 240, peakMb: 255, inPhase: true }, reads.map(r => (r.tree === "head" ? { ...r, idleMb: r.idleMb + 10, peakMb: r.peakMb + 10 } : r)));
  for (const leg of ["idle", "peak"] as const) assert.equal(b.pairedVerdict(stepped, { leg }).over, true, `${leg}: +10 confirmed`);
});

test("scale planted: +10 and plain are judged through the round itself, so a plain run picked for reading high is no false alarm", async () => {
  // #929's planted run on c45082638, the 9V74 job: plain read 233 against 231, its other plain 224.
  const diag = (idle: number, peak: number) => `scale-diag ${JSON.stringify({ idleMedianMb: idle, judgedPeakMb: peak, idleInPhase: true, youngCapMb: 8 })}`;
  const log = [
    "PLANTED-RUN 0", diag(233, 242), "PLANTED-RUN 10", diag(236, 252), "PLANTED-RUN 15", diag(251, 259), "PLANTED-RUN 20", diag(246, 261),
    "PLANTED-ROUND base 0", diag(224, 241), "PLANTED-ROUND head 10", diag(235, 251), "PLANTED-ROUND head 0", diag(225, 242),
    "PLANTED-ROUND base 0", diag(225, 240), "PLANTED-ROUND head 10", diag(236, 252), "PLANTED-ROUND head 0", diag(224, 241),
  ].join("\n");
  const job = b.plantedRuns(log);
  assert.deepEqual(job.map(r => [r.role, r.mb]), [["verify", 0], ["verify", 10], ["verify", 15], ["verify", 20], ["base", 0], ["head", 10], ["head", 0], ["base", 0], ["head", 10], ["head", 0]]);
  const rows = b.plantedTable([job], { idleBudgetMb: b.REALISTIC_IDLE_BUDGET_MB, peakBudgetMb: b.REALISTIC_PEAK_BUDGET_MB });
  const row = (mb: number, leg: string) => rows.find(r => r.mb === mb && r.leg === leg)!;
  assert.equal(row(0, "idle").overRate, 1, "the plain verify reading is over the idle budget");
  assert.equal(row(0, "idle").by, "round");
  assert.equal(row(0, "idle").caughtRate, 0, "and the round, plain against plain, reads noise: no false alarm");
  for (const leg of ["idle", "peak"] as const) {
    assert.equal(row(10, leg).by, "round");
    assert.equal(row(10, leg).caughtRate, 1, `+10 ${leg}: over budget and confirmed by the round`);
  }
  assert.equal(row(15, "idle").by, "plain runs", "sizes without a round keep the stand-in");
  // The workflow runs exactly that: verify-style readings, then the round in pairOrder, +10 and plain interleaved.
  const wf = await readFile(".github/workflows/scale-planted.yml", "utf8");
  assert.match(wf, /for mb in 0 10 15 20; do echo "PLANTED-RUN \$mb"/);
  const steps = [...wf.matchAll(/"(base|head) (\d+)"/g)].map(m => [m[1], Number(m[2])]);
  assert.deepEqual(steps.filter(([, mb]) => mb === b.ROUND_MB || mb === 0).length, 6);
  assert.deepEqual(steps.filter(([t, mb]) => t === "base" || mb === b.ROUND_MB).map(([t]) => t), b.pairOrder());
  assert.deepEqual(steps.filter(([t, mb]) => t === "base" || (t === "head" && mb === 0)).map(([t]) => t), b.pairOrder());
});

test("scale planted: a round that couldn't read its pairs is unavailable, never confirmed and never judged by the stand-in", () => {
  // #929 review: the over-budget verify reading (233) against the plain one (224) is a 9 MB stand-in step; a job whose
  // +10 round reads went missing, or whose round was incomplete (a head out of phase), must not fall back to it.
  const diag = (idle: number, peak: number) => ({ idleMb: idle, peakMb: peak, inPhase: true });
  const verify = [{ role: "verify" as const, mb: 0, ...diag(224, 241) }, { role: "verify" as const, mb: 10, ...diag(233, 252) }];
  const bases = [{ role: "base" as const, mb: 0, ...diag(224, 241) }, { role: "base" as const, mb: 0, ...diag(225, 241) }];
  const missing = [...verify, ...bases];
  const incomplete = [...verify, bases[0]!, { role: "head" as const, mb: 10, ...diag(224, 242) }, bases[1]!, { role: "head" as const, mb: 10, idleMb: 225, peakMb: 242, inPhase: false }];
  for (const job of [missing, incomplete]) {
    const idle = b.plantedTable([job], { idleBudgetMb: 231, peakBudgetMb: 247.6 }).find(r => r.mb === 10 && r.leg === "idle")!;
    assert.equal(idle.by, "round", "a job with round reads is judged by its round");
    assert.equal(idle.overRate, 1);
    assert.equal(idle.unavailable, 1, "reported as unavailable");
    assert.equal(idle.confirmedRate, 0, "not confirmed");
    assert.equal(idle.caughtRate, 0);
  }
  // #1013 review: a round that asks for more pairs (here +6, +6: close under the 7.7 limit) than the planted job reads
  // has no verdict yet; it is unavailable, neither a catch nor a false alarm.
  const close = [...verify, bases[0]!, { role: "head" as const, mb: 10, ...diag(230, 247) }, bases[1]!, { role: "head" as const, mb: 10, ...diag(231, 247) }];
  const peak = b.plantedTable([close], { idleBudgetMb: 231, peakBudgetMb: 247.6 }).find(r => r.mb === 10 && r.leg === "peak")!;
  assert.deepEqual([peak.by, peak.unavailable, peak.confirmedRate], ["round", 1, 0], JSON.stringify(peak));
  // A job from before the round (verify reads only) keeps the stand-in.
  const legacy = b.plantedTable([verify], { idleBudgetMb: 231, peakBudgetMb: 247.6 }).find(r => r.mb === 10 && r.leg === "idle")!;
  assert.equal(legacy.by, "plain runs"); assert.equal(legacy.confirmedRate, 1);
});

/**
 * pairs-that-disagree-read-more (2026-12-17, #965 job 154155207775): the round's two peak pairs read +11 and +0 (its
 * first base read 236, its second 243, on one runner), and their mean +5.5 against the 4.3 limit failed the PR on one
 * pair. Two pair differences on one runner differ with SD 2 × CI_SAME_RUNNER_*_SD_MB (each difference has √2 of it), so
 * a spread over PAIR_SDS of those is no longer noise the mean can average: the round reads more pairs, up to SPLIT_PAIRS
 * in all, and judges their median. It never requires the pairs to agree.
 */
const r965 = [
  { tree: "base" as const, idleMb: 235, peakMb: 236, inPhase: true }, { tree: "head" as const, idleMb: 219, peakMb: 247, inPhase: true },
  { tree: "base" as const, idleMb: 227, peakMb: 243, inPhase: true }, { tree: "head" as const, idleMb: 238, peakMb: 243, inPhase: true },
];
const pairsOf = (diffs: number[], baseMb = 243) => diffs.flatMap(d => [{ tree: "base" as const, idleMb: 226, peakMb: baseMb, inPhase: true }, { tree: "head" as const, idleMb: 226, peakMb: baseMb + d, inPhase: true }]);

test("scale paired: the split limits come from the same-runner SD of a difference of two pair differences", () => {
  assert.equal(b.SPLIT_PAIRS, 4);
  assert.equal(b.PAIR_SPLIT_PEAK_MB, Math.round(b.PAIR_SDS * 2 * b.CI_SAME_RUNNER_PEAK_SD_MB * 10) / 10);
  // Every CI round in the fixture is a PR that grew nothing measurable: none fails on the cold-start mean.
  assert.equal(b.PAIR_SPLIT_IDLE_MB, Math.round(b.PAIR_SDS * 2 * b.CI_SAME_RUNNER_IDLE_SD_MB * 10) / 10);
  // No plain round built from the fixture's own runs (one tree, one runner) splits.
  for (const job of jobs) {
    const [p1, p2, p3] = plainOf(job);
    for (const [h1, b1, b2, h2] of [[p1, p2, p3, p1], [p2, p1, p3, p3], [p3, p1, p2, p2]])
      for (const leg of ["idle", "peak"] as const) assert.equal(b.pairedVerdict(round(h1, b1, b2, h2), { leg }).split, false, `${leg} ${job[0].job}`);
  }
});

test("scale paired: pairs that split or read close under the limit read more, judged by median and mean (#965, #1010)", () => {
  // As CI judged them (the median of the cold starts): #965's +11, +0 and #1010's +11, +1 read close under 7.7 now.
  const first = b.pairedVerdict(r965, { leg: "peak" });
  assert.deepEqual([first.over, first.more, first.reason], [false, true, "close"], JSON.stringify(first));
  assert.match(b.pairedLine(first), /close under the limit, so the round reads more pairs/);
  const more = [...r965, ...pairsOf([1, -1])];
  const v = b.pairedVerdict(more, { leg: "peak" });
  assert.deepEqual([v.state, v.by, v.pairs, v.over], ["noise", "median", 4, false], JSON.stringify(v));
  assert.equal(v.limitMb, Math.round(b.PAIRED_PEAK_LIMIT_MB * Math.sqrt(b.PAIRS / 4) * 10) / 10, "four pairs: the limit shrinks with the mean's SD");
  assert.match(b.pairedLine(v), /median of 4 pairs/);
  assert.equal(b.pairedVerdict([...more, ...pairsOf([30])], { leg: "peak" }).pairs, 4, "never a fifth pair");
  const none = b.pairedVerdict([...r965, { tree: "base", idleMb: null, peakMb: null, inPhase: false }], { leg: "peak" });
  assert.deepEqual([none.by, none.stepMb, none.over], ["mean", 5.5, false], "no extra pairs: the two-pair mean stands");
  // A split: two pairs further apart than PAIR_SPLIT_PEAK_MB read more, and one wild pair never decides.
  const split = b.pairedVerdict(pairsOf([b.PAIR_SPLIT_PEAK_MB + 4, 0]), { leg: "peak" });
  assert.deepEqual([split.reason, split.more], ["split", true]);
  assert.match(b.pairedLine(split), /disagree by/);
  assert.equal(b.pairedVerdict(pairsOf([b.PAIR_SPLIT_PEAK_MB + 4, 0, 1, -1]), { leg: "peak" }).over, false);
  // #1013 review: one wild pair alone carries the mean of four over the limit (+22, 0, 0, 0: mean 5.5 against 5.4); the
  // mean fails a round only with a second pair over the limit, as 153374316064's 18, -1, 7, 0 has.
  const wild = b.pairedVerdict(pairsOf([22, 0, 0, 0]), { leg: "peak" });
  assert.ok(wild.meanMb! > wild.limitMb, JSON.stringify(wild));
  assert.equal(wild.over, false, `one wild pair never decides: ${JSON.stringify(wild)}`);
  assert.equal(b.pairedVerdict(pairsOf([18, -1, 7, 0]), { leg: "peak" }).over, true, "two pairs over: the mean still fails it");
  // On the round's own measure (each read's cold-start mean), CI's real rounds from the fixture.
  for (const job of ["154155207775", "154206874973", "154208507975", "154147375370"]) {
    const reads = coldReads.filter(r => r.job === job).map(r => ({ tree: r.tree as "base" | "head", idleMb: 226, peakMb: Math.round(r.cold.slice().sort((x, y) => x - y)[2]!), roundPeakMb: b.roundPeakMb({ coldPeaksMb: r.cold }), inPhase: true }));
    const w = b.pairedVerdict(reads, { leg: "peak" });
    assert.equal(w.over, false, `${job}: ${JSON.stringify(w)}`);
  }
});

test("scale paired: a consistent step still fails, split or not; an intermittent step still fails", () => {
  for (const leg of ["idle", "peak"] as const) {
    const key = leg === "peak" ? "peakMb" : "idleMb";
    const steps = (diffs: number[]) => diffs.flatMap(d => [{ tree: "base" as const, idleMb: 226, peakMb: 243, inPhase: true }, { tree: "head" as const, idleMb: 226, peakMb: 243, inPhase: true, [key]: (key === "peakMb" ? 243 : 226) + d }]);
    const consistent = b.pairedVerdict(steps([10, 11]), { leg });
    assert.deepEqual([consistent.split, consistent.by, consistent.over], [false, "mean", true], `${leg}: +10 +11`);
    // A real step whose pairs read far apart (a noisy base read) is still a step on the median.
    const splitStep = b.pairedVerdict(steps([10, 10 + (leg === "peak" ? 17 : 18), 9, 11]), { leg });
    assert.deepEqual([splitStep.by, splitStep.over], ["median", true], `${leg}: split real step`);
    // Planted intermittent: a step on half the head reads (the change grows memory on some runs only), on the fixture's
    // runners. Big enough that half of it is over the limit (peak +12, idle +18): its first two pairs mostly split, so
    // the four pairs judge it, and it fails as the two-pair mean failed it before (153374316064's peak reads 18, -1, 7,
    // 0: median 3.5, so the mean of four, 6, is what keeps it failing).
    for (const job of jobs) {
      const [p1, p2, p3] = plainOf(job);
      const plain = [p1, p2, p3, p1];
      const reads = [0, 1, 2, 3].flatMap(i => [
        { tree: "base" as const, idleMb: plain[i]!.idleMb, peakMb: plain[i]!.peakMb, inPhase: true },
        { tree: "head" as const, idleMb: plain[(i + 1) % 4]!.idleMb + (i % 2 ? 0 : 18), peakMb: plain[(i + 1) % 4]!.peakMb + (i % 2 ? 0 : 12), inPhase: true },
      ]);
      const v = b.pairedVerdict(reads, { leg });
      if (v.reason) assert.equal(v.by, "median", `${leg} ${job[0].job}: a split or close pair reads more: ${JSON.stringify(v)}`);
      assert.equal(v.over, true, `${leg} ${job[0].job}: intermittent step on 2 of 4 pairs: ${JSON.stringify(v)}`);
    }
  }
});

test("round-peak-is-the-cold-start-mean: on the planted run's real rounds, +10 is caught on every runner and plain on none", () => {
  // scale-planted 49859120441: each job's round reads base 0, head +10, head 0, base 0, head +10, head 0 on one runner.
  const jobsWithRounds = [...new Set(coldReads.filter(r => r.source === "planted" && r.tree !== "verify").map(r => r.job))];
  assert.equal(jobsWithRounds.length, 4);
  for (const job of jobsWithRounds) {
    const round = coldReads.filter(r => r.job === job && r.tree !== "verify");
    const arm = (mb: number) => round.filter(r => r.tree === "base" || r.mb === mb).map(r => ({ tree: r.tree as "base" | "head", roundPeakMb: b.roundPeakMb({ coldPeaksMb: r.cold }), peakMb: null, idleMb: 226, inPhase: true }));
    const ten = b.pairedVerdict(arm(10), { leg: "peak" }); const plain = b.pairedVerdict(arm(0), { leg: "peak" });
    assert.equal(ten.over, true, `${job} +10: ${JSON.stringify(ten)}`);
    assert.equal(plain.over, false, `${job} plain: ${JSON.stringify(plain)}`);
    // On the judged peak (the median of the cold starts) the same plain pairs read as far as -9 and +10 as low as +6.
    assert.ok(ten.stepMb! >= 10, `${job}: +10 reads at least +10 on the cold-start mean (${ten.stepMb})`);
  }
});

// measurement-steps-say-where-they-stuck (invariant 1038): a round reading more stops after its third pair when the
// fourth can't change any leg's verdict (moreSettled), so it gives the verdict all four pairs give, in every case.
test("scale paired: a round reading more stops once the last pair can't change the verdict, with the verdict four pairs give", () => {
  const R = (tree: "base" | "head", v: number): b.PairedReading => ({ tree, idleMb: v, peakMb: v, roundPeakMb: v, inPhase: true });
  const seqOf = (values: number[]) => values.map((v, i) => R(i % 2 ? "head" : "base", v));
  // #1024 (run 50144439018): pairs +3 and +2 read close under 6.9, so it read more; the third, -11, settles it.
  const reads1024 = seqOf([232, 235, 221, 223, 238, 227]);
  assert.equal(b.pairedVerdict(reads1024.slice(0, 4), { leg: "idle" }).more, true);
  assert.equal(b.moreSettled(reads1024.slice(0, 5), ["idle"]), false, "never mid-pair");
  assert.equal(b.moreSettled(reads1024, ["idle"]), true, "six reads settle #1024's round");
  assert.equal(b.pairedVerdict(reads1024, { leg: "idle" }).over, false);
  // A third pair over the limit leaves the fourth to decide.
  assert.equal(b.moreSettled(seqOf([232, 235, 221, 223, 221, 229]), ["idle"]), false);
  // The fixture's same-runner reads, resampled (a fixed seed): plain heads and planted (+10) heads, both legs.
  let seed = 1038; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let rounds = 0, more = 0, settled = 0;
  for (const leg of ["idle", "peak"] as const) for (const job of jobs) {
    const key = leg === "idle" ? "idleMb" : "peakMb";
    const plain = plainOf(job).map(r => r[key]), planted = job.filter(r => r.kind !== "plain").map(r => r[key]);
    for (let k = 0; k < 300; k++) {
      const heads = k % 2 && planted.length ? planted : plain;
      const seq = seqOf(Array.from({ length: 8 }, (_, i) => { const from = i % 2 ? heads : plain; return from[Math.floor(rand() * from.length)]!; }));
      rounds++;
      if (!b.pairedVerdict(seq.slice(0, 4), { leg }).more) continue;
      more++;
      const full = b.pairedVerdict(seq, { leg }).over;
      for (let n = 5; n < 8; n++) {
        if (!b.moreSettled(seq.slice(0, n), [leg])) continue;
        settled++;
        assert.equal(b.pairedVerdict(seq.slice(0, n), { leg }).over, full, `settled at ${n} reads gives the verdict of all 8`);
        // And the same verdict whatever the fourth pair reads.
        for (const x of [-50, -5, 0, 5, 50]) assert.equal(b.pairedVerdict([...seq.slice(0, 6), R("base", 0), R("head", x)], { leg }).over, full);
        break;
      }
    }
  }
  assert.ok(more > 100 && settled > more / 4, `${rounds} rounds, ${more} read more, ${settled} settled at six reads`);
  // The script reads the extra pairs one read at a time and stops when settled.
  assert.match(readFileSync("scripts/scale-paired.mjs", "utf8"), /await read\(pairOrder\(\), \(\) => moreSettled\(roundReadings\(first, reads\), legs\)\)/);
});
