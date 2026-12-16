import type { PrsBlock } from "./cards";
import { changeNoun, parsePrKey, refOf } from "./forge";
import { reviewerLabel } from "./reviewers";
import { sectionAsks, type Inbox, type Outcome, type Row } from "./pr-inbox";

/**
 * A `prs` block as the chat draws it (docs/assistant-cards.md). Pure: the client hands it the Pull requests page's own
 * read (`buildInbox` over `follow.pr-inbox`) and the clicks in flight, and gets back every word and button.
 *
 * Invariant 503 (a-card-button-does-what-it-says): every label and scope here comes from the row itself (its reviewer
 * preset, the page's own refusals), never from the agent's text. The agent names keys and an action; the button reads
 * "Add Ana, Ben" because that is whom the row's click asks, the same `follow.pr-batch` run as the page's button.
 * Invariant 504 (a-card-draws-follow-up-objects-live): the block holds keys only, so each row says what is true now
 * (merged, asked elsewhere, checks finished) in its own place; nothing in the block is a copy of what was true then.
 */

export type PrsRowState =
  /** One click asks the row's people. */
  | "ask"
  /** Nobody to suggest: the button opens the PR on the Pull requests page, where the picker is. */
  | "pick"
  | "running" | "done" | "failed"
  /** The write may have gone through (it timed out after sending): the button opens the PR to check, never asks again. */
  | "check"
  /** Someone asked reviewers since the card was shown, not this card's click. */
  | "asked"
  | "merged"
  /** Not in the page's read any more (closed, or no longer the developer's). */
  | "gone"
  /** The page refuses Add reviewers here (no rights, a draft): the reason is the word. */
  | "cant";

export type PrsRowView = {
  key: string; ref: string; repo: string; title: string; url: string | null;
  state: PrsRowState;
  /** The line under the title: the live word, then checks and age as the page says them. */
  word: string; tone: "muted" | "success" | "warning" | "danger" | "merged";
  /** The row's button, or null (done, merged, gone). `label` is the action's own words; `a11y` names the PR too. */
  button: { label: string; a11y: string; compact: string } | null;
  /** True when what the row says differs from what the agent saw: it says so in place (a thin edge). */
  changed: boolean;
};

export type PrsView = {
  groups: { repo: string; rows: PrsRowView[] }[];
  count: number;
  /**
   * The bulk slot. `ask`: one button for every row that can still take the action, with their own people (two or
   * more). Once the card asked (`running`, then `done`), the slot stays as a status line of the same height, so
   * nothing under it moves (rows hold their place). Null when there was never anything to ask in bulk.
   */
  all: { state: "ask" | "running" | "done"; label: string; compact: string; a11y: string; keys: string[] } | null;
  /** `more` as one quiet line by what those PRs wait on now ("+5 still running checks"); null without `more`. */
  more: string | null;
  /** Rows the page hasn't read yet: the block shows its keys with "Reading…" rather than a guess. */
  reading: boolean;
};

const first = (name: string) => name.split(/\s+/)[0] ?? name;
/** "Ana, Ben" / "Ana, Ben and Kai": the short form a button has room for; the a11y name keeps full names. */
export const shortNames = (names: readonly string[]) => names.length < 3 ? names.map(first).join(", ") : `${names.slice(0, -1).map(first).join(", ")} and ${first(names.at(-1)!)}`;
const full = (names: readonly string[]) => names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const people = (row: Row) => row.preset?.reviewers.map(reviewerLabel) ?? [];
/** Who a done row asked: its preset, else (after the re-read, when the preset is gone) who is waiting on it now. */
const askedOf = (row: Row) => { const p = people(row); return p.length ? p : row.pr.reviewers.map(r => r.name ?? r.login); };
const union = (lists: readonly (readonly string[])[]) => [...new Set(lists.flat())];
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function checksLine(row: Row): string {
  const ck = row.pr.checks;
  return ck.state === "passed" ? "checks passed" : ck.state === "running" ? "checks running" : ck.state === "failed" ? `${ck.failed} check${ck.failed === 1 ? "" : "s"} failed` : "no checks";
}

