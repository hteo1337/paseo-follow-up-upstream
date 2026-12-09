import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceByHeight, boardColumns, boardLayout, BOARD_COLUMNS_AT, SPARSE_TILES, type BoardInput, type BoardTile } from "../shared/overview-board";

// the-overview-shows-the-whole-workspace (invariant 343): the Overview's board, every shape the live survey found
// (numbers only) at every width the renders use.
const READER = { 1440: 820, 1920: 1220, 2560: 1860, 3440: 2740 } as const;
const SHAPES: Record<string, Omit<BoardInput, "width" | "phone">> = {
  quiet: { needs: 0, agent: true, prs: 0, tasks: 0, agents: 1, cards: 0, resources: 0, activity: 0 },
  few: { needs: 1, agent: true, prs: 1, tasks: 1, agents: 1, cards: 0, resources: 2, activity: 3 },
  bigAsk: { needs: 1, agent: true, prs: 1, tasks: 2, agents: 1, cards: 0, resources: 3, activity: 2 },
  busy: { needs: 4, agent: true, prs: 9, tasks: 6, agents: 2, cards: 0, resources: 7, activity: 9 },
  huge: { needs: 2, agent: true, prs: 12, tasks: 8, agents: 2, cards: 1, resources: 12, activity: 40 },
  research: { needs: 1, agent: true, prs: 0, tasks: 0, agents: 1, cards: 3, resources: 3, activity: 1 },
  packed: { needs: 5, agent: true, prs: 6, tasks: 3, agents: 2, cards: 4, resources: 5, activity: 6 },
};
const tiles = (s: Omit<BoardInput, "width" | "phone">): BoardTile[] => [
  ...(s.needs ? ["needs" as const] : []), ...(s.agent ? ["agent" as const] : []), ...(s.prs ? ["prs" as const] : []),
  ...(s.tasks ? ["tasks" as const] : []), ...(s.agents ? ["agents" as const] : []), ...(s.cards ? ["cards" as const] : []),
];

test("columns grow with the reader's width, and a phone or the side panel draws one", () => {
  assert.equal(boardColumns(READER[1440], false), 2, "a 1440 window: two columns, not one long scroll");
  assert.equal(boardColumns(READER[1920], false), 2);
  assert.equal(boardColumns(READER[2560], false), 3);
  assert.equal(boardColumns(READER[3440], false), 4);
  assert.equal(boardColumns(3000, true), 1);
  assert.equal(boardColumns(BOARD_COLUMNS_AT[0] - 1, false), 1);
});

test("every shape draws every tile it has, once, at every width; the lead is first", () => {
  for (const [name, s] of Object.entries(SHAPES)) for (const width of [390, ...Object.values(READER)]) {
    const b = boardLayout({ ...s, width, phone: width === 390 });
    const drawn = b.columns.flat();
    const want = tiles(s);
    // The newest card drawn whole stands for a one-card Cards tile (invariant 343: said once).
    const whole = drawn.includes("card") && s.cards === 1;
    for (const t of want) assert.equal(drawn.filter(x => x === t).length, t === "cards" && whole ? 0 : 1, `${name} @${width}: ${t} once`);
    assert.ok(drawn.every(t => want.includes(t) || t === "card" || t === "resources" || t === "activity"), `${name} @${width}: nothing it lacks`);
    for (const t of ["resources", "activity"] as const) assert.ok(drawn.filter(x => x === t).length <= (s[t] ? 1 : 0), `${name} @${width}: ${t} only when it has some, once`);
    assert.equal(b.columns[0]![0], s.needs ? "needs" : "agent", `${name} @${width}: the lead`);
    assert.ok(b.columns.every(c => c.length), `${name} @${width}: no empty column`);
  }
});

test("Needs you leads whenever anything needs the developer; else the main agent's turn does", () => {
  assert.deepEqual(boardLayout({ ...SHAPES.quiet!, width: READER[3440], phone: false }).columns, [["agent"], ["agents"]]);
  const busy = boardLayout({ ...SHAPES.busy!, width: READER[1920], phone: false });
  assert.deepEqual(busy.columns[0]!.slice(0, 2), ["needs", "agent"], "two columns: Needs you and the main agent together");
  // The lead's column takes part in the balance: with more beside it than Needs you and the send box, a tile goes
  // under them, never a blank half under the lead while the other column runs past the fold (ruling 5).
  assert.ok(busy.columns[0]!.length > 2, `busy @1920: ${JSON.stringify(busy.columns)}`);
});

test("the newest card is drawn whole only with four columns", () => {
  assert.ok(boardLayout({ ...SHAPES.packed!, width: READER[3440], phone: false }).columns.flat().includes("card"));
  for (const w of [READER[1440], READER[1920], READER[2560]]) assert.ok(!boardLayout({ ...SHAPES.packed!, width: w, phone: false }).columns.flat().includes("card"));
});

