/**
 * Group by stack on the Pull requests page (invariant 1003, `prs-group-by-stack`, docs/prs.md#group-by-stack). Pure: the page
 * and its tests read it, over the same `Inbox` the sections come from (shared/pr-inbox.ts), so a row in a stack card is
 * the very row its section would draw, with its word, status and actions.
 *
 * - Grouped (the `prs_group` view choice is `stack`): every stack with two or more open PRs is one card, its PRs head
 *   at the top and the base, the next to merge, at the bottom by its trunk; a run of merged PRs is one quiet line
 *   (`railItems`, invariant 488). Built-in sections keep the PRs in no stack; All and custom sections stay as they are.
 * - Not grouped: each row of a stack still shows it, a rail through its stack's neighbours in the card (`railLinks`) and
 *   its place ("2/3", whose tip names the stack).
 *
 * 2026-12-17, the developer: "can you do an option to group pull requests in the PRs page by PR stacks? Make it the
 * best UI I've seen" and "I want to also easily know which PRs belong to a stack".
 */
import { refOf } from "./forge";
import { english, type Tr } from "./i18n";
import { SECTION_IDS, mergeCount, prKey, railItems, type Inbox, type InboxPr, type RailItem, type Row, type Section, type Tone } from "./pr-inbox";
import type { PrTone } from "./pr-tone";

/** The `prs_group` view choice's value that groups the page by stack (absent: by section). */
export const GROUP_STACK = "stack";
/** A stack card's section id: `stack:` and its base PR's key. */
export const STACK_PREFIX = "stack:";
/** The sections column's one item for every stack card: a press shows only them. */
export const STACKS_FOCUS = "stacks";
export const isStackSection = (id: string) => id.startsWith(STACK_PREFIX);

/** One stack card: the whole stack (base first, merged ones too) and what its header says. */
export type StackCard = {
  id: string; repo: string;
  /** The whole stack, base first, as `stacksOf` reads it (merged PRs included). */
  prs: InboxPr[];
  open: number; merged: number;
  /** The base's own base: the trunk the stack lands on ("main"). */
  trunk: string;
  /** The lowest open PR: the next to merge. Its row's word is what holds the stack. */
  next: InboxPr | null;
  /** What holds the stack, from its next PR's row: its word ("Needs review"), or Ready when nothing does. */
  blocker: { text: string; tone: Tone } | null;
  /** The card's Merge: the highest PR whose row offers Merge, and how many PRs that merges (base first). */
  merge: { key: string; count: number } | null;
};

/** A stack card's lines, head at the top: a full row, a member the list has no row for, or a run of merged PRs. */
export type CardLine = { kind: "row"; row: Row } | { kind: "member"; pr: InboxPr } | { kind: "merged"; count: number; expanded: boolean };

/**
 * The page's sections grouped by stack: a card per stack with two or more open PRs, ordered by what its rows need
 * (the earliest built-in section any of them sits in, as the page orders its sections) and then by its newest update;
 * then the built-in sections without those rows (each card's count follows); then All and the custom ones as they
 * were. Rows keep everything their section gave them.
 */
export function groupByStack(inbox: Inbox, t: Tr = english): Section[] {
  const rank = (id: string) => { const i = (SECTION_IDS as readonly string[]).indexOf(id); return i < 0 ? SECTION_IDS.length : i; };
  const builtIn = inbox.sections.filter(s => (SECTION_IDS as readonly string[]).includes(s.id));
  const drawn = new Map<string, Row>();
  for (const s of builtIn) for (const r of s.rows) drawn.set(r.key, r);
  const cards = new Map<string, Row[]>();
  for (const r of drawn.values()) {
    if (!r.stack) continue;
    cards.set(r.stack.id, [...cards.get(r.stack.id) ?? [], r]);
  }
  // A grouped stack's merged PRs fold into its card (cardLines), so they leave Merging and recently merged too.
  const stacked = new Set([...drawn.values()].filter(r => cards.has(inbox.stacks.get(r.key)?.id ?? "")).map(r => r.key));
  const stackSections: (Section & { order: [number, number] })[] = [];
  for (const [id, rows] of cards) {
    const stack = inbox.stacks.get(rows[0]!.key);
    if (!stack) continue;
    const order = stack.prs.map(prKey);
    const head = [...rows].sort((a, b) => order.indexOf(b.key) - order.indexOf(a.key));
    const card = stackCard(inbox, stack.prs, t);
    stackSections.push({
      id: `${STACK_PREFIX}${id}`, name: stackLabel(stack.prs), nav: stackLabel(stack.prs), rows: head, count: head.length, folded: false, hidden: false, sort: "updated", stack: card,
      order: [Math.min(...rows.map(r => rank(r.section))), -Math.max(...rows.map(r => r.pr.updatedAt))],
    });
  }
  stackSections.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.id.localeCompare(b.id));
  const rest = inbox.sections.map(s => {
    if (!(SECTION_IDS as readonly string[]).includes(s.id)) return s;
    const rows = s.rows.filter(r => !stacked.has(r.key));
    return rows.length === s.rows.length ? s : { ...s, rows, count: rows.length };
  });
  return [...stackSections.map(({ order: _order, ...s }) => s), ...rest];
}

