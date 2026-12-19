import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { alertBody, LIMIT_MIN, main, queuedTooLong } from "../scripts/runner-headroom.mjs";

// follow-up-leaves-runner-headroom (2026-12-16): Follow-up's CI shares the account's 20 concurrent jobs with every other
// repository of its owner. At 17:33Z it held 15 runners with 36 runs queued, and another repository's fix waited about an
// hour. Every job that holds a runner for minutes takes a slot from a fixed set (job-level concurrency, `queue: max`),
// so Follow-up never runs more than CAP jobs at once, and a scheduled watch reports any other repository's wait.
const ACCOUNT_LIMIT = 20;
const CAP = ACCOUNT_LIMIT / 2;
const wf = (name: string) => readFileSync(`.github/workflows/${name}`, "utf8");
const workflows = readdirSync(".github/workflows").filter(f => f.endsWith(".yml"));
/** Each job's id and its body (two-space job ids under `jobs:`). */
const jobs = (yaml: string) => [...(yaml.split(/^jobs:\n/m)[1] ?? "").matchAll(/^  ([\w-]+):\n((?:(?: {4}.*)?\n)*)/gm)].map(([, id, body]) => ({ id, body }));
const jobGroup = (body: string) => body.match(/^ {4}concurrency:\n {6}group: (.+)\n {6}queue: max$/m)?.[1] ?? null;
const SLOT = "(endsWith(format('{0}', github.run_number), '0') || endsWith(format('{0}', github.run_number), '4') || endsWith(format('{0}', github.run_number), '8')) && 'a' || (endsWith(format('{0}', github.run_number), '1') || endsWith(format('{0}', github.run_number), '5') || endsWith(format('{0}', github.run_number), '9')) && 'b' || (endsWith(format('{0}', github.run_number), '2') || endsWith(format('{0}', github.run_number), '6')) && 'c' || 'd'";
const PR_SLOTS = 4;
// round-leaves-the-pr-slot (invariant 1038.2): the same-runner round's own slot, one FIFO queue.
const PAIRED_SLOTS = 1;
const PROBE_SLOTS = 2;
/** The slot SLOT picks for a run number, read from the expression itself (its digit pairs, then 'e'). */
const slotFor = (runNumber: number) => {
  const digit = String(runNumber).slice(-1);
  for (const m of SLOT.matchAll(/\(((?:endsWith\(format\('\{0\}', github\.run_number\), '\d'\)(?: \|\| )?)+)\) && '(\w)'/g)) {
    if ([...m[1]!.matchAll(/'(\d)'/g)].some(d => d[1] === digit)) return m[2]!;
  }
  return "d";
};

test("follow-up-leaves-runner-headroom: every PR job that holds a runner for minutes takes one of four slots", () => {
  for (const [file, id] of [["ci.yml", "tests"], ["scale-live.yml", "live"]]) {
    const job = jobs(wf(file)).find(j => j.id === id);
    assert.ok(job, `${file} has job ${id}`);
    const group = jobGroup(job.body);
    assert.ok(group, `${file} ${id}: job-level concurrency with queue: max`);
    // pr-jobs-take-the-freest-lane: the lane job's pick, else the run number's slot.
    assert.ok(group.includes(`format('follow-up-pr-runner-{0}', needs.lane.outputs.lane || (${SLOT}))`), `${file} ${id}: a PR run takes a follow-up-pr-runner slot`);
    assert.match(job.body, /^ {4}needs: lane$/m, `${file} ${id}: needs the lane job`);
    assert.match(group, /\|\| format\('[\w-]+-\{0\}', github\.run_id\) \}\}$/, `${file} ${id}: a push run takes no PR slot`);
  }
  // The slot comes from the run number's last digit: ten digits over four slots (three, three, two and the two left).
  const digits = [...Array(10).keys()].map(d => slotFor(d));
  assert.deepEqual([...new Set(digits)].sort(), ["a", "b", "c", "d"]);
  assert.equal(new Set(digits).size, PR_SLOTS);
  for (let n = 0; n < 4; n++) assert.notEqual(slotFor(n), slotFor(n + 1), "consecutive runs take different slots");
});

