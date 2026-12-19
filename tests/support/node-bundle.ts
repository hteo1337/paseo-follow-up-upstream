import { createHash } from "node:crypto";
import { mkdir, readdir, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type BuildOptions } from "esbuild";
import { writeFileAtomic, type WriteStep } from "../../server/atomic-write.ts";
import { rm } from "./store-temp-dir.ts";

/**
 * Client code bundled for Node under node_modules/.cache (`a-shared-file-is-written-whole`). Every test file runs in
 * its own `node --test` process, and several bundle into the same folder at once (16 files call bundleStores; a
 * worktree's node_modules may be another checkout's). So nothing here is written in place: each stub and bundle is
 * named by a hash of its contents and lands by temp file + rename (writeFileAtomic, invariant 351). A process reads a whole
 * file of exactly the contents it asked for, whatever the others are writing. 2026-12-16: a shared stub.cjs, truncated
 * by one process while another's esbuild read it, bundled an empty stub (3 CI-only feed-bandwidth failures).
 */

/** Files of one name whose key nobody wrote or reused for this long are another checkout's or an old run's: removed. */
export const KEYED_KEEP_MS = 60 * 60_000;

/** Writes `data` to `<dir>/<base>-<hash><ext>` whole, or reuses the file already there; returns its path. */
export async function writeKeyed(dir: string, base: string, ext: string, data: string | Uint8Array, write?: WriteStep): Promise<string> {
  const path = join(dir, `${base}-${createHash("sha256").update(data).digest("hex").slice(0, 16)}${ext}`);
  // Only a rename creates the keyed name, so a file there is whole: keep it, marked as in use so pruning skips it.
  const now = new Date();
  try { await utimes(path, now, now); } catch { await writeFileAtomic(path, data, { mode: 0o644, write }); }
  await prune(dir, base, ext, path);
  return path;
}

async function prune(dir: string, base: string, ext: string, keep: string) {
  const prefix = `${base}-`;
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (!name.startsWith(prefix) || !name.endsWith(ext) || join(dir, name) === keep) continue;
    if (!/^[0-9a-f]{16}$/.test(name.slice(prefix.length, -ext.length))) continue;
    const at = join(dir, name);
    const info = await stat(at).catch(() => null);
    if (info && Date.now() - info.mtimeMs > KEYED_KEEP_MS) await rm(at, { force: true });
  }
}

export type NodeBundle = {
  /** The folder under node_modules/.cache. */
  dir: string;
  /** The bundle's name: written as `<name>-<hash>.mjs`. */
  name: string;
  /** The CommonJS stub React Native and the host's UI kit resolve to. */
  stub: string;
  /** esbuild's options for that stub's path (no outfile: the bundle is written here). */
  options: (stubPath: string) => BuildOptions;
  /** Fills each temp file (tests/shared-cache-writes.test.ts passes a slow one). */
  write?: WriteStep;
};

/** Bundles the client entry the options name and returns the bundle's path. */
export async function bundleForNode({ dir, name, stub, options, write }: NodeBundle): Promise<string> {
  await mkdir(dir, { recursive: true });
  const stubPath = await writeKeyed(dir, "stub", ".cjs", stub, write);
  // outfile only names the output (relative imports and paths in it): nothing is written there.
  const result = await build({ ...options(stubPath), outfile: join(dir, `${name}.mjs`), write: false });
  const [out] = result.outputFiles ?? [];
  if (!out) throw new Error(`esbuild wrote no output for ${name}`);
  return writeKeyed(dir, name, ".mjs", out.contents, write);
}

/** bundleForNode, then imported (a fresh module per call, as the tests had). */
export async function importNodeBundle<T>(bundle: NodeBundle): Promise<T> {
  const path = await bundleForNode(bundle);
  return import(`${pathToFileURL(path).href}?t=${Date.now()}`) as Promise<T>;
}
