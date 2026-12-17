import test from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as b from "../scripts/scale-budget.mjs";

// Fictional readings throughout: a reading every `everyMin` minutes, oldest first.
const P50 = b.CI_PEAK_P50_MB;
const series = (peaks: number[], everyMin = 40, startMs = Date.UTC(2026, 0, 5, 6)) =>
  peaks.map((peakMb, i) => ({ at: new Date(startMs + i * everyMin * 60_000).toISOString(), sha: `c0ffee${String(i).padStart(2, "0")}`, idleMb: b.CI_IDLE_P50_MB, peakMb }));
const wobble = (n: number, level = P50) => Array.from({ length: n }, (_, i) => level + [0, 1, -1, 2, -2, 1, 0][i % 7]);
/** The verdict main's scale-drift job gives after each push: the readings up to and including that push's. */
const verdicts = (rs: ReturnType<typeof series>) => rs.map((_, i) => b.peakDriftVerdict(rs.slice(0, i + 1)));

/**
 * drift-window-clears-after-a-fix (2026-12-15): main's scale-drift judged the last 15 judged peaks, so a fixed step held
 * it red for 15 more main pushes. Since main's push runs share one concurrency group (#845) that was ~10 hours, and the
 * red blocked releases. The window is now the last DRIFT_HOURS, at least DRIFT_MIN_READINGS, at most DRIFT_WINDOW.
 */
test("drift window: a fixed step clears within a few pushes, at today's pace and on a busy day", () => {
  for (const everyMin of [40, 15]) {
    const before = wobble(20); const step = wobble(15, P50 + 8); const fixed = wobble(15);
    const vs = verdicts(series([...before, ...step, ...fixed], everyMin));
    assert.equal(vs[19].over, false, `steady main is green (${everyMin} min apart)`);
    assert.equal(vs[34].over, true, `the step is red while it lasts (${everyMin} min apart)`);
    const clearedAfter = vs.slice(35).findIndex(v => !v.over) + 1;
    assert.ok(clearedAfter > 0, "it clears");
    assert.ok(clearedAfter <= Math.ceil(b.DRIFT_MIN_READINGS / 2) + (everyMin < 30 ? 3 : 0), `cleared after ${clearedAfter} pushes ${everyMin} min apart`);
    assert.ok(clearedAfter * everyMin <= 3 * 60, `cleared within 3 h (${clearedAfter * everyMin} min)`);
    assert.ok(vs.slice(35 + clearedAfter - 1).every(v => !v.over), "and stays green");
    // The count-only window it replaces needed more than half of DRIFT_WINDOW fixed readings.
    const old = [...before, ...step, ...fixed].map((_, i, all) => b.idleDriftVerdict(all.slice(0, i + 1), { p50Mb: P50, limitMb: b.PEAK_DRIFT_LIMIT_MB }));
    assert.equal(old.slice(35).findIndex(v => !v.over) + 1, Math.ceil(b.DRIFT_WINDOW / 2));
  }
});

test("drift window: a slow creep across many small commits still fails, and stays red", () => {
  // 0.25 MB a merge for 48 merges, each under any one run's noise: 12 MB in all.
  const creep = series(Array.from({ length: 48 }, (_, i) => Math.round(P50 - 2 + i * 0.25 + [0, 1, -1][i % 3])));
  const vs = verdicts(creep);
  const first = vs.findIndex(v => v.over);
  assert.ok(first > 0, "the creep goes red");
  assert.ok(creep[first].peakMb - P50 <= b.PEAK_DRIFT_LIMIT_MB + 3, `red by the time main sits ${creep[first].peakMb - P50} MB over`);
  assert.ok(vs.slice(first + 2).every(v => v.over), "and stays red while main keeps creeping");
  assert.ok(vs.at(-1)!.over && vs.at(-1)!.shiftMb > b.PEAK_DRIFT_LIMIT_MB);
});

