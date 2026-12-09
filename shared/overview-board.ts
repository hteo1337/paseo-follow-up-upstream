/**
 * The new view's Overview as a board (invariant 343, the-overview-shows-the-whole-workspace): what the Overview draws
 * and where, decided from the reader's width and what the workspace holds. The client (client/view-r.tsx `Board`)
 * draws; this decides. Pure, so the tests read every shape at every width.
 *
 * - The lead tile is Needs you (one card, browsed one ask at a time) when anything needs the developer, else the main
 *   agent's send box (ruling 2: one small box, no history): the first thing on the board is always what moves the work.
 * - The rest (the main agent when it isn't the lead, pull requests, tasks, agents, cards, the newest card whole) fill
 *   the columns, each tile into the shortest column so far (the lead's too, under it), in this order, so nothing sits
 *   under a blank half.
 * - Columns grow with the width (`boardColumns`): one on a phone, the side panel and a narrow tab, then two (a 1440
 *   window), three and four. Never more columns than the content fills (`COLUMN_ROWS`), so a sparse board is fewer,
 *   wider columns.
 * - A board never shows one tile beside empty space: what exists is shown (Agents whenever there is an agent, the
 *   resources and the recent activity Follow-up already holds), from three columns up or whenever the board would
 *   otherwise hold fewer tiles than three; the client stretches every column to the fold and lets lists show the rows
 *   that fit (2026-12-08 review: a quiet workspace at 2560 was one chat tile with 40 % blank beside it).
 */

export type BoardTile = "needs" | "agent" | "prs" | "tasks" | "agents" | "resources" | "activity" | "cards" | "card";

/** The reader widths, in px, from which the board draws 2, 3 and 4 columns. */
export const BOARD_COLUMNS_AT = [800, 1500, 2200] as const;
/** A column never draws narrower than this; the lead column never narrower than LEAD_MIN. */
export const COLUMN_MIN = 280;
export const LEAD_MIN = 480;
/** Rows of content a column should hold: a sparse board draws fewer, wider columns (ruling 5: no blank half-board). */
export const COLUMN_ROWS = 12;
/** One column: from this width the small tiles (everything after the lead and the main agent) sit two by two. */
export const PAIR_MIN = 640;
/** The rows a tile lists before its "All N" (its section's whole list in the reader). */
export const TILE_ROWS: Record<Exclude<BoardTile, "needs" | "agent" | "card">, number> = { prs: 8, tasks: 6, agents: 5, resources: 5, activity: 6, cards: 4 };
/** A board with fewer tiles than this shows the extras (resources, activity) at any width. */
export const SPARSE_TILES = 3;

export function boardColumns(width: number, phone: boolean): 1 | 2 | 3 | 4 {
  if (phone || width < BOARD_COLUMNS_AT[0]) return 1;
  return width < BOARD_COLUMNS_AT[1] ? 2 : width < BOARD_COLUMNS_AT[2] ? 3 : 4;
}

export type BoardInput = {
  width: number;
  phone: boolean;
  /** Asks in Needs you (the card's count). */
  needs: number;
  /** Whether the workspace has a main agent to show. */
  agent: boolean;
  /** Rows each list tile would draw before its cap (0: no tile). */
  prs: number; tasks: number; agents: number; cards: number;
  /** Resources pinned or found, and the activity rows Follow-up holds (0: no tile). */
  resources: number; activity: number;
};

export type Board = {
  /** Columns left to right; the first is the lead's. One column on a narrow surface. */
  columns: BoardTile[][];
  /** One column wide enough: the small tiles under the lead sit two by two. */
  paired: boolean;
};

/** A tile's height, in list rows, for the balance: a header and its rows, capped as the tile caps them. */
function weight(t: BoardTile, i: BoardInput): number {
  if (t === "needs") return 14;
  if (t === "agent") return 3;
  if (t === "card") return 9;
  return 2 + Math.min(i[t], TILE_ROWS[t]);
}