/** One row, live. `outcome`: this card's own click (or the page's, the same record), if any. */
export function prsRow(key: string, inbox: Inbox | null, outcome: Outcome | undefined): PrsRowView {
  const parsed = parsePrKey(key);
  const repo = parsed?.repo ?? ""; const ref = parsed ? refOf(parsed.repo, parsed.number) : key;
  const row = inbox?.rows.get(key);
  if (!row) return { key, ref, repo, title: key, url: null, state: "gone", word: inbox ? "No longer open" : "Reading…", tone: "muted", button: null, changed: !!inbox };
  const p = row.pr; const base = { key, ref, repo, title: p.title, url: p.url };
  const names = people(row);
  const ask = names.length ? { label: `Add ${shortNames(names)}`, compact: `Add ${shortNames(names)}`, a11y: `Ask ${full(names)} to review ${ref}` } : null;
  if (p.state === "MERGED") return { ...base, state: "merged", word: "Merged", tone: "merged", button: null, changed: true };
  if (outcome?.action === "add_reviewers") {
    if (outcome.phase === "running") return { ...base, state: "running", word: "Requesting…", tone: "muted", button: null, changed: false };
    if (outcome.phase === "done") return { ...base, state: "done", word: askedOf(row).length ? `Asked ${shortNames(askedOf(row))}` : "Asked", tone: "success", button: null, changed: false };
    if (outcome.unconfirmed) return { ...base, state: "check", word: `Not confirmed: ${outcome.reason ?? "check the PR"}`, tone: "warning", button: { label: "Check", compact: "Check", a11y: `Check whether reviewers were asked on ${ref}` }, changed: false };
    return { ...base, state: "failed", word: `Not requested: ${outcome.reason ?? "try again"}`, tone: "warning", button: ask ? { ...ask, label: "Retry", compact: "Retry" } : null, changed: false };
  }
  // Reviewers asked by someone else since (the page, GitHub, another agent): who, in place, and no button.
  if (p.reviewers.length) return { ...base, state: "asked", word: `${full(p.reviewers.map(r => r.name ?? r.login).map(first))} asked`, tone: "muted", button: null, changed: true };
  const tail = `${checksLine(row)}`;
  // Why the page won't ask here: its own word, else the draft (a draft takes no reviewers until it's ready).
  if (row.section !== "noreviewers") return { ...base, state: "cant", word: row.word.text || (p.draft ? `Draft · ${tail}` : tail), tone: "muted", button: null, changed: true };
  if (!row.preset) return { ...base, state: "pick", word: `Nobody to suggest yet · ${tail}`, tone: "muted", button: { label: "Pick reviewers…", compact: "Pick…", a11y: `Pick reviewers for ${ref} on the Pull requests page` }, changed: false };
  return { ...base, state: "ask", word: tail, tone: p.checks.state === "failed" ? "danger" : "muted", button: ask, changed: false };
}

/** The whole block, live: rows grouped by repository in the agent's order, the one button, the quiet line. */
export function prsView(block: Pick<PrsBlock, "keys" | "more" | "all">, inbox: Inbox | null, outcomes: Readonly<Record<string, Outcome>>): PrsView {
  const rows = block.keys.map(k => prsRow(k, inbox, outcomes[k]));
  const groups: PrsView["groups"] = [];
  for (const r of rows) { const g = groups.find(x => x.repo === r.repo); if (g) g.rows.push(r); else groups.push({ repo: r.repo, rows: [r] }); }
  // The one button asks exactly what each row's own button would (sectionAsks: the page's No reviewers yet card).
  const askable = inbox ? sectionAsks({ rows: rows.filter(r => r.state === "ask").map(r => inbox.rows.get(r.key)!).filter(Boolean) }) : [];
  let all: PrsView["all"] = null;
  const running = rows.filter(r => r.state === "running").map(r => r.key);
  const done = rows.filter(r => r.state === "done").map(r => r.key);
  if (block.all === "add_reviewers" && askable.length > 1 && inbox) {
    const n = askable.length;
    const lists = askable.map(k => people(inbox.rows.get(k)!));
    const same = lists.every(l => sameList(l, lists[0]!));
    const all1 = union(lists);
    // Mixed presets say each PR asks its own suggested people, and name them up to three; past three, the count.
    const label = same ? `Add ${shortNames(lists[0]!)} to all ${n}` : all1.length <= 3 ? `Add each PR's suggested reviewers (${shortNames(all1)})` : `Add each PR's suggested reviewers to all ${n}`;
    const a11y = same ? `Ask ${full(lists[0]!)} to review ${n} pull requests` : `Ask each pull request's own reviewers (${full(all1)}) to review ${n} pull requests`;
    all = { state: "ask", label, compact: `Add to all ${n}`, a11y, keys: askable };
  } else if (block.all === "add_reviewers" && inbox && running.length) {
    all = { state: "running", label: "Requesting…", compact: "Requesting…", a11y: `Requesting reviewers on ${running.length} pull request${running.length === 1 ? "" : "s"}`, keys: running };
  } else if (block.all === "add_reviewers" && inbox && done.length) {
    const who = union(done.map(k => askedOf(inbox.rows.get(k)!)));
    const label = who.length && who.length <= 3 ? `Asked ${shortNames(who)} on ${done.length}` : `Asked reviewers on ${done.length}`;
    all = { state: "done", label, compact: label, a11y: `${who.length ? `Asked ${full(who)}` : "Asked reviewers"} to review ${done.length} pull request${done.length === 1 ? "" : "s"}`, keys: done };
  }
  return { groups, count: rows.length, all, more: inbox && block.more?.length ? moreLine(block.more, inbox) : null, reading: !inbox };
}

