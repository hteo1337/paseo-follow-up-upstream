// The compiled client's byte budget (invariant 1031, tests/client-bundle-size.test.ts).
//
// A PR is judged on its own growth: the client it ships against the client its base ships, both built on the same
// runner. 2026-12-17: the check was one absolute cap every PR measured against a moving main, so #1006 and #1009 each
// failed by about 1 KB once other PRs merged, though neither grew much, and the cap was a file 10+ open PRs edited.
// The absolute cap stays, but it is main's: judged on a push (main, release/**) and at publish, never on a PR.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

/** What a PR may grow the compiled client without a stated reason. */
export const GROWTH_ALLOWANCE = { raw: 4_096, gzip: 1_280 };
/** The headroom main's absolute cap keeps over main when a PR sets it (CLIENT_BUDGET). */
export const CAP_HEADROOM = { raw: 49_152, gzip: 12_288 };
/** A PR that grows the client past GROWTH_ALLOWANCE adds one file here, its own, so no two PRs edit the same one. */
export const REASONS_DIR = "tests/client-growth";

/** Paseo's compile of a plugin client (compiler-build.js): a cjs bundle, then whitespace and syntax minify, names kept. */
export async function paseoCompile(code, root, externals) {
  const { build, transform } = await import("esbuild");
  const bundled = await build({
    stdin: { contents: code, loader: "js", resolveDir: root, sourcefile: "index.client.ts" }, absWorkingDir: root, bundle: true,
    format: "cjs", platform: "neutral", target: "es2020", mainFields: ["module", "main"], loader: { ".svg": "text" },
    supported: { "async-await": false }, external: externals, write: false, logLevel: "silent",
  });
  const min = await transform(bundled.outputFiles[0].text, { minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false, target: "es2020", supported: { "async-await": false } });
  return min.code;
}

export const sizeOf = code => ({ raw: Buffer.byteLength(code), gzip: gzipSync(code).length });

/** The compiled client of the tree at `root`, built with that tree's own scripts/build-client.mjs. */
export async function compiledClient(root) {
  const mod = await import(pathToFileURL(join(root, "scripts", "build-client.mjs")).href);
  return paseoCompile(await mod.buildClientEntry(), root, mod.CLIENT_EXTERNALS);
}

const git = (cwd, args, opts = {}) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });

/**
 * The commit a PR's client is compared with, or null (judge main's cap instead). On a pull_request run the checkout is
 * the merge ref, whose first parent is the PR's base as it is now (main with every PR merged so far), so the delta is
 * this PR's change alone. CLIENT_SIZE_BASE names a base by hand (a local run).
 */
export function growthBase({ env = process.env, root }) {
  if (env.CLIENT_SIZE_BASE) return { base: git(root, ["rev-parse", env.CLIENT_SIZE_BASE]).trim(), from: `CLIENT_SIZE_BASE (${env.CLIENT_SIZE_BASE})` };
  if (env.GITHUB_EVENT_NAME !== "pull_request") return null;
  const parents = git(root, ["rev-list", "--parents", "-n", "1", "HEAD"]).trim().split(" ").slice(1);
  if (parents.length < 2) return { base: null, from: "the merge ref's first parent", error: "the checkout is not the PR's merge ref (one parent)" };
  return { base: parents[0], from: "the PR's base (the merge ref's first parent)" };
}

