import test from "node:test";
import assert from "node:assert/strict";
import { activityTone, followUpActivity, JOB_IDS, type JobRun } from "../shared/activity-page";
import { usageStats } from "../shared/usage-stats";
import { JobRuns } from "../server/job-runs";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { readFileSync } from "node:fs";
import { AGENT_TOOLS } from "../server/agent-actions";
import { githubUsageView } from "../shared/github-usage";

const NOW = Date.parse("2026-03-10T10:30:00Z");
const ai = (now: number) => usageStats([], { period: "window", now, window: null, machineWindowCostUsd: null, autoTurnsPerHour: 6, ctx: { overseerModel: "", rankerCadence: 60, summariesCap: 60, saved: {} as never, compassCadence: null, on: {}, enable_auto_sends_default: false, workspaces: {} } } as never);
const machine = { rssMb: 180, cpuPct: 0.4, paseoMemoryPct: 40, hostCpuPct: 12, level: "ok" as const, spans: [] };
const job = (id: JobRun["id"], o: Partial<JobRun> = {}): JobRun => ({ id, lastStartedAt: null, lastOkAt: null, lastFailedAt: null, failure: null, nextAt: null, running: false, runs: 0, failures: 0, heldBy: null, hours: [], ...o });
const page = (jobs: JobRun[], extra: Partial<Parameters<typeof followUpActivity>[0]> = {}) => followUpActivity({ period: "window", now: NOW, from: NOW - 3_600_000, jobs, on: {}, ai: ai(NOW), github: null, machine, log: [], workspaces: 3, ...extra });

test("activity: a fresh install says Starting up, and nothing is in Right now", () => {
  const p = page(JOB_IDS.map(id => job(id)), { workspaces: 0 });
  assert.equal(p.headline.title, "Starting up");
  assert.equal(p.attention.length, 0);
  assert.equal(p.jobs[0]!.last, "Not run yet");
  // A pass over no followed workspace checked no PR.
  const r = page([job("pr-check", { lastOkAt: NOW - 20_000, runs: 3, hours: [{ h: NOW - (NOW % 3_600_000), runs: 3, failures: 0, held: 0 }] as never })], { workspaces: 0 });
  assert.equal(r.did.prChecks, 0);
});

test("activity: healthy reads Running normally with when it last checked", () => {
  const p = page([job("pr-check", { lastOkAt: NOW - 20_000, nextAt: NOW + 10_000, runs: 9 })]);
  assert.equal(p.headline.title, "Running normally");
  assert.match(p.headline.line, /^Checked 3 workspaces 20 s ago · next check in 10 s/);
  // The tile counts from the same lists as the jobs and their Off line.
  const q = page([job("pr-check", { lastOkAt: NOW - 20_000 })], { on: { ranker: false } });
  assert.equal(q.tiles.now.sub, `${q.jobs.length} on · ${q.off.length} off`);
});

test("activity: a failing job heads the page, red, with Retry; an off job folds into Off and never fails the page", () => {
  const p = page([job("summaries", { lastOkAt: NOW - 3 * 3_600_000, lastFailedAt: NOW - 60_000, failure: "The model didn't answer", nextAt: NOW + 540_000 }), job("ranker", { lastFailedAt: NOW - 60_000 })], { on: { ranker: false } });
  assert.equal(p.headline.tone, "failing");
  assert.match(p.headline.title, /^Summaries failing since/);
  assert.deepEqual(p.attention.map(a => a.action?.kind), ["retry"]);
  assert.deepEqual(p.off, ["AI priority"]);
  assert.equal(activityTone([job("ranker", { lastFailedAt: NOW })], { ranker: false }, false), "ok");
  assert.equal(activityTone([job("summaries", { lastFailedAt: NOW })], {}, false), "failing");
});

test("activity: the headline ranks by impact: a memory pause, then a GitHub limit, then a failing job", () => {
  const hold = { since: NOW - 30 * 60_000, until: NOW + 20 * 60_000, reason: "spent", words: "GitHub's limit is used up" };
  const github = { accounts: [{ account: "acme-dev", buckets: [{ bucket: "core", limit: 5000, remaining: 0, resetAt: NOW + 20 * 60_000, hold }] }], day: { calls: 10 } } as never;
  const spans = [{ level: "constrained" as const, from: NOW - 5 * 60_000, to: null }];
  const p = page([job("updates", { lastFailedAt: NOW - 60_000, failure: "No answer", nextAt: NOW + 60_000 })], { github, machine: { ...machine, level: "constrained", paseoMemoryPct: 78, spans } as never });
  assert.match(p.headline.title, /^Paused: Paseo is short on memory since/);
  assert.equal(p.headline.line, "Background work waits until Paseo's memory is under 75%. 2 more things below.");
  assert.deepEqual(p.attention.map(a => a.key.split(":")[0]), ["machine", "github", "job"]);
  assert.match(p.tiles.now.sub, /^Since /);
});

test("activity: the register keeps failing since across a save, and never keeps a URL", async t => {
  const dir = await tempDir(t, "job-runs-");
  let now = NOW;
  const a = trackPersistence(dir, new JobRuns({ dir, now: () => now }));
  a.fail("summaries", new Error("GET https://example.com/x failed\nstack"));
  await a.flush();
  const b = trackPersistence(dir, new JobRuns({ dir, now: () => now })); await b.load();
  const s = b.list().find(j => j.id === "summaries")!;
  assert.equal(s.lastFailedAt, NOW);
  assert.equal(s.failure, "GET a link failed");
  now += 1000;
});

test("every-background-job-reports-its-outcome (invariant 440): every job the page lists is recorded by the worker", () => {
  const src = readFileSync(new URL("../index.server.ts", import.meta.url), "utf8");
  const recorded = new Set([...src.matchAll(/jobRuns\(\)\.(?:ok|fail|hold|track|start)\("([a-z-]+)"/g)].map(m => m[1]));
  assert.deepEqual(JOB_IDS.filter(id => !recorded.has(id)), [], "a job with no record would read 'Not run yet' forever");
});

test("one-tool-reads-the-activity-page (invariant 440): activity carries the GitHub view unchanged, and github_usage is gone", () => {
  const github = githubUsageView([], [], [], NOW);
  const p = page([job("pr-check", { lastOkAt: NOW - 20_000 })], { github });
  assert.deepEqual(p.cost.github, github, "cost.github is follow.github-usage's view as it is");
  assert.ok((AGENT_TOOLS as readonly string[]).includes("activity"));
  assert.ok(!(AGENT_TOOLS as readonly string[]).includes("github_usage"), "one tool replaces two");
});
