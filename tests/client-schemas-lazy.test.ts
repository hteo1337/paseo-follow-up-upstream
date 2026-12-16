import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { tempDir } from "./support/store-temp-dir.ts";
import { join } from "node:path";
import { eagerSchemas } from "./support/schema-scan.ts";
import { lazySchema, isLazySchema, unwrapLazySchema, builtSchemas } from "../shared/lazy-schema.ts";
import { z } from "zod";

// schemas-build-on-first-use (shared/lazy-schema.ts). The phone app evaluates the client bundle from source with
// Hermes (no JIT): building every zod schema and compiling the top-level code that builds them were most of
// Follow-up's start there. Every top-level schema in shared/ and client/ is lazySchema(() => ...), built on first use.

const run = (code: string) => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { encoding: "utf8" }).trim();
const sources = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: "utf8" })
  .filter(f => /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts")).map(f => `${dir}/${f}`);

test("schemas-build-on-first-use: importing every shared module builds no schema", () => {
  const files = sources("shared").filter(f => f !== "shared/lazy-schema.ts");
  const out = run(`
    for (const f of ${JSON.stringify(files)}) await import("./" + f);
    const { builtSchemas } = await import("./shared/lazy-schema.ts");
    console.log(JSON.stringify({ built: builtSchemas() }));`);
  assert.equal(JSON.parse(out.split("\n").at(-1)!).built, 0, "a module builds a schema at load: wrap it in lazySchema(() => ...), or read it inside a function");
});

test("schemas-build-on-first-use: no module in shared/ or client/ builds a schema at its top level (AST scan)", () => {
  const files = [...sources("shared"), ...sources("client")].filter(f => f !== "shared/lazy-schema.ts");
  assert.deepEqual(eagerSchemas(".", files), [], "build it inside lazySchema(() => ...)");
});

test("schemas-build-on-first-use: the scan finds multi-line schemas, inline ones and .extend/.merge on stand-ins", async t => {
  const dir = await tempDir(t, "schema-scan-");
  writeFileSync(join(dir, "a.ts"), [
    'import { z } from "zod";', 'import { lazySchema } from "./lazy-schema";',
    "export const base = lazySchema(() => z.object({ id: z.string() }));",
    "export const fine = lazySchema(() => base.extend({ n: z.number() }));",
    "export const multi = z", "  .object({", "    id: z.string(),", "  })", "  .strict();",
  ].join("\n"));
  writeFileSync(join(dir, "b.ts"), [
    'import { z } from "zod";', 'import { base, fine } from "./a";', "declare const defineRpc: (c: unknown) => unknown;",
    "export const wider = base.extend({ m: z.boolean() });",
    "export const both = fine.merge(base);",
    'export const rpc = defineRpc({ name: "x", input: z.object({}) });',
    "export const parsed = base.parse({ id: \"x\" });",
    "export function later() { return z.object({}); }",
  ].join("\n"));
  const found = eagerSchemas(dir, ["a.ts", "b.ts"]).map(l => l.split(": ")[0]);
  assert.deepEqual(found, ["a.ts:5", "b.ts:4", "b.ts:5", "b.ts:6"], "the multi-line chain, .extend and .merge on stand-ins and the inline input; not a parse, not inside a function");
});

test("schemas-build-on-first-use: a stand-in behaves as the schema it builds", () => {
  const before = builtSchemas();
  const inner = lazySchema(() => z.object({ id: z.string(), n: z.number().optional() }));
  const kind = lazySchema(() => z.discriminatedUnion("type", [z.object({ type: z.literal("a"), a: inner }), z.object({ type: z.literal("b") })]));
  assert.equal(builtSchemas(), before, "declaring builds nothing");
  assert.ok(isLazySchema(inner) && !isLazySchema(z.string()), "isLazySchema tells a stand-in apart and builds nothing");
  assert.deepEqual(kind.parse({ type: "a", a: { id: "x" } }), { type: "a", a: { id: "x" } });
  assert.equal(kind.safeParse({ type: "a", a: { id: 1 } }).success, false);
  assert.deepEqual(Object.keys(inner.shape), ["id", "n"], ".shape reads through");
  assert.deepEqual(inner.extend({ m: z.boolean() }).omit({ n: true }).parse({ id: "y", m: true }), { id: "y", m: true }, "derived schemas work");
  assert.ok(inner instanceof z.ZodObject, "instanceof reads through");
  const real = unwrapLazySchema(inner);
  assert.ok(real !== inner && !isLazySchema(real) && real.shape === inner.shape, "only identity differs; unwrapLazySchema gives the schema behind it");
  assert.equal(builtSchemas(), before + 2, "each built once");
});

test("schemas-build-on-first-use: the defaults written out match what their schemas give", async () => {
  const { BRIEF_SETTINGS_DEFAULT, briefSettingsSchema } = await import("../shared/linear-queue.ts");
  const { DEFAULT_HOME_VIEW, homeViewSchema } = await import("../shared/home-arrange.ts");
  const { DISPLAY_KEYS, displayPreferences } = await import("../shared/display.ts");
  const { BUILTIN_ACTIONS, dispatchActionSchema } = await import("../shared/dispatch.ts");
  assert.deepEqual(BRIEF_SETTINGS_DEFAULT, briefSettingsSchema.parse({}));
  assert.deepEqual(DEFAULT_HOME_VIEW, homeViewSchema.parse({}));
  assert.deepEqual(DISPLAY_KEYS, Object.keys(displayPreferences.schema.shape));
  for (const a of BUILTIN_ACTIONS) assert.equal(JSON.stringify(a), JSON.stringify(dispatchActionSchema.parse(a)), `built-in ${a.id} is what parsing it gives, keys in order`);
});

test("schemas-build-on-first-use: z.toJSONSchema reads a stand-in's description and id as the schema's own", () => {
  const words = lazySchema(() => z.string().describe("inner text"));
  const bee = lazySchema(() => z.object({ n: z.number() }).meta({ id: "Bee", title: "A bee" }));
  const viaStandIns = z.toJSONSchema(z.object({ words, bee, outer: words.describe("outer words") }));
  const eager = z.toJSONSchema(z.object({ words: z.string().describe("inner text"), bee: z.object({ n: z.number() }).meta({ id: "Bee", title: "A bee" }), outer: z.string().describe("outer words") }));
  assert.deepEqual(viaStandIns, eager);
});

test("schemas-build-on-first-use: Object.freeze on a stand-in throws (documented on lazySchema)", () => {
  assert.throws(() => Object.freeze(lazySchema(() => z.string())), TypeError);
});