test("drift window: the last DRIFT_HOURS, at least DRIFT_MIN_READINGS, at most DRIFT_WINDOW; fewer judge nothing", () => {
  const hourly = series(wobble(30), 60);
  assert.equal(b.driftWindow(hourly).length, b.DRIFT_MIN_READINGS, "a slow day reads the last DRIFT_MIN_READINGS");
  const busy = series(wobble(60), 5);
  assert.equal(b.driftWindow(busy).length, b.DRIFT_WINDOW, "a busy day is capped at DRIFT_WINDOW");
  const mid = series(wobble(30), 20);
  assert.equal(b.driftWindow(mid).length, b.DRIFT_HOURS * 3 + 1, "otherwise every reading of the last DRIFT_HOURS");
  const few = series(wobble(b.DRIFT_MIN_READINGS - 1, P50 + 20));
  assert.equal(b.peakDriftVerdict(few).over, false, "fewer than DRIFT_MIN_READINGS in all judge nothing");
  assert.equal(b.peakDriftVerdict([...series(wobble(10)).map(r => ({ ...r, peakMb: null })), ...few]).over, false, "readings without a peak don't count");
});

// A probe job's log: each tree's marker, then its run's scale-diag line, in the job's order.
const diag = (peakMb: number, idleMb: number, inPhase = true) => `2026-01-05T06:00:00.000Z scale-diag ${JSON.stringify({ judgedPeakMb: peakMb, idleMedianMb: idleMb, idleInPhase: inPhase, runner: { node: "v24.0.0", kernel: "6.0.0-1-acme" } })}`;
const jobLog = (n: number, base: [number, number, boolean?], head: [number, number, boolean?]) => {
  const parts = { base: `PROBE-TREE base\n> acme-probe@1.0.0 test:scale\n${diag(...base)}`, head: `PROBE-TREE head\n${diag(...head)}` };
  return (n % 2 ? [parts.base, parts.head] : [parts.head, parts.base]).join("\nnoise line\n");
};
// Four runners at different levels (cross-runner ±5 MB): each pair shares its runner's level.
const RUNNERS = [-4, 3, 0, 5];
const noiseOnly = RUNNERS.map((lvl, i) => jobLog(i + 1, [P50 + lvl, 240 + lvl], [P50 + lvl + [1, -1, 2, 0][i], 240 + lvl + [2, -3, 0, 1][i]]));
const realStep = RUNNERS.map((lvl, i) => jobLog(i + 1, [P50 + lvl, 240 + lvl], [P50 + lvl + 9 + [1, -1, 0, 0][i], 240 + lvl]));

/**
 * confirm-drift-with-a-paired-probe (2026-12-15): main read 342 against 336 across runners while #875's same-runner
 * pairs read no growth. A red scale-drift is suspect until a same-runner paired probe confirms a step.
 */
test("paired probe: cross-runner noise clears, a real step confirms, too few pairs decide nothing", () => {
  const pairs = noiseOnly.map(b.probePair);
  assert.deepEqual(pairs.map(p => p && p.head.peakMb! - p.base.peakMb!), [1, -1, 2, 0], "each job's head and base, either order");
  const cleared = b.probeVerdict(pairs);
  assert.equal(cleared.state, "cleared", JSON.stringify(cleared));
  const confirmed = b.probeVerdict(realStep.map(b.probePair));
  assert.equal(confirmed.state, "confirmed", JSON.stringify(confirmed));
  assert.ok(confirmed.peakStepMb! > b.PEAK_DRIFT_LIMIT_MB);
  // A job whose tree printed no scale-diag line (it failed before judging) is no pair.
  assert.equal(b.probePair("PROBE-TREE base\nnpm ERR! boom\nPROBE-TREE head\n" + diag(P50, 240)), null);
  assert.equal(b.probeVerdict([...noiseOnly.slice(0, 2).map(b.probePair), null, null]).state, "inconclusive");
  // Idle reads in-phase pairs only: a settle in one window (~40 MB) never confirms an idle step.
  const settled = RUNNERS.map((lvl, i) => jobLog(i + 1, [P50 + lvl, 240 + lvl, i > 0], [P50 + lvl, 200 + lvl + 60, i > 0]));
  assert.equal(b.probeVerdict(settled.map(b.probePair)).state, "confirmed", "an idle step on in-phase pairs confirms");
  const outOfPhase = RUNNERS.map((lvl, i) => jobLog(i + 1, [P50 + lvl, 240 + lvl, false], [P50 + lvl, 290 + lvl, false]));
  assert.equal(b.probeVerdict(outOfPhase.map(b.probePair)).idleStepMb, null);
  assert.equal(b.probeVerdict(outOfPhase.map(b.probePair)).state, "cleared");
});

