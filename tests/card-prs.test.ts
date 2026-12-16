// Assistant cards (docs/assistant-cards.md, design round 1). Invariant 503, `a-card-button-does-what-it-says`: a
// card's buttons take their words and scope from the row (the reviewer preset, the page's own refusals), never from
// the agent. Invariant 504, `a-card-draws-follow-up-objects-live`: the block holds keys, so each row says what is true
// now. Invented data only: people, repositories, numbers and titles are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInbox, type InboxPr } from "../shared/pr-inbox";
import { emptyReviewerConfig, type ReviewerConfig } from "../shared/reviewers";
import { prsView, prsRow, moreLine, shortNames } from "../shared/card-prs";
import { blockInputSchema } from "../shared/cards";
import { objectBlocks } from "../shared/moments";

const NOW = Date.parse("2026-03-10T12:00:00Z");
const H = 3_600_000;
const ME = ["kai-dev"];
function pr(o: Partial<InboxPr> & { number: number }): InboxPr {
  const repo = o.repo ?? "example/app";
  return {
    repo, title: `Change ${o.number}`, url: `https://github.com/${repo}/pull/${o.number}`,
    author: { login: "kai-dev", name: "Kai Doe" }, state: "OPEN", draft: false,
    baseRef: "main", headRef: `branch-${o.number}`, headSha: `sha${o.number}`,
    pushedAt: NOW - 5 * H, updatedAt: NOW - 3 * H, additions: 10, deletions: 2, files: 1,
    threads: { resolved: 0, total: 0, fromOthers: false }, reviewers: [], requested: null, yourReview: null,
    decision: "required", checks: { state: "passed", passed: 3, failed: 0, running: 0, failedNames: [] },
    mergeable: "blocked", canMerge: true, autoMerge: false, inQueue: false,
    ...o,
  };
}
const cfg = (patch: Partial<ReviewerConfig> = {}): ReviewerConfig => ({ ...emptyReviewerConfig(), ...patch });
const people = cfg({ defaults: [{ login: "ana-p", name: "Ana Park" }, { login: "ben-i", name: "Ben Ito" }] });
const keys = ["example/app#11", "example/app#12", "example/web#7"];
const prs = [pr({ number: 11 }), pr({ number: 12 }), pr({ number: 7, repo: "example/web" }), pr({ number: 13, checks: { state: "running", passed: 1, failed: 0, running: 2, failedNames: [] } })];

test("a-card-button-does-what-it-says: row and bulk labels name the preset's people, and the bulk asks exactly the askable rows", () => {
  const inbox = buildInbox({ prs, logins: ME, now: NOW, reviewers: people });
  const v = prsView({ keys, more: ["example/app#13"], all: "add_reviewers" }, inbox, {});
  assert.deepEqual(v.groups.map(g => [g.repo, g.rows.length]), [["example/app", 2], ["example/web", 1]]);
  assert.equal(v.groups[0]!.rows[0]!.button?.label, "Add Ana, Ben");
  assert.equal(v.groups[0]!.rows[0]!.button?.a11y, "Ask Ana Park and Ben Ito to review #11");
  assert.deepEqual(v.all, { state: "ask", label: "Add Ana, Ben to all 3", compact: "Add to all 3", a11y: "Ask Ana Park and Ben Ito to review 3 pull requests", keys });
  assert.equal(v.more, "+1 still running checks");
  // Different people per repository: the bulk button names everyone, each PR asking its own; each row names its own.
  const split = buildInbox({ prs, logins: ME, now: NOW, reviewers: cfg({ ...people, repos: { "example/web": [{ login: "cy-r", name: "Cy Reed" }] } }) });
  const w = prsView({ keys, all: "add_reviewers" }, split, {});
  assert.equal(w.all?.label, "Add each PR's suggested reviewers (Ana, Ben and Cy)");
  assert.equal(w.groups[1]!.rows[0]!.button?.label, "Add Cy");
  // Nobody to suggest: never a click that fails, the button opens the picker's page.
  const none = buildInbox({ prs, logins: ME, now: NOW, reviewers: cfg() });
  const row = prsRow("example/app#11", none, undefined);
  assert.equal(row.state, "pick"); assert.equal(row.button?.label, "Pick reviewers…");
  assert.equal(prsView({ keys, all: "add_reviewers" }, none, {}).all, null);
});

test("a-card-draws-follow-up-objects-live: merged, asked elsewhere, gone and this card's own click say so in place", () => {
  const later = [pr({ number: 11, state: "MERGED", mergedAt: NOW - H }), pr({ number: 12, reviewers: [{ login: "dana-l", name: "Dana Lee", state: "waiting" }] }), prs[3]!];
  const inbox = buildInbox({ prs: later, logins: ME, now: NOW, reviewers: people });
  const v = prsView({ keys, all: "add_reviewers" }, inbox, {});
  const [merged, asked] = v.groups[0]!.rows; const gone = v.groups[1]!.rows[0]!;
  assert.deepEqual([merged!.state, merged!.word, merged!.button, merged!.changed], ["merged", "Merged", null, true]);
  assert.deepEqual([asked!.state, asked!.word, asked!.button], ["asked", "Dana asked", null]);
  assert.deepEqual([gone.state, gone.word], ["gone", "No longer open"]);
  assert.equal(v.all, null, "nothing left to ask: no bulk button");
  const fresh = buildInbox({ prs, logins: ME, now: NOW, reviewers: people });
  assert.equal(prsRow("example/app#11", fresh, { action: "add_reviewers", phase: "running" }).word, "Requesting…");
  assert.equal(prsRow("example/app#11", fresh, { action: "add_reviewers", phase: "done" }).word, "Asked Ana, Ben");
  assert.equal(prsRow("example/app#11", fresh, { action: "add_reviewers", phase: "failed", reason: "no access" }).button?.label, "Retry");
  // A write that may have gone through is never offered again as a Retry: the row says so and opens the PR to check.
  const maybe = prsRow("example/app#11", fresh, { action: "add_reviewers", phase: "failed", reason: "GitHub didn't answer", unconfirmed: true });
  assert.deepEqual([maybe.state, maybe.word, maybe.button?.label], ["check", "Not confirmed: GitHub didn't answer", "Check"]);
  assert.equal(prsRow("example/app#11", null, undefined).word, "Reading…", "before the first read: no guess");
  assert.equal(moreLine(["example/app#13", "example/app#12"], fresh), "+2: 1 running checks, 1 ready");
  assert.equal(shortNames(["Ana Park", "Ben Ito", "Cy Reed"]), "Ana, Ben and Cy");
});

test("the block holds references only: keys are checked, words and layout are refused", () => {
  assert.ok(blockInputSchema.safeParse({ type: "prs", keys, action: "add_reviewers", all: "add_reviewers" }).success);
  assert.ok(!blockInputSchema.safeParse({ type: "prs", keys, label: "Add everyone" }).success, "no agent-written label");
  assert.ok(!blockInputSchema.safeParse({ type: "prs", keys: ["not a key"] }).success);
  assert.ok(!blockInputSchema.safeParse({ type: "prs", keys: ["example/app#1", "example/app#1"] }).success);
  assert.ok(!blockInputSchema.safeParse({ type: "prs", keys, action: "merge" }).success, "only catalogued actions");
  assert.deepEqual(objectBlocks([{ type: "text", md: "hi" }, { type: "prs", keys: ["example/app#1"] }, { type: "prs", keys: ["bad"] }]).length, 1);
});
