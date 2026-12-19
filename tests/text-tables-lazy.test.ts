import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

// text-tables-load-on-first-use (invariant 2). 2026-12-15: the worker imports shared/i18n.ts for the few strings it shows
// on request (provider-support's tool-policy note, the row menu, the Language check), and every UI text table was
// evaluated at its start: two text-only merges (#798, #806) and the import that made i18n a lazy-init module (#797)
// moved test:scale's judged peak 335 -> 345 MB, and peak-follows-main failed on main.

const run = (code: string) => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { encoding: "utf8" }).trim();

test("text-tables-load-on-first-use: importing what the worker imports builds no text table", () => {
  const out = run(`
    await import("./shared/i18n.ts"); await import("./shared/provider-support.ts"); await import("./shared/row-menu.ts");
    const { isLanguageChoice } = await import("./shared/i18n.ts");
    isLanguageChoice("en");
    const { builtTables } = await import("./shared/text/define.ts");
    const before = builtTables();
    const { english } = await import("./shared/i18n.ts");
    const text = english("settings.toolPolicy.all", { provider: "Acme" });
    console.log(JSON.stringify({ before, after: builtTables(), text }));`);
  const { before, after, text } = JSON.parse(out.split("\n").at(-1)!);
  assert.equal(before, 0, "no table is built by an import or the Language check");
  assert.ok(after > 0 && text.length > 0, "the first lookup builds them");
});

test("text-tables-load-on-first-use: every area's table is declared as a function", () => {
  for (const name of readdirSync("shared/text").filter(f => f.endsWith(".ts") && f !== "define.ts")) {
    const src = readFileSync(`shared/text/${name}`, "utf8");
    assert.match(src, /export default texts\(\(\) => \(\{/, `shared/text/${name}: export default texts(() => ({ ... }))`);
  }
});
