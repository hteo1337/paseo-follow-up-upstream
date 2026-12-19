import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { askQuestion, needsYouQuestions } from "../server/questions";
import { needsYou } from "../shared/attention";
import { validateNeedsYou } from "../shared/brief";
import { needsYouBlock } from "../shared/needs-block";
import { carriesBriefWords, joinedAsks } from "../shared/one-ask";
import { needsEntries } from "../shared/view-r";
import { violations } from "../shared/status-invariants";
import { clock, workspace } from "./fixtures";

/**
 * 2026-12-16, the developer: "Why are you mixing multiple "Needs you" into one? … make sure this doesn't happen not
 * only here, but in other places as well". The Needs you panel showed one card for a question about a dictation
 * service, and inside it, between the question and its background, a paragraph about a different ask (add two app
 * scopes, then sign in once more) plus the question's options again: the needs_you call's ask joined two asks, and its
 * context rode on the question's card. Invariant one-needs-you-item-per-ask.
 */
const MAIN = "main-agent";
const noPr = (ref: string): string => { throw new Error(`no PR ${ref}`); };
const asked = () => {
  const w = workspace({ prs: [] });
  askQuestion(w, MAIN, { title: "Which speech engine should dictation use?", question: "Which speech engine should dictation use?", options: [{ letter: "A", label: "Local engine" }, { letter: "B", label: "Hosted engine" }], recommend: "A" }, "work-around", clock);
  return w;
};

test("a joined ask is several asks; a single ask, a pointer and a done line are one", () => {
  assert.deepEqual(joinedAsks("Pick the speech engine; add the two app scopes"), ["Pick the speech engine", "add the two app scopes"]);
  assert.deepEqual(joinedAsks("Merge the docs PR + rotate the staging key"), ["Merge the docs PR", "rotate the staging key"]);
  assert.deepEqual(joinedAsks("Approve the plan, then sign in to the dashboard"), ["Approve the plan", "sign in to the dashboard"]);
  assert.deepEqual(joinedAsks("Two things: 1) pick the engine 2) add the scopes"), ["pick the engine", "add the scopes"]);
  assert.equal(joinedAsks("Merge the docs PR once checks pass").length, 1);
  assert.equal(joinedAsks("Q3; see notes").length, 1, "a part needs two words to be an ask");
  assert.equal(joinedAsks("Nothing needed. Shipped the export; tests pass.", "done").length, 1, "done reports, it doesn't ask");
});

test("needs_you refuses a joined ask and says how to give each its own item", () => {
  assert.throws(() => validateNeedsYou({ ask: "Pick the speech engine; add the two app scopes", kind: "decision", questions: ["Q1"] } as never, noPr),
    (e: Error) => /One ask per needs_you/.test(e.message) && /update_obligation status=blocked need=action/.test(e.message));
  assert.throws(() => validateNeedsYou({ ask: "Merge the docs PR + rotate the staging key", kind: "action" } as never, noPr), /One ask per needs_you/);
  assert.doesNotThrow(() => validateNeedsYou({ ask: "Nothing needed. Shipped the export; tests pass.", kind: "done" } as never, noPr));
  assert.doesNotThrow(() => validateNeedsYou({ ask: "Merge the docs PR once checks pass", kind: "action" } as never, noPr));
});

test("needs_you with questions takes no context: a question card shows only that question", () => {
  assert.throws(() => validateNeedsYou({ ask: "Pick the speech engine", kind: "decision", questions: ["Q1"], context: "Also add the two app scopes, then sign in again." } as never, noPr),
    (e: Error) => /never this call's context/.test(e.message));
  assert.doesNotThrow(() => validateNeedsYou({ ask: "Pick the speech engine", kind: "decision", questions: ["Q1"] } as never, noPr));
});

test("a question card never carries a brief's words, on any surface's list", () => {
  const w = asked();
  const q = w.questions[0];
  const items = needsYou(w, clock);
  const brief = { questionIds: [q.id], kind: "decision", source: "agent" };
  const block = needsYouBlock(items, brief, w.questions);
  for (const c of block.cards) assert.ok(!(c.kind === "question" && "brief" in c), "a question card has no brief flag");
  for (const e of needsEntries(items, { permissions: 0, brief, questions: w.questions })) assert.ok(!(e.kind === "item" && e.withBrief), "no index row carries the agent's brief");
  assert.equal(carriesBriefWords({ kind: "question" }, { source: "followup" }), false);
  assert.equal(carriesBriefWords({ kind: "send" }, { source: "agent" }), false);
  assert.equal(carriesBriefWords({ kind: "send" }, { source: "followup" }), true);
  assert.deepEqual(violations(w, clock).filter(v => v.id === "one-needs-you-item-per-ask"), []);
});

test("a decision needs_you writes is its own question, with the call's context as that question's own background", () => {
  const w = workspace({ prs: [] });
  const r = needsYouQuestions(w, MAIN, { kind: "decision", ask: "Pick the export layout", context: "The wide layout needs a new font.", decisions: [{ question: "Which export layout?", options: [{ label: "Wide" }, { label: "Narrow" }], recommend: 0 }] }, "work-around", clock, null);
  const q = w.questions.find(x => x.id === r.createdIds[0])!;
  assert.equal(q.background, "The wide layout needs a new font.");
});

test("no surface joins separate asks into one card or one line", () => {
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.doesNotMatch(src("client/needs-you.tsx"), /context=\{card\.brief/, "the panel's question card takes no brief context");
  assert.doesNotMatch(src("client/view-r.tsx"), /n\.kind === "question"\) \{[^}]*briefWords/, "the reader's question card takes no brief words");
  assert.doesNotMatch(src("client/pill.tsx"), /app\.pill\.also/, "the pill lists other asks as rows, never one 'Also: A · B' line");
  assert.doesNotMatch(src("client/brief.tsx"), /Also, from the agent/, "a blocker's card never holds the agent's ask inside it");
});
