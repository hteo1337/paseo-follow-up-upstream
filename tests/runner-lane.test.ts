import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "./support/store-temp-dir";
import { digitLane, LANES, laneLoad, main, MAX_RUNS, pickLane, TYPICAL_MIN } from "../scripts/runner-lane.mjs";

// pr-jobs-take-the-freest-lane (2026-12-19): CI run 5075, a draft's ~10-minute quick tests, waited from 05:51 to after
// 06:53Z in lane b (its run number's) behind two tests jobs and a scale-live, while lane c was idle after 06:08, lane d
// the whole window and lane a after 06:29. A PR's long job now takes the lane with the least work left.
const wf = (name: string) => readFileSync(`.github/workflows/${name}`, "utf8");
const jobs = (yaml: string) => [...(yaml.split(/^jobs:\n/m)[1] ?? "").matchAll(/^  ([\w-]+):\n((?:(?: {4}.*)?\n)*)/gm)].map(([, id, body]) => ({ id, body }));
const NOW = Date.parse("2026-12-19T05:51:40Z");
const ago = (min: number) => new Date(NOW - min * 60000).toISOString();
const CI = ".github/workflows/ci.yml", LIVE = ".github/workflows/scale-live.yml";
/** A run with a lane job that took `lane` (null: still picking), and its long job. */
const run = (id: number, path: string, lane: string | null, long: { name: string; status: string; started?: number }) => ({
  run: { id, run_number: id, path },
  jobs: [
    { name: "runner lane", status: lane ? "completed" : "in_progress", steps: [{ name: "Run actions/checkout" }, ...(lane ? [{ name: `runner lane ${lane}` }] : [])] },
    { name: long.name, status: long.status, started_at: long.started === undefined ? null : ago(long.started) },
  ],
});

// The 12-19 05:51Z moment, read as the picker reads it: lane b holds a running quick run, a queued tests run and a
// queued scale-live; lane a a tests run 20 minutes in; lanes c and d a run each that is almost done.
const MOMENT = [
  run(5069, CI, "b", { name: "tests (draft, quick)", status: "in_progress", started: 1 }),
  run(5071, CI, "b", { name: "tests", status: "queued" }),
  run(1329, LIVE, "b", { name: "scale-live", status: "queued" }),
  run(5074, CI, "a", { name: "tests", status: "in_progress", started: 20 }),
  run(5072, CI, "c", { name: "tests (draft, quick)", status: "in_progress", started: 9 }),
  run(5073, CI, "d", { name: "tests", status: "in_progress", started: 22 }),
];

test("pr-jobs-take-the-freest-lane: a run takes the lane with the least work left, not its run number's", () => {
  const load = laneLoad(MOMENT, NOW);
  assert.equal(load.b, TYPICAL_MIN.quick - 1 + TYPICAL_MIN.tests + TYPICAL_MIN["scale-live"]);
  assert.equal(load.a, TYPICAL_MIN.tests - 20);
  assert.equal(digitLane(5075), "b", "run 5075's run number names lane b, the busiest");
  const lane = pickLane(load, 5075);
  assert.notEqual(lane, digitLane(5075), "the old digit pick queued 5075 behind three jobs");
  assert.ok(["c", "d"].includes(lane), `an almost-free lane, not ${lane}`);
  assert.ok(LANES.every(l => load[lane] <= load[l]));
});

test("pr-jobs-take-the-freest-lane: a tie goes to the run number's lane, so idle runs still spread", () => {
  for (let n = 0; n < 10; n++) assert.equal(pickLane(laneLoad([], NOW), n), digitLane(n));
  // Only completed long jobs: nothing holds a lane.
  assert.deepEqual(laneLoad([run(1, CI, "a", { name: "tests", status: "completed", started: 30 })], NOW), { a: 0, b: 0, c: 0, d: 0 });
});

test("pr-jobs-take-the-freest-lane: a run without a lane job holds its run number's lane; one still picking holds none", () => {
  const old = { run: { id: 7, run_number: 7, path: CI }, jobs: [{ name: "tests", status: "queued", started_at: null }] };
  assert.equal(laneLoad([old], NOW).d, TYPICAL_MIN.tests, "a workflow from before the lane job (a stale merge ref): run 7 is lane d");
  assert.deepEqual(laneLoad([run(8, CI, null, { name: "tests", status: "queued" })], NOW), { a: 0, b: 0, c: 0, d: 0 });
  // A running job past its typical time still holds a little; other workflows' jobs hold nothing.
  assert.equal(laneLoad([run(9, LIVE, "c", { name: "scale-live", status: "in_progress", started: 90 })], NOW).c, 2);
  assert.deepEqual(laneLoad([run(10, ".github/workflows/scale-probe.yml", "a", { name: "tests", status: "queued" })], NOW), { a: 0, b: 0, c: 0, d: 0 });
});

