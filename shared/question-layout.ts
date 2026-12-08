/**
 * How the new view's reader lays out a question (client/questions.tsx `split`, AGENTS.md invariant 254,
 * a-question-reads-whole-in-either-layout). Two layouts:
 * - stacked: the question, then the answers under it. Every phone, every narrow reader, every short question.
 * - newspaper: the question's first lines run the reader's full width (the lead), then the rest of it and its context
 *   flow in a left column with the answers beside them on the right, sticky.
 *
 * The choice is pure and costs a few string scans: line counts are estimated from the body font's average advance,
 * never measured. A wrong estimate by a line or two only moves where the lead ends; the text always reads whole and in
 * order, since the lead is cut at a paragraph, a sentence or (failing both) a word boundary outside any Markdown span.
 */

/** The reader's body text: 15 px over 22 px lines; the average advance of the system UI font at 15 px. */
export const CHAR_PX = 7.4;
export const LINE_PX = 22;
/** The answers column: never narrower than an option card with its letter and recommend mark, never wider than a card reads. */
export const FORM_MIN = 340;
export const FORM_MAX = 440;
/** The gap between the two columns, and the narrowest the text column may get beside the answers. */
export const COL_GAP = 28;
export const TEXT_MIN = 300;
/** A question (with its context lines) up to this many full-width lines stacks: the answers sit right under it anyway. */
export const SHORT_LINES = 4;
/** The lead runs at most this many full-width lines. */
export const LEAD_LINES = 3;
/** An option label longer than this asks for the widest answers column. */
const LONG_LABEL = 48;

export type LayoutOption = { label: string; consequence?: string | null };
export type LayoutInput = {
  /** The width the question body has (the reader's content box), in px. */
  width: number;
  /** A phone (compact): always stacked. */
  phone: boolean;
  /** The question's text as drawn (Markdown). */
  text: string;
  /** Lines its context draws under it (the note folds at 3, a line per link, the PR line). */
  contextLines: number;
  options: readonly LayoutOption[];
};
/**
 * `beside`: a wide reader (BESIDE_MIN and up) draws the question's context (its note whole, links, PR, More context
 * open) in a third column beside the answers, never folded (invariant 301, wide-screens-use-their-width).
 */
export type QuestionLayout = { kind: "stacked" } | { kind: "newspaper"; lead: string; rest: string; formWidth: number; beside: boolean };

/**
 * Wide readers (invariant 301). Running text keeps a readable measure (MEASURE_PX, about 90 characters at CHAR_PX);
 * the spare width goes to the answers (WIDE_FORM_*) and, from BESIDE_MIN, to the context column, never to longer lines.
 * From WIDE_MIN there is no full-width lead: it would run past the measure, and the answers already stand at the top.
 */
export const MEASURE_PX = 680;
export const WIDE_MIN = 1100;
export const WIDE_FORM_MIN = 440;
export const WIDE_FORM_MAX = 480;
export const BESIDE_MIN = 1300;
export const CONTEXT_MIN = 320;
export const CONTEXT_MAX = 520;
/** A reader page of running text (and a stacked question) reads at this width at most, as before 301. */
export const READER_TEXT_MAX = 760;
/** A card in the reader: wide enough for its tables and charts, never the whole width of a large screen. */
export const READER_CARD_MAX = 1100;
/** The widest a question reader's columns get: text at the measure, the answers, the context, two gaps. */
export const QUESTION_ROW_MAX = MEASURE_PX + WIDE_FORM_MAX + CONTEXT_MAX + 2 * 28;

/** Markdown as it reads: a link reads as its label, code and emphasis marks take no room. */
const visible = (s: string) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*_~]/g, "");

/** How many lines `text` takes at `width` px of body text: each paragraph at least one. */
export function estLines(text: string, width: number): number {
  const per = Math.max(8, Math.floor(width / CHAR_PX));
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(visible(line).trim().length / per)), 0);
}

