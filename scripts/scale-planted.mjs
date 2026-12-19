#!/usr/bin/env node
// planted-steps-are-caught: start and read .github/workflows/scale-planted.yml. Plain node and gh, no npm install; the
// table is pure (scale-budget.mjs plantedRuns, plantedTable).
//
//   node scripts/scale-planted.mjs --start [--sha <ref>] [--ref <branch>]   start one (default: main's head; --ref: the
//                                                                          branch whose workflow file runs, before it is on main)
//   node scripts/scale-planted.mjs --verdict --run <id>         print the catch-rate table of a finished one (Markdown)
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PAIRED_IDLE_LIMIT_MB, PAIRED_PEAK_LIMIT_MB, REALISTIC_IDLE_BUDGET_MB, REALISTIC_PEAK_BUDGET_MB, plantedRuns, plantedTable } from "./scale-budget.mjs";

const exec = promisify(execFile);
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const has = name => process.argv.includes(`--${name}`);
const GH = process.env.SCALE_PROBE_GH || "gh";
const gh = async (...args) => (await exec(GH, args, { maxBuffer: 256 * 1024 * 1024 })).stdout;
const repo = process.env.GITHUB_REPOSITORY || JSON.parse(await gh("repo", "view", "--json", "nameWithOwner")).nameWithOwner;

if (has("start")) {
  // A full sha: actions/checkout can't fetch a short one (2026-12-16: a short head failed all four probe jobs).
  const sha = (await gh("api", `repos/${repo}/commits/${arg("sha", "main")}`, "--jq", ".sha")).trim();
  await gh("workflow", "run", "scale-planted.yml", "-R", repo, ...(arg("ref", null) ? ["--ref", arg("ref")] : []), "-f", `sha=${sha}`);
  console.log(`started scale planted ${sha}`);
} else if (has("verdict")) {
  const run = arg("run", null); if (!run) throw new Error("--verdict needs --run <id>");
  const jobs = JSON.parse(await gh("api", `repos/${repo}/actions/runs/${run}/jobs`)).jobs;
  // A job log carries terminal escapes (colours), which gh refuses to print without --allow-escape-sequences. A log that
  // can't be read is an error, never an empty job: 2026-12-16 the first table read 0 runs from 4 green jobs.
  const logs = await Promise.all(jobs.map(j => gh("api", "--allow-escape-sequences", `repos/${repo}/actions/jobs/${j.id}/logs`)));
  const empty = logs.map(plantedRuns).filter(r => r.length === 0).length;
  if (empty) { console.error(`${empty} of ${jobs.length} jobs had no planted readings in their log`); process.exitCode = 1; }
  const rows = plantedTable(logs.map(plantedRuns), { idleBudgetMb: REALISTIC_IDLE_BUDGET_MB, peakBudgetMb: REALISTIC_PEAK_BUDGET_MB });
  const pct = x => (x === null ? "-" : `${Math.round(x * 100)} %`);
  console.log(`Budgets: idle ${REALISTIC_IDLE_BUDGET_MB} MB (paired limit ${PAIRED_IDLE_LIMIT_MB}), peak ${REALISTIC_PEAK_BUDGET_MB} MB (paired limit ${PAIRED_PEAK_LIMIT_MB}).\n`);
  console.log("| planted | leg | runs | over budget | step confirmed | confirmed by | round unavailable | caught (both) |\n| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of rows) console.log(`| ${r.mb ? `+${r.mb} MB` : "plain (caught = false alarm)"} | ${r.leg} | ${r.runs} | ${pct(r.overRate)} | ${pct(r.confirmedRate)} | ${r.by ?? "-"} | ${r.unavailable} | ${pct(r.caughtRate)} |`);
} else {
  console.error("usage: scale-planted.mjs --start [--sha <sha>] | --verdict --run <id>"); process.exitCode = 2;
}
