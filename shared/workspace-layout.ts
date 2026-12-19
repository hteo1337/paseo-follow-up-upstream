/**
 * The workspace view's layout (invariant 135, one-workspace-view): one view in Home's pane, the side panel and the
 * main tab, its layout from its own content width only, never from where it is mounted.
 *
 * - under `ROOMY_MIN` (560): one column, dense (icon buttons in the head, 5 the Chat section)
 * - `ROOMY_MIN` to `TWO_MIN` (760): one column, roomy (labelled buttons, 6 the Chat section)
 * - `TWO_MIN` to `THREE_MIN` (1400): two columns, the left at `AGENT_SHARE`; 8 the Chat section
 * - from `THREE_MIN`: three columns; 10 the Chat section
 *
 * The left column holds Needs you on top and the agent card under it (client/panel.tsx); neither moves when something
 * starts or stops waiting.
 *
 * The head spans every column, and nothing is centred in a max-width box. Cards outside the agent's column go, in
 * priority order, to the shorter column when they first appear (`placeCards`), and then stay there (invariant 415).
 */
export const ROOMY_MIN = 560;
export const TWO_MIN = 760;
export const THREE_MIN = 1400;
/** The agent's column in two columns. */
export const AGENT_SHARE = 0.55;

export type Tier = "dense" | "roomy" | "two" | "three";
export type Layout = { tier: Tier; columns: 1 | 2 | 3; dense: boolean; steps: number };

const STEPS: Record<Tier, number> = { dense: 5, roomy: 6, two: 8, three: 10 };

/** The tier for a content width. 0 (not measured yet) reads as one dense column, the narrowest place. */
export function layoutFor(width: number): Layout {
  const tier: Tier = width >= THREE_MIN ? "three" : width >= TWO_MIN ? "two" : width >= ROOMY_MIN ? "roomy" : "dense";
  return { tier, columns: tier === "three" ? 3 : tier === "two" ? 2 : 1, dense: tier === "dense", steps: STEPS[tier] };
}

/** A card the view places: `column` pins it (the agent's column is 0); without it the card goes to the shorter one. */
export type Placeable = { key: string; column?: number };

/**
 * Which column each card goes to (invariant 415, cards-stay-in-their-column). Pinned cards keep theirs. A card in
 * `previous` keeps the column it had while it may still use it: a height change (a section folded, a question
 * answered) never moves a card. Only a card new to the placement goes, in order, to the column whose cards are
 * shortest, among the columns it may use (every column but the agent's, unless there is only one other), counting
 * every card already placed. `heights` are the cards' measured heights (0 before the first layout); a card removed
 * moves nothing. The caller keeps `previous` per workspace and tier, so a tier change places everything again.
 */
export function placeCards(cards: readonly Placeable[], columns: number, heights: Readonly<Record<string, number>>, previous: Readonly<Record<string, number>> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  if (columns <= 1) { for (const c of cards) out[c.key] = 0; return out; }
  const total = new Array<number>(columns).fill(0);
  const free = columns === 2 ? [0, 1] : Array.from({ length: columns - 1 }, (_, i) => i + 1);
  const fresh: Placeable[] = [];
  for (const card of cards) {
    const was = previous[card.key];
    const col = card.column !== undefined ? Math.min(card.column, columns - 1) : was !== undefined && free.includes(was) ? was : undefined;
    if (col === undefined) { fresh.push(card); continue; }
    out[card.key] = col;
    total[col]! += heights[card.key] ?? 0;
  }
  for (const card of fresh) {
    const col = free.reduce((a, b) => total[b]! < total[a]! ? b : a, free[0]!);
    out[card.key] = col;
    total[col]! += heights[card.key] ?? 0;
  }
  // Keep the cards' order as given.
  return Object.fromEntries(cards.map(c => [c.key, out[c.key]!]));
}

/**
 * Whether the columns may show (invariant 415): every card is either in the kept placement or measured. Before that
 * a placement is a guess by order that jumps once the heights arrive, so the first frame is held instead.
 */
export function placementReady(cards: readonly Placeable[], heights: Readonly<Record<string, number>>, kept: Readonly<Record<string, number>>): boolean {
  return cards.every(c => c.column !== undefined || kept[c.key] !== undefined || heights[c.key] !== undefined);
}
