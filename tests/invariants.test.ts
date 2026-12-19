// The invariants live one per file in invariants/ (AGENTS.md, "Invariants"; scripts/invariants.mjs) so that two PRs
// adding or changing different invariants never touch the same lines. 2026-12-15: 18 of the day's 31 merged PRs
// touched AGENTS.md's one numbered list and kept re-conflicting each other.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { fileTempDir } from "./support/store-temp-dir";
import { join } from "node:path";
import { FILE_NAME, byId, parseItems, problems, readInvariants, renderIndex, rescued, slugOf, writeItems } from "../scripts/invariants.mjs";

test("invariants: every file is <number>-<slug>.md, opens with its own number, and no number is used twice", () => {
  const items = readInvariants();
  assert.ok(items.length > 400, "found the invariants");
  assert.deepEqual(problems(items), []);
});

test("invariants: a file's slug is the one its text names", () => {
  const off = readInvariants().filter(i => /^\d+\. \*\*.+?\*\*\s*\(`[a-z0-9-]+`/.test(i.body) && slugOf(i.body) !== i.slug);
  assert.deepEqual(off.map(i => `${i.file} names ${slugOf(i.body)}`), []);
});

test("invariants: AGENTS.md holds no numbered invariant again", () => {
  const agents = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
  assert.deepEqual(parseItems(agents).filter(i => /^\d+(\.\d+)?\. \*\*/.test(i.body)).map(i => i.id), [], "put it in invariants/<number>-<slug>.md");
  assert.deepEqual(parseItems("## Invariants\n\n852.2. **Second.** Text.\n").map(i => i.id), ["852.2"], "a <PR>.2 one is caught too");
});

test("invariants: the index is in number order, one line each, and isn't committed", () => {
  const items = readInvariants();
  // A PR's second and later invariants are "852.2", so the id is read whole and ordered as the script orders it.
  const ids = [...renderIndex(items).matchAll(/^- \*\*(\d+(?:\.\d+)?)\*\* \[/gm)].map(m => m[1]);
  assert.equal(ids.length, items.length);
  assert.deepEqual(ids, ids.map(id => ({ id })).sort(byId).map(i => i.id));
  // By number, whatever the file names' width, and a PR's second and later invariants right after its first.
  const dir = fileTempDir("invariants-");
  {
    for (const n of ["1000", "99", "852.10", "100", "852.2", "852"]) writeFileSync(join(dir, `${n}-x${n.replace(".", "-")}.md`), `${n}. **Rule ${n}.** Text.\n`);
    const read = readInvariants(dir);
    assert.deepEqual(read.map(i => i.id), ["99", "100", "852", "852.2", "852.10", "1000"]);
    assert.deepEqual(problems(read), []);
    assert.match(renderIndex(read), /^- \*\*852\.2\*\* \[Rule 852\.2\]\(852\.2-x852-2\.md\)$/m);
  }
  assert.match(readFileSync(new URL("../.gitignore", import.meta.url), "utf8"), /^\/invariants\/INDEX\.md$/m);
});

test("invariants: problems() names a misnamed file, a wrong number and a duplicate", () => {
  const found = problems([
    { file: "Bad Name.md", id: "", number: NaN, slug: "", title: "", body: "1. **A.**\n" },
    { file: "501-a.md", id: "501", number: 501, slug: "a", title: "A", body: "502. **A.**\n" },
    { file: "600-b.md", id: "600", number: 600, slug: "b", title: "B", body: "600. **B.**\n" },
    { file: "600-c.md", id: "600", number: 600, slug: "c", title: "C", body: "600. **C.**\n" },
    { file: "852.2-d.md", id: "852.2", number: 852.2, slug: "d", title: "D", body: "852. **D.**\n" },
  ]);
  assert.equal(found.length, 4);
  assert.match(found[3], /says 852, the file name 852\.2/);
  assert.ok(FILE_NAME.test("852.2-a-second-rule.md"));
  // .1 is the PR's own number, and a dot needs digits after it.
  for (const bad of ["852.1-x.md", "852.-x.md", "852.02-x.md"]) assert.ok(!FILE_NAME.test(bad), bad);
  assert.match(found[0], /<number>-<slug>\.md/);
  assert.match(found[1], /says 502/);
  assert.match(found[2], /taken by 600-b\.md/);
  assert.ok(FILE_NAME.test("832-a-new-rule.md"));
});

test("invariants: --rescue moves only what a branch added or changed in the old list", () => {
  const base = "## Invariants\n\nIntro.\n\n1. **One.** (`one`) Text.\n2. **Two.** Text\n   more.\n\n## Bugs\n";
  const mine = "## Invariants\n\nIntro.\n\n1. **One.** (`one`) Text.\n2. **Two.** Text\n   changed.\n501. **New rule.** (`new-rule`) Text.\n\n## Bugs\n";
  const items = rescued(mine, base);
  assert.deepEqual(items.map(i => [i.id, i.slug]), [["2", "two"], ["501", "new-rule"]]);
  const dir = fileTempDir("invariants-");
  {
    writeFileSync(join(dir, "002-old-slug.md"), "2. **Two.** Text\n   more.\n");
    assert.deepEqual(writeItems(items, dir), ["002-two.md", "501-new-rule.md"]);
    assert.deepEqual(readInvariants(dir).map(i => i.file), ["002-two.md", "501-new-rule.md"], "the old file of a renamed one is gone");
    assert.equal(readFileSync(join(dir, "002-two.md"), "utf8"), "2. **Two.** Text\n   changed.\n");
  }
});