test("round-leaves-the-pr-slot: the same-runner round has its own slot, and the required verify is a seconds-long gate", () => {
  const ci = wf("ci.yml");
  const paired = jobs(ci).find(j => j.id === "paired")!;
  assert.ok(paired, "ci.yml has the paired job");
  assert.equal(jobGroup(paired.body), "${{ github.event_name == 'pull_request' && 'follow-up-paired-runner' || format('ci-paired-{0}', github.run_id) }}", "one slot of its own on a PR, none on a push");
  assert.match(paired.body, /^ {4}needs: tests$/m);
  assert.match(paired.body, /^ {4}if: needs\.tests\.outputs\.reading != ''$/m, "only an over-budget run reads a round");
  assert.match(paired.body, /node scripts\/scale-paired\.mjs "\$READING"/);
  const tests = jobs(ci).find(j => j.id === "tests")!;
  assert.doesNotMatch(tests.body, /node scripts\/scale-paired\.mjs/, "the PR slot never runs the round");
  const gate = jobs(ci).find(j => j.id === "gate")!;
  assert.equal(jobGroup(gate.body), "follow-up-short-runner");
  assert.match(gate.body, /^ {4}needs: \[tests, paired\]$/m);
  assert.match(gate.body, /^ {4}if: \$\{\{ !cancelled\(\) \}\}$/m, "a failed tests job fails verify instead of skipping it");
  assert.match(gate.body, /\[ "\$PAIRED" != "success" \] && \[ "\$PAIRED" != "skipped" \]/);
  assert.doesNotMatch(gate.body, /uses: actions\/checkout/, "the gate reads nothing");
});

test("follow-up-leaves-runner-headroom: probes and planted runs share two slots", () => {
  for (const file of ["scale-probe.yml", "scale-planted.yml"]) {
    const [job] = jobs(wf(file));
    assert.equal(jobGroup(job.body), "follow-up-probe-runner-${{ contains(fromJSON('[1, 3]'), matrix.n) && 'a' || 'b' }}", file);
    assert.match(job.body, /max-parallel: 2$/m, `${file}: at most two legs at once`);
  }
});

test("follow-up-leaves-runner-headroom: Follow-up's jobs at once stay at half the account's limit", () => {
  // Everything else that can run at once, by how it is bounded: push runs one per branch per workflow (main), the
  // publish workflow one at a time, and the seconds-long checks (release-note, the watch) in one shared slot.
  const push = ["ci.yml", "scale-live.yml"].filter(f => /^concurrency:\n\s+group: .*format\('push-\{0\}', github\.ref\)/m.test(wf(f))).length;
  assert.equal(push, 2, "main's CI and Scale live each run one at a time");
  assert.match(wf("publish-npm.yml"), /^concurrency:\n\s+group: npm-publish-\$\{\{ github\.repository \}\}\n\s+cancel-in-progress: false$/m, "one publish at a time");
  const publish = 1;
  for (const file of ["release-note.yml", "runner-headroom.yml"]) {
    for (const job of jobs(wf(file))) assert.equal(jobGroup(job.body), "follow-up-short-runner", `${file} ${job.id}: the shared short slot`);
  }
  assert.equal(jobGroup(jobs(wf("ci.yml")).find(j => j.id === "gate")!.body), "follow-up-short-runner", "ci.yml gate: the shared short slot");
  // pr-jobs-take-the-freest-lane: the lane pickers are seconds long, in the same shared short slot.
  for (const file of ["ci.yml", "scale-live.yml"]) assert.equal(jobGroup(jobs(wf(file)).find(j => j.id === "lane")!.body), "follow-up-short-runner", `${file} lane: the shared short slot`);
  const SHORT_SLOTS = 1;
  assert.ok(PR_SLOTS + PAIRED_SLOTS + PROBE_SLOTS + push + publish <= CAP, `${PR_SLOTS} + ${PAIRED_SLOTS} + ${PROBE_SLOTS} + ${push} + ${publish} long jobs at once, at most ${CAP}`);
  // Follow-up runs only Linux jobs, so the rest of the account (at least 9 of 20) stays free for other repositories, macOS included.
  assert.ok(PR_SLOTS + PAIRED_SLOTS + PROBE_SLOTS + push + publish + SHORT_SLOTS <= CAP + 1, "at most half the account plus one seconds-long slot");
  for (const file of workflows) assert.doesNotMatch(wf(file), /runs-on:.*macos/, `${file}: no macOS runner (the account's macOS jobs belong to other repositories)`);
  // A new workflow that holds runners must take a slot or be counted here.
  const known = ["ci.yml", "scale-live.yml", "scale-probe.yml", "scale-planted.yml", "publish-npm.yml", "release-note.yml", "runner-headroom.yml"];
  assert.deepEqual(workflows.filter(f => !known.includes(f)), [], "an uncounted workflow");
});

