// A draft can't be merged until it is marked ready (invariant 446). GitHub's merge state for a draft can still read
// CLEAN or UNSTABLE, and the row's merge glyph and the pane's facts said "Can merge" under the head's "Draft".
import test from "node:test";
import assert from "node:assert/strict";
import { buildInbox, mergeGlyph, mergeState, paneFacts, type InboxPr } from "../shared/pr-inbox";

const NOW = Date.parse("2026-03-02T10:00:00Z"), H = 3600_000;
const pr = (o: Partial<InboxPr> & { number: number }): InboxPr => ({
  repo: "example/app", title: `Change ${o.number}`, url: `https://github.com/example/app/pull/${o.number}`,
  author: { login: "kai-dev", name: "Kai Doe" }, state: "OPEN", draft: false, baseRef: "main", headRef: `branch-${o.number}`, headSha: `sha${o.number}`,
  pushedAt: NOW - 5 * H, updatedAt: NOW - 3 * H, additions: 10, deletions: 2, files: 1, threads: { resolved: 0, total: 0, fromOthers: false },
  reviewers: [], requested: null, yourReview: null, decision: "none", checks: { state: "running", passed: 6, failed: 0, running: 1, failedNames: [] },
  mergeable: "clean", canMerge: true, autoMerge: false, inQueue: false, ...o,
});

test("a draft's merge glyph never says Can merge, whatever GitHub's merge state", () => {
  for (const mergeable of ["clean", "blocked", "behind"] as const) {
    const g = mergeGlyph(pr({ number: 7, draft: true, mergeable }));
    assert.notEqual(g.kind, "clean", mergeable); assert.doesNotMatch(g.words, /Can merge/, mergeable);
  }
  // Conflicts still say so on a draft: that is work the author has to do either way.
  assert.equal(mergeGlyph(pr({ number: 7, draft: true, mergeable: "conflicts" })).kind, "conflicts");
  assert.equal(mergeGlyph(pr({ number: 7, mergeable: "clean" })).words, "Can merge", "a ready PR is unchanged");
});

test("the pane under a draft's head says Draft once, and no Can merge", () => {
  const row = buildInbox({ prs: [pr({ number: 8, draft: true })], logins: ["kai-dev"], now: NOW }).rows.get("example/app#8")!;
  const said = [mergeState(row).text, ...paneFacts(row).map(f => f.words)];
  assert.equal(said[0], "Draft");
  assert.ok(!said.includes("Can merge"), JSON.stringify(said));
  assert.equal(said.filter(w => w === "Draft").length, 1, JSON.stringify(said));
});