/** A stack card's header facts, from the whole stack (base first) and the rows the list holds. */
export function stackCard(inbox: Pick<Inbox, "rows" | "stacks">, prs: readonly InboxPr[], t: Tr = english): StackCard {
  const open = prs.filter(p => p.state === "OPEN");
  const next = open[0] ?? null;
  const nextRow = next ? inbox.rows.get(prKey(next)) ?? null : null;
  // The card's Merge is the stack rail's (StackRail): the highest open PR whose row offers Merge; it merges every one
  // under it first, and its row's Merge N already counts only the run that is ready on its own terms (mergeCount).
  const highest = open.map(p => inbox.rows.get(prKey(p))).filter((r): r is Row => r?.primary?.action === "merge").pop();
  const count = highest ? mergeCount(highest.pr, inbox.stacks) : 0;
  return {
    id: prKey(prs[0]!), repo: prs[0]!.repo, prs: [...prs], open: open.length, merged: prs.length - open.length, trunk: prs[0]!.baseRef, next,
    blocker: next ? nextRow ? (nextRow.word.text ? nextRow.word : null) : { text: t("prs.stack.member"), tone: "muted" } : null,
    // One PR's Merge is its row's own button; the card offers Merge only for a run of two or more, so it never says it twice.
    merge: highest && count > 1 ? { key: highest.key, count } : null,
  };
}

/** A card's name: what the stack holds ("Stack · 3 open, 2 merged"), the words the PR pane's Stack section uses. */
export function stackCounts(card: Pick<StackCard, "open" | "merged">, t: Tr = english): string {
  return card.merged ? t("prs.stack.nameMerged", { open: card.open, merged: card.merged }) : t("prs.stack.name", { open: card.open });
}

/**
 * A stack's name (invariant 1003), the same on the card, the place's tooltip and the pane's Stack header: the name its
 * agent registered (register_pr's `stack`), else the branch prefix its PRs share ("kai/roles-1", "kai/roles-2" →
 * "kai/roles"), else the bottom open PR's title.
 */
export function stackLabel(prs: readonly InboxPr[]): string {
  const open = prs.filter(p => p.state === "OPEN");
  const bottom = open[0] ?? prs[0];
  const registered = (open.length ? open : prs).map(p => p.stackName?.trim()).find(Boolean);
  if (registered) return registered;
  const prefix = sharedPrefix(prs.map(p => p.headRef));
  return prefix ?? bottom?.title ?? "";
}

/** The branch prefix every head shares, cut back to a word end ("kai/roles-1", "kai/roles-2" → "kai/roles"); null when too short to name anything. */
export function sharedPrefix(refs: readonly string[]): string | null {
  if (refs.length < 2) return null;
  let p = refs[0]!;
  for (const r of refs) { let i = 0; while (i < p.length && i < r.length && p[i] === r[i]) i++; p = p.slice(0, i); }
  // A prefix that stops inside a word ("kai/ro" of "kai/roles" and "kai/route") names nothing: cut to the last separator.
  if (refs.some(r => /[a-z]/i.test(r[p.length] ?? "")) && /[a-z]$/i.test(p)) p = p.replace(/[a-z]+$/i, "");
  p = p.replace(/[-_/.\d]+$/, "");
  // Too short, or only the owner's folder ("kai" of "kai/roles", "kai/seats"), names nothing.
  return p.length >= 3 && !refs.every(r => r.startsWith(`${p}/`)) ? p : null;
}

