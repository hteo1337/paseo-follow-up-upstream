#!/usr/bin/env node
// confirm-drift-with-a-paired-probe: start and read the same-runner paired probe (.github/workflows/scale-probe.yml).
// Plain node and gh, no npm install. The decisions are pure, in scripts/scale-budget.mjs (probePair, probeVerdict,
// releaseDriftDecision); this file only talks to GitHub.
//
//   node scripts/scale-probe.mjs --release-check
//     what a release runs. main's newest finished scale-drift green: exit 0. Red: reuse the probe for
//     (SCALE_PROBE_BASE, main's head) or start one, wait up to --wait-min (default PROBE_WAIT_MIN, 45), and judge it. Cleared: exit 0 (the red
//     was cross-runner level). Confirmed, inconclusive, or no probe in time: exit 3, with the reason.
//   node scripts/scale-probe.mjs --start [--base <ref>] [--head <sha>]    start one (head defaults to main's head)
//   node scripts/scale-probe.mjs --verdict --run <id>                     judge a finished one (exit 0 cleared, 1 confirmed, 2 otherwise)
//
// The workflow_dispatch needs a token that may start workflows (the releaser's); the probe itself runs on a read-only token.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PROBE_PAIRS, PROBE_WAIT_MIN, SCALE_PROBE_BASE, SCALE_PROBE_PEAK_BASE, probePair, probeVerdict, releaseDriftDecision } from "./scale-budget.mjs";

const exec = promisify(execFile);
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const has = name => process.argv.includes(`--${name}`);
// SCALE_PROBE_GH: another gh (tests point it at a fake); SCALE_PROBE_POLL_MS: how often a wait re-reads the run.
const GH = process.env.SCALE_PROBE_GH || "gh";
const POLL_MS = Number(process.env.SCALE_PROBE_POLL_MS || 60_000);
const WAIT_MS = Number(arg("wait-min", String(PROBE_WAIT_MIN))) * 60_000;
const WORKFLOW = "scale-probe.yml";

const gh = async (...args) => (await exec(GH, args, { maxBuffer: 256 * 1024 * 1024 })).stdout;
const api = async path => JSON.parse(await gh("api", path));
const repo = process.env.GITHUB_REPOSITORY || JSON.parse(await gh("repo", "view", "--json", "nameWithOwner")).nameWithOwner;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The run's title (run-name in the workflow): how a probe for one (base, peak base, head) is found again. */
const titleOf = (base, head, peakBase = "") => `scale probe ${base}${peakBase ? ` peak ${peakBase}` : ""} vs ${head}`;

/** main's newest commit with a finished (not skipped) scale-drift, and that run's conclusion (as release-fu read it). */
async function mainDrift() {
  for (const c of await api(`repos/${repo}/commits?sha=main&per_page=10`)) {
    const runs = (await api(`repos/${repo}/commits/${c.sha}/check-runs?check_name=scale-drift`)).check_runs ?? [];
    const done = runs.find(r => r.status === "completed" && r.conclusion !== "skipped");
    if (done) return { sha: c.sha, conclusion: done.conclusion };
  }
  return { sha: null, conclusion: null };
}

/** The newest probe run for this pair that may still decide: in progress, or finished without being cancelled. */
async function findRun(base, head, peakBase = "") {
  const runs = (await api(`repos/${repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=30`)).workflow_runs ?? [];
  return runs.find(r => r.display_title === titleOf(base, head, peakBase) && r.conclusion !== "cancelled") ?? null;
}

async function start(base, head, peakBase = "") {
  await gh("workflow", "run", WORKFLOW, "--repo", repo, "--ref", "main", "-f", `base=${base}`, "-f", `head=${head}`, ...(peakBase ? ["-f", `peak_base=${peakBase}`] : []));
  // workflow_dispatch returns no run id: find it by its title.
  for (let i = 0; i < 10; i++) { const run = await findRun(base, head, peakBase); if (run) return run; await sleep(Math.min(POLL_MS, 6_000)); }
  return null;
}