test("release drift check: green releases; red is suspect; the probe clears noise, refuses a real step, and refuses when it can't run", () => {
  assert.equal(b.releaseDriftDecision({ drift: "success" }).allow, true);
  assert.equal(b.releaseDriftDecision({ drift: null }).allow, true, "no finished scale-drift yet decides nothing");
  const suspect = b.releaseDriftDecision({ drift: "failure" });
  assert.equal(suspect.allow, false); assert.equal(suspect.probe, true, "red alone asks for the probe");
  const cleared = b.releaseDriftDecision({ drift: "failure", probe: b.probeVerdict(noiseOnly.map(b.probePair)) });
  assert.equal(cleared.allow, true, cleared.line); assert.match(cleared.line, /cross-runner/);
  const refused = b.releaseDriftDecision({ drift: "failure", probe: b.probeVerdict(realStep.map(b.probePair)) });
  assert.equal(refused.allow, false); assert.match(refused.line, /^refused: the paired probe confirms/);
  for (const probe of [{ state: "unavailable" as const, why: "the probe didn't finish within 90 min" }, b.probeVerdict([null, null, null, null])]) {
    const d = b.releaseDriftDecision({ drift: "failure", probe });
    assert.equal(d.allow, false, "a probe that can't decide never lets a red through"); assert.match(d.line, /SKIP_DRIFT_OK/);
  }
});

/** A fake gh for --release-check: answers the calls scale-probe.mjs makes, from a scenario, and records a started probe. */
async function fakeGh(dir: string, logs: string[], status = "completed") {
  const state = join(dir, "started");
  const path = join(dir, "gh");
  await writeFile(join(dir, "logs.json"), JSON.stringify(logs));
  await writeFile(path, `#!/usr/bin/env node
const fs = require("fs"); const a = process.argv.slice(2); const out = x => process.stdout.write(typeof x === "string" ? x : JSON.stringify(x));
const started = fs.existsSync(${JSON.stringify(state)}); const logs = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, "logs.json"))}, "utf8"));
const run = { id: 77, status: ${JSON.stringify(status)}, conclusion: ${status === "completed" ? "\"success\"" : "null"}, display_title: "scale probe ${b.SCALE_PROBE_BASE} peak ${b.SCALE_PROBE_PEAK_BASE} vs c0ffee0000000000000000000000000000000001", html_url: "https://github.com/acme/app/actions/runs/77" };
if (a[0] === "workflow" && a[1] === "run") { fs.appendFileSync(${JSON.stringify(state)}, a.join(" ") + "\\n"); process.exit(0); }
const p = a[a.length - 1];
if (/commits\\?sha=main/.test(p)) out([{ sha: "c0ffee0000000000000000000000000000000001" }]);
else if (/check-runs\\?check_name=scale-drift/.test(p)) out({ check_runs: [{ status: "completed", conclusion: "failure" }] });
else if (/commits\\/main$/.test(p)) out({ sha: "c0ffee0000000000000000000000000000000001" });
else if (/workflows\\/scale-probe.yml\\/runs/.test(p)) out({ workflow_runs: started ? [run] : [] });
else if (/runs\\/77\\/jobs/.test(p)) out({ jobs: logs.map((_, i) => ({ id: 100 + i, name: "pair (" + (i + 1) + ")" })) });
else if (/runs\\/77$/.test(p)) out(run);
else if (/jobs\\/(\\d+)\\/logs$/.test(p)) out(logs[Number(/jobs\\/(\\d+)/.exec(p)[1]) - 100]);
else { process.stderr.write("fake gh: unexpected " + a.join(" ")); process.exit(1); }
`);
  await chmod(path, 0o755);
  return { path, state };
}