type Result = { key: string; state: string; result: string; reviewers?: string[] };
/** The PRs a message names: "#2241" for one, "3 PRs" (or "MRs") for more. */
const target = (keys: readonly string[]) => {
  const one = keys.length === 1 ? parsePrKey(keys[0]!) : null;
  return one ? refOf(one.repo, one.number) : `${keys.length} ${changeNoun(keys.map(k => parsePrKey(k)?.repo ?? "")).shorts}`;
};
/** Short names for logins (the card's own presets know the names), in order, once each. */
const whoOf = (logins: readonly string[], name: (login: string) => string) => shortNames([...new Set(logins)].map(name));

/**
 * The card's Undo toast, the receipt of its Add (docs/assistant-cards.md): "Asked Ana, Ben to review #2241", "Asked
 * Ana, Ben to review 8 PRs". The same verb as the row ("Asked Ana, Ben"); the button says Add. Past three people,
 * "Asked reviewers on 8 PRs".
 */
export function askedMessage(done: readonly Result[], name: (login: string) => string): string {
  const logins = [...new Set(done.flatMap(r => r.reviewers ?? []))];
  return logins.length && logins.length <= 3 ? `Asked ${whoOf(logins, name)} to review ${target(done.map(r => r.key))}` : `Asked reviewers on ${target(done.map(r => r.key))}`;
}

/**
 * What the developer sees once Undo's remove settles: a plain toast naming who left, or an error naming the first
 * failure with Retry over every key that wasn't taken back (a key with no reply included).
 */
export function removedToast(keys: readonly string[], logins: readonly string[], results: readonly Result[], name: (login: string) => string): { tone: "info" | "error"; message: string; retry: string[] } {
  const who = logins.length ? whoOf(logins, name) : "reviewers";
  const ok = new Set(results.filter(r => r.state === "submitted").map(r => r.key));
  const retry = keys.filter(k => !ok.has(k));
  if (!retry.length) return { tone: "info", message: `Removed ${who} from ${target(keys)}`, retry: [] };
  const bad = results.find(r => !ok.has(r.key));
  return { tone: "error", message: `Couldn't remove ${who} from ${target(bad ? [bad.key] : retry)}${bad?.result ? `: ${bad.result}` : ""}`, retry };
}

/** `more` by what each waits on now: "+5 still running checks", "+5: 3 running checks, 2 ready". */
export function moreLine(keys: readonly string[], inbox: Inbox): string | null {
  const live = keys.map(k => inbox.rows.get(k)).filter((r): r is Row => !!r && r.pr.state === "OPEN" && !r.pr.reviewers.length);
  if (!live.length) return null;
  const running = live.filter(r => r.pr.checks.state === "running").length;
  const failed = live.filter(r => r.pr.checks.state === "failed").length;
  const ready = live.length - running - failed;
  if (running === live.length) return `+${live.length} still running checks`;
  const parts = [running && `${running} running checks`, failed && `${failed} with failed checks`, ready && `${ready} ready`].filter(Boolean);
  return `+${live.length}: ${parts.join(", ")}`;
}

/** What the agent reads back about its card (show_card {id}, and the next turn's note): the clicks and what changed. */
export function prsReadBack(view: PrsView): string[] {
  const out: string[] = [];
  for (const g of view.groups) for (const r of g.rows) if (r.state !== "ask" && r.state !== "pick") out.push(`${g.repo}${r.ref}: ${r.word}`);
  return out;
}

/** One press on an Assistant card (`follow.pr-batch` with `card`), kept until the Assistant's next turn reads it. */
/** `id`: set when the worker keeps the press; the hook shows each id once (a rebuild may carry it into two turns). */
export type CardClick = { id?: string; card: string; at: string; action: string; keys: string[]; reviewers?: string[]; results: { key: string; state: string; result: string }[] };
/** At most this many presses wait for the next turn; the oldest go first. */
export const CARD_CLICKS_MAX = 20;
const ACTION_WORDS: Record<string, string> = { add_reviewers: "Add", remove_reviewers: "Undo (remove)" };

/**
 * The next turn's line for one press: `card prs-ready: the developer pressed Add Ana, Ben on acme/api#2241 (done),
 * acme/web#412 (failed: no rights)`. Built from the press and its replies only, never from the agent's own text.
 */
export function clickLine(c: CardClick): string {
  const who = c.reviewers?.length ? ` ${c.reviewers.join(", ")}` : "";
  const verb = `${ACTION_WORDS[c.action] ?? c.action}${who}`;
  const each = c.keys.slice(0, 8).map(k => {
    const r = c.results.find(x => x.key === k);
    const word = !r ? "no reply" : r.state === "failed" || r.state === "refused" ? `${r.state}: ${r.result.slice(0, 80)}` : r.state;
    return `${k} (${word})`;
  });
  const rest = c.keys.length > 8 ? ` and ${c.keys.length - 8} more` : "";
  return `card ${c.card}: the developer pressed ${verb} on ${each.join(", ")}${rest}`;
}
