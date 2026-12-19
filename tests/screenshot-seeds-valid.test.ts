// A screenshot seed is a call the daemon must accept (invariant 960, a-seed-passes-the-daemons-rules). The one-ask rules
// (2c927dbee) refused seeds that still read as fine in the script: ny-two gave `context` beside `questions` (fixed by
// hand in d25474175) and ptr-mixed joined two asks ("Answer Q1, then merge #8841"). Each refusal surfaced only as a
// render-time "[System Error]" that took the whole scene down (15 scenes in the 12-17 full scan). This reads every literal needs_you seed out of the
// scripts and runs it through the same validator the needs_you tool uses, so a rule change fails here, not in a render.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { validateNeedsYou, type NeedsYouCall } from "../shared/brief";

const require = createRequire(import.meta.url);
const babel = require("@babel/core");
const traverse = require("@babel/traverse").default;

const files = ["scripts/screenshots.mjs", ...readdirSync("scripts/shots").filter(f => f.endsWith(".mjs")).map(f => `scripts/shots/${f}`)];

/** Every `rpc("follow.needs-you", { … })` whose input is a plain literal, with where it is. */
function needsYouSeeds(): { at: string; input: NeedsYouCall }[] {
  const out: { at: string; input: NeedsYouCall }[] = [];
  for (const file of files) {
    const ast = babel.parseSync(readFileSync(file, "utf8"), { sourceType: "module", configFile: false, babelrc: false });
    traverse(ast, {
      CallExpression(p: any) {
        const [name, input] = p.node.arguments;
        if (p.node.callee.name !== "rpc" || name?.value !== "follow.needs-you" || input?.type !== "ObjectExpression") return;
        // A scene's `--<scene>-before` render replays the seed a fix replaced, refused on purpose (`before ? [old] : [new]`).
        if (p.findParent((q: any) => q.isConditionalExpression() && q.node.test.name === "before" && p.isDescendant(q.get("consequent")))) return;
        const value = p.get("arguments.1").evaluate();
        if (value.confident) out.push({ at: `${file}:${p.node.loc.start.line}`, input: value.value });
      },
    });
  }
  return out;
}

test("screenshot seeds: every needs_you seed passes the needs_you tool's own rules", () => {
  const seeds = needsYouSeeds();
  assert.ok(seeds.length >= 40, `found the needs_you seeds (${seeds.length})`);
  const refused = seeds.flatMap(({ at, input }) => {
    try { validateNeedsYou(input, ref => ref); return []; } catch (e) { return [`${at}: ${(e as Error).message.slice(0, 120)}`]; }
  });
  assert.deepEqual(refused, [], "the daemon refuses these seeds, so their scenes die at seeding");
});
