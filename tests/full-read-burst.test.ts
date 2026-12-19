import test from "node:test";
import assert from "node:assert/strict";
import { Github } from "../server/github";
import type { GithubApi } from "../server/github-api";
import { pr, snapshot } from "./fixtures";
import { checkedApi } from "./support/checked-graphql";

/**
 * Invariant 961 (`a-full-read-never-bursts`). 2026-12-16 live: opening one workspace that tracked hundreds of PRs (most of
 * them merged) sent a Refresh that read every one of them in full at once, close to half a counter in two minutes,
 * several times a day; one of GitHub's counters for the account ran out. A merged PR is final, Refresh included; open
 * PRs never wait behind the cap. Invented repository, numbers and costs only.
 */
const T0 = Date.parse("2026-03-02T10:00:00Z");
const LIMIT = 5000;
/** The test's own numbers: reads beyond what the developer sees spend at most 5 % of a counter in any 5 minutes. */
const WINDOW_MS = 5 * 60_000, CAP = LIMIT * 0.05;
const TICK = 15_000;

type State = "OPEN" | "MERGED" | "CLOSED";
/**
 * A fake GitHub with each PR's state on GitHub: a full read costs `perPr` points a PR, a probe 1 point a query (it
 * answers the state and nothing a fingerprint needs). Full reads are kept with when they were spent.
 */
function fakeGithub(states: Map<number, State>, t: { now: number }, perPr = 2) {
  const spent: { at: number; cost: number; numbers: number[] }[] = [];
  const probed: number[] = [];
  const api: GithubApi = checkedApi({
    async graphql(repo, query) {
      if (!query.includes("$owner")) {
        const r0: Record<string, unknown> = {};
        for (const [, n] of query.matchAll(/p\d+:pullRequest\(number:(\d+)\)/g)) { probed.push(Number(n)); r0[`p${n}`] = { state: states.get(Number(n)) }; }
        return { data: { rateLimit: { cost: 1, remaining: 4000, resetAt: "2099-01-01T00:00:00Z", limit: LIMIT }, r0 } };
      }
      const repository: Record<string, unknown> = { defaultBranchRef: { name: "main", branchProtectionRule: null, rules: { pageInfo: { hasNextPage: false }, nodes: [] } } };
      const numbers: number[] = [];
      for (const [, alias, n] of query.matchAll(/(p\d+):pullRequest\(number:(\d+)\)/g)) {
        const number = Number(n), state = states.get(number)!, merged = state === "MERGED"; numbers.push(number);
        repository[alias] = {
          number, title: "Tidy the export", url: `https://github.com/${repo}/pull/${number}`, state, updatedAt: "2026-03-01T09:00:00Z",
          headRefOid: `head-${number}`, headRefName: `branch-${number}`, baseRefName: "main", isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: "APPROVED",
          isInMergeQueue: false, autoMergeRequest: null, mergeCommit: merged ? { oid: `merge-${number}` } : null, mergedAt: merged ? "2026-03-01T09:00:00Z" : null, author: { login: "alice" },
          reviewRequests: { pageInfo: { hasNextPage: false }, nodes: [] }, latestReviews: { pageInfo: { hasNextPage: false }, nodes: [] },
          baseRef: { branchProtectionRule: null, rules: { pageInfo: { hasNextPage: false }, nodes: [] }, associatedPullRequests: { nodes: [] } },
          reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] },
          commits: { nodes: [{ commit: { oid: `head-${number}`, statusCheckRollup: { contexts: { checkRunCountsByState: [{ state: "SUCCESS", count: 1 }], statusContextCountsByState: [], pageInfo: { hasNextPage: false }, nodes: [{ name: "verify", status: "COMPLETED", conclusion: "SUCCESS" }] } } } }] },
        };
      }
      const cost = numbers.length ? numbers.length * perPr : 1;
      if (numbers.length) spent.push({ at: t.now, cost, numbers });
      return { data: { rateLimit: { cost, remaining: 4000, resetAt: "2099-01-01T00:00:00Z", limit: LIMIT }, repository } };
    },
    async rest() { return []; },
  });
  return { api, spent, probed };
}
/** The most any WINDOW_MS spent on full reads. */
const peak = (spent: { at: number; cost: number }[]) => Math.max(0, ...spent.map(s => spent.filter(x => x.at >= s.at && x.at < s.at + WINDOW_MS).reduce((a, x) => a + x.cost, 0)));
/** A workspace's PRs as Follow-up stored them (`known`: with a complete snapshot of `stored`, else never read). */
const workspace = (stored: Map<number, State>, known = true) => [...stored].map(([number, state]) =>
  pr({ key: `acme/app#${number}`, repo: "acme/app", number, snapshot: known ? snapshot({ state, url: `https://github.com/acme/app/pull/${number}` }) : null }));