/** The base commit's tree (no docs, tests or video) in a temp dir with this checkout's node_modules, for `use`. */
async function inBaseTree(root, commit, use) {
  const dir = mkdtempSync(join(tmpdir(), "follow-up-client-base-"));
  try {
    const tar = execFileSync("git", ["archive", "--format=tar", commit, "--", ".", ":(exclude)docs", ":(exclude)tests", ":(exclude)video"], { cwd: root, maxBuffer: 1 << 30 });
    execFileSync("tar", ["-x", "-C", dir], { input: tar });
    symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir");
    return await use(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The base commit's compiled client: its tree (no docs, tests or video) in a temp dir, this checkout's node_modules. */
export async function compiledClientAt(root, commit) {
  return inBaseTree(root, commit, dir => compiledClient(dir));
}

/**
 * The client built in `dir`, or why it doesn't build (`{ broken }`: the build's first error line, past esbuild's "Build failed with N errors:" header, invariant 1068). Only the
 * build itself is caught.
 */
async function buildOrBroken(dir) {
  try { return { code: await compiledClient(dir) }; }
  catch (e) { return { broken: String(e?.message ?? e).split("\n").map(l => l.trim()).find(l => l && !/^Build failed with \d+ errors?:$/.test(l))?.slice(0, 200) ?? "build failed" }; }
}

/**
 * The base's size, or why its client doesn't build (`{ broken }`, invariant 1068). Only the build itself is caught: a
 * commit git can't find, tar, the node_modules link or the temp dir still throw, so the growth check never goes quiet.
 */
export async function baseSizeAt(root, commit) {
  return inBaseTree(root, commit, async dir => {
    const built = await buildOrBroken(dir);
    return built.broken ? { broken: built.broken } : { size: sizeOf(built.code) };
  });
}

/** Why the client in `dir` (a checked-out tree with its own node_modules) doesn't build, or null when it builds. */
export async function clientBuildError(dir) {
  return (await buildOrBroken(dir)).broken ?? null;
}

/**
 * A reason file: `raw: <bytes>` and `gzip: <bytes>` lines (the growth it covers over GROWTH_ALLOWANCE), then the reason
 * in words. Returns { raw, gzip, reason } or { error }.
 */
export function parseReason(name, text) {
  const num = key => { const m = new RegExp(`^${key}:\\s*([\\d_,]+)\\s*$`, "mi").exec(text); return m ? Number(m[1].replace(/[_,]/g, "")) : null; };
  const raw = num("raw"), gzip = num("gzip");
  const reason = text.split("\n").filter(l => !/^(raw|gzip):/i.test(l.trim())).join(" ").replace(/\s+/g, " ").trim();
  if (raw === null || gzip === null) return { error: `${name}: needs a "raw: <bytes>" and a "gzip: <bytes>" line` };
  if (reason.split(" ").length < 5) return { error: `${name}: says what grew the client and why, in a sentence` };
  return { raw, gzip, reason };
}

/** Reason files this PR adds (present in HEAD, absent in the base). */
export function addedReasons(root, base) {
  const names = git(root, ["diff", "--name-only", "--diff-filter=A", base, "HEAD", "--", REASONS_DIR]).split("\n").filter(n => n.endsWith(".md") && !n.endsWith("/README.md"));
  return names.map(n => ({ name: n, ...parseReason(n, existsSync(join(root, n)) ? readFileSync(join(root, n), "utf8") : "") }));
}

const kb = n => `${n >= 0 ? "+" : ""}${n.toLocaleString("en-US")}`;

/**
 * The verdict. With a base: the PR's growth against GROWTH_ALLOWANCE plus what its own reason files cover; main's cap
 * is reported, not judged (another PR can move main past it, and that is main's failure, on main). Without a base:
 * the size against main's cap.
 */
export function judgeClientSize({ head, base = null, baseBroken = null, cap, allowance = GROWTH_ALLOWANCE, reasons = [] }) {
  const bad = reasons.filter(r => r.error);
  if (bad.length) return { ok: false, lines: bad.map(r => r.error) };
  if (!base) {
    // A base whose client doesn't build (a broken main the PR repairs, invariant 1068) has no size to grow from: the head,
    // which must build, answers to the absolute cap alone. A broken base never excuses a head over the cap.
    const over = ["raw", "gzip"].filter(k => head[k] > cap[k]);
    return {
      ok: over.length === 0,
      lines: [...(baseBroken ? [`The base does not build; judged by the absolute cap (${baseBroken}).`] : []), `Compiled client ${head.raw} raw / ${head.gzip} gzip bytes, main's cap ${cap.raw} / ${cap.gzip}: ${over.length ? `over (${over.join(", ")}). Raise CLIENT_BUDGET in one PR, to main + CAP_HEADROOM, with the reason in its PR` : "within"}.`],
    };
  }
  const growth = { raw: head.raw - base.raw, gzip: head.gzip - base.gzip };
  const allowed = { raw: allowance.raw + reasons.reduce((s, r) => s + r.raw, 0), gzip: allowance.gzip + reasons.reduce((s, r) => s + r.gzip, 0) };
  const over = ["raw", "gzip"].filter(k => growth[k] > allowed[k]);
  const lines = [`This PR grows the compiled client ${kb(growth.raw)} raw / ${kb(growth.gzip)} gzip bytes against its base (${base.raw} / ${base.gzip}), allowed ${allowed.raw} / ${allowed.gzip}${reasons.length ? ` (${reasons.map(r => r.name).join(", ")})` : ""}: ${over.length ? "over" : "within"}.`];
  if (over.length) lines.push(`Shrink the change, or add ${REASONS_DIR}/<this-change>.md with "raw: ${Math.max(0, growth.raw - allowance.raw)}", "gzip: ${Math.max(0, growth.gzip - allowance.gzip)}" and why the client needs it.`);
  if (["raw", "gzip"].some(k => head[k] > cap[k])) lines.push(`Note: main + this PR is past main's cap (${cap.raw} / ${cap.gzip}); the push to main fails there until one PR raises CLIENT_BUDGET.`);
  return { ok: over.length === 0, lines, growth };
}
