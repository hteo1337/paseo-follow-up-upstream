// invariant 905, a-turn-s-questions-are-its-ask. An agent answered Follow-up's turn-end check by asking Q1 with
// ask_question and ended the turn without needs_you. The turn's brief fell back to "No ask stated" (source none), which
// never links questions, so the chat drew one collapsed line, "Finished · Waiting on your answer to Q1", instead of the
// question card. A turn that asked questions still open at its end now has them as its ask, as needs_you questions=[...]
// would: the brief links them and every surface (the chat card included) draws the question.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testStore, rm } from "./support/store-temp-dir";
import { quiesce } from "./support/queue";
import { briefCardAsk, briefCardShown, type PrState } from "../shared/brief";
import { needsYouBlock } from "../shared/needs-block";
import { needsYou } from "../shared/attention";
import type { Question } from "../shared/questions";
import type { Workspace } from "../shared/model";
import { askQuestion, turnQuestionsRecord } from "../server/questions";
import { Inbox, type AgentInfo, type Directory } from "../server/inbox";
import { askedPointLine } from "../shared/agent-text.mjs";
import { workspace } from "./fixtures";
import { violations } from "../shared/status-invariants";

const T0 = Date.parse("2026-11-08T10:00:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const q = (id: string, askedMin: number, patch: Partial<Question> = {}): Question => ({ id, title: `Retry policy for the importer ${id}`, question: `How should the importer retry a failed batch (${id})?`,
  options: [{ letter: "A", label: "Three quick retries", consequence: null }, { letter: "B", label: "Back off for an hour", consequence: null }], recommend: "A", big: null, background: null, links: [],
  prKey: null, taskId: null, taskRevision: null, askedBy: "main", askedAt: at(askedMin), mode: "work-around", answer: null, closed: null, via: "ask", ...patch } as Question);
const ws = (questions: Question[]) => workspace({ id: "w1", title: "example-app", mainAgentId: "main", prs: [], questions });

test("turnQuestionsRecord: only this agent's questions asked in the turn and still open", () => {
  const w = ws([q("Q1", 5), q("Q2", -30), q("Q3", 6, { askedBy: "helper" }), q("Q4", 7, { answer: { choice: "A", at: at(8), by: "developer" } } as unknown as Partial<Question>)]);
  const r = turnQuestionsRecord(w, "main", T0, T0 + 600_000, T0 + 600_000, "t2")!;
  assert.deepEqual(r.questionIds, ["Q1"], "Q2 is older than the turn, Q3 another agent's, Q4 answered");
  assert.equal(r.call.kind, "decision");
  assert.equal(r.call.ask, "Retry policy for the importer Q1", "named by its question (one-ask-one-title)");
  assert.equal(r.call.decisions?.[0]?.question, "How should the importer retry a failed batch (Q1)?");
  assert.equal(turnQuestionsRecord(ws([q("Q2", -30)]), "main", T0, T0, T0, "t2"), null, "no question from the turn: no ask");
});

const agent = (id: string): AgentInfo => ({ id, workspaceId: "w1", parentAgentId: null, title: "Main", status: "idle", archivedAt: null, updatedAt: at(0), lastUserMessageAt: null, requiresAttention: false, attentionReason: null });
async function service(w: Workspace, o: { pr?: PrState | null } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "turn-questions-"));
  let clock = T0;
  const directory: Directory = {
    async agents() { return [agent("main")]; }, async workspaces() { return [{ id: "w1", name: "example-app" }]; },
    async agent(id) { return id === "main" ? agent("main") : null; }, async tail() { return []; }, async clearAttention() {},
  };
  const inbox: Inbox = testStore(Inbox, dir, {
    enabled: async () => ({ enable_inbox: true, enable_inbox_pr_closed: true }), directory,
    sources: { ledger: async () => (await inbox.store.snapshot()).ledger, defer: async () => false, session: async () => false, schedule: async () => false },
    guard: async () => null, graceMs: 5, settleMs: 40, settleStepMs: 5, now: () => clock,
    briefs: {
      async sink() {}, async call() { return null; }, async pr(_id, event) { return o.pr ? { ...o.pr, event: event ?? null } : null; }, async prs() { return o.pr ? [o.pr] : []; },
      async workspaceId() { return "w1"; },
      async turnQuestions(agentId, since, until, turnId) { return turnQuestionsRecord(w, agentId, since, until, T0 + 60_000, turnId); },
    },
  });
  await inbox.store.mutate(s => { s.importedAt = at(-60); s.lastSeen = at(-1); s.primedAt = at(-60); s.notifiedAt = at(-60); });
  return { inbox, tick: (ms: number) => { clock = ms; }, entry: async () => (await inbox.store.snapshot()).entries.main, done: async () => { await quiesce(inbox); await rm(dir, { recursive: true, force: true }); } };
}

