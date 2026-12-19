import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, utimes, writeFile } from "node:fs/promises";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { bundleForNode, KEYED_KEEP_MS, writeKeyed } from "./support/node-bundle.ts";
import { tempDir as storeTempDir } from "./support/store-temp-dir.ts";

/**
 * A shared file is written whole (`a-shared-file-is-written-whole`). Test files run in parallel `node --test`
 * processes that bundle into the same node_modules/.cache folder and read the generated sources the first of them
 * builds. 2026-12-16 (CI, #941's verify): one process truncated follow-client-stores/stub.cjs while another's esbuild
 * read it; the bundle got an empty stub and threw "Cannot read properties of undefined (reading 'OS')".
 */
const root = join(import.meta.dirname, "..");
const STUB = `const special = { Platform: { OS: "web", select: o => o.web ?? o.default } };\n${"// padding so a partial write is plainly partial\n".repeat(50)}exports.Platform = special.Platform;\n`;
const options = (stub: string) => ({
  stdin: { contents: `import { Platform } from "react-native"; export const os = Platform.OS;`, resolveDir: root, loader: "ts" as const },
  bundle: true, format: "esm" as const, platform: "node" as const, logLevel: "silent" as const, alias: { "react-native": stub },
});
const load = async (path: string) => (await import(`${pathToFileURL(path).href}?t=${Date.now()}-${Math.random()}`)) as { os: string };
const tempDir = (t: { after(fn: () => Promise<void> | void): void }) => storeTempDir(t, "follow-up-cache-");

test("a-shared-file-is-written-whole: a stub another process is half-way through writing is never bundled", async t => {
  const dir = await tempDir(t);
  let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  let reached!: () => void; const halfway = new Promise<void>(r => { reached = r; });
  // Process A: truncates and writes 40 % of the stub, then stalls (a loaded CI runner).
  const slow = async (path: string, data: string | Uint8Array) => {
    const text = String(data); await writeFile(path, text.slice(0, Math.floor(text.length * 0.4))); reached(); await gate; await writeFile(path, text);
  };
  let a: Promise<string> | undefined;
  // Process B: its stub is written, and A starts writing the same stub before B's esbuild reads it.
  const startsA = async (path: string, data: string | Uint8Array) => {
    await writeFile(path, data);
    if (a) return;
    a = bundleForNode({ dir, name: "os", stub: STUB, options, write: slow });
    await halfway;
  };
  const b = await bundleForNode({ dir, name: "os", stub: STUB, options, write: startsA });
  assert.equal((await load(b)).os, "web", "B bundled the whole stub while A was half-way through writing it");
  release();
  const aPath = await a!;
  assert.equal((await load(aPath)).os, "web");
  assert.equal(aPath, b, "the same contents land under the same name");
  assert.deepEqual((await readdir(dir)).filter(f => f.endsWith(".tmp")), [], "no temp file left behind");
});

test("a-shared-file-is-written-whole: two bundles of one name with different stubs each get their own", async t => {
  const dir = await tempDir(t);
  const other = STUB.replace(`OS: "web"`, `OS: "ios"`);
  const [web, ios] = await Promise.all([bundleForNode({ dir, name: "os", stub: STUB, options }), bundleForNode({ dir, name: "os", stub: other, options })]);
  assert.notEqual(web, ios);
  assert.equal((await load(web)).os, "web");
  assert.equal((await load(ios)).os, "ios");
});

test("a-shared-file-is-written-whole: a key nobody used for KEYED_KEEP_MS is removed, a key in use is kept", async t => {
  const dir = await tempDir(t);
  const old = await writeKeyed(dir, "stub", ".cjs", "exports.a = 1;\n");
  const used = await writeKeyed(dir, "stub", ".cjs", "exports.b = 1;\n");
  const past = new Date(Date.now() - KEYED_KEEP_MS - 60_000);
  await utimes(old, past, past); await utimes(used, past, past);
  const legacy = join(dir, "stub.cjs"); await writeFile(legacy, "");
  // Reusing `used` marks it in use again; `old` is pruned; a name outside the keyed shape is left alone.
  assert.equal(await writeKeyed(dir, "stub", ".cjs", "exports.b = 1;\n"), used);
  assert.deepEqual((await readdir(dir)).sort(), [legacy, used].map(p => p.slice(dir.length + 1)).sort());
  assert.equal(await readFile(used, "utf8"), "exports.b = 1;\n");
});

test("a-shared-file-is-written-whole: nothing writes in place into node_modules/.cache or over a generated file", () => {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== "node_modules") walk(p); } else if (/\.(ts|mts|mjs|js)$/.test(f)) files.push(p); } };
  walk(join(root, "tests")); walk(join(root, "scripts"));
  const offenders: string[] = [];
  for (const file of files) {
    const rel = file.slice(root.length + 1);
    if (rel === "tests/shared-cache-writes.test.ts" || rel === "scripts/atomic-write.mjs") continue;
    const src = readFileSync(file, "utf8");
    // A folder under node_modules/.cache is written only through tests/support/node-bundle.ts.
    if (/"\.cache"|node_modules\/\.cache/.test(src) && rel !== "tests/support/node-bundle.ts" && /\boutfile:|\bwriteFile(Sync)?\(/.test(src)) offenders.push(`${rel}: writes into node_modules/.cache in place (use tests/support/node-bundle.ts)`);
  }
  // What tests/hermetic-env.mjs builds while other test files may read it.
  const inPlace: [string, RegExp][] = [
    ["scripts/build.mjs", /\bwriteFile(Sync)?\(\s*(fileURLToPath\()?at\(/],
    ["scripts/invariants.mjs", /\bwriteFileSync\(join\(dir, INDEX\)/],
    ["scripts/list-fingerprint.ts", /\bwriteFileSync\(/],
    ["scripts/settings-index.mjs", /\bwriteFileSync\(/],
  ];
  for (const [rel, pattern] of inPlace) if (pattern.test(readFileSync(join(root, rel), "utf8"))) offenders.push(`${rel}: writes a generated file in place (use writeFileAtomicSync, scripts/atomic-write.mjs)`);
  assert.deepEqual(offenders, []);
});