test("scale-probe --release-check: a noise-only red starts the probe, which clears it (exit 0); a real step is refused (exit 3)", async () => {
  for (const [logs, status, line] of [[noiseOnly, 0, /cross-runner level, not a step/], [realStep, 3, /refused: the paired probe confirms/]] as const) {
    const dir = await mkdtemp(join(tmpdir(), "scale-probe-"));
    const gh = await fakeGh(dir, [...logs]);
    const r = spawnSync(process.execPath, ["scripts/scale-probe.mjs", "--release-check"], { encoding: "utf8", timeout: 30_000, env: { ...process.env, GH_TOKEN: "", GITHUB_REPOSITORY: "acme/app", SCALE_PROBE_GH: gh.path, SCALE_PROBE_POLL_MS: "10" } });
    assert.equal(r.status, status, r.stdout + r.stderr);
    assert.match(r.stdout, line);
    assert.match(await readFile(gh.state, "utf8"), new RegExp(`workflow run scale-probe.yml .*base=${b.SCALE_PROBE_BASE.replace(/\./g, "\\.")} -f head=c0ffee0{33}1 -f peak_base=${b.SCALE_PROBE_PEAK_BASE}`), "it started the probe for the budgets' trees against main's head");
  }
});

test("scale-probe --release-check: a probe still running at --wait-min refuses naming SKIP_DRIFT_OK; a rerun reuses that probe", async () => {
  assert.equal(b.PROBE_WAIT_MIN, 45, "a release runs under a 5300 s timeout, so it waits 45 min at most");
  const dir = await mkdtemp(join(tmpdir(), "scale-probe-wait-"));
  const gh = await fakeGh(dir, [...noiseOnly], "in_progress");
  const release = () => spawnSync(process.execPath, ["scripts/scale-probe.mjs", "--release-check", "--wait-min", "0.002"], { encoding: "utf8", timeout: 30_000, env: { ...process.env, GH_TOKEN: "", GITHUB_REPOSITORY: "acme/app", SCALE_PROBE_GH: gh.path, SCALE_PROBE_POLL_MS: "10" } });
  const first = release();
  assert.equal(first.status, 3, first.stdout + first.stderr);
  assert.match(first.stdout, /started the probe .*waiting up to 0\.002 min/);
  assert.match(first.stdout, /didn't finish within .*it keeps running, and rerunning the release reuses it.*SKIP_DRIFT_OK/s);
  const second = release();
  assert.equal(second.status, 3, second.stdout + second.stderr);
  assert.match(second.stdout, /reusing the probe https:\/\/github\.com\/acme\/app\/actions\/runs\/77/);
  assert.equal((await readFile(gh.state, "utf8")).trim().split("\n").length, 1, "the rerun started no second probe");
});

test("scale-probe.yml: started by hand or by a release only, read-only, pinned, two runners at most, time-bounded", async () => {
  const wf = await readFile(".github/workflows/scale-probe.yml", "utf8");
  const on = wf.split(/^on:$/m)[1]!.split(/^\S/m)[0]!;
  assert.match(on, /^\s{2}workflow_dispatch:/m);
  assert.doesNotMatch(on, /pull_request|push|schedule/, "never part of a PR's or main's checks");
  assert.match(wf, /^permissions:\n\s{2}contents: read\n/m, "a read-only token");
  assert.doesNotMatch(wf, /permissions:[\s\S]*?(write)/, "nothing writes");
  assert.doesNotMatch(wf, /secrets\./, "no secrets");
  for (const [, ref] of wf.matchAll(/uses: \S+@(\S+)/g)) assert.match(ref!, /^[0-9a-f]{40}$/, "every action pinned to a commit");
  // follow-up-leaves-runner-headroom: its pairs share two runner slots with planted runs (tests/runner-headroom.test.ts).
  assert.match(wf, /max-parallel: 2\b/);
  assert.equal(/n: \[([^\]]*)\]/.exec(wf)![1]!.split(",").length, b.PROBE_PAIRS);
  assert.match(wf, /timeout-minutes: \d+/);
  assert.match(wf, /^run-name: scale probe \$\{\{ inputs\.base \}\}\$\{\{ inputs\.peak_base && format\(' peak \{0\}', inputs\.peak_base\) \|\| '' \}\} vs \$\{\{ inputs\.head \}\}$/m, "the title scale-probe.mjs finds a probe by (titleOf)");
  // probe-base-per-leg: a peak base is a third tree on the same runner, read between the other two.
  assert.match(wf, /peak_base:\n\s+description: .*\n\s+required: false/);
  assert.match(wf, /if: inputs\.peak_base != ''\n\s+uses: actions\/checkout@[0-9a-f]{40}[\s\S]*?ref: \$\{\{ inputs\.peak_base \}\}\n\s+path: peakbase/);
  assert.match(wf, /order="base peakbase head"; else order="head peakbase base"/);
  assert.match(wf, /echo "PROBE-TREE \$t"/, "each tree's marker, which probePair reads");
  // Its runs are scale-probe.yml's, never ci.yml's, so scale-readings never counts them as gate readings.
  assert.match(await readFile("scripts/scale-readings.mjs", "utf8"), /actions\/workflows\/ci\.yml\/runs/);
  assert.match(b.SCALE_PROBE_BASE, /^v\d+\.\d+\.\d+(-[a-z]+\.\d+)?$/, "the idle base is a release tag");
  // probe-base-per-leg: the peak base is a release tag, or a full commit sha on main until a release holds it.
  assert.match(b.SCALE_PROBE_PEAK_BASE, /^(v\d+\.\d+\.\d+(-[a-z]+\.\d+)?|[0-9a-f]{40})$/, "the peak base is a release tag or a full sha");
});