const states = (open: number, merged: number, closed: number) => new Map<number, State>(Array.from({ length: open + merged + closed }, (_, i) => [i + 1, i < open ? "OPEN" : i < open + merged ? "MERGED" : "CLOSED"]));

test("a-full-read-never-bursts: a Refresh reads no merged PR, checks closed ones in a probe, and reads every open one at once", async () => {
  const t = { now: T0 };
  const stored = states(40, 900, 60);
  const prs = workspace(stored);
  const { api, spent, probed } = fakeGithub(stored, t);
  const github = new Github(undefined, undefined, undefined, api, () => t.now);
  // Opening the workspace: everything is asked for fresh at once.
  const first = await github.observe(prs, { background: true, fresh: new Set(prs.map(p => p.key)) });
  const read = new Set(spent.flatMap(s => s.numbers));
  assert.deepEqual([...read].sort((a, b) => a - b), [...stored].filter(([, s]) => s === "OPEN").map(([n]) => n), "only the open PRs are read in full, all of them on the first pass");
  assert.ok(!probed.some(n => stored.get(n) === "MERGED"), "a merged PR isn't even probed");
  assert.equal(new Set(probed).size, 60, "each closed PR is checked for a reopen in the probe");
  for (const p of prs) assert.equal(first.get(p.key)?.snapshot?.state, stored.get(p.number), "every PR answers with its status");
  assert.equal([...first.values()].filter(o => o.error).length, 0, "no PR shows an error");
});

test("a-full-read-never-bursts: 20 open PRs at 28 points each are all read on the first pass, past the cap", async () => {
  const t = { now: T0 };
  const stored = states(20, 0, 0);
  const prs = workspace(stored);
  const { api, spent } = fakeGithub(stored, t, 28);
  const github = new Github(undefined, undefined, undefined, api, () => t.now);
  await github.observe(prs, { background: true, fresh: new Set(prs.map(p => p.key)) });
  assert.equal(new Set(spent.flatMap(s => s.numbers)).size, 20, "every open PR is current right after opening its workspace");
  assert.ok(spent.reduce((a, s) => a + s.cost, 0) > CAP, "the fixture really costs more than the cap");
});

test("a-full-read-never-bursts: a closed PR reopened on GitHub is read in full on its workspace's Refresh", async () => {
  const t = { now: T0 };
  const stored = states(0, 0, 3);
  const prs = workspace(stored);
  const github = fakeGithub(new Map([...stored, [2, "OPEN"]]), t);
  const observed = await new Github(undefined, undefined, undefined, github.api, () => t.now).observe(prs, { background: true, fresh: new Set(prs.map(p => p.key)) });
  assert.deepEqual(github.spent.flatMap(s => s.numbers), [2], "only the reopened PR is read in full");
  assert.equal(observed.get("acme/app#2")?.snapshot?.state, "OPEN");
});

test("a-full-read-never-bursts: hundreds of never-read PRs are spread under the cap and all read in the end", async () => {
  const t = { now: T0 };
  const stored = states(0, 300, 0);
  const prs = workspace(stored, false);
  const { api, spent } = fakeGithub(stored, t);
  const github = new Github(undefined, undefined, undefined, api, () => t.now);
  const first = await github.observe(prs, { background: true, fresh: new Set(prs.map(p => p.key)) });
  const firstCost = spent.reduce((a, s) => a + s.cost, 0);
  assert.ok(firstCost <= CAP, `the Refresh spent ${firstCost} points at once; reads beyond what the developer sees take at most ${CAP} in ${WINDOW_MS / 60_000} minutes`);
  for (const p of prs) assert.ok(first.has(p.key), "every PR answers, empty if it waits");
  assert.equal([...first.values()].filter(o => o.error).length, 0, "a PR that waits shows no error");
  for (let i = 0; i < 4 * 60 && new Set(spent.flatMap(s => s.numbers)).size < prs.length; i++) {
    t.now += TICK;
    await github.observe(prs, { background: true });
  }
  assert.equal(new Set(spent.flatMap(s => s.numbers)).size, prs.length, "every PR is read in the end");
  assert.ok(peak(spent) <= CAP, `no ${WINDOW_MS / 60_000} minutes spend more than ${CAP} points (peak ${peak(spent)})`);
});
