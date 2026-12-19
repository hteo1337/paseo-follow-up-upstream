import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fullCount, offersFullList, parseChangelog, releaseNoteSchema, seeAllLabel } from "../shared/changelog";
// @ts-expect-error plain ESM script without types
import { SUMMARY, appendToFull, fullBlock, fullSummary, recount } from "../scripts/release-notes.mjs";

/**
 * "See all N changes" (What's new and Settings' update card) and the CHANGELOG's "All N changes since X": the full
 * list under a version's curated notes, N counted by code on both sides and never typed. 2026-12-14, the developer:
 * the curated notes "don't make it clear just how much we did this release".
 */

const SECTION = `# R

## 3.1.0 (2026-12-14)

Intro.

- **Big.** One.
- **Bigger.** Two.

<details><summary>All 4 changes since 3.0.0</summary>

### Home

- First home change.
- Second, wrapped
  onto a second line.

### Fixes

- A [linked](https://example.com/x) fix.
- Another fix.

</details>

## 3.0.1 (2026-12-01)

- The one fix.

<details><summary>Full changelog since 3.0.0</summary>

### Fixes

- The one fix.

</details>

## 2.0.0 (2026-11-11)

Announcement.

<details><summary>Full changelog since 1.0.1</summary>

## 1.4.0 (2026-11-10)

- An archived beta note.

</details>
`;

test("the parser keeps a version's full list by area, out of its curated notes", () => {
  const [v31, v301, v2] = parseChangelog(SECTION);
  assert.deepEqual(v31!.items, ["**Big.** One.", "**Bigger.** Two."]);
  assert.deepEqual(v31!.full, [
    { area: "Home", text: "First home change." },
    { area: "Home", text: "Second, wrapped onto a second line." },
    { area: "Fixes", text: "A [linked](https://example.com/x) fix." },
    { area: "Fixes", text: "Another fix." },
  ]);
  assert.equal(fullCount(v31!), 4);
  assert.equal(fullCount(v301!), 1);
  // An archive (version headings inside the <details>) is history, not this version's list.
  assert.equal(v2!.full, undefined);
  assert.equal(fullCount(v2!), 0);
  // The RPC carries it.
  assert.deepEqual(releaseNoteSchema.parse(v31).full, v31!.full);
});

test("See all N changes shows only when the full list says more than the notes", () => {
  const [v31, v301] = parseChangelog(SECTION);
  assert.equal(offersFullList(v31!), true);
  assert.equal(seeAllLabel(fullCount(v31!)), "See all 4 changes");
  assert.equal(seeAllLabel(1), "See all 1 change");
  // A patch whose one fix is its note has nothing more to open.
  assert.equal(offersFullList(v301!), false);
  assert.equal(offersFullList({ items: [], full: [{ area: "Fixes", text: "a" }, { area: "Fixes", text: "b" }] }), false);
});

test("every counted summary in CHANGELOG.md matches the list What's new counts", () => {
  const changelog = readFileSync(join(import.meta.dirname, "..", "CHANGELOG.md"), "utf8");
  const notes = new Map(parseChangelog(changelog).map(n => [n.version, n]));
  let version: string | null = null; let counted = 0;
  for (const line of changelog.split("\n")) {
    const h = /^##\s+v?(\S+)/.exec(line); if (h) { version = h[1]!; continue; }
    const m = SUMMARY.exec(line); if (!m || m[1] === undefined) continue;
    counted++;
    assert.equal(fullCount(notes.get(version!)!), +m[1], `${version}: "${line}"`);
  }
  assert.ok(counted >= 1, "2.8.0 onwards say All N changes");
  assert.deepEqual(recount(changelog).fixed, [], "node scripts/release-notes.mjs --fix-counts");
});

test("release:notes writes the count, keeps it when it adds notes, and recount fixes a wrong one", () => {
  const block = fullBlock("3.0.0", ["Home shows more.", "Fix one.", "Fix one."]);
  assert.match(block.split("\n")[0]!, /^<details><summary>All 2 changes since 3\.0\.0<\/summary>$/);
  const lines = SECTION.split("\n");
  const at = lines.findIndex(l => l.startsWith("## 3.1.0")); const end = lines.findIndex(l => l.startsWith("## 3.0.1"));
  const added = appendToFull(lines.slice(at + 1, end), "3.0.0", ["Home lists one more thing.", "Another fix."]);
  assert.ok(added.includes(fullSummary("3.0.0", 5)), "one new note (the repeat is skipped): 5");
  // A "Full changelog" summary from before 2.8.0 is left as written.
  const old = lines.slice(end + 1, lines.findIndex(l => l.startsWith("## 2.0.0")));
  assert.ok(appendToFull(old, "3.0.0", ["New."]).includes("<details><summary>Full changelog since 3.0.0</summary>"));
  const wrong = SECTION.replace("All 4 changes", "All 7 changes");
  const fixed = recount(wrong);
  assert.deepEqual(fixed.fixed, ["3.1.0: 7 -> 4"]);
  assert.equal(fixed.changelog, SECTION);
});