test("follow-up-leaves-runner-headroom: a draft takes the least; the full checks run once it is ready", () => {
  const ci = wf("ci.yml");
  assert.match(ci, /^ {6}QUICK: \$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.draft \}\}$/m);
  // A draft still installs the Paseo CLI (npm test reads it), but not the Claude and Codex CLIs only test:install uses.
  assert.match(ci, /^ {8}run: npm install --global @getpaseo\/cli@[\d.]+$/m);
  for (const step of ["run: npm install --global @anthropic-ai", "run: npm run verify\n", "- name: Hand an over-budget reading", "run: npm run test:install"]) {
    const at = ci.indexOf(step);
    assert.ok(at > 0, step);
    const start = ci.lastIndexOf("\n      - ", at), end = ci.indexOf("\n      - ", at);
    const block = ci.slice(start, end < 0 ? undefined : end);
    assert.match(block, /if: env\.QUICK != 'true'/, `${step.trim()} is skipped on a draft`);
  }
  // The quick verify is the full one without test:scale.
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  assert.equal(scripts["verify:quick"], scripts.verify.replace(" && npm run test:scale", ""));
});

test("follow-up-leaves-runner-headroom: the watch is read-only but for its issue, pinned and on a schedule", () => {
  const watch = wf("runner-headroom.yml");
  assert.match(watch, /^ {2}schedule:\n\s+- cron: /m);
  assert.match(watch, /^permissions:\n  contents: read\n  actions: read\n  issues: write\n\n/m);
  for (const file of workflows) {
    const yaml = wf(file);
    assert.ok(!/pull_request_target/.test(yaml.replace(/^\s*#.*$/gm, "")), `${file}: no pull_request_target`);
    for (const [, ref] of yaml.matchAll(/uses: [\w./-]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/, `${file}: actions pinned by sha`);
  }
});

test("follow-up-leaves-runner-headroom: the watch reports other repositories' jobs queued past the limit", () => {
  const now = Date.parse("2026-12-16T17:40:00Z");
  const ago = (min: number) => new Date(now - min * 60000).toISOString();
  const job = (repo: string, status: string, min: number) => ({ repo, status, created_at: ago(min), name: "build", html_url: `https://github.com/${repo}/actions/runs/1/job/2` });
  const waiting = queuedTooLong([
    job("acme/app", "queued", 62),
    job("acme/app", "in_progress", 90),
    job("acme/tool", "queued", LIMIT_MIN - 1),
    job("acme/self", "queued", 120),
    job("acme/site", "queued", LIMIT_MIN),
    job("acme/site", "waiting", 40),
  ], now, "acme/self");
  assert.deepEqual(waiting.map(w => [w.repo, w.minutes]), [["acme/app", 62], ["acme/site", LIMIT_MIN]], "longest first; own, running, waiting-on-approval and under-limit jobs left out");
  const body = alertBody(waiting, 9, 3, "2026-12-16T17:40Z");
  assert.match(body, /\| acme\/app \| build \| 62 min \|/);
  assert.match(body, /Follow-up at that moment: 9 jobs running, 3 queued\./);
});

/** A fake GitHub for one watch tick: `routes` maps a path prefix (no query) to its reply; writes are recorded. */
async function tick(routes: Record<string, (q: URLSearchParams) => unknown>) {
  const writes: string[] = [];
  const realFetch = globalThis.fetch, env = { ...process.env }, log = console.log;
  process.env.GITHUB_TOKEN = "t"; process.env.GITHUB_REPOSITORY = "acme/follow-up";
  console.log = () => {};
  globalThis.fetch = (async (url: string, init: { method?: string } = {}) => {
    const u = new URL(url), path = u.pathname.slice(1);
    if (init.method && init.method !== "GET") { writes.push(`${init.method} ${path}`); return new Response("{}", { status: 200 }); }
    const route = Object.keys(routes).find(k => path === k);
    if (!route) return new Response("nope", { status: 404 });
    return new Response(JSON.stringify(routes[route](u.searchParams)), { status: 200 });
  }) as typeof fetch;
  try { await main(); } finally { globalThis.fetch = realFetch; process.env = env; console.log = log; }
  return writes;
}
const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();
const repo = (name: string) => ({ full_name: name, archived: false, pushed_at: ago(60) });

test("follow-up-leaves-runner-headroom: the watch reads every page, so a queued job on page two still alerts", async () => {
  const jobs = [...Array(100)].map((_, i) => ({ id: i, status: "in_progress", created_at: ago(30), name: `leg ${i}`, html_url: "u" }));
  const writes = await tick({
    "users/acme/repos": () => [repo("acme/follow-up"), repo("acme/other")],
    "repos/acme/follow-up/actions/runs": () => ({ workflow_runs: [] }),
    "repos/acme/other/actions/runs": q => ({ workflow_runs: q.get("status") === "in_progress" ? [{ id: 7 }] : [] }),
    "repos/acme/other/actions/runs/7/jobs": q => ({ jobs: (q.get("page") ?? "1") === "1" ? jobs : [{ id: 100, status: "queued", created_at: ago(20), name: "macos", html_url: "u" }] }),
    "repos/acme/follow-up/issues": () => [],
  });
  assert.deepEqual(writes, ["POST repos/acme/follow-up/issues"]);
});

test("follow-up-leaves-runner-headroom: an open alert stays open while a repository can't be read", async () => {
  const writes = await tick({
    "users/acme/repos": () => [repo("acme/follow-up"), repo("acme/gone")],
    "repos/acme/follow-up/actions/runs": () => ({ workflow_runs: [] }),
    "repos/acme/follow-up/issues": () => [{ number: 3 }],
  });
  assert.deepEqual(writes, [], "no all-clear comment, no close");
  const cleared = await tick({
    "users/acme/repos": () => [repo("acme/follow-up")],
    "repos/acme/follow-up/actions/runs": () => ({ workflow_runs: [] }),
    "repos/acme/follow-up/issues": () => [{ number: 3 }],
  });
  assert.deepEqual(cleared, ["POST repos/acme/follow-up/issues/3/comments", "PATCH repos/acme/follow-up/issues/3"]);
});


test("follow-up-leaves-runner-headroom: the fallback slot spreads a burst of pushes over all four slots", () => {
  // 2026-12-17: slots came from the run id, and a push's CI and Scale live runs (consecutive ids across workflows) kept
  // landing on the same residue: nine jobs queued in one slot while three slots sat idle. The run number counts up per
  // workflow, so ten pushes to ready PRs put each workflow's ten runs two to a slot, whatever ids GitHub hands out.
  const ciStart = 1000, liveStart = 1; // any starting points: each workflow keeps its own counter
  const lanes: Record<string, number> = {};
  for (let push = 0; push < 10; push++) {
    for (const n of [ciStart + push, liveStart + push]) lanes[slotFor(n)] = (lanes[slotFor(n)] ?? 0) + 1;
  }
  assert.deepEqual(Object.keys(lanes).sort(), ["a", "b", "c", "d"]);
  assert.deepEqual(Object.values(lanes).sort(), [4, 4, 6, 6], "20 jobs over four slots, at most six in one");
  for (const file of ["ci.yml", "scale-live.yml"]) {
    const group = jobGroup(jobs(wf(file)).find(j => j.id === (file === "ci.yml" ? "tests" : "live"))!.body)!;
    assert.ok(!group.includes("endsWith(github.run_id"), `${file}: the slot never comes from the run id`);
  }
});