test("pr-jobs-take-the-freest-lane: the lane count stays four, and the workflows read the pick", () => {
  assert.deepEqual(LANES, ["a", "b", "c", "d"]);
  assert.deepEqual([...new Set([...Array(10).keys()].map(digitLane))].sort(), LANES, "the fallback names the same four");
  for (const [file, id] of [["ci.yml", "tests"], ["scale-live.yml", "live"]]) {
    const all = jobs(wf(file));
    const long = all.find(j => j.id === id)!, lane = all.find(j => j.id === "lane")!;
    assert.match(long.body, /follow-up-pr-runner-\{0\}', needs\.lane\.outputs\.lane \|\| \(/, `${file} ${id}: the lane job's pick, the run number's as fallback`);
    assert.match(lane.body, /^ {4}name: runner lane$/m, `${file}: the picker's name (laneLoad finds it by name)`);
    assert.match(lane.body, /^ {6}- name: runner lane \$\{\{ steps\.pick\.outputs\.lane \}\}$/m, `${file}: the marker step the next picker reads`);
    assert.match(lane.body, /^ {8}continue-on-error: true\n {8}timeout-minutes: 2\n {8}run: node scripts\/runner-lane\.mjs$/m, `${file}: a failed pick never fails the run`);
    assert.match(lane.body, /^ {4}permissions:\n {6}contents: read\n {6}actions: read\n {4}runs-on:/m, `${file}: read-only, actions: read at most`);
    assert.match(lane.body, /sparse-checkout: scripts\/runner-lane\.mjs$/m, `${file}: reads only the picker`);
    assert.doesNotMatch(lane.body, /secrets\./, `${file}: no secrets`);
  }
});

/** main() against a fake GitHub: `runs` per status, `jobs` per run id; `fail` throws on every read. */
async function pick(t: { after(fn: () => void): void }, opts: { runs?: unknown[]; jobs?: Record<number, unknown[]>; fail?: boolean; remaining?: number; runNumber?: string }) {
  const dir = await tempDir(t, "runner-lane-");
  const out = join(dir, "out");
  const realFetch = globalThis.fetch;
  let reads = 0;
  globalThis.fetch = (async (url: string) => {
    reads++;
    if (opts.fail) return new Response("boom", { status: 502 });
    const u = new URL(url);
    const headers = { "x-ratelimit-remaining": String(opts.remaining ?? 4500) };
    const m = u.pathname.match(/\/runs\/(\d+)\/jobs$/);
    if (m) return new Response(JSON.stringify({ jobs: opts.jobs?.[Number(m[1])] ?? [] }), { headers });
    return new Response(JSON.stringify({ workflow_runs: u.searchParams.get("status") === "in_progress" ? opts.runs ?? [] : [] }), { headers });
  }) as typeof fetch;
  try {
    const lane = await main({ env: { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "acme/app", GITHUB_RUN_ID: "1", GITHUB_RUN_NUMBER: opts.runNumber ?? "5075", GITHUB_OUTPUT: out }, now: NOW, log: () => {} });
    return { lane, output: readFileSync(out, "utf8"), reads };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("pr-jobs-take-the-freest-lane: the picker reads the active runs and writes the freest lane", async t => {
  const r = await pick(t, { runs: [...MOMENT.map(m => ({ ...m.run, id: m.run.id * 10 })), { id: 1, run_number: 5075, path: CI }], jobs: Object.fromEntries(MOMENT.map(m => [m.run.id * 10, m.jobs])) });
  assert.ok(["c", "d"].includes(r.lane), r.lane);
  assert.equal(r.output, `lane=${r.lane}\n`);
  assert.equal(r.reads, 2 + MOMENT.length, "two run lists, then one jobs read per run, its own run left out");
});

test("pr-jobs-take-the-freest-lane: an error, a low rate limit or a saturated pool takes the run number's lane", async t => {
  assert.equal((await pick(t, { fail: true })).output, "lane=b\n");
  assert.equal((await pick(t, { runs: [{ id: 3, run_number: 3, path: CI }], remaining: 10 })).lane, "b", "under the reserve: no more reads");
  const many = [...Array(MAX_RUNS + 1)].map((_, i) => ({ id: 100 + i, run_number: 100 + i, path: CI }));
  const r = await pick(t, { runs: many, runNumber: "42" });
  assert.equal(r.lane, "c");
  assert.equal(r.reads, 2, "a saturated pool reads no jobs");
});