test("a turn-end check's reply that asks a question and stops without needs_you draws the question card, not \"Waiting on your answer to Q1\"", async () => {
  const w = ws([]);
  const s = await service(w);
  await s.inbox.turnStarted({ id: "main", workspaceId: "w1", parentAgentId: null }, "t2");
  // The reply to the turn-end check: ask_question, then the turn ends with no needs_you call.
  const asked = askQuestion(w, "main", { title: "Retry policy for the importer", question: "How should the importer retry a failed batch?", options: [{ letter: "A", label: "Three quick retries" }, { letter: "B", label: "Back off for an hour" }], recommend: "A" }, "work-around", T0 + 30_000);
  assert.equal(asked.question.id, "Q1");
  s.tick(T0 + 60_000);
  await s.inbox.turnEnded({ id: "main", workspaceId: "w1", parentAgentId: null }, { kind: "completed" }, "t2");
  const e = await s.entry();
  assert.equal(e.brief?.source, "agent", "the turn's question is its ask, never the \"No ask stated\" fallback");
  assert.equal(e.brief?.kind, "decision");
  assert.deepEqual(e.brief?.questionIds, ["Q1"], "the brief links Q1, so the chat card draws it");
  const items = needsYou(w, T0 + 60_000);
  const row = (await s.inbox.list()).rows.find(r => r.agentId === "main")!;
  assert.ok(briefCardShown(e.brief, row, items.length), "the chat draws the brief's card, Q1's block in it");
  assert.ok(!/Waiting on your answer/.test(briefCardAsk(e.brief!, row, items)), "never the collapsed pointer line");
  assert.deepEqual(needsYouBlock(items, e.brief!, w.questions).cards.map(c => c.kind === "question" ? c.questionId : c.kind), ["Q1"], "Needs you shows Q1 once, in the brief's place");
  await s.done();
});

test("any fallback with the turn's open question takes it: a PR card the turn would otherwise get links Q1 too", async () => {
  const w = ws([]);
  const pr: PrState = { key: "example/app#42", number: 42, url: "https://example.invalid/pr/42", title: "Importer retries", facts: [], mergeable: false, event: "Review threads on #42" };
  const s = await service(w, { pr });
  await s.inbox.turnStarted({ id: "main", workspaceId: "w1", parentAgentId: null }, "t2");
  askQuestion(w, "main", { title: "Retry policy for the importer", question: "How should the importer retry a failed batch?", options: [{ letter: "A", label: "Three quick retries" }, { letter: "B", label: "Back off for an hour" }], recommend: "A" }, "work-around", T0 + 30_000);
  s.tick(T0 + 60_000);
  await s.inbox.turnEnded({ id: "main", workspaceId: "w1", parentAgentId: null }, { kind: "completed" }, "t2");
  const e = await s.entry();
  assert.equal(e.brief?.source, "agent"); assert.deepEqual(e.brief?.questionIds, ["Q1"]);
  await s.done();
});

test("a turn that asked nothing keeps the honest fallback", async () => {
  const s = await service(ws([q("Q2", -30)]));
  await s.inbox.turnStarted({ id: "main", workspaceId: "w1", parentAgentId: null }, "t2");
  s.tick(T0 + 60_000);
  await s.inbox.turnEnded({ id: "main", workspaceId: "w1", parentAgentId: null }, { kind: "completed" }, "t2");
  assert.equal((await s.entry()).brief?.source, "none", "an older open question already has its own brief");
  await s.done();
});

test("ask_question's reply for a new question says how to point at it, as the duplicate reply does", () => {
  const w = ws([]);
  const r = askQuestion(w, "main", { title: "Retry policy", question: "How should the importer retry?", options: [{ letter: "A", label: "Quick" }, { letter: "B", label: "Slow" }], recommend: "A" }, "work-around", T0);
  assert.ok(r.instruction.includes(askedPointLine("Q1")));
  assert.match(r.instruction, /needs_you questions=\["Q1"\]/);
});

test("a later turn's question is never the ended turn's ask, even when it starts before the brief's reads finish", async () => {
  const w = ws([]);
  const s = await service(w);
  await s.inbox.turnStarted({ id: "main", workspaceId: "w1", parentAgentId: null }, "t1");
  s.tick(T0 + 60_000);
  // T1 ends asking nothing; T2 starts and asks Q1 while T1's brief still waits on its source reads.
  const ended = s.inbox.turnEnded({ id: "main", workspaceId: "w1", parentAgentId: null }, { kind: "completed" }, "t1");
  s.tick(T0 + 90_000);
  askQuestion(w, "main", { title: "Retry policy for the importer", question: "How should the importer retry a failed batch?", options: [{ letter: "A", label: "Three quick retries" }, { letter: "B", label: "Back off for an hour" }], recommend: "A" }, "work-around", T0 + 90_000);
  await ended;
  const e = await s.entry();
  assert.equal(e.brief?.source, "none", "T1 asked nothing: Q1 is T2's ask");
  assert.deepEqual(e.brief?.questionIds ?? [], []);
  assert.deepEqual(turnQuestionsRecord(w, "main", T0, T0 + 60_000, T0 + 90_000, "t1"), null, "a question asked after the turn's end isn't the turn's");
  assert.deepEqual(turnQuestionsRecord(w, "main", T0, T0 + 90_000, T0 + 90_000, "t1")?.questionIds, ["Q1"], "one asked at the end still is");
  await s.done();
});

test("an archived or untracked workspace with open questions breaks no Needs-you block invariant: it lists nothing on purpose", () => {
  const ids = ["one-ask-one-item", "a-pointer-ask-is-its-question", "a-turn-s-questions-are-its-ask"];
  const open = [q("Q1", 5), q("Q2", 6, { via: "task", taskId: "o1", taskRevision: 1, need: "decision" } as Partial<Question>)];
  const task = { id: "o1", title: "Pick a retry policy", ask: "How should the importer retry a failed batch (Q2)?", status: "blocked" } as unknown as Workspace["obligations"][number];
  for (const patch of [{ archived: true }, { enable_tracking: false }]) {
    const w = workspace({ id: "w1", title: "example-app", mainAgentId: "main", prs: [], questions: open, obligations: [task], ...patch });
    assert.deepEqual(violations(w, T0 + 600_000).filter(v => ids.includes(v.id)), [], JSON.stringify(patch));
  }
  // The control: the same workspace, shown, holds every one of them.
  assert.deepEqual(violations(workspace({ id: "w1", title: "example-app", mainAgentId: "main", prs: [], questions: open, obligations: [task] }), T0 + 600_000).filter(v => ids.includes(v.id)), []);
});