/** Whether a cut after `prefix` falls outside every Markdown span: no open code, link or emphasis. */
function closed(prefix: string): boolean {
  if ((prefix.match(/`/g) ?? []).length % 2) return false;
  if ((prefix.match(/\*\*/g) ?? []).length % 2) return false;
  let depth = 0;
  for (const ch of prefix) { if (ch === "[" || ch === "(") depth++; else if ((ch === "]" || ch === ")") && depth > 0) depth--; }
  return depth === 0;
}

const LIST_LINE = /^\s*(?:[-*+]|\d+[.)])\s/;

/**
 * The question's lead: the longest start of it within `budget` visible characters that ends a paragraph, else a
 * sentence, else a word; outside any Markdown span, and never between a list's lines. `lead + " " + rest` (or `lead`
 * alone when nothing is left) is the text; with no clean cut inside the budget, the first clean cut after it.
 */
export function splitLead(text: string, budget: number): { lead: string; rest: string } {
  const src = text.trim();
  const cuts: { at: number; rank: number }[] = [];
  const lines = src.split("\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    const next = src[i + 1];
    if (next === undefined) break;
    // A paragraph break (blank line), not inside a list run.
    if (ch === "\n" && next === "\n") cuts.push({ at: i, rank: 0 });
    // A sentence end: . ? ! (or :) then a space, inside a paragraph that isn't a list.
    else if (/[.?!:]/.test(ch) && next === " ") cuts.push({ at: i + 1, rank: 1 });
    else if (ch === " ") cuts.push({ at: i, rank: 2 });
  }
  const lineAt = (at: number) => { let n = 0, seen = 0; for (const l of lines) { if (at <= seen + l.length) return n; seen += l.length + 1; n++; } return n; };
  const ok = (at: number) => {
    const prefix = src.slice(0, at);
    if (!closed(prefix)) return false;
    // Never inside a list: neither the line it cuts nor the next line is a list item, unless the cut is a paragraph break.
    const l = lineAt(at);
    const inList = LIST_LINE.test(lines[l] ?? "") || (src[at] === "\n" && LIST_LINE.test(lines[l + 1] ?? ""));
    return !inList || src.slice(at, at + 2) === "\n\n";
  };
  const fits = (at: number) => visible(src.slice(0, at)).length <= budget;
  const pick = (rank: number) => {
    let best = -1;
    for (const c of cuts) if (c.rank === rank && fits(c.at) && ok(c.at)) best = c.at;
    return best;
  };
  let at = pick(0);
  if (at < 0) at = pick(1);
  if (at < 0) at = pick(2);
  if (at < 0) at = cuts.find(c => c.rank <= 1 && ok(c.at))?.at ?? cuts.find(c => ok(c.at))?.at ?? src.length;
  const lead = src.slice(0, at).trim();
  const rest = src.slice(at).trim();
  return { lead, rest };
}

/** The answers column's width: about 40 % of the reader, the widest when a label is long. */
export function formWidth(width: number, options: readonly LayoutOption[]): number {
  const longest = options.reduce((n, o) => Math.max(n, o.label.length), 0);
  if (width >= WIDE_MIN) return longest > LONG_LABEL ? WIDE_FORM_MAX : WIDE_FORM_MIN;
  const base = Math.round(width * 0.4) + (longest > LONG_LABEL ? 80 : 0);
  return Math.max(FORM_MIN, Math.min(FORM_MAX, base));
}

/** Which layout a question gets (see the module comment). */
export function questionLayout(i: LayoutInput): QuestionLayout {
  if (i.phone) return { kind: "stacked" };
  const form = formWidth(i.width, i.options);
  if (i.width - form - COL_GAP < TEXT_MIN) return { kind: "stacked" };
  const text = i.text.trim();
    // From WIDE_MIN every question gets its columns, short ones too: stacked at the measure would leave a band wider
  // than a pane beside it.
  if (i.width >= WIDE_MIN) return { kind: "newspaper", lead: "", rest: text, formWidth: form, beside: i.width >= BESIDE_MIN };
  if (estLines(text, i.width) + i.contextLines <= SHORT_LINES) return { kind: "stacked" };
  const per = Math.max(8, Math.floor(i.width / CHAR_PX));
  const { lead, rest } = estLines(text, i.width) <= LEAD_LINES ? { lead: text, rest: "" } : splitLead(text, per * LEAD_LINES);
  if (!rest && i.contextLines === 0) return { kind: "stacked" };
  return { kind: "newspaper", lead, rest, formWidth: form, beside: false };
}

/** Stacked in a wide reader, the answers stop at this width: an option card reads as one, not a banner. */
export const STACK_MAX = 720;

/**
 * Lines of an option's consequence while it isn't picked. The reader (the new view, tab, panel or phone) shows every
 * consequence whole, so the options can be weighed without picking each; the pill and the dialog clamp at 2.
 */
export function consequenceLines(o: { selected: boolean; reader: boolean; badge: boolean; clamp?: number }): number | undefined {
  if (o.selected || o.reader) return undefined;
  return o.clamp ?? (o.badge ? 2 : undefined);
}

/**
 * The narrow reader (a phone, the side panel) pins its answers to the bottom of the screen only while they take at most
 * this share of it; more, and they'd cover the question, so they follow it in the scroll and only the Send row pins.
 */
export const PIN_SHARE = 0.4;
/** The Send row (and its margin) when it pins alone. */
export const SEND_ROW = 64;
export type FootPin = "form" | "send";
export const footPin = (formHeight: number, viewHeight: number): FootPin => formHeight <= viewHeight * PIN_SHARE ? "form" : "send";
export const pinnedHeight = (pin: FootPin, formHeight: number) => pin === "form" ? formHeight : SEND_ROW;

/** The narrow reader's answers, estimated at `width` (the screen): each card's label and consequence, Something else, Send and Later. */
export function estFormHeight(width: number, options: readonly LayoutOption[]): number {
  // The card's text column: the reader's 16 px gutters, the card's padding, its letter badge and gap.
  const inner = Math.max(120, width - 32 - 20 - 30);
  const per = (px: number) => Math.max(8, Math.floor(inner / px));
  const cards = options.reduce((h, o) => h + 24 + 22 * Math.ceil(visible(o.label).length / per(8)) + (o.consequence ? 19 * Math.ceil(visible(o.consequence).length / per(6.6)) : 0) + 6, 0);
  return cards + 50 + 2 * SEND_ROW;
}

/** One pane's width: the widest empty band a wide layout may leave beside a question (invariant 301). */
export const PANE_PX = 380;
export type QuestionColumns = { text: number; form: number; context: number; used: number };
/**
 * The px each column of a question's layout takes in a reader `width` wide, as flexbox lays it out (text and context
 * share what the answers leave, each up to its max), and the width they use together. What invariant 301 checks: text
 * at the measure, and no empty band wider than a pane beside the columns.
 */
export function questionColumns(width: number, l: QuestionLayout): QuestionColumns {
  if (l.kind === "stacked") { const used = Math.min(width, READER_TEXT_MAX); return { text: used, form: 0, context: 0, used }; }
  if (!l.beside) {
    const text = Math.max(0, l.lead ? width - l.formWidth - COL_GAP : Math.min(MEASURE_PX, width - l.formWidth - COL_GAP));
    return { text, form: l.formWidth, context: 0, used: text + COL_GAP + l.formWidth };
  }
  const rest = Math.max(0, width - l.formWidth - 2 * COL_GAP);
  let context = Math.min(CONTEXT_MAX, Math.max(CONTEXT_MIN, rest / 2));
  const text = Math.min(MEASURE_PX, rest - context);
  context = Math.min(CONTEXT_MAX, rest - text);
  return { text: Math.round(text), form: l.formWidth, context: Math.round(context), used: Math.round(text + context + l.formWidth + 2 * COL_GAP) };
}

/**
 * The new view's whole width (fu-280, invariant 301): one layout for the tab, from its own content width. There is no
 * separate index: the Overview is the page you land on, every open ask answerable on it, and the workspace's sections
 * (Resources, Cards, Pull requests, Agents, Tasks) stand in a side column that grows into more columns as the view
 * widens. An opened page (a PR, a card, an agent, a question on its own) keeps its measure and the side column takes
 * the rest, so nothing is centred and no band is left empty.
 *
 * - Under VIEW_TWO_MIN the Overview is one column (the sections under the asks); a page keeps a RAIL_MIN side column.
 * - From VIEW_TWO_MIN the Overview gives the side column about 42 % in RAIL_COL columns (1 to 3) and the asks the rest,
 *   in ASK_MIN columns side by side when there are several.
 * - A page takes its cap (pageCapFor) and the side column everything else, in RAIL_MIN columns (1 to 4).
 */
export const VIEW_TWO_MIN = 1000;
export const RAIL_COL = 400;
export const RAIL_MIN = 340;
export const VIEW_GAP = 32;
export const ASK_MIN = 620;
export const RAIL_COLS_MAX = 4;
export type ViewPage = "overview" | "question" | "card" | "text";
export type ViewLayout = {
  /** The page's (or the asks') width, px. */ main: number;
  /** The Overview's asks side by side. */ askCols: number;
  /** The side column's width and how many columns it splits into; 0 when the sections sit under the asks. */ rail: number; railCols: number;
};
/** The widest a page reads: a question with its columns, a card with its charts, running text at READER_TEXT_MAX. */
export const pageCapFor = (page: Exclude<ViewPage, "overview">) => page === "question" ? QUESTION_ROW_MAX : page === "card" ? READER_CARD_MAX : READER_TEXT_MAX;
const fit = (width: number, col: number, max: number) => Math.max(1, Math.min(max, Math.floor((width + VIEW_GAP) / (col + VIEW_GAP))));
export function viewLayout(page: ViewPage, width: number, asks: number): ViewLayout {
  if (page === "overview") {
    if (width < VIEW_TWO_MIN) return { main: width, askCols: 1, rail: 0, railCols: 0 };
    const railCols = fit(width * 0.42, RAIL_COL, 3);
    const rail = railCols * RAIL_COL + (railCols - 1) * VIEW_GAP;
    const main = width - rail - VIEW_GAP;
    return { main, askCols: asks >= 2 ? fit(main, ASK_MIN, asks) : 1, rail, railCols };
  }
  const main = Math.max(0, Math.min(pageCapFor(page), width - RAIL_MIN - VIEW_GAP));
  const rail = width - main - VIEW_GAP;
  return { main, askCols: 1, rail, railCols: fit(rail, RAIL_MIN, RAIL_COLS_MAX) };
}
/** The tab's content width in a window: Paseo's 320 px sidebar (or none, closed) and the view's 28 px padding each side plus the 16 px divider gutter. */
export const viewWidth = (win: number, sidebar: boolean) => win - (sidebar ? 320 : 0) - 2 * 28 - 16;
/** The windows invariant 301 and tests/wide-screens.test.ts check, each with Paseo's sidebar open and closed. */
export const VIEW_WINDOWS = [1440, 1920, 2560, 3440] as const;
export const VIEW_WIDTHS = VIEW_WINDOWS.flatMap(win => [viewWidth(win, true), viewWidth(win, false)]);
/** One ask's width on the Overview: its share of the asks' width. */
export const askWidth = (l: ViewLayout) => Math.floor((l.main - (l.askCols - 1) * VIEW_GAP) / l.askCols);
/** The side column's sections in each of its columns, in the one order (invariant 272); a page adds Needs you's rows first. */
export type RailSection = "needs" | "resources" | "cards" | "prs" | "agents" | "tasks";
export function railColumns(cols: number, page: boolean): RailSection[][] {
  const rest: RailSection[][] = cols <= 1 ? [["resources", "cards", "agents", "prs", "tasks"]] : cols === 2 ? [["resources", "cards", "agents"], ["prs", "tasks"]] : [["resources", "cards"], ["agents", "prs"], ["tasks"]];
  if (!page) return rest;
  if (cols <= 1) return [["needs", ...rest[0]!]];
  if (cols === 2) return [["needs", ...rest[0]!], rest[1]!];
  if (cols === 3) return [["needs", ...rest[0]!], ...rest.slice(1)];
  return [["needs"], ...rest];
}

