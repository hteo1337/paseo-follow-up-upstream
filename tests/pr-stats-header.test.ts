import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COLUMNS, STATS_TABLE, statsColumns } from "../shared/pr-stats-page";

// Invariant 412 (a-stats-header-spans-its-cell): the desktop stats table's header row and every person row draw their
// columns from one geometry, statsColumns, so a header spans exactly its column's bar and number at every width.

const WIDTHS = [700, 820, 960, 1100, 1280, 1440, 1600, 1920, 2200, 2560, 3000];

test("412: the person column and the five stat columns fill the table's inner width", () => {
  for (const w of WIDTHS) {
    const g = statsColumns(w);
    const inner = w - 2 * STATS_TABLE.pad;
    assert.ok(g.person >= STATS_TABLE.personMin, `${w}: person ${g.person} < ${STATS_TABLE.personMin}`);
    // A table that fits never overflows its row; one that doesn't is drawn as the phone's list (DesktopTable).
    if (g.fits) assert.equal(g.person + COLUMNS.length * g.col, inner, `${w}: columns don't fill the row`);
    else assert.ok(STATS_TABLE.personMin + COLUMNS.length * g.minCol > inner, `${w}: said not to fit, but does`);
  }
});

test("412: each column is a fixed lead, then its bar, a gap and the number: the header spans bar and number", () => {
  for (const w of WIDTHS) {
    const g = statsColumns(w);
    assert.equal(g.lead + g.bar + STATS_TABLE.gap + STATS_TABLE.num, g.col, `${w}: lead + bar + gap + number != column`);
    assert.equal(g.span, g.bar + STATS_TABLE.gap + STATS_TABLE.num, `${w}: the header's span isn't the cell's bar and number`);
    assert.ok(g.bar >= STATS_TABLE.barMin && g.bar <= STATS_TABLE.barMax, `${w}: bar ${g.bar} out of range`);
    assert.ok(g.lead >= STATS_TABLE.lead, `${w}: lead ${g.lead} under ${STATS_TABLE.lead}`);
  }
  // Wide screens add room to the person column, never a gap between a header and its bar.
  assert.equal(statsColumns(2560).lead, STATS_TABLE.lead);
  assert.equal(statsColumns(2560).bar, STATS_TABLE.barMax);
});

test("412: a column reads as one: the space between columns is wider than any space inside one", () => {
  // The number starts right after its bar (left-aligned), so between columns is the lead plus what the number leaves of
  // its box; inside one it's only the gap. Even the widest number we draw ("12d 23h", ~56 px) leaves the lead whole.
  assert.ok(STATS_TABLE.lead >= 3 * STATS_TABLE.gap, `lead ${STATS_TABLE.lead} isn't clearly wider than gap ${STATS_TABLE.gap}`);
  const src = readFileSync(new URL("../client/pr-stats.tsx", import.meta.url), "utf8");
  const table = src.slice(src.indexOf("function DesktopTable"), src.indexOf("function PhoneTable"));
  assert.match(table, /width: STATS_TABLE\.num, textAlign: "left"/, "the number isn't left-aligned after its bar");
});

test("412: the desktop table's header and its cells read the same geometry", () => {
  const src = readFileSync(new URL("../client/pr-stats.tsx", import.meta.url), "utf8");
  const table = src.slice(src.indexOf("function DesktopTable"), src.indexOf("function PhoneTable"));
  assert.match(table, /statsColumns\(/, "DesktopTable doesn't use statsColumns");
  assert.match(table, /!g\.fits\) return [^\n]*<PhoneTable/, "a table too narrow for its columns isn't drawn as the phone's list");
  // No flex-sized stat column: a header or cell sized by flex drifts from the other row's.
  assert.doesNotMatch(table, /flex: 1(\.\d+)?[,\s}]/, "a flex-sized column in DesktopTable");
  for (const id of ["pst-head-", "pst-cell-"]) assert.ok(table.includes(id), `no ${id} testID to measure in the render check`);
});