export function boardLayout(i: BoardInput): Board {
  const lead: BoardTile | null = i.needs > 0 ? "needs" : i.agent ? "agent" : null;
  // The newest card whole only where there is room for it beside everything else (four columns).
  const cols = boardColumns(i.width, i.phone);
  const base: BoardTile[] = [
    ...(lead === "needs" && i.agent ? ["agent" as const] : []),
    ...(i.prs ? ["prs" as const] : []),
    ...(i.tasks ? ["tasks" as const] : []),
    ...(i.agents ? ["agents" as const] : []),
    ...(i.cards && cols === 4 ? ["card" as const] : []),
    // Where the newest card shows in full, the Cards tile lists only the others, and none means no tile.
    ...(i.cards && (cols !== 4 || i.cards > 1) ? ["cards" as const] : []),
  ];
  const head = lead ? [lead] : [];
  const extras = cols >= 3 || head.length + base.length < SPARSE_TILES;
  const rest: BoardTile[] = [...base, ...(extras && i.resources ? ["resources" as const] : []), ...(extras && i.activity ? ["activity" as const] : [])];
  if (cols === 1) return { columns: [[...head, ...rest]], paired: !i.phone && i.width >= PAIR_MIN };
  // Never a column with nothing in it, and only as many as the content fills (COLUMN_ROWS each): a quiet workspace on a
  // wide screen draws two wide columns, not four thin ones under a blank half. Two whenever there are two tiles.
  // Beside Needs you (and the send box under it) each column holds at least as much as the lead's.
  const tiles = head.length + rest.length;
  const sum = (ts: readonly BoardTile[]) => ts.reduce((n, t) => n + weight(t, i), 0);
  const leadRows = lead === "needs" ? weight("needs", i) + (rest[0] === "agent" ? weight("agent", i) : 0) : 0;
  const want = lead === "needs" ? 1 + Math.ceil(sum(rest.slice(rest[0] === "agent" ? 1 : 0)) / Math.max(COLUMN_ROWS, leadRows)) : Math.ceil(sum([...head, ...rest]) / COLUMN_ROWS);
  const n = Math.max(Math.min(2, tiles, cols), Math.min(cols, tiles, want));
  if (n === 1) return { columns: [[...head, ...rest]], paired: false };
  const columns: BoardTile[][] = Array.from({ length: n }, () => []);
  const heights = columns.map(() => 0);
  if (lead) { columns[0]!.push(lead); heights[0] = weight(lead, i); }
  // The lead's column also takes the main agent under Needs you (the work's two live things together), whose chat then
  // grows into the rest of the column.
  let queue = rest;
  if (lead === "needs" && rest[0] === "agent") { columns[0]!.push("agent"); heights[0]! += weight("agent", i); queue = rest.slice(1); }
  // Every column takes part in the balance, the lead's too: once the others hold more than Needs you and the send box,
  // the next tile goes under them, so a 1440 or 1920 board never leaves a blank half under the lead (ruling 5).
  for (const t of queue) {
    let best = 0;
    for (let k = 0; k < n; k++) if (heights[k]! < heights[best]!) best = k;
    columns[best]!.push(t); heights[best]! += weight(t, i);
  }
  return { columns: columns.filter(c => c.length), paired: false };
}

/** The order tiles drop into columns after the lead (boardLayout's own order). */
const DROP_ORDER: readonly BoardTile[] = ["agent", "prs", "tasks", "agents", "card", "cards", "resources", "activity"];

/**
 * The same board balanced by the tiles' measured heights (px), once they are known: the lead stays on top of the first
 * column (with the send box under Needs you), and every other tile, in boardLayout's order, drops into the column that
 * is shortest so far, the lead's too. Row estimates can't know a question's length or a PR row's two lines; this can.
 * Returns the columns unchanged until every tile has a height.
 */
export function balanceByHeight(columns: readonly BoardTile[][], height: Partial<Record<BoardTile, number>>, gap: number): BoardTile[][] {
  const all = columns.flat();
  if (columns.length < 2 || all.some(t => height[t] == null)) return columns.map(c => [...c]);
  const first = columns[0] ?? [];
  const fixed: BoardTile[] = first[0] === "needs" ? (first[1] === "agent" ? ["needs", "agent"] : ["needs"]) : [];
  const out: BoardTile[][] = columns.map((_, j) => j === 0 ? [...fixed] : []);
  const h = out.map(c => c.reduce((n, t) => n + height[t]! + gap, 0));
  const rest = all.filter(t => !fixed.includes(t)).sort((a, b) => DROP_ORDER.indexOf(a) - DROP_ORDER.indexOf(b));
  for (const t of rest) {
    let best = 0;
    for (let k = 1; k < out.length; k++) if (h[k]! < h[best]!) best = k;
    out[best]!.push(t); h[best]! += height[t]! + gap;
  }
  return out.some(c => !c.length) ? columns.map(c => [...c]) : out;
}