/** Every pair job's log, as its pair (null for a job that read no pair). */
async function pairsOf(runId) {
  const jobs = (await api(`repos/${repo}/actions/runs/${runId}/jobs?per_page=100`)).jobs ?? [];
  const out = [];
  for (const job of jobs.filter(j => /^pair\b/.test(j.name))) {
    const log = await gh("api", "--allow-escape-sequences", `repos/${repo}/actions/jobs/${job.id}/logs`).catch(() => "");
    out.push(probePair(log));
  }
  return out;
}

async function waitFor(run) {
  const deadline = Date.now() + WAIT_MS;
  while (run.status !== "completed") {
    if (Date.now() >= deadline) return { run, timedOut: true };
    await sleep(POLL_MS);
    run = await api(`repos/${repo}/actions/runs/${run.id}`);
  }
  return { run, timedOut: false };
}

function report(v) {
  console.log(`paired probe: ${v.state}; peak step ${v.peakStepMb ?? "-"} MB (limit ${v.peakLimitMb}), idle step ${v.idleStepMb ?? "-"} MB (limit ${v.idleLimitMb}), ${v.pairs} of ${PROBE_PAIRS} pairs`);
}

if (has("start")) {
  const base = arg("base", SCALE_PROBE_BASE);
  // A hand-picked --base judges both legs against it, unless --peak-base says otherwise; the default pair is the budgets'.
  const peakBase = arg("peak-base", arg("base", null) ? "" : SCALE_PROBE_PEAK_BASE);
  const head = arg("head", null) ?? (await api(`repos/${repo}/commits/main`)).sha;
  const run = await start(base, head, peakBase);
  console.log(run ? `started ${run.html_url} (${titleOf(base, head, peakBase)})` : `started ${titleOf(base, head, peakBase)}; its run hasn't shown yet`);
} else if (has("verdict")) {
  const v = probeVerdict(await pairsOf(arg("run")));
  report(v);
  process.exitCode = v.state === "cleared" ? 0 : v.state === "confirmed" ? 1 : 2;
} else if (has("release-check")) {
  const drift = await mainDrift();
  let decision = releaseDriftDecision({ drift: drift.conclusion });
  if (decision.probe) {
    console.log(`${decision.line} (${drift.sha?.slice(0, 8)})`);
    const head = (await api(`repos/${repo}/commits/main`)).sha;
    let probe;
    try {
      let run = await findRun(SCALE_PROBE_BASE, head, SCALE_PROBE_PEAK_BASE);
      if (run) console.log(`reusing the probe ${run.html_url}`);
      else { run = await start(SCALE_PROBE_BASE, head, SCALE_PROBE_PEAK_BASE); if (run) console.log(`started the probe ${run.html_url}; waiting up to ${WAIT_MS / 60_000} min`); }
      if (!run) probe = { state: "unavailable", why: "the probe's run never showed after starting it" };
      else {
        const { run: done, timedOut } = await waitFor(run);
        if (timedOut) probe = { state: "unavailable", why: `the probe didn't finish within ${WAIT_MS / 60_000} min (${done.html_url}; it keeps running, and rerunning the release reuses it)` };
        else { probe = probeVerdict(await pairsOf(done.id)); report(probe); }
      }
    } catch (e) {
      probe = { state: "unavailable", why: `the probe couldn't start or be read (${String(e?.message ?? e).split("\n")[0]})` };
    }
    decision = releaseDriftDecision({ drift: drift.conclusion, probe });
  }
  console.log(decision.line);
  process.exitCode = decision.allow ? 0 : 3;
} else {
  console.error("usage: scale-probe.mjs --release-check | --start [--base <ref>] [--peak-base <ref>] [--head <sha>] | --verdict --run <id>");
  process.exitCode = 2;
}
