// Invariant 488 (a-stack-folds-its-merged-prs): a stack rail draws each run of merged PRs as one row where it sits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { railItems, prKey, RAIL_FOLD_MIN, type InboxPr, type RailItem } from "../shared/pr-inbox";

const NOW = Date.parse("2026-03-04T09:00:00Z");
function pr(number: number, state: InboxPr["state"]): InboxPr {
  return {
    repo: "example/app", number, title: `Change ${number}`, url: `https://github.com/example/app/pull/${number}`,
    author: { login: "kai-dev", name: "Kai Doe" }, state, draft: false,
    baseRef: "main", headRef: `branch-${number}`, headSha: `sha${number}`,
    pushedAt: NOW, updatedAt: NOW, additions: 1, deletions: 1, files: 1,
    threads: { resolved: 0, total: 0, fromOthers: false }, reviewers: [], requested: null, yourReview: null,
    decision: "required", checks: { state: "passed", passed: 1, failed: 0, running: 0, failedNames: [] },
    mergeable: "clean", canMerge: true, autoMerge: false, inQueue: false,
  };
}
const read = (items: RailItem[]) => items.map(i => i.kind === "merged" ? `[${i.count} merged${i.expanded ? " open" : ""}]` : `#${i.pr.number}`).join(" ");

// Base first, as a stack's `prs` is: four merged parents, then the open head.
const stack = [pr(11, "MERGED"), pr(12, "MERGED"), pr(13, "MERGED"), pr(14, "MERGED"), pr(15, "OPEN")];

test("a-stack-folds-its-merged-prs: four merged parents are one row under the open head, above the trunk", () => {
  assert.equal(read(railItems(stack, prKey(stack[4]!), false)), "#15 [4 merged]");
});

test("a-stack-folds-its-merged-prs: opened, the row stays on top of the run and every merged PR shows in stack order", () => {
  assert.equal(read(railItems(stack, prKey(stack[4]!), true)), "#15 [4 merged open] #14 #13 #12 #11");
});

test("a-stack-folds-its-merged-prs: the PR on screen is never folded away; it splits its run", () => {
  assert.equal(read(railItems(stack, prKey(stack[1]!), false)), "#15 [2 merged] #12 #11");
  assert.equal(read(railItems(stack, prKey(stack[2]!), false)), "#15 #14 #13 [2 merged]");
});

test(`a-stack-folds-its-merged-prs: a lone merged PR keeps its row (folding starts at ${RAIL_FOLD_MIN})`, () => {
  const s = [pr(21, "MERGED"), pr(22, "OPEN"), pr(23, "OPEN")];
  assert.equal(read(railItems(s, prKey(s[2]!), false)), "#23 #22 #21");
});

test("a-stack-folds-its-merged-prs: open PRs keep their rows and order; every PR is drawn or counted once", () => {
  const s = [pr(31, "MERGED"), pr(32, "MERGED"), pr(33, "OPEN"), pr(34, "MERGED"), pr(35, "MERGED"), pr(36, "MERGED"), pr(37, "OPEN")];
  const folded = railItems(s, prKey(s[6]!), false);
  assert.equal(read(folded), "#37 [3 merged] #33 [2 merged]");
  const total = folded.reduce((n, i) => n + (i.kind === "merged" ? i.count : 1), 0);
  assert.equal(total, s.length);
  const opened = railItems(s, prKey(s[6]!), true).filter(i => i.kind === "pr").map(i => (i as { pr: InboxPr }).pr.number);
  assert.deepEqual(opened, [...s].reverse().map(p => p.number));
});
