// The commit CI compares this checkout with: the same-runner round's base (scripts/scale-paired.mjs, invariant 919) and
// the server fingerprint's (scripts/server-fingerprint.mjs, same-server-skips-memory-gates). It gathers what
// scale-budget.mjs pairedBase decides from: the checkout's parents, the event, a push's before and a release's tag.
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { pairedBase } from "./scale-budget.mjs";

const exec = promisify(execFile);

/** pairedBase for this checkout and CI event: { base, head, from, error }. */
export async function resolvePairedBase({ env = process.env, cwd = process.cwd() } = {}) {
  const git = async (...args) => (await exec("git", args, { cwd })).stdout.trim();
  const parents = (await git("rev-list", "--parents", "-n", "1", "HEAD")).split(" ").slice(1);
  const head = await git("rev-parse", "HEAD");
  const event = env.GITHUB_EVENT_NAME ?? ""; const ref = env.GITHUB_REF ?? "";
  const before = env.PAIRED_BEFORE || null;
  const beforeIsAncestor = !!before && !/^0+$/.test(before) && await git("merge-base", "--is-ancestor", before, "HEAD").then(() => true, () => false);
  const releaseTag = event === "push" && /^refs\/heads\/release\//.test(ref) ? await git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "--exclude", "*-*", "HEAD^").then(t => git("rev-parse", `${t}^{commit}`), () => null) : null;
  const mergeBase = event === "push" || parents.length > 1 ? null : await git("merge-base", "origin/main", "HEAD").catch(() => null);
  return { head, ...pairedBase({ event, ref, head, parents, before, beforeIsAncestor, releaseTag, mergeBase }) };
}

/**
 * nearest-buildable-ancestor (invariant 1068): how far back a base that doesn't build looks for one that does. A broken
 * main is fixed within a few commits; ten keeps the walk (a checkout, npm ci and a client build each) inside the round.
 */
export const ANCESTOR_WALK = 10;
/**
 * The base's first-parent ancestors, nearest first, the base itself excluded, at most ANCESTOR_WALK. A shallow checkout
 * fetches the history it lacks first, deepening the base itself; a failed fetch throws (it fails the round).
 */
export async function firstParentAncestors(base, { cwd = process.cwd() } = {}) {
  const git = async (...args) => (await exec("git", args, { cwd })).stdout.trim();
  const list = async () => (await git("rev-list", "--first-parent", `--max-count=${ANCESTOR_WALK + 1}`, base)).split("\n").filter(Boolean).slice(1);
  let ancestors = await list();
  if (ancestors.length < ANCESTOR_WALK && (await git("rev-parse", "--is-shallow-repository")) === "true") {
    // The base by name: a base fetched on its own (a merge ref's parent) needn't be in origin's refspec, and a plain
    // --deepen extends only what the refspec fetches on newer Git.
    await git("fetch", "--no-tags", `--deepen=${ANCESTOR_WALK}`, "origin", base);
    ancestors = await list();
  }
  return ancestors;
}
/**
 * The nearest of `ancestors` whose client builds ({ commit, back }: back 1 is the base's parent), or null when none of
 * the first ANCESTOR_WALK does. `buildError(commit)` prepares that commit's tree and returns why its client doesn't build,
 * or null; whatever it throws (a checkout, npm ci) fails the walk, never skips to the next ancestor.
 */
export async function nearestBuildable(ancestors, buildError) {
  for (const [i, commit] of ancestors.slice(0, ANCESTOR_WALK).entries()) if (await buildError(commit) === null) return { commit, back: i + 1 };
  return null;
}
/**
 * trees-prepared-alike: the round's two trees, base then head, each a fresh worktree under the same temp dir (each gets
 * its own npm ci before its reads). The CI checkout is never read: its tree was set up differently, and on #1072's round
 * (2026-12-19) the head's reads from it set up minutes slower and read idle higher than the base's.
 */
export function pairedTrees({ tmp, base, head }) {
  return [{ tree: "base", dir: join(tmp, "scale-paired-base"), commit: base }, { tree: "head", dir: join(tmp, "scale-paired-head"), commit: head }];
}
