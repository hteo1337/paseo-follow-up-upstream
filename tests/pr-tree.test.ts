import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { prTree, prStateWord, MERGED_SHOWN_MS } from "../shared/view-r";
import { clock, pr, snapshot } from "./fixtures";
import type { Pr } from "../shared/model";

// fu-280 (UPDATE 3): the new view's Pull requests section draws PRs like the previous view, better. Open PRs this
// workspace is moving first; each stack one connected tree, base above top; each row "#N title" and one state word;
// someone else's PRs and held drafts folded at the end; a PR merged today dimmed on its tree, gone after a day.
// Fictional: acme/shop stacks by dana, one SDK PR by lee.
type Snap = Partial<NonNullable<Pr["snapshot"]>>;
const mk = (n: number, stack: string, s: Snap = {}, parent: number | null = null, author = "dana"): Pr =>
  pr({ key: `acme/shop#${n}`, repo: "acme/shop", number: n, stack, parent: parent ? `acme/shop#${parent}` : null,
    snapshot: snapshot({ title: `Change ${n}`, reviewers: { author, requested: [], teams: [], reviewed: [], complete: true }, ...s }) });
const ago = (ms: number) => new Date(clock - ms).toISOString();

const seed = () => [
  mk(10, "Retries", { state: "MERGED", mergedAt: ago(3 * 3_600_000) }),
  mk(11, "Retries", {}, 10),
  mk(12, "Retries", { failedChecks: [{ name: "unit" }] as never }, 11),
  mk(13, "Retries", { draft: true }, 12),
  mk(20, "Receipts", {}),
  mk(21, "Receipts", { conflict: true }, 20),
  mk(30, "Old", { state: "MERGED", mergedAt: ago(MERGED_SHOWN_MS + 60_000) }),
  mk(40, "Spike", { draft: true }),
  pr({ key: "acme/sdk#88", repo: "acme/sdk", number: 88, stack: "SDK", snapshot: snapshot({ title: "Expose decline codes", reviewers: { author: "lee", requested: [], teams: [], reviewed: [], complete: true } }) }),
];

test("fu-280: the PRs this workspace moves come first, each stack one tree base to top; others and held drafts fold last", () => {
  const t = prTree(seed(), clock);
  assert.deepEqual(t.moving.map(g => g.prs.map(p => p.number)), [[20, 21], [10, 11, 12, 13]], "the conflict's stack and the failing one, base above top");
  assert.deepEqual(t.others.map(g => g.prs.map(p => p.number)), [[88]], "someone else's PR");
  assert.deepEqual(t.held.map(g => g.prs.map(p => p.number)), [[40]], "a stack of drafts only");
  assert.equal(t.open, 8 - 1, "the header counts open PRs");
  assert.equal(t.hidden, 1, "merged over a day ago: gone");
});

test("fu-280: a PR only its maintainers can merge is someone else's to move", () => {
  const up = pr({ key: "octo/engine#5", repo: "octo/engine", number: 5, stack: "Upstream", snapshot: snapshot({ maintainersMerge: true, reviewers: { author: "dana", requested: [], teams: [], reviewed: [], complete: true } }) });
  const t = prTree([mk(1, "Mine"), mk(2, "Mine", {}, 1), up], clock);
  assert.deepEqual(t.others.map(g => g.key), ["prs:Upstream"]);
});

test("fu-280: each row says one state word, the worst first; a merged PR says merged today, then merged", () => {
  const [m10, p11, p12, p13, , p21, m30] = seed();
  assert.equal(prStateWord(m10!, clock), "merged today");
  assert.equal(prStateWord(m30!, clock), "merged");
  assert.equal(prStateWord(p11!, clock), "in review");
  assert.equal(prStateWord(p12!, clock), "failing");
  assert.equal(prStateWord(p13!, clock), "draft");
  assert.equal(prStateWord(p21!, clock), "conflict");
  assert.equal(prStateWord(p21!, clock, "pending"), "fix on its way", "a fix in hand reads as on its way, never red");
  assert.equal(prStateWord(mk(50, "x", { reviewDecision: "APPROVED" }), clock), "ready");
  assert.equal(prStateWord(pr({ snapshot: null, error: null }), clock), "reading");
  // As the previous view's rows say them: a draft with checks running is a draft; an optional failure beats waiting checks.
  assert.equal(prStateWord(mk(51, "x", { draft: true, checksRunning: true }), clock), "draft");
  assert.equal(prStateWord(mk(52, "x", { otherFailedChecks: ["e2e"], checksPending: true } as never), clock), "optional check failing");
  assert.equal(prStateWord(mk(53, "x", { checksPending: true, checksRunning: false } as never), clock), "checks not started");
  assert.equal(prStateWord(mk(54, "x", { checksRunning: true } as never), clock), "checks running");
});

test("fu-280: a row's title is the PR's own, never a branch or stack name", async () => {
  const view = await readFile(new URL("../client/view-r.tsx", import.meta.url), "utf8");
  const section = view.slice(view.indexOf("function PrSection("), view.indexOf("\n}\n", view.indexOf("function PrSection(")));
  assert.match(section, /#\$\{pr\.number\}/, "rows lead with #N");
  assert.match(section, /snapshot\?\.title/, "then the PR's title");
  assert.doesNotMatch(section, /headBranch|\.stack\b(?!Order)/, "never a branch or a stack name as a title");
});