/**
 * probe-base-per-leg (2026-12-17, #1022 review): #1022 re-derived the peak budget on its own tree (one cold-start path,
 * ~12 MB under beta.8's capped peak) while the idle budget still describes beta.8. With one base a release judged main's
 * peak against beta.8, so a real +8 MB peak step read as no step (+0.5 here) and the probe cleared it. Real readings: base and
 * idle from beta.8's tree (tests/fixtures/ci-capped-runs.txt, 761939803, two plain runs of each of its first four jobs),
 * the peak base and main from #1022's tree (scale-probe 50126031806: two plain judged peaks of each of four jobs), main
 * with a planted +8 MB on its peak and no idle step.
 */
test("probe-base-per-leg: a planted +8 MB peak step on main is refused against the peak budget's tree, where one beta.8 base cleared it", async () => {
  const beta8 = (await readFile("tests/fixtures/ci-capped-runs.txt", "utf8")).split("\n").filter(l => l.trim() && !l.startsWith("#"))
    .map(l => l.trim().split(/\s+/)).filter(r => r[2] === "plain").map(r => ({ job: r[1]!, idle: Number(r[3]), peak: Number(r[5]) }));
  const jobs = [...new Set(beta8.map(r => r.job))].slice(0, 4).map(job => beta8.filter(r => r.job === job));
  const fixTree = [[230, 235], [233, 234], [234, 230], [232, 236]]; // #1022's tree, judged peaks (scale-probe 50126031806)
  const PLANTED = 8;
  const logs = jobs.map((runs, i) => {
    const [peakBase, main] = fixTree[i]!;
    const base = `PROBE-TREE base\n${diag(runs[0]!.peak, runs[0]!.idle)}`, pb = `PROBE-TREE peakbase\n${diag(peakBase!, 230)}`;
    const head = `PROBE-TREE head\n${diag(main! + PLANTED, runs[1]!.idle)}`;
    return (i % 2 ? [head, pb, base] : [base, pb, head]).join("\nnoise line\n");
  });
  const pairs = logs.map(b.probePair);
  assert.ok(pairs.every(p => p?.peakBase), "every job carries its peak base");
  const perLeg = b.probeVerdict(pairs);
  assert.equal(perLeg.state, "confirmed", JSON.stringify(perLeg));
  assert.ok(perLeg.peakStepMb! >= PLANTED - 3 && perLeg.peakStepMb! > b.PEAK_DRIFT_LIMIT_MB, `peak step ${perLeg.peakStepMb} against the peak budget's tree`);
  assert.ok(Math.abs(perLeg.idleStepMb!) <= b.DRIFT_LIMIT_MB, `no idle step: ${perLeg.idleStepMb}`);
  const decision = b.releaseDriftDecision({ drift: "failure", probe: perLeg });
  assert.equal(decision.allow, false); assert.match(decision.line, /^refused: the paired probe confirms main stepped up/);
  // The same reads judged with one base (beta.8 for both legs, as before): the step reads as a drop and the release went out.
  const oneBase = b.probeVerdict(pairs.map(p => ({ base: p!.base, head: p!.head })));
  assert.ok(oneBase.peakStepMb! <= b.PEAK_DRIFT_LIMIT_MB, `against beta.8 the +8 MB step reads ${oneBase.peakStepMb}, under the limit`);
  assert.equal(b.releaseDriftDecision({ drift: "failure", probe: oneBase }).allow, true, "one base let it through");
  // And through the script, as a release runs it: exit 3.
  const dir = await mkdtemp(join(tmpdir(), "scale-probe-perleg-"));
  const gh = await fakeGh(dir, logs);
  const r = spawnSync(process.execPath, ["scripts/scale-probe.mjs", "--release-check"], { encoding: "utf8", timeout: 30_000, env: { ...process.env, GH_TOKEN: "", GITHUB_REPOSITORY: "acme/app", SCALE_PROBE_GH: gh.path, SCALE_PROBE_POLL_MS: "10" } });
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /refused: the paired probe confirms main stepped up from v[\d.]+-?\w*\.?\d* \(peak from [0-9a-f]{9}\)/);
});

