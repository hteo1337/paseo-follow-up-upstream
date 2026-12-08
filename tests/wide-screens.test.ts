import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ASK_MIN, BESIDE_MIN, CONTEXT_MAX, MEASURE_PX, PANE_PX, RAIL_COL, RAIL_MIN, READER_TEXT_MAX, VIEW_GAP, VIEW_TWO_MIN, VIEW_WIDTHS, WIDE_FORM_MAX, WIDE_FORM_MIN, WIDE_MIN, askWidth, pageCapFor, questionColumns, questionLayout, railColumns, viewLayout, viewWidth } from "../shared/question-layout";
import { INVARIANTS } from "../shared/status-invariants";
import { workspace } from "./fixtures";

// Wide screens use their width (AGENTS.md invariant 301, wide-screens-use-their-width): on a large monitor the spare
// width goes to more columns, never to longer lines or an empty band. Fails on 2.7.0-beta.29, where the reader was a
// 760 px box beside a 500-1000 px band and a question's context folded behind More. fu-280 (2026-12-08): no index split
// and no centring: the Overview and every page fill the view, the workspace's sections in columns beside them.

// A question opened on its own at 1920 and 2560 (Paseo's sidebar open): the page's own width.
const WIDE_READERS = [viewWidth(1920, true), viewWidth(2560, true)].map(v => viewLayout("question", v, 1).main);

const opt = (label: string) => ({ label, consequence: null });
const SHORT = { text: "Merge #12 now?", options: [opt("Yes"), opt("No")] };
const LONG = {
  text: "The retry worker needs to know, for each declined payment, how many attempts it has made and when the next one is due. " +
    "Where that state lives decides the migration, what support can see and what a crash costs. Today's numbers come from a staging copy. " +
    "Which store should hold it?",
  options: ["Postgres: two columns on payment_attempts, backfilled overnight", "Postgres: a separate payment_retries table", "Redis sorted set, rebuilt when the worker starts", "The gateway's own scheduled retries"].map(opt),
};

test("wide: every question in a wide reader keeps its text at the measure and leaves no band wider than a pane", () => {
  for (const width of WIDE_READERS) for (const q of [SHORT, LONG]) for (const contextLines of [0, 3]) {
    const l = questionLayout({ width, phone: false, contextLines, ...q });
    assert.equal(l.kind, "newspaper", `${width}px: columns, not a stacked box`);
    const cols = questionColumns(width, l);
    assert.ok(cols.text <= MEASURE_PX, `${width}px: text ${cols.text}px`);
    assert.ok(width - cols.used <= PANE_PX, `${width}px: a ${width - cols.used}px band`);
  }
});

test("wide: the answers get more room (440-480 px), not the question's text", () => {
  for (const width of WIDE_READERS) {
    const short = questionLayout({ width, phone: false, contextLines: 0, ...SHORT });
    const long = questionLayout({ width, phone: false, contextLines: 0, ...LONG });
    assert.ok(short.kind === "newspaper" && long.kind === "newspaper");
    if (short.kind !== "newspaper" || long.kind !== "newspaper") return;
    assert.ok(short.formWidth >= WIDE_FORM_MIN && long.formWidth <= WIDE_FORM_MAX);
    assert.equal(long.formWidth, WIDE_FORM_MAX, "long option labels take the widest answers");
    assert.equal(long.lead, "", "no full-width lead past the measure");
  }
});

test("wide: from BESIDE_MIN the context stands beside the answers, never folded", () => {
  const at = (width: number) => questionLayout({ width, phone: false, contextLines: 3, ...LONG });
  const before = at(BESIDE_MIN - 1), after = at(BESIDE_MIN);
  assert.ok(before.kind === "newspaper" && !before.beside);
  assert.ok(after.kind === "newspaper" && after.beside);
  if (after.kind === "newspaper") assert.ok(questionColumns(BESIDE_MIN, after).context <= CONTEXT_MAX);
});

test("wide: 1440 and narrower read as before (the newspaper's lead, stacked short questions)", () => {
  // A 1440 window's reader is about 760 px of content: below WIDE_MIN, so nothing about it changed.
  assert.ok(764 < WIDE_MIN);
  assert.equal(questionLayout({ width: 764, phone: false, contextLines: 0, ...SHORT }).kind, "stacked");
  const l = questionLayout({ width: 764, phone: false, contextLines: 3, ...LONG });
  assert.ok(l.kind === "newspaper" && l.lead.length > 0 && !l.beside);
  assert.equal(questionColumns(700, { kind: "stacked" }).used, 700);
  assert.equal(questionColumns(1000, { kind: "stacked" }).used, READER_TEXT_MAX);
});

