import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as b from "../scripts/scale-budget.mjs";
import { clientBuildError } from "../scripts/client-size.mjs";
import { tempDir } from "./support/store-temp-dir";
import { ANCESTOR_WALK, firstParentAncestors, nearestBuildable, pairedTrees } from "../scripts/paired-base.mjs";
import { execFileSync } from "node:child_process";

/**
 * a-base-that-does-not-build-is-judged-by-the-cap (invariant 1068), the same-runner round's half. When the PR's base
 * doesn't build, its reads hold no readings, so no pair can be read and the head's own over-budget reading would stand
 * for a fix to that very base. The round reads the head alone and judges each leg by the median of those reads against
 * the same absolute budget. Numbers are invented.
 */
const head = (idleMb: number, roundPeakMb: number, inPhase = true) => ({ tree: "head" as const, idleMb, peakMb: roundPeakMb + 9, roundPeakMb, inPhase });

test("a broken base: a head whose median is under the budget passes, though one read is over", () => {
  const reads = [head(61, 40), head(74, 36), head(63, 43), head(59, 39)];
  const idle = b.headOnlyVerdict(reads, { leg: "idle", budgetMb: 70 });
  assert.deepEqual([idle.over, idle.medianMb, idle.reads], [false, 62, 4], JSON.stringify(idle));
  const peak = b.headOnlyVerdict(reads, { leg: "peak", budgetMb: 45 });
  assert.deepEqual([peak.over, peak.medianMb], [false, 39.5], "the peak judges each read's cold-start mean");
});

test("a broken base: a head whose median is over the budget fails", () => {
  const reads = [head(76, 40), head(79, 36), head(68, 43), head(81, 39)];
  const v = b.headOnlyVerdict(reads, { leg: "idle", budgetMb: 70 });
  assert.deepEqual([v.over, v.medianMb], [true, 77.5]);
});

test("a broken base: idle drops reads out of phase, and no reading never passes", () => {
  const v = b.headOnlyVerdict([head(95, 40, false), head(64, 40), head(66, 40)], { leg: "idle", budgetMb: 70 });
  assert.deepEqual([v.over, v.medianMb, v.reads], [false, 65, 2]);
  const none = b.headOnlyVerdict([head(64, 40, false)], { leg: "idle", budgetMb: 70 });
  assert.deepEqual([none.over, none.medianMb, none.reads], [true, null, 0]);
  assert.equal(b.headOnlyVerdict([], { leg: "peak", budgetMb: 45 }).over, true);
});

test("a broken base: a head read that failed fails its leg, though the median is within", () => {
  const reads = [head(61, 40), { ...head(62, 41), exit: 1 }, head(63, 43), head(59, 39)];
  const v = b.headOnlyVerdict(reads, { leg: "idle", budgetMb: 70 });
  assert.deepEqual([v.over, v.failedReads], [true, 1], JSON.stringify(v));
  assert.match(b.baseBrokenLine("x", [v]), /idle 61\.5 MB \(4 reads\), budget 70 MB, but 1 head read failed: over/);
  assert.equal(b.headOnlyVerdict(reads.map(r => ({ ...r, exit: 0 })), { leg: "idle", budgetMb: 70 }).over, false, "exit 0 reads count");
});

test("a broken base: one line says the base didn't build and what the head was judged on", () => {
  const reads = [head(61, 40), head(74, 36), head(63, 43), head(59, 39)];
  const verdicts = [b.headOnlyVerdict(reads, { leg: "idle", budgetMb: 70 }), b.headOnlyVerdict(reads, { leg: "peak", budgetMb: 45 })];
  const line = b.baseBrokenLine("Translator note: expected two plain string literals", verdicts);
  assert.equal(line.split("\n").length, 1);
  assert.match(line, /^The base does not build \(Translator note: expected two plain string literals\); judged this commit by the median of its own reads against the absolute budget: /);
  assert.match(line, /idle 62 MB \(4 reads\), budget 70 MB: within/);
  assert.match(line, /peak 39\.5 MB \(4 reads\), budget 45 MB: within/);
  assert.match(b.baseBrokenLine("x", [b.headOnlyVerdict([], { leg: "idle", budgetMb: 70 })]), /idle: no reading, budget 70 MB: over/);
});

