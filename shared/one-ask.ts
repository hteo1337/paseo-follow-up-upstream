/**
 * One Needs-you item per ask (invariant one-needs-you-item-per-ask). The shared rule every surface and the needs_you
 * tool read, so no surface can join two asks into one card or one line:
 *
 *  - A card shows only its own fields. A question card draws the question (title, options, background, links); the
 *    needs_you call that pointed at it adds nothing to it. Follow-up's own PR brief that folds into its Send or
 *    reviewers row is the same ask as that row, so it may ride on it (`carriesBriefWords`); an agent's never does.
 *  - One ask per needs_you. An ask that strings several things together ("Pick the format; add the two app scopes")
 *    is refused with the fix (`joinedAsks`, `joinedAskError`): ask one thing there, and make every other thing the
 *    developer must do its own task (update_obligation status=blocked need=action), which has its own card and Done.
 *  - A list of asks is a list of items: a surface that shows several asks draws each as its own row with its own
 *    move, never their titles joined into one line.
 */

/** Words that start a second ask after a comma ("…, then add the scopes"). */
const THEN = /,?\s+(?:and\s+)?then\s+/i;
/** "1) … 2) …", "(1) … (2) …", "1. … 2. …" with at least two numbered parts. */
const NUMBERED = /(?:^|\s)\(?([1-9])[.)]\s+/g;

const words = (s: string) => s.trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;

/**
 * The separate asks one needs_you `ask` line holds, in order. One part means one ask. Split on a top-level ";", on
 * " + ", on "…, then …", and on a numbered list; a part needs two words to count, so "Q3; see notes" stays a pointer.
 * A done line ("Nothing needed. …") reports, it doesn't ask, so it is never split.
 */
export function joinedAsks(ask: string, kind?: string): string[] {
  const text = ask.trim();
  if (!text || kind === "done") return text ? [text] : [];
  const numbered = [...text.matchAll(NUMBERED)];
  let parts: string[];
  if (numbered.length >= 2 && numbered[0][1] === "1" && numbered[1][1] === "2") {
    parts = text.split(NUMBERED).filter((p, i) => i % 2 === 0).map(p => p.trim()).filter(Boolean);
    // The words before "1)" introduce the list ("Two things: 1) … 2) …"); they aren't an ask of their own.
    if (numbered[0].index! > 0) parts = parts.slice(1);
  } else {
    parts = text.split(/\s*;\s*|\s+\+\s+/).flatMap(p => p.split(THEN));
  }
  const asks = parts.map(p => p.trim().replace(/[.,]+$/, "")).filter(Boolean);
  return asks.length > 1 && asks.every(p => words(p) >= 2) ? asks : [text];
}

/** The refusal needs_you gives a joined ask: which asks it saw, and how to give each its own item. */
export function joinedAskError(asks: readonly string[]): string {
  const [first, ...rest] = asks;
  return `One ask per needs_you: this line holds ${asks.length} (${asks.map(a => JSON.stringify(a)).join(", ")}), and Needs you would show them as one card. `
    + `Put one in ask (${JSON.stringify(first)}). Make ${rest.length === 1 ? "the other" : "each other one"} its own item: a decision is an open question (ask_question, then questions=["Q…"]), `
    + "and anything the developer must do is a task (update_obligation status=blocked need=action), which gets its own card and Done.";
}

/** The refusal for `context` beside `questions`: a question card shows only that question. */
export const QUESTIONS_CONTEXT_ERROR = "questions show each question's own card, and a question card shows only that question, never this call's context. "
  + "Leave context out (the question already says what the developer needs to decide). Anything else the developer must do is its own task (update_obligation status=blocked need=action).";

/** What needs_you says when it folded the call into question cards it found itself (a pointer, a task card) and its context isn't shown. */
export const FOLDED_CONTEXT_NOTE = "Shown as the question's own card, which shows only that question: your context isn't on it. "
  + "If the context names something else the developer must do, make that its own task (update_obligation status=blocked need=action).";

/**
 * Whether a row a brief folded into may carry that brief's ask and context: only Follow-up's own brief about the same
 * PR (its reviewers or PR-event brief on the reviewers or Send row). An agent's needs_you never rides on another item's
 * card, and nothing rides on a question card.
 */
export function carriesBriefWords(item: { kind: string }, brief: { source?: string | null } | null | undefined): boolean {
  return !!brief && brief.source === "followup" && item.kind !== "question";
}
