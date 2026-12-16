// Invariant 871 on screen: a write held past the stop's deadline, then a restart, draws the PR's row as unconfirmed
// with Check (opens the PR), never cleared and never a blind Retry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as ce } from "react";
import { act, create, type Rendered, type TestNode } from "./support/render";
import { emptyReviewerConfig, reviewerConfig, setReviewerConfig } from "../shared/reviewers";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { checkedApi } from "./support/checked-graphql";
import { batchResults, RESTARTED_BEFORE_ANSWER } from "../shared/pr-undo";
import { PrInbox, type PrInboxDeps } from "../server/pr-inbox";
import { NOW } from "./support/inbox-pr";
import { until } from "./support/until";

const { ActionCell, FailLine, toOutcome } = await import("../client/prs");
const KEY = "example/app#4130";
const node = (n: number) => ({
  number: n, title: `Cache the price list ${n}`, url: `https://github.com/example/app/pull/${n}`, state: "OPEN", isDraft: false,
  updatedAt: "2026-03-10T09:00:00Z", additions: 8, deletions: 1, changedFiles: 2, baseRefName: "main", headRefName: `feat/cache-${n}`, headRefOid: `def${n}`,
  author: { login: "kai-dev", name: "Kai Doe" }, repository: { nameWithOwner: "example/app", viewerPermission: "WRITE" },
  reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED", mergeable: "MERGEABLE", isInMergeQueue: false, autoMergeRequest: null,
  commits: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, reviewThreads: { totalCount: 0, nodes: [] }, labels: { nodes: [] },
});
const deps = (dir: string, gate: Promise<void>, acts: unknown[][]): PrInboxDeps => ({
  dir, now: () => NOW, on: () => true, workspaceOf: async () => null,
  repoApi: checkedApi({ graphql: async () => { throw new Error("no GitHub read expected"); } }),
  api: checkedApi({ accounts: async () => ["kai-dev"], graphqlAs: async () => ({ data: { viewer: { login: "kai-dev" }, rateLimit: { remaining: 4990, limit: 5000, cost: 1, resetAt: "2026-03-10T13:00:00Z" }, open: { nodes: [node(4130)] }, merged: { nodes: [] }, requested: { nodes: [] } } }) }),
  act: async (...args) => { acts.push(args); await gate; return { state: "submitted", result: "", asked: ["rin-q"] }; },
});
const textOf = (n: TestNode | string): string => typeof n === "string" ? n : n.children.map(textOf).join("");

test("a-page-batch-replies-once-queued: after a write held past the stop and a restart, the row reads unconfirmed with Check", async t => {
  const dir = await tempDir(t, "pr-batch-ack-row-");
  const saved = reviewerConfig(); t.after(() => setReviewerConfig(saved));
  setReviewerConfig({ ...emptyReviewerConfig(), repos: { "example/app": [{ login: "rin-q", name: null }] } });
  const acts: unknown[][] = [];
  const before = trackPersistence(dir, new PrInbox(deps(dir, new Promise<void>(() => undefined), acts)));
  const reply = await before.batch("add_reviewers", [KEY], undefined, { ack: true });
  await until(() => acts.length === 1, "the write to start");
  await before.close(20); // the deadline passes with GitHub's answer still out
  const after = trackPersistence(dir, new PrInbox(deps(dir, Promise.resolve(), [])));
  const view = await after.read({});
  const [r] = batchResults(view.outcomes, reply.batch!, [KEY], { queued: reply.boot, read: view.boot })!;
  assert.deepEqual([r!.state, r!.result], ["uncertain", RESTARTED_BEFORE_ANSWER]);
  // What the page keeps on the row (client/prs.tsx's queued settle), drawn by the row's own parts.
  const o = toOutcome(KEY, { action: "add_reviewers", state: "uncertain", result: r!.result, at: NOW })!;
  const opened: string[] = [];
  const ctx = { theme: { colors: new Proxy({}, { get: () => "#888888" }) }, compact: false, outcomes: { [KEY]: o }, openLink: (u: string) => opened.push(u), guard: () => assert.fail("no Retry on an unconfirmed write") };
  const row = { key: KEY, pr: { url: "https://github.com/example/app/pull/4130" } };
  let cell!: Rendered; let line!: Rendered;
  await act(() => { cell = create(ce(ActionCell as never, { ctx, row, show: true } as never)); line = create(ce(FailLine as never, { ctx, row } as never)); });
  t.after(() => { cell.unmount(); line.unmount(); });
  const button = cell.root.find(n => n.props.accessibilityRole === "button");
  assert.equal(button.props.accessibilityLabel, "Check");
  assert.match(textOf(line.root), /Follow-up restarted before GitHub answered/);
  await act(() => { button.props.onPress(); });
  assert.deepEqual(opened, ["https://github.com/example/app/pull/4130"], "Check opens the PR");
  await after.close();
});