test("columns follow the content: a quiet workspace is two wide columns at any width, a packed one fills the screen", () => {
  for (const w of [READER[1440], READER[1920], READER[2560]]) assert.equal(boardLayout({ ...SHAPES.quiet!, width: w, phone: false }).columns.length, 2, `quiet @${w}`);
  const research = boardLayout({ ...SHAPES.research!, width: READER[2560], phone: false }).columns;
  assert.ok(research.length <= 2, `research @2560: ${research.length} columns for a card list and one ask`);
  assert.equal(boardLayout({ ...SHAPES.busy!, width: READER[1440], phone: false }).columns.length, 2, "busy @1440: two columns");
});

test("a wide board uses its width: the packed workspace fills four columns at 3440 and three at 2560", () => {
  assert.equal(boardLayout({ ...SHAPES.packed!, width: READER[3440], phone: false }).columns.length, 4);
  assert.equal(boardLayout({ ...SHAPES.packed!, width: READER[2560], phone: false }).columns.length, 3);
});

test("one column pairs the small tiles only on a wide enough desktop reader", () => {
  assert.equal(boardLayout({ ...SHAPES.packed!, width: 700, phone: false }).paired, true);
  assert.equal(boardLayout({ ...SHAPES.packed!, width: 390, phone: true }).paired, false);
});

test("never one tile beside empty space: a sparse board shows what exists, a wide one shows it all", () => {
  // Quiet: the main agent and the Agents tile side by side, never the chat alone.
  for (const w of [READER[1920], READER[2560], READER[3440]]) assert.ok(boardLayout({ ...SHAPES.quiet!, width: w, phone: false }).columns.length >= 2, `quiet @${w}`);
  // From three columns the resources and the activity show.
  const few3 = boardLayout({ ...SHAPES.few!, width: READER[2560], phone: false }).columns.flat();
  assert.ok(few3.includes("resources") && few3.includes("activity"), "few @2560: resources and activity");
  // A board under SPARSE_TILES takes them at any width.
  const sparse = boardLayout({ needs: 0, agent: true, prs: 0, tasks: 0, agents: 0, cards: 0, resources: 2, activity: 3, width: READER[1920], phone: false }).columns.flat();
  assert.ok(sparse.length >= SPARSE_TILES, "a sparse board shows the extras");
  // Busy at 1920 holds plenty: no extras, the chips on top carry the resources.
  assert.ok(!boardLayout({ ...SHAPES.busy!, width: READER[1920], phone: false }).columns.flat().includes("activity"));
});

test("one PR count for the whole view: open, with merged and closed beside it", async () => {
  const { prTally, prTallyText } = await import("../shared/view-r");
  const pr = (state: "OPEN" | "MERGED" | "CLOSED") => ({ snapshot: { state } }) as never;
  const t = prTally({ prs: [...Array(14)].map(() => pr("OPEN")).concat([pr("MERGED"), pr("MERGED"), pr("MERGED")]) });
  assert.deepEqual(t, { open: 14, merged: 3, closed: 0, total: 17 });
  assert.equal(prTallyText(t), "14 open, 3 merged");
  assert.equal(prTallyText(prTally({ prs: [pr("OPEN"), pr("MERGED"), pr("CLOSED")] })), "1 open, 1 merged, 1 closed");
  assert.equal(prTallyText(prTally({ prs: [pr("MERGED"), pr("MERGED")] })), "All 2 merged");
  assert.equal(prTallyText(prTally({ prs: [] })), "No PRs registered yet");
});

test("343: where the newest card shows in full (four columns), the Cards tile lists only the others, none: no tile", () => {
  const base = { width: 2740, phone: false, needs: 2, agent: true, prs: 4, tasks: 3, agents: 2, resources: 0, activity: 0 };
  const tiles = (cards: number) => boardLayout({ ...base, cards }).columns.flat();
  assert.ok(tiles(1).includes("card") && !tiles(1).includes("cards"), "one card, shown whole: no Cards tile");
  assert.ok(tiles(3).includes("card") && tiles(3).includes("cards"), "more cards: the tile lists the others");
  const three = boardLayout({ ...base, width: 1860, cards: 1 }).columns.flat();
  assert.ok(!three.includes("card") && three.includes("cards"), "fewer columns: no whole card, the tile lists it");
});

test("343: measured heights balance the board: each tile drops into the column shortest so far, the lead's too", () => {
  const cols: BoardTile[][] = [["needs", "agent"], ["prs", "activity"], ["tasks", "agents"]];
  const px = { needs: 240, agent: 40, prs: 420, tasks: 180, agents: 110, activity: 130 } as const;
  const out = balanceByHeight(cols, px, 16);
  assert.deepEqual(out[0], ["needs", "agent", "activity"], "Activity goes under the send box, the shortest column");
  assert.deepEqual(out.flat().sort(), cols.flat().sort(), "every tile once");
  assert.deepEqual(balanceByHeight(cols, { needs: 1 }, 16), cols, "unchanged until every tile has a height");
});
