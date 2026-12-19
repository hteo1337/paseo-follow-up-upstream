// Invariant 415, cards-stay-in-their-column (#728). In the wide workspace view a card changed column while it was used:
// folding Pull requests moved Activity and the agents' cards to other columns, the first frame placed cards by order
// before their heights were known and then jumped, and Needs you appearing or clearing swapped the left column
// between it and the agent card. A card now keeps its column for as long as the view stays in its tier; only a card
// added, a card removed or a tier change places anything again.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as layout from "../shared/workspace-layout";

const { placeCards } = layout;
const cards = [{ key: "agent", column: 0 }, { key: "prs" }, { key: "tasks" }, { key: "activity" }, { key: "cards" }];
const measured = { agent: 600, prs: 300, tasks: 200, activity: 250, cards: 150 };

test("a height change moves no card to another column (fold Pull requests)", () => {
  const settled = placeCards(cards, 3, measured);
  for (const prs of [40, 900]) {
    const after = placeCards(cards, 3, { ...measured, prs }, settled);
    assert.deepEqual(after, settled, `Pull requests at ${prs}px moved a card: ${JSON.stringify(after)}`);
  }
});

test("a card added goes to the shorter column; every other card stays", () => {
  const settled = placeCards(cards, 3, measured);
  const more = [...cards, { key: "card:new" }];
  const after = placeCards(more, 3, { ...measured, prs: 40, "card:new": 100 }, settled);
  for (const c of cards) assert.equal(after[c.key], settled[c.key], `${c.key} moved when a card was added`);
  const totals = [0, 0, 0];
  for (const c of cards) totals[settled[c.key]!]! += c.key === "prs" ? 40 : measured[c.key as keyof typeof measured];
  assert.equal(after["card:new"], totals[1]! <= totals[2]! ? 1 : 2, "the new card takes the shorter free column");
});

test("a card removed moves no other card", () => {
  const settled = placeCards(cards, 3, measured);
  const fewer = cards.filter(c => c.key !== "tasks");
  const after = placeCards(fewer, 3, measured, settled);
  for (const c of fewer) assert.equal(after[c.key], settled[c.key], `${c.key} moved when Tasks went away`);
});

test("the first paint waits for measured heights, unless the placement is already known", () => {
  assert.equal(typeof layout.placementReady, "function", "placementReady decides when the columns may show");
  const ready = layout.placementReady!;
  assert.equal(ready(cards, {}, {}), false, "nothing measured: hold the first frame");
  assert.equal(ready(cards, { agent: 600, prs: 300 }, {}), false, "some measured: still hold");
  assert.equal(ready(cards, measured, {}), true);
  const known = placeCards(cards, 3, measured);
  assert.equal(ready(cards, {}, known), true, "a remount in the same tier shows the kept placement at once");
  assert.equal(ready([...cards, { key: "card:new" }], {}, known), false, "a new card waits for its own height");
});

test("Needs you never takes the agent card's column: both live in the left column, so nothing else moves", async () => {
  const panel = await readFile(join(import.meta.dirname, "..", "client", "panel.tsx"), "utf8");
  assert.doesNotMatch(panel, /agentCol = waiting \? 1 : 0/, "the agent card no longer moves when something waits");
  assert.match(panel, /\{ key: "needs", node: needs, column: 0 \}/, "Needs you sits at the top of the left column");
  assert.match(panel, /\{ key: "agent", node: agentCard, column: 0 \}/, "the agent card stays in the left column");
});

test("the placement is kept per workspace and tier, across a remount", async () => {
  const panel = await readFile(join(import.meta.dirname, "..", "client", "panel.tsx"), "utf8");
  assert.match(panel, /<Columns cards=\{cards\} columns=\{lay\.columns\} keep=\{`\$\{w\.id\}:\$\{lay\.tier\}`\} \/>/);
  assert.match(panel, /KEPT_PLACEMENT\.get\(keep\)/);
});