test("clientBuildError: a base whose client build throws gives the build's first line; a buildable one gives null", async t => {
  const dir = await tempDir(t, "scale-paired-broken-");
  {
    mkdirSync(join(dir, "scripts"));
    writeFileSync(join(dir, "scripts", "build-client.mjs"), `export const CLIENT_EXTERNALS = [];\nexport async function buildClientEntry() { throw new Error("\\nTranslator note: expected two plain string literals\\n  at somewhere"); }\n`);
    assert.equal(await clientBuildError(dir), "Translator note: expected two plain string literals");
    // esbuild's own error starts with a header line; the line printed is the error under it (a second tree: imports cache).
    mkdirSync(join(dir, "esbuild", "scripts"), { recursive: true });
    writeFileSync(join(dir, "esbuild", "scripts", "build-client.mjs"), `export const CLIENT_EXTERNALS = [];\nexport async function buildClientEntry() { throw new Error("Build failed with 1 error:\\nshared/text/sample.ts:3:2: ERROR: expected two plain string literals"); }\n`);
    assert.equal(await clientBuildError(join(dir, "esbuild")), "shared/text/sample.ts:3:2: ERROR: expected two plain string literals");
  }
  assert.equal(await clientBuildError(process.cwd()), null);
});

test("scale-paired builds the base's client first and judges a broken base's head alone", () => {
  const src = readFileSync("scripts/scale-paired.mjs", "utf8");
  assert.match(src, /clientBuildError\(baseDir\)/);
  assert.match(src, /headOnlyVerdict\(/);
  assert.match(src, /baseBrokenLine\(/);
});

/**
 * nearest-buildable-ancestor (invariant 1068): a head-only round judges against the absolute budget, which reads the
 * runner's level as well as the change (2026-12-18: the hotfix read over on one runner type and within on another). So a
 * base that doesn't build pairs against its nearest first-parent ancestor that does, up to ANCESTOR_WALK commits back,
 * and the paired round runs unchanged; head-only is the last resort. Commits are invented.
 */
const chain = ["c1".repeat(20), "c2".repeat(20), "c3".repeat(20), "c4".repeat(20)];

test("nearestBuildable: the first ancestor that builds is the base, N commits back, and none past it is tried", async () => {
  const tried: string[] = [];
  const found = await nearestBuildable(chain, async c => { tried.push(c); return c === chain[1] || c === chain[2] ? null : "ERROR: two plain string literals"; });
  assert.deepEqual(found, { commit: chain[1], back: 2 });
  assert.deepEqual(tried, chain.slice(0, 2), "it stops at the first that builds");
});

test("nearestBuildable: none that builds gives null; it never walks past ANCESTOR_WALK", async () => {
  const long = Array.from({ length: ANCESTOR_WALK + 5 }, (_, i) => String(i).padStart(40, "a"));
  const tried: string[] = [];
  assert.equal(await nearestBuildable(long, async c => { tried.push(c); return "broken"; }), null);
  assert.equal(tried.length, ANCESTOR_WALK);
  assert.equal(ANCESTOR_WALK, 10);
});

test("nearestBuildable: a failed checkout or npm ci fails the round, never skips to the next ancestor", async () => {
  const tried: string[] = [];
  await assert.rejects(nearestBuildable(chain, async c => { tried.push(c); if (c === chain[1]) throw new Error("npm ci exited 1"); return "broken"; }), /npm ci exited 1/);
  assert.deepEqual(tried, chain.slice(0, 2));
});

test("ancestorLine: one line names the base, its error, the ancestor and how far back", () => {
  const line = b.ancestorLine(chain[0]!, "ERROR: two plain string literals", { commit: chain[2]!, back: 3 });
  assert.equal(line, `The base ${chain[0]!.slice(0, 8)} does not build (ERROR: two plain string literals); paired against its nearest buildable ancestor ${chain[2]!.slice(0, 8)}, 3 commits back.`);
  assert.match(b.ancestorLine(chain[0]!, "x", { commit: chain[1]!, back: 1 }), /, 1 commit back\.$/);
  assert.match(b.baseBrokenLine("x", [b.headOnlyVerdict([], { leg: "idle", budgetMb: 70 })], 10), /^The base does not build \(x\), nor do its 10 nearest ancestors; judged this commit by the median/);
});

test("scale-paired walks the base's first-parent ancestors before falling back to the head alone", () => {
  const src = readFileSync("scripts/scale-paired.mjs", "utf8");
  assert.match(src, /firstParentAncestors\(/);
  assert.match(src, /nearestBuildable\(/);
  assert.match(src, /ancestorLine\(/);
  assert.ok(src.indexOf("nearestBuildable(") < src.indexOf("headOnlyVerdict("), "head-only is the last resort");
});

test("firstParentAncestors: the base's first-parent ancestors, nearest first, base excluded", async t => {
  const dir = await tempDir(t, "scale-paired-ancestors-");
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@example.com", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@example.com" } }).trim();
  git("init", "-q", "-b", "main");
  const shas: string[] = [];
  for (let i = 0; i < 3; i++) { git("commit", "-q", "--allow-empty", "-m", `c${i}`); shas.push(git("rev-parse", "HEAD")); }
  assert.deepEqual(await firstParentAncestors(shas[2]!, { cwd: dir }), [shas[1], shas[0]]);
});

test("headOnlyVerdict: a head read ended by a signal (exit null) counts as failed; a reading without exit doesn't", () => {
  const reads = [head(61, 40), { ...head(62, 41), exit: null }, head(63, 43), head(59, 39)];
  const v = b.headOnlyVerdict(reads, { leg: "idle", budgetMb: 70 });
  assert.deepEqual([v.over, v.failedReads], [true, 1], JSON.stringify(v));
  assert.equal(b.headOnlyVerdict(reads.filter(r => !("exit" in r)), { leg: "idle", budgetMb: 70 }).failedReads, 0);
});

test("firstParentAncestors: a shallow checkout whose base was fetched on its own deepens that base", async t => {
  const dir = await tempDir(t, "scale-paired-shallow-");
  const env = { ...process.env, GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@example.com", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@example.com" };
  const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", env }).trim();
  const origin = join(dir, "origin"); const clone = join(dir, "clone");
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  git(origin, "commit", "-q", "--allow-empty", "-m", "root");
  git(origin, "checkout", "-q", "-b", "side");
  const shas: string[] = [];
  for (let i = 0; i < ANCESTOR_WALK + 2; i++) { git(origin, "commit", "-q", "--allow-empty", "-m", `side ${i}`); shas.push(git(origin, "rev-parse", "HEAD")); }
  git(dir, "clone", "-q", "--depth=1", "--single-branch", "--branch", "main", `file://${origin}`, clone);
  const base = shas.at(-1)!;
  git(clone, "fetch", "-q", "--depth=1", "origin", base);
  const ancestors = await firstParentAncestors(base, { cwd: clone });
  assert.deepEqual(ancestors, shas.slice(0, -1).reverse().slice(0, ANCESTOR_WALK));
  // Git 2.43 deepens every shallow boundary on a plain --deepen; newer ones (2.56 in CodeRabbit's probe) only the refspec's,
  // so the fetch names the base itself.
  assert.match(readFileSync("scripts/paired-base.mjs", "utf8"), /"fetch", "--no-tags", `--deepen=\$\{ANCESTOR_WALK\}`, "origin", base\)/);
});

/**
 * trees-prepared-alike (2026-12-19): the round read the base from a fresh worktree after npm ci and the head from the CI
 * checkout itself. On #1072's round (a scripts-only change) the head's reads set up 3 to 5 min slower and showed idle
 * activity the base's never did (daemon requests, a state write), and read +6 and +9 MB of idle against the base: a
 * difference between the trees, not the change. Both trees are now fresh worktrees under the same temp dir, each after
 * its own npm ci, and the round never reads the checkout itself. Each read's duration is kept, so a round shows it.
 */
test("pairedTrees: base and head are sibling worktrees under one temp dir, never the checkout", () => {
  const trees = pairedTrees({ tmp: "/runner/temp", base: "b".repeat(40), head: "h".repeat(40) });
  assert.deepEqual(trees, [
    { tree: "base", dir: "/runner/temp/scale-paired-base", commit: "b".repeat(40) },
    { tree: "head", dir: "/runner/temp/scale-paired-head", commit: "h".repeat(40) },
  ]);
});

test("scale-paired prepares the head as it prepares the base and reads neither from the checkout", () => {
  const src = readFileSync("scripts/scale-paired.mjs", "utf8");
  assert.match(src, /pairedTrees\(/);
  assert.doesNotMatch(src, /process\.cwd\(\)/, "no read runs in the CI checkout");
  assert.match(src, /for \(const t of trees\) \{[\s\S]*?"worktree", "add", "--detach", t\.dir, t\.commit[\s\S]*?"npm", \["ci"/, "each tree: its own worktree, then its own npm ci");
  assert.match(src, /readS:/, "each read keeps its duration");
});
