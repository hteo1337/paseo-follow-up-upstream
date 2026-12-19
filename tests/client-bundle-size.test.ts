// The client Paseo compiles from the shipped entry stays inside its byte budget, and its names are short (P2: the
// shipped entry is identifier-minified and reads each external once, scripts/build-client.mjs). Measured on what the
// phone actually evaluates: the shipped entry compiled the way Paseo compiles a plugin's client (compiler-build.js:
// a cjs bundle, then a whitespace and syntax minify with identifiers kept).
//
// A PR is judged on its own growth against its base, built on the same runner; main's absolute cap is judged on a
// push and at publish (scripts/client-size.mjs, invariant 1031, `a-pr-pays-only-for-its-own-bytes`).
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
// @ts-expect-error: a plain .mjs build script, no types
import { buildClientEntry, CLIENT_EXTERNALS, stripTranslatorNotes } from "../scripts/build-client.mjs";
import { paseoCompile, sizeOf, growthBase, baseSizeAt, addedReasons, judgeClientSize, parseReason, GROWTH_ALLOWANCE, CAP_HEADROOM } from "../scripts/client-size.mjs";
import * as babel from "@babel/core";
import { englishText, textNotes } from "../shared/i18n";
import { tempDir } from "./support/store-temp-dir";

/**
 * Main's cap on the compiled client, raw and gzip bytes: judged on a push to main or release/** and at publish, never
 * on a PR (a PR answers for its growth, GROWTH_ALLOWANCE). When main reaches it, one PR raises it to main +
 * CAP_HEADROOM with the reason in its PR. History: 2026-12-16 2,276,214 / 700,141 (unminified 3,071,864 / 789,374).
 * 2026-12-17 (PR #900) raised for the lite list form, +8,651 / +2,894. 2026-12-18 (PR #1031) main 2,464,690 / 751,211,
 * set to main + CAP_HEADROOM.
 */
export const CLIENT_BUDGET = { raw: 2_513_842, gzip: 763_499 };

const root = fileURLToPath(new URL("..", import.meta.url));
const shipped: string = await buildClientEntry();

test("the compiled client fits its budget: a PR its own growth, main its cap", { timeout: 240_000 }, async () => {
  const head = sizeOf(await paseoCompile(shipped, root, CLIENT_EXTERNALS));
  const found = growthBase({ root });
  if (found?.error) assert.fail(`client size: ${found.error}`);
  const at = found?.base ? await baseSizeAt(root, found.base) : null;
  const base = at?.size ?? null;
  const verdict = judgeClientSize({ head, base, baseBroken: at?.broken ?? null, cap: CLIENT_BUDGET, reasons: base ? addedReasons(root, found!.base!) : [] });
  console.log([found ? `Base: ${found.from}, ${found.base}.` : "No base (not a PR): main's cap.", ...verdict.lines].join("\n"));
  assert.ok(verdict.ok, verdict.lines.join("\n"));
});

test("two PRs that each fit their own growth never collide, though together they pass where the old cap sat", () => {
  // Invented sizes: main at 1,000,000 / 300,000; each PR adds 3,000 / 1,000, inside the allowance.
  const main = { raw: 1_000_000, gzip: 300_000 }, grow = (s: typeof main) => ({ raw: s.raw + 3_000, gzip: s.gzip + 1_000 });
  const oldCap = { raw: 1_004_000, gzip: 301_500 }; // the old absolute cap: room for one of them, not both
  const first = grow(main), mainAfterFirst = first, second = grow(mainAfterFirst);
  // Before: the second PR, re-run on its merge ref once the first merged, failed the shared cap.
  assert.equal(judgeClientSize({ head: second, cap: oldCap }).ok, false);
  // Now each is judged against its own base on the merge ref: both pass, in either order.
  assert.equal(judgeClientSize({ head: first, base: main, cap: oldCap }).ok, true);
  assert.equal(judgeClientSize({ head: second, base: mainAfterFirst, cap: oldCap }).ok, true);
  // ... and main's own run is where its cap speaks.
  assert.match(judgeClientSize({ head: second, cap: oldCap }).lines[0]!, /Raise CLIENT_BUDGET in one PR/);
});

