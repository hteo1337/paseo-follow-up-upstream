import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { interpolate } from "./support/gh-expr";

/**
 * quick-never-cancels-full (invariant 1038.3, 2026-12-18): on #1014 a push and `gh pr ready` landed seconds apart. The
 * ready_for_review run (full verify) started, and one second later the synchronize run, whose payload still said
 * draft, cancelled it: the PR was ready and its required full verify never ran. These tests read ci.yml's own
 * workflow-level concurrency expressions and play both event orders through GitHub's group rules.
 */
const ci = readFileSync(".github/workflows/ci.yml", "utf8");
const block = ci.match(/^concurrency:\n {2}group: (.+)\n {2}cancel-in-progress: (.+)$/m);
assert.ok(block, "ci.yml has a workflow-level concurrency block");
const [, GROUP, CANCEL] = block as unknown as [string, string, string];
// The expressions before this fix, kept to show the simulation catches the race.
const OLD_GROUP = "${{ github.workflow }}-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || format('push-{0}', github.ref) }}";

type Run = { name: string; group: string; cancel: boolean; state: "pending" | "running" | "cancelling" | "cancelled" | "done" };
type Event = { name: string; action?: string; draft?: boolean; push?: string };

const ctx = (e: Event) => ({
  github: {
    workflow: "CI",
    event_name: e.push ? "push" : "pull_request",
    ref: e.push ?? "refs/pull/7/merge",
    event: e.push ? {} : { action: e.action ?? "synchronize", pull_request: { number: 7, draft: e.draft ?? false } },
  },
});

/**
 * GitHub's rules for a workflow-level group: a new run cancels the group's pending run (whatever cancel-in-progress
 * says) and waits behind its running one, which it cancels when cancel-in-progress holds; a cancelled run holds the
 * group until it winds down. `settle` lets the runs that were cancelled stop and the pending ones start.
 */
function simulate(events: Event[], group = GROUP, opts: { settleBetween?: boolean } = {}) {
  const runs: Run[] = [];
  const settle = () => {
    for (const r of runs) if (r.state === "cancelling") r.state = "cancelled";
    for (const r of runs) {
      if (r.state === "pending" && !runs.some(o => o.group === r.group && (o.state === "running" || o.state === "cancelling"))) r.state = "running";
    }
  };
  for (const e of events) {
    const c = ctx(e);
    const run: Run = { name: e.name, group: String(interpolate(group, c)), cancel: interpolate(CANCEL, c) === true, state: "pending" };
    for (const o of runs.filter(o => o.group === run.group)) {
      if (o.state === "pending") o.state = "cancelled";
      if (o.state === "running" && run.cancel) o.state = "cancelling";
    }
    if (!runs.some(o => o.group === run.group && (o.state === "running" || o.state === "cancelling"))) run.state = "running";
    runs.push(run);
    if (opts.settleBetween) settle();
  }
  settle();
  return Object.fromEntries(runs.map(r => [r.name, r.state]));
}

const QUICK_OLD: Event = { name: "quick, older head", action: "synchronize", draft: true };
const READY: Event = { name: "full", action: "ready_for_review", draft: false };
const PUSHED: Event = { name: "quick", action: "synchronize", draft: true };

for (const before of [[], [QUICK_OLD]] as Event[][]) {
  const lead = before.length ? "with an older quick run going" : "on an idle PR";
  test(`quick-never-cancels-full: ready, then the push's run (#1014's order), ${lead}`, () => {
    for (const settleBetween of [false, true]) {
      const s = simulate([...before, READY, PUSHED], GROUP, { settleBetween });
      assert.equal(s.full, "running", `the full verify survives (settled between events: ${settleBetween})`);
      if (before.length) assert.equal(s["quick, older head"], "cancelled", "the newer quick run still replaces the older one");
    }
  });
  test(`quick-never-cancels-full: the push's run, then ready, ${lead}`, () => {
    for (const settleBetween of [false, true]) {
      const s = simulate([...before, PUSHED, READY], GROUP, { settleBetween });
      assert.equal(s.full, "running", `the full verify survives (settled between events: ${settleBetween})`);
    }
  });
}

test("quick-never-cancels-full: the old shared group lost the full verify in #1014's order", () => {
  assert.equal(simulate([READY, PUSHED], OLD_GROUP, { settleBetween: true }).full, "cancelled", "cancelled once running");
  assert.equal(simulate([QUICK_OLD, READY, PUSHED], OLD_GROUP).full, "cancelled", "replaced while it waited on the run it cancelled");
});

test("quick-never-cancels-full: pushes still cancel the run they supersede, and main's push runs never do", () => {
  const drafts = simulate([{ name: "q1", draft: true }, { name: "q2", draft: true }], GROUP, { settleBetween: true });
  assert.deepEqual(drafts, { q1: "cancelled", q2: "running" }, "a draft push cancels the older quick run");
  const ready = simulate([{ name: "f1" }, { name: "f2" }], GROUP, { settleBetween: true });
  assert.deepEqual(ready, { f1: "cancelled", f2: "running" }, "a push to a ready PR cancels the older full run");
  const main = simulate([{ name: "m1", push: "refs/heads/main" }, { name: "m2", push: "refs/heads/main" }, { name: "m3", push: "refs/heads/main" }], GROUP, { settleBetween: true });
  assert.deepEqual(main, { m1: "running", m2: "cancelled", m3: "pending" }, "a started main run finishes; only the queued one is replaced");
  assert.equal(interpolate(GROUP, ctx({ name: "f" })), "CI-pr-7", "a ready PR's group name is unchanged");
  assert.equal(interpolate(GROUP, ctx({ name: "q", draft: true })), "CI-pr-7-quick");
});
