import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

// Invariant 358, headers-in-sentence-case: every Follow-up header reads in sentence case ("Catch up · 3 asks"), on
// desktop and phones alike, in one style: the kit's `section` (client/kit.tsx). No header draws its words in
// uppercase or small caps, and none styles itself: a header that needs a tone spreads `section` and sets only that.

const root = join(import.meta.dirname, "..");

async function clientSources(): Promise<{ file: string; src: string }[]> {
  const out: { file: string; src: string }[] = [];
  const walk = async (dir: string) => {
    for (const e of await readdir(join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) await walk(rel);
      else if (/\.tsx?$/.test(e.name)) out.push({ file: rel, src: await readFile(join(root, rel), "utf8") });
    }
  };
  await walk("client");
  out.push({ file: "index.client.tsx", src: await readFile(join(root, "index.client.tsx"), "utf8") });
  return out;
}

/** Code only: comments may name the old style ("small caps") when they say why it is gone. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/(^|[^:])\/\/.*$/gm, "$1");

test("358: no client text is drawn in uppercase or small caps", async () => {
  const found: string[] = [];
  for (const { file, src } of await clientSources()) {
    code(src).split("\n").forEach((line, i) => {
      if (/textTransform:\s*[^,}]*["'](uppercase|capitalize)["']/.test(line) || /small-caps/.test(line)) found.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(found, [], "a header in uppercase or small caps: use the kit's `section` style, in sentence case");
});

test("358: the kit's section style is sentence case on desktop and phones", async () => {
  const kit = code(await readFile(join(root, "client/kit.tsx"), "utf8"));
  const at = kit.indexOf("section:");
  assert.ok(at >= 0, "client/kit.tsx has no section style");
  // Both arms (phones, desktop) of the token: it is the last key of text(), so up to the object's close.
  const arms = kit.slice(at, kit.indexOf("};", at));
  assert.doesNotMatch(arms, /textTransform/, "the section style transforms its words");
  assert.doesNotMatch(arms, /letterSpacing/, "the section style is tracked out like small caps");
  assert.match(arms, /fontWeight: "600"/);
  assert.match(arms, /foregroundMuted/);
});

test("358: no header text is written in capitals", async () => {
  const found: string[] = [];
  for (const { file, src } of await clientSources()) {
    // A JSX text run of two or more all-capital words ("NEEDS YOU"), or a header title passed in capitals.
    for (const m of code(src).matchAll(/>\s*([A-Z]{2,}(?:[ ·]+[A-Z]{2,})+)\s*</g)) found.push(`${file}: ${m[1]}`);
    for (const m of code(src).matchAll(/\btitle=\{?["']([A-Z]{2,}(?: [A-Z]{2,})+)["']/g)) found.push(`${file}: ${m[1]}`);
  }
  assert.deepEqual(found, []);
});