test("growth past the allowance fails unless the PR adds its own reason file", () => {
  const base = { raw: 1_000_000, gzip: 300_000 };
  const head = { raw: base.raw + GROWTH_ALLOWANCE.raw + 5_000, gzip: base.gzip + 700 };
  const cap = { raw: 2_000_000, gzip: 600_000 };
  const bare = judgeClientSize({ head, base, cap });
  assert.equal(bare.ok, false);
  assert.match(bare.lines.join("\n"), /tests\/client-growth\/<this-change>\.md with "raw: 5000", "gzip: 0"/);
  const reason = { name: "tests/client-growth/acme-chart.md", ...parseReason("acme-chart.md", "raw: 5_000\ngzip: 0\n\nThe chart block draws its own axis labels, a new module.") };
  assert.equal(judgeClientSize({ head, base, cap, reasons: [reason] }).ok, true);
  assert.match(parseReason("x.md", "raw: 10\n").error!, /gzip/);
  assert.match(parseReason("x.md", "raw: 10\ngzip: 2\nbig").error!, /why/);
  assert.equal(judgeClientSize({ head, base, cap, reasons: [{ name: "x.md", ...parseReason("x.md", "raw: 1") }] }).ok, false);
});

test("a PR's verdict reads only its base and itself: main past its cap is a note, not the PR's failure", () => {
  const base = { raw: 1_010_000, gzip: 303_000 }, head = { raw: 1_010_500, gzip: 303_100 }, cap = { raw: 1_000_000, gzip: 300_000 };
  const v = judgeClientSize({ head, base, cap });
  assert.equal(v.ok, true);
  assert.match(v.lines.join("\n"), /past main's cap/);
});

test("main's cap keeps the headroom it was set with: no PR leaves it under main + CAP_HEADROOM's floor", () => {
  // The cap is never set to zero headroom (2026-12-17: lowering it to ~2 KB over main made the next PR's 1 KB fail).
  assert.ok(CAP_HEADROOM.raw >= 8 * GROWTH_ALLOWANCE.raw && CAP_HEADROOM.gzip >= 8 * GROWTH_ALLOWANCE.gzip);
});

test("the base is the merge ref's first parent on a PR, none on a push", () => {
  assert.equal(growthBase({ root, env: { GITHUB_EVENT_NAME: "push" } }), null);
  assert.equal(growthBase({ root, env: {} }), null);
});

test("the shipped entry reads each external once, into one namespace, and imports nothing by name", () => {
  const imports = [...shipped.matchAll(/^import\s+(.*?)\s+from\s+"([^"]+)";$/gm)];
  assert.ok(imports.length > 0, "the entry still imports the host's modules");
  for (const [line, what] of imports) assert.match(what!, /^\* as [\w$]+$/, `a named import survives (Paseo's compile would spell its module name at every use): ${line}`);
  const from = imports.map(m => m[2]);
  assert.equal(new Set(from).size, from.length, "one import per external");
});

test("the shipped entry's own names are minified", () => {
  // A long internal name in the bundle means minifyIdentifiers was dropped. Exported names, the host's (`_e2.useMemo`)
  // and object keys stay; a top-level function of ours never does.
  assert.doesNotMatch(shipped, /\bfunction (buildHome|createPaseoWorkspaces|reportDrop)\b/);
});

/** The client as the phone evaluates it, for the translator-note tests (invariant 1027). */
const compiled: string = await paseoCompile(shipped, root, CLIENT_EXTERNALS);
/** The compiled client with its string escapes read back, so text is compared as the phone sees it. */
const unescaped = compiled.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})|\\(.)/gi, (_, cp, u, x, ch) =>
  cp || u || x ? String.fromCodePoint(parseInt(cp || u || x, 16)) : ({ n: "\n", t: "\t", r: "\r" } as Record<string, string>)[ch] ?? ch);

test("translator notes never ship: no note reaches the compiled client, every English string does (invariant 1027)", () => {
  const notes = Object.entries(textNotes());
  assert.ok(notes.length > 1000, "the tables still carry their notes in source, for npm run i18n:export");
  const shipped = notes.filter(([, note]) => unescaped.includes(note)).map(([key]) => key);
  assert.deepEqual(shipped, [], "notes in the compiled client: strip them in scripts/build-client.mjs (stripTranslatorNotes)");
  const leaves = (o: object): string[] => Object.values(o).flatMap(v => typeof v === "string" ? [v] : leaves(v));
  const missing = leaves(englishText()).filter(text => !unescaped.includes(text));
  assert.deepEqual(missing, [], "English the client lost with its notes");
});