/** The card's Merge button: the whole stack, or how many of its open PRs. */
export function stackMergeLabel(card: Pick<StackCard, "merge" | "open">, t: Tr = english): string | null {
  if (!card.merge) return null;
  return card.merge.count === card.open ? t("prs.stack.mergeAll", { count: card.open }) : t("prs.stack.mergeSome", { count: card.merge.count, open: card.open });
}

/**
 * A card's lines, head at the top (the rail's order, invariant 488): each open PR the card holds is its full row, an
 * open member the list has no row for (nothing asks the developer there, or a search left it out) a quiet line, and
 * merged PRs fold as the pane's rail folds them.
 */
export function cardLines(section: Pick<Section, "rows">, card: Pick<StackCard, "prs">, expanded: boolean): CardLine[] {
  const rows = new Map(section.rows.map(r => [r.key, r]));
  return railItems(card.prs, "", expanded).map((item: RailItem): CardLine => {
    if (item.kind === "merged") return item;
    const row = rows.get(prKey(item.pr));
    return row && item.pr.state === "OPEN" ? { kind: "row", row } : { kind: "member", pr: item.pr };
  });
}

/** One mark of a card's progress bar per PR, base first (the workspace panel's stack bar, `barMarks`). */
export function stackSegments(card: Pick<StackCard, "prs">): { key: string; number: number; stack: string; tone: PrTone }[] {
  return card.prs.map(p => ({ key: prKey(p), number: p.number, stack: prKey(card.prs[0]!), tone: inboxTone(p) }));
}

/** A listed PR's tone in the stack bar's colour language (shared/pr-tone.ts), read from what the list holds. */
export function inboxTone(p: InboxPr): PrTone {
  if (p.state === "MERGED") return "merged";
  if (p.checks.state === "failed" || p.mergeable === "conflicts") return "danger";
  if (p.decision === "changes" && !p.answered || p.threads.fromOthers && p.threads.total > p.threads.resolved) return "warning";
  if (p.draft) return "draft";
  return p.decision === "approved" || p.decision === "none" && p.reviewers.some(r => r.state === "approved") ? "approved" : "pending";
}

/** The progress words beside a card's bar, for its accessibility label: "2 of 5 merged". */
export const stackProgress = (card: Pick<StackCard, "prs" | "merged">, t: Tr = english) => t("prs.stack.progress", { merged: card.merged, total: card.prs.length });

/**
 * Not grouped: where each row of a card joins its stack's rail. A row in a stack links up to the row drawn above it
 * and down to the row below when that row is in the same stack, so a stack kept whole in a section (head first) reads
 * as one connected run at a glance; a stacked row with no neighbour of its stack draws its node alone.
 */
export function railLinks(rows: readonly Pick<Row, "key" | "stack">[]): Map<string, { up: boolean; down: boolean }> {
  const out = new Map<string, { up: boolean; down: boolean }>();
  rows.forEach((r, i) => {
    if (!r.stack) return;
    const same = (o: Pick<Row, "stack"> | undefined) => !!o?.stack && o.stack.id === r.stack!.id;
    out.set(r.key, { up: same(rows[i - 1]), down: same(rows[i + 1]) });
  });
  return out;
}

/**
 * The tip on a row's stack place ("2/3"): where it sits in its stack, the base counted first, and its neighbours:
 * "2 of 3 open in a stack, counting from the base · on #N · under #M".
 */
export function stackTip(row: Pick<Row, "stack" | "pr">, stack: readonly InboxPr[], t: Tr = english): string {
  if (!row.stack) return "";
  const open = stack.filter(p => p.state === "OPEN");
  const i = open.findIndex(p => prKey(p) === prKey(row.pr));
  const below = i > 0 ? open[i - 1]! : null; const above = i >= 0 && i < open.length - 1 ? open[i + 1]! : null;
  const merged = stack.length - open.length;
  return [
    t("prs.stack.tipName", { name: stackLabel(stack) }),
    t("prs.stack.tipAt", { at: row.stack.at, of: row.stack.of }),
    below ? t("prs.stack.tipOn", { ref: refOf(below.repo, below.number) }) : t("prs.stack.tipNextInto", { trunk: stack[0]!.baseRef }),
    above ? t("prs.stack.tipUnder", { ref: refOf(above.repo, above.number) }) : "",
    merged ? t("prs.stack.tipMerged", { count: merged }) : "",
  ].filter(Boolean).join(" · ");
}