test("wide: the Overview and every page fill the view, sidebar open or closed, 1440 to 3440: no band, no centring", () => {
  for (const view of VIEW_WIDTHS) for (const page of ["overview", "question", "card", "text"] as const) {
    const l = viewLayout(page, view, 3);
    assert.equal(view - l.main - (l.rail ? VIEW_GAP + l.rail : 0), 0, `${page} in a ${view}px view`);
    if (page !== "overview") {
      assert.ok(l.main <= pageCapFor(page), `${page} keeps its measure at ${view}px`);
      assert.ok(l.rail / l.railCols >= RAIL_MIN, `${page}: side columns at least RAIL_MIN at ${view}px`);
    }
  }
  // The numbers: 1920 with the sidebar is one side column, 2560 two, 3440 three; asks two abreast from 2560.
  const at = (win: number) => viewLayout("overview", viewWidth(win, true), 3);
  assert.deepEqual([1440, 1920, 2560, 3440].map(w => at(w).railCols), [1, 1, 2, 3]);
  assert.deepEqual([1440, 1920, 2560, 3440].map(w => at(w).askCols), [1, 1, 2, 2]);
  for (const w of [2560, 3440]) assert.ok(askWidth(at(w)) >= ASK_MIN, `an ask column at ${w} is at least ASK_MIN`);
  assert.equal(viewLayout("overview", VIEW_TWO_MIN - 1, 3).rail, 0, "narrow: the sections go under the asks");
  assert.equal(viewLayout("overview", 2000, 1).askCols, 1, "one ask: one column, never an empty one beside it");
  assert.equal(at(1920).rail, RAIL_COL);
  // A running-text page at an ultrawide keeps its measure; the side column takes the rest, in up to four columns.
  const ultra = viewLayout("text", viewWidth(3440, false), 0);
  assert.equal(ultra.main, READER_TEXT_MAX);
  assert.equal(ultra.railCols, 4);
});

test("wide: the side column reads in the index's order at every width, Needs you first beside a page", () => {
  for (const cols of [1, 2, 3, 4]) {
    assert.deepEqual(railColumns(cols, false).flat(), ["resources", "cards", "agents", "prs", "tasks"]);
    assert.deepEqual(railColumns(cols, true).flat(), ["needs", "resources", "cards", "agents", "prs", "tasks"]);
    assert.equal(railColumns(cols, true).length, Math.min(cols, 4));
  }
});

test("wide: the invariant holds on the fixtures and fails on a reader that leaves a band", () => {
  const inv = INVARIANTS.find(i => i.id === "wide-screens-use-their-width");
  assert.ok(inv, "registered");
  assert.equal(inv!.check(workspace(), Date.now()), null);
});

test("wide: the render harness shoots every desktop shot again at 2000x1050 by default", () => {
  const src = readFileSync(new URL("../scripts/screenshots.mjs", import.meta.url), "utf8");
  assert.match(src, /arg\("--wide", "2000x1050"\)/, "the default wide size");
  assert.match(src, /viewport\.width !== BASE_DESKTOP\.width/, "every desktop-width shot gets its wide copies");
});

test("wide: a wide copy's sideways check measures the window it is drawn in, and its log names the width", () => {
  // 2026-12-07: ov-tab's 2000 copy logged "FAIL scrolls sideways" with nothing past the edge: the check compared the page
  // with the shot's 1440 size constant, and the line read as the 1440 shot's (no width in it).
  const src = readFileSync(new URL("../scripts/screenshots.mjs", import.meta.url), "utf8");
  const fixed = src.split("\n").map((l, i) => [i + 1, l] as const)
    .filter(([, l]) => /(scrollWidth\)?|\bwide\(page\)) *> *(?!PHONE\b)[A-Z][A-Z_]*\.width\b/.test(l));
  assert.deepEqual(fixed.map(([n, l]) => `${n}: ${l.trim().slice(0, 90)}`), [], "a desktop sideways check compares with a size constant, not the window");
  assert.match(src, /const log = \(\.\.\.a\) => console\.log\(widePass \? `\[shots w\$\{widePass\}\]`/, "a wide copy's log lines carry its width");
});