test("probe-base-per-leg: a job whose peak-base read failed drops out of the peak leg, never judged against base", () => {
  // A job that ran the peak base but printed no reading for it (its test:scale failed before judging).
  const failed = (n: number) => [`PROBE-TREE base\n${diag(244, 228)}`, "PROBE-TREE peakbase\nnpm ERR! boom", `PROBE-TREE head\n${diag(240, 228)}`].join("\nnoise line\n");
  const ok = (n: number, peakBase: number) => [`PROBE-TREE base\n${diag(244, 228)}`, `PROBE-TREE peakbase\n${diag(peakBase, 228)}`, `PROBE-TREE head\n${diag(240, 228)}`].join("\nnoise line\n");
  const broken = b.probePair(failed(1));
  assert.equal(broken!.peakBase, null, "the failed peak base is recorded as missing, not left out");
  // Three jobs read their peak base (+8 over it each); one failed. Against base it would read -4 and pull the median down.
  const v = b.probeVerdict([b.probePair(ok(1, 232)), b.probePair(ok(2, 232)), b.probePair(ok(3, 232)), broken]);
  assert.equal(v.peakStepMb, 8, "the failed job's peak is dropped: the median of the three that read it");
  assert.equal(v.idleStepMb, 0, "its idle pair still counts (base and head both read)");
  assert.equal(v.state, "confirmed");
  // Too few peak pairs left: inconclusive, so a release refuses (SKIP_DRIFT_OK) instead of judging against base.
  const mostlyFailed = b.probeVerdict([b.probePair(ok(1, 232)), b.probePair(failed(2)), b.probePair(failed(3)), b.probePair(failed(4))]);
  assert.equal(mostlyFailed.state, "inconclusive", JSON.stringify(mostlyFailed));
  assert.equal(b.releaseDriftDecision({ drift: "failure", probe: mostlyFailed }).allow, false);
  // A probe with no peak base at all (one base for both legs, by hand) still judges the peak against base.
  const oneBase = b.probePair(`PROBE-TREE base\n${diag(244, 228)}\nPROBE-TREE head\n${diag(240, 228)}`);
  assert.equal(oneBase!.peakBase, undefined);
  assert.equal(b.probeVerdict([oneBase, oneBase, oneBase, oneBase]).peakStepMb, -4);
});