test("stripping a table's notes leaves its English unchanged and only cuts notes", { timeout: 60_000 }, async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const out = await build({ entryPoints: [`${root}shared/i18n.ts`], bundle: true, format: "esm", platform: "neutral", write: false,
    logLevel: "silent", external: CLIENT_EXTERNALS, plugins: [stripTranslatorNotes(babel)] });
  const stripped = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0]!.text).toString("base64")}`) as typeof import("../shared/i18n");
  assert.deepEqual(stripped.englishText(), englishText());
  assert.ok(Object.values(stripped.textNotes()).every(note => note === undefined), "every note is gone");
});

test("a text leaf that isn't two plain strings fails the client build instead of shipping its note", async t => {
  const dir = await tempDir(t, "follow-up-text-");
  await mkdir(join(dir, "shared", "text"), { recursive: true });
  const area = join(dir, "shared", "text", "acme.ts");
  await writeFile(area, `import { texts } from "./define";\nconst lead = "Shown on the made-up Acme screen";\nexport default texts(() => ({ acme: { title: ["Acme", lead + " as its title."] } }));\n`);
  const bundle = () => build({ entryPoints: [area], bundle: true, format: "esm", write: false, logLevel: "silent", external: ["./define"], plugins: [stripTranslatorNotes(babel)] });
  await assert.rejects(bundle(), /two plain string literals/);
  await writeFile(area, `import { texts } from "./define";\nexport default texts(() => ({ acme: { title: ["Acme", \`Shown on the made-up Acme screen as its title.\`] } }));\n`);
  assert.doesNotMatch((await bundle()).outputFiles[0]!.text, /made-up Acme screen/, "a plain template note is cut too");
  // A leaf held in a variable is type-valid, but no property walk sees it as a leaf: the table walk fails it.
  await writeFile(area, `import { texts } from "./define";\nconst title = ["Acme", "Shown on the made-up Acme screen as its title."] as const;\nexport default texts(() => ({ acme: { title } }));\n`);
  await assert.rejects(bundle(), /written in place/);
  await writeFile(area, `import { texts } from "./define";\nconst more = { title: ["Acme", "Shown on the made-up Acme screen as its title."] } as const;\nexport default texts(() => ({ acme: { ...more } }));\n`);
  await assert.rejects(bundle(), /plain `key: value` entries/);
  await writeFile(area, `export const acme = { title: ["Acme", "Shown on the made-up Acme screen as its title."] };\n`);
  await assert.rejects(bundle(), /exports default texts/);
});

test("a base that doesn't build: the head is judged by the absolute cap alone, and a head failure still fails", () => {
  // Invented sizes. The base is main with a build the PR repairs, so there is no size to grow from.
  const cap = { raw: 1_000_000, gzip: 300_000 };
  const under = judgeClientSize({ head: { raw: 900_000, gzip: 280_000 }, base: null, baseBroken: "Build failed with 1 error", cap });
  assert.equal(under.ok, true);
  assert.match(under.lines[0]!, /base does not build; judged by the absolute cap/);
  const over = judgeClientSize({ head: { raw: 1_000_001, gzip: 280_000 }, base: null, baseBroken: "Build failed with 1 error", cap });
  assert.equal(over.ok, false, "a broken base never hides a head over the cap");
  assert.match(over.lines.join("\n"), /base does not build/);
  // A base that builds keeps the growth rule: the same head, 10 KB over its base, fails the allowance though under the cap.
  const grew = judgeClientSize({ head: { raw: 900_000, gzip: 280_000 }, base: { raw: 890_000, gzip: 279_000 }, cap });
  assert.equal(grew.ok, false);
  assert.match(grew.lines[0]!, /grows the compiled client/);
});

test("baseSizeAt catches only the base's build: a commit git can't find still throws", async () => {
  await assert.rejects(baseSizeAt(root, "0".repeat(40)), "an unknown base commit fails the check instead of dropping it to the cap");
});
