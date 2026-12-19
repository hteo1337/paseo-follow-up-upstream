// The worker's code stays one byte a character in memory (invariant 1024, server-bundle-is-latin1). Paseo compiles index.server.ts with
// esbuild (compiler-build.js compileTarget: cjs, node20, platform node, the plugin SDK and zod external) and the worker
// holds the whole bundle as one V8 string. V8 stores a string as one byte a character only when every character is
// U+00FF or below: one arrow in one comment makes the whole ~4.4 MB bundle two bytes a character, ~4.4 MB more heap in
// every worker (2.9.0-beta.9's idle reading over its budget, 2026-12-17). esbuild already escapes non-ASCII in string
// and template literals (its default charset is ascii), but it keeps many comments as they are (JSDoc and // comments
// inside objects, schemas and expressions) and leaves regex literals untouched; Follow-up can't set Paseo's options.
// So the sources esbuild bundles for the server write comments in ASCII and regex characters as \u escapes.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
// @ts-expect-error: a plain .mjs build script, no types
import { CLIENT_EXTERNALS } from "../scripts/build-client.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
/** Paseo's SERVER_HOST_MODULES: the plugin SDK specifiers (CLIENT_EXTERNALS' @getpaseo ones) and zod. */
const SERVER_EXTERNALS = [...(CLIENT_EXTERNALS as string[]).filter(s => s.startsWith("@getpaseo/plugin")), "zod"];

/** Every character above U+00FF in the server bundle, with the source file the bundle says it came from. */
export function wideCharacters(bundle: string): { file: string; line: string; chars: string }[] {
  const out: { file: string; line: string; chars: string }[] = [];
  let file = "(bundle)";
  for (const line of bundle.split("\n")) {
    const from = /^\s*\/\/ (\S+\.(?:ts|tsx|mjs|js|cjs))$/.exec(line);
    if (from) { file = from[1]!; continue; }
    const wide = [...line].filter(c => c.codePointAt(0)! > 0xff);
    if (wide.length) out.push({ file, line: line.trim().slice(0, 120), chars: [...new Set(wide)].join("") });
  }
  return out;
}

test("server-bundle-is-latin1: the server bundle Paseo compiles has no character above U+00FF", { timeout: 120_000 }, async () => {
  const result = await build({
    entryPoints: [`${root}index.server.ts`], absWorkingDir: root, bundle: true, format: "cjs", platform: "node", target: "node20",
    loader: { ".svg": "text" }, external: SERVER_EXTERNALS, treeShaking: true, write: false, logLevel: "silent",
  });
  const bundle = result.outputFiles[0]!.text;
  assert.ok(bundle.length > 1_000_000, "the bundle was built");
  const wide = wideCharacters(bundle);
  assert.deepEqual(wide, [], `${wide.length} bundle lines hold characters above U+00FF, so V8 keeps the whole bundle two bytes a character. Write comments in ASCII (-> ... -) and regex characters as \\u escapes:\n${wide.slice(0, 20).map(w => `  ${w.file}: ${w.chars}  ${w.line}`).join("\n")}`);
});

test("wideCharacters names the file a wide character came from", () => {
  const found = wideCharacters(["// server/a.ts", "var a = 1; // ok", "// shared/b.ts", "/** Settings → General */", "var re = /[‘]/;"].join("\n"));
  assert.deepEqual(found.map(f => [f.file, f.chars]), [["shared/b.ts", "→"], ["shared/b.ts", "‘"]]);
});
