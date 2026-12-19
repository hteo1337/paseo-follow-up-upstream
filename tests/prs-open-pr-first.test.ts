// Invariant 807 (`prs-open-pr-first`): opening a PR on the Pull requests page draws that PR from its own read, never
// waiting on the list, and the list fills in beside it. What one surface already read (the hover preview, a link's
// read) draws at once on the next, and the list landing after a link's read reuses it: no second GitHub request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { checkedApi } from "./support/checked-graphql";
import { testQueryClient } from "./support/query-client";
import { until } from "./support/until";
import { PrInbox, type PrInboxDeps } from "../server/pr-inbox";
import { linkedRow, readFailedEmpty, type PrDetail } from "../shared/pr-inbox";

register("./support/native/hooks.mjs", import.meta.url);

// Invented: a fictional repository, people and words.
const NOW = Date.parse("2026-06-03T09:00:00Z");
const KEY = "acme/orchard#52";

function pr() {
  return {
    body: "Prunes the apple rows.", bodyHTML: "<p>Prunes the apple rows.</p>", headRefOid: "beef", headRefName: "ines/prune", viewerDidAuthor: true,
    number: 52, title: "Prune the apple rows", url: "https://github.com/acme/orchard/pull/52", state: "OPEN", isDraft: false,
    updatedAt: "2026-06-02T10:00:00Z", mergedAt: null, additions: 12, deletions: 3, changedFiles: 2, baseRefName: "main",
    author: { login: "ines-dev", name: "Ines" }, repository: { nameWithOwner: "acme/orchard", viewerPermission: "WRITE" },
    reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED", mergeable: "MERGEABLE", isInMergeQueue: false, autoMergeRequest: null,
    rowCommits: { nodes: [{ commit: { committedDate: "2026-06-02T08:00:00Z", statusCheckRollup: { contexts: { nodes: [{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" }] } } } }] },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { totalCount: 1, nodes: [] } } } }] },
    reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, labels: { nodes: [] },
    reviewThreads: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
    files: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
  };
}

function deps(dir: string, calls: string[]): PrInboxDeps {
  return {
    dir, now: () => NOW, on: () => true, workspaceOf: async () => null,
    api: { accounts: async () => ["ines-dev"] },
    act: async () => ({ state: "submitted", result: "ok" }),
    repoApi: checkedApi({ graphql: async (_repo: string, query: string) => { calls.push(query); return { data: { repository: { pullRequest: pr() } } }; } }),
  };
}

test("a PR read by its link before the list, then held by the list, is not read from GitHub again", async t => {
  const dir = await tempDir(t, "prs-open-pr-first-");
  const calls: string[] = [];
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, calls)));
  const linked = await inbox.detail(KEY);
  assert.equal(calls.length, 1);
  assert.ok(linked.pr, "the link's read carries the list row");
  // Before the list's first read, the row is built with the host's gh accounts, as the list will build it.
  assert.deepEqual(linked.logins, ["ines-dev"]);
  assert.equal(linkedRow(linked.pr, linked.logins ?? [], NOW).mine, true, "your PR reads as yours before the list lands");
  // The list's read lands and holds the same PR (same head, same update time): the pane's read under the list's key.
  (inbox as unknown as { cache: unknown }).cache = { prs: [linked.pr], logins: ["ines-dev"], at: NOW };
  const listed = await inbox.detail(KEY, { head: linked.pr.headSha });
  assert.equal(calls.length, 1, "the kept read serves the list's pane");
  assert.equal(listed.body, linked.body);
});

test("a link's read and the list's pane read overlapping make one GitHub request", async t => {
  const dir = await tempDir(t, "prs-open-pr-first-");
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  const d = deps(dir, calls);
  const graphql = d.repoApi.graphql;
  let entered = 0;
  d.repoApi = checkedApi({ ...d.repoApi, graphql: async (...args: Parameters<typeof graphql>) => { entered++; await gate; return graphql(...args); } }) as typeof d.repoApi;
  const inbox = trackPersistence(dir, new PrInbox(d));
  const linked = inbox.detail(KEY);            // the link's pane: no head yet
  await until(() => entered === 1, "the link's read in flight");
  const listed = inbox.detail(KEY, { head: "beef" }); // the list landed: its pane reads with the head
  release();
  const [a, b] = await Promise.all([linked, listed]);
  assert.equal(calls.length, 1, "joined, not read twice");
  assert.equal(a.body, b.body);
  // Another head than the one in flight reads again.
  const other = await inbox.detail(KEY, { head: "cafe" });
  assert.equal(calls.length, 2); assert.ok(other);
});

test("the newest kept read of a PR under any key is what the next surface draws first", async () => {
  const { keptDetail } = await import("../client/pr-detail");
  const client = testQueryClient();
  const d = (body: string) => ({ key: KEY, body } as unknown as PrDetail);
  assert.equal(keptDetail(client as never, KEY), undefined, "nothing kept, nothing drawn");
  client.setQueryData(["follow-up", "pr-detail", KEY, "", 0], d("from the link"), { updatedAt: 1000 });
  client.setQueryData(["follow-up", "pr-detail", KEY, "beef", 5], d("from the preview"), { updatedAt: 2000 });
  client.setQueryData(["follow-up", "pr-detail", "acme/orchard#53", "", 0], d("another PR"), { updatedAt: 3000 });
  assert.equal(keptDetail(client as never, KEY)?.body, "from the preview");
});

test("the page draws the open PR before its list: the pane never waits on the list's read", () => {
  const s = readFileSync(new URL("../client/prs.tsx", import.meta.url), "utf8");
  const page = s.slice(s.indexOf("export function PrsPage"), s.indexOf("const builtIn ="));
  // The phone's PR screen and the desktop split's pane are chosen before the list-loading return.
  assert.ok(page.indexOf("if (compact && params.item)") < page.indexOf("if (compact && listLoading)"), "phone: the PR screen first");
  assert.ok(page.indexOf("const openTarget =") < page.indexOf("if (!openOnly && listLoading)"), "desktop: the open PR skips the list's wait");
  assert.match(page, /listLoading\s*\?\s*listError \? .*: <ListSkeleton/, "the list's side of the split is its skeleton while it reads");
  assert.match(page, /openTarget \? <LinkedPane /, "a PR the list doesn't hold reads itself, in the split");
  const linked = s.slice(s.indexOf("function LinkedPane"));
  assert.match(linked, /<PaneHeadSkeleton /); assert.match(linked, /<DescriptionSkeleton /);
  assert.match(linked, /description\.retry && <Button .*common\.retry/, "a failed read has Retry, not an endless skeleton");
  assert.match(linked, /linkedRow\(d\.pr, logins\.length \? logins : d\.logins/, "before the list, the read's own logins build the row");
  // The header's update line is a skeleton bar while the first read is out, never a static "Not read yet".
  const meta = s.slice(s.indexOf("function metaLine"), s.indexOf("type RowCtx"));
  assert.doesNotMatch(meta, /Not read yet|Reads your open/);
  assert.match(s, /meta === null\s*\? <View [^>]*><AfterDelay><Skeleton /);
  // A failed read with nothing to show is the error with Retry, never the empty "nothing needs you" page.
  assert.match(page, /const failedEmpty = readFailedEmpty\(v\);/);
  assert.match(page, /const listLoading = [^;]*\|\| failedEmpty;/);
  assert.match(page, /\|\| failedEmpty \? <View [\s\S]*?title=\{tr\("common\.retry"\)\} onPress=\{refresh\}/);
});

test("skeletons wait before showing and breathe through the reduced-motion-aware Skeleton", () => {
  const s = readFileSync(new URL("../client/prs-skeleton.tsx", import.meta.url), "utf8");
  assert.match(s, /export const SKELETON_DELAY_MS = LOADING_DELAY_MS;/);
  assert.match(s, /import \{ [^}]*\bSkeleton\b[^}]*\} from "\.\/motion"/);
  assert.doesNotMatch(s, /Animated\./, "no motion of its own: Skeleton holds still under reduced motion");
  // A narrow pane's description skeleton holds the folded fact rows (Checks, Reviewers) the loaded pane draws above it.
  assert.match(s, /minHeight: compact \? 44 : 32[^\n]*borderBottomWidth: 1/);
  assert.match(s, /<View style=\{\{ gap: 16 \}\}>\{folded\}\{reading\}<\/View>/);
  // Invariant 487: the skeleton's row divider is the real rows' (the host's border as is), never a heavier line.
  assert.match(s, /borderTopColor: c\.border \}/); assert.doesNotMatch(s, /withAlpha\(c\.border/);
});

test("a first list read that fails is the page's error, whatever the worker stamps as its time", async t => {
  // 12-15 render: GitHub answered 502, the worker stamped `at` anyway, and the page claimed "nothing needs you".
  const dir = await tempDir(t, "prs-open-pr-first-");
  const d = deps(dir, []);
  d.api = checkedApi({ accounts: async () => ["ines-dev"], graphqlAs: async () => { throw Object.assign(new Error("GitHub HTTP 502"), { status: 502 }); } });
  const inbox = trackPersistence(dir, new PrInbox(d));
  const v = await inbox.read({ wait: true });
  assert.ok(v.error, "the read's error is on the view");
  assert.equal(v.prs.length, 0);
  assert.equal(readFailedEmpty(v), true, "the page shows the error with Retry");
  assert.equal(readFailedEmpty({ error: "GitHub HTTP 502", prs: [linked().pr!] }), false, "a kept list stays, with the error in the header");
  assert.equal(readFailedEmpty({ error: null, prs: [] }), false, "an empty read is the empty page");
});

function linked(): PrDetail { return { pr: { key: KEY } } as unknown as PrDetail; }

test("the link's read carries the PR's tracked workspace, so Open workspace and its line don't arrive with the list", async t => {
  // 12-15 render: the pane head gained the workspace's Question line and Open workspace only when the list landed (48 px).
  const dir = await tempDir(t, "prs-open-pr-first-");
  const d = deps(dir, []);
  d.workspaceOf = async key => key === KEY ? "ws-orchard" : null;
  d.workspaceTitle = async () => "Prune the orchard";
  const inbox = trackPersistence(dir, new PrInbox(d));
  const linked = await inbox.detail(KEY);
  assert.equal(linked.pr?.workspace, "ws-orchard");
  assert.equal(linked.pr?.workspaceTitle, "Prune the orchard");
});
