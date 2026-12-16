// Invariant 462 (`a-pr-link-opens-its-page`): a PR opened from a link anywhere in Follow-up draws the Pull requests
// page's pane even when the page's list doesn't hold it. Its title, state and list row ride the description's one
// request (still 1 point: a second threads connection doubled it, so the row's thread facts come from the threads the
// request already reads).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDir, trackPersistence, fileTempDir } from "./support/store-temp-dir";
import { checkedApi } from "./support/checked-graphql";
import { PrInbox, detailQuery, rowNode, type PrInboxDeps } from "../server/pr-inbox";
/** PrInbox saves under its data dir; never the working directory (invariant 498). */
const DIR = fileTempDir("pr-link-detail-");

// Invented: a fictional repository, people and words.
const NOW = Date.parse("2026-05-11T09:00:00Z");
const KEY = "acme/garden#418";

const threads = { totalCount: 2, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [
  { id: "t1", isResolved: false, isOutdated: false, path: "a.ts", line: 3, viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: false,
    comments: { totalCount: 2, nodes: [{ id: "c1", body: "Why here?", bodyHTML: "", createdAt: "2026-05-10T09:00:00Z", url: "", author: { login: "oskar-rev" } }, { id: "c2", body: "Moved.", bodyHTML: "", createdAt: "2026-05-10T10:00:00Z", url: "", author: { login: "mira-dev" } }] } },
  { id: "t2", isResolved: true, isOutdated: false, path: "b.ts", line: 9, viewerCanReply: true, viewerCanResolve: false, viewerCanUnresolve: true,
    comments: { totalCount: 1, nodes: [{ id: "c3", body: "Typo", bodyHTML: "", createdAt: "2026-05-10T09:30:00Z", url: "", author: { login: "oskar-rev" } }] } },
] };

function pr(state: string) {
  return {
    body: "Adds the watering schedule.", bodyHTML: "<p>Adds the watering schedule.</p>", headRefOid: "f00d", headRefName: "mira/schedule", viewerDidAuthor: true,
    number: 418, title: "Water the ferns on a schedule", url: "https://github.com/acme/garden/pull/418", state, isDraft: false,
    updatedAt: "2026-05-10T10:00:00Z", mergedAt: state === "MERGED" ? "2026-05-10T11:00:00Z" : null, additions: 40, deletions: 6, changedFiles: 3, baseRefName: "main",
    author: { login: "mira-dev", name: "Mira" }, repository: { nameWithOwner: "acme/garden", viewerPermission: "WRITE" },
    reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED", mergeable: "MERGEABLE", isInMergeQueue: false, autoMergeRequest: null,
    rowCommits: { nodes: [{ commit: { committedDate: "2026-05-10T08:00:00Z", statusCheckRollup: { contexts: { nodes: [{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" }, { __typename: "CheckRun", name: "lint", status: "IN_PROGRESS", conclusion: null }] } } } }] },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { totalCount: 2, nodes: [] } } } }] },
    reviewRequests: { nodes: [{ requestedReviewer: { __typename: "User", login: "oskar-rev", name: "Oskar" } }] },
    latestReviews: { nodes: [] }, labels: { nodes: [{ name: "garden" }] },
    reviewThreads: threads, files: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
  };
}

function deps(state: string, calls: string[]): PrInboxDeps {
  return {
    dir: DIR, now: () => NOW, on: () => true, workspaceOf: async () => null,
    api: { accounts: async () => ["mira-dev"] },
    act: async () => ({ state: "submitted", result: "ok" }),
    repoApi: checkedApi({ graphql: async (_repo: string, query: string) => { calls.push(query); return { data: { repository: { pullRequest: pr(state) } } }; } }),
  };
}

test("the description's one request carries the PR's title, state and list row", async t => {
  const q = detailQuery(418);
  assert.equal([...q.matchAll(/pullRequest\(/g)].length, 1, "one PR in one request");
  assert.match(q, /\btitle\b/); assert.match(q, /\bmergeStateStatus\b/); assert.match(q, /rowCommits: commits\(last: 1\)/);
  assert.equal([...q.matchAll(/reviewThreads\(/g)].length, 1, "no second threads connection (it doubled the cost)");
  const dir = await tempDir(t, "pr-link-detail-");
  const calls: string[] = [];
  const inbox = trackPersistence(dir, new PrInbox(deps("OPEN", calls)));
  const d = await inbox.detail(KEY);
  assert.equal(calls.length, 1);
  assert.equal(d.title, "Water the ferns on a schedule");
  assert.equal(d.state, "OPEN");
  assert.ok(d.pr, "a list row for a PR the list never read");
  assert.equal(d.pr.number, 418); assert.equal(d.pr.checks.state, "running"); assert.equal(d.pr.checks.passed, 1);
  // The host's account (mira-dev) wrote the open thread's last comment, so it isn't waiting on others (invariant 807:
  // before the list's first read, the row is built with the gh accounts, as the list will build it).
  assert.deepEqual(d.pr.threads, { resolved: 1, total: 2, fromOthers: false }, "thread facts from the threads the request reads");
  assert.equal(d.pr.reviewers[0]?.login, "oskar-rev"); assert.deepEqual(d.pr.labels, ["garden"]);
});

test("a closed PR has its title and state but no list row", async t => {
  const dir = await tempDir(t, "pr-link-detail-");
  const inbox = trackPersistence(dir, new PrInbox(deps("CLOSED", [])));
  const d = await inbox.detail(KEY);
  assert.equal(d.state, "CLOSED"); assert.equal(d.title, "Water the ferns on a schedule"); assert.equal(d.pr, undefined);
});

test("rowNode puts the aliased checks back and reads each thread's first and last comment", () => {
  const n = rowNode(pr("MERGED"));
  assert.deepEqual(n.commits, pr("MERGED").rowCommits);
  assert.equal(n.reviewThreads.nodes[0].first.nodes[0].author.login, "oskar-rev");
  assert.equal(n.reviewThreads.nodes[0].comments.nodes[0].author.login, "mira-dev");
});
