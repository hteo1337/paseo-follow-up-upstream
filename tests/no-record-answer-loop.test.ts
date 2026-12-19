// no-record-answer-loop (AGENTS.md invariant 432). A turn-end check names the card the developer wrote to ("card") only
// while that card can still take record_answer: a turn that called needs_you replaced it, and a card that no longer
// asks (done, the fallback, settled) has nothing to record. Otherwise the agent obeys, record_answer refuses ("You have
// no open card to record an answer on"), and the check's own turn ends without needs_you, leaves a new fallback card,
// and the next message starts it again (2026-12-13, an outside report). The inbox halves are in tests/brief.test.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { turnEndDecision } from "../shared/turn-checks.mjs";
// @ts-expect-error plain JS hook, generated into hook-source.ts
import { stopDecision } from "../server/agent-hook.mjs";
import { turnEndCheck } from "../server/turn-end";
import { stillOpenAfterReply } from "../server/replied-open";

const T0 = Date.parse("2026-12-01T09:00:00.000Z");
const base = { trigger: "event" as const, role: "main" as const, root: true, nudgeOn: true, changed: false, synced: false, needsYouCalled: false, askedElsewhere: false, bookkeeping: false, developerTurn: true, due: [], receipt: {}, now: T0 };

test("a turn that called needs_you replaced the card: \"card\" is not named, stored questions still are", () => {
  assert.deepEqual(turnEndDecision({ ...base, needsYouCalled: true, stillOpen: ["card"] }).stillOpen, []);
  assert.equal(turnEndDecision({ ...base, needsYouCalled: true, stillOpen: ["card"] }).any, false, "nothing to say at all");
  assert.deepEqual(turnEndDecision({ ...base, needsYouCalled: true, stillOpen: ["Q31", "card"] }).stillOpen, ["Q31"], "invariant 280 keeps naming open questions");
  assert.deepEqual(turnEndDecision({ ...base, needsYouCalled: false, stillOpen: ["card"] }).stillOpen, ["card"], "the card stands while the turn didn't replace it");
});

test("the turn-end event and the Stop hook say the same", () => {
  const items = [{ type: "user_message", text: "Thanks, that settles the banner" }, { type: "assistant_message", text: "Done." }];
  const r = turnEndCheck({ provider: "opencode", entry: { role: "main", workspaceId: "w-acme" }, items, startedAt: T0, syncedAt: null, needsYouAt: T0 + 1, nudge: true, receipt: {}, now: T0 + 60_000, stillOpen: ["card"] });
  assert.equal(r.text, null, "event: no record_answer line after needs_you");
  const hook = stopDecision({ workspace: { id: "w-acme" }, contributor: false, root: true, brief: { enable_inbox: true, enable_brief_nudge: true }, agentId: "a1",
    turn: { startedAt: T0 }, synced: null, called: { at: T0 + 1 }, due: [], receipt: {}, now: T0 + 60_000, replied: { at: T0, ids: ["card"] } });
  assert.deepEqual(hook.stillOpen, [], "hook: the same");
});

test("\"card\" applies only while the live card still takes record_answer", () => {
  const note = { at: T0, ids: ["card"] };
  assert.deepEqual(stillOpenAfterReply(note, T0, [], [], true), ["card"]);
  assert.deepEqual(stillOpenAfterReply(note, T0, [], [], false), [], "done, the fallback or settled: nothing to record");
  assert.deepEqual(stillOpenAfterReply({ at: T0, ids: ["Q4", "card"] }, T0, [{ id: "Q4" }], [], false), ["Q4"]);
});

test("the reported loop, end to end on the decisions: one round and it stops", () => {
  // Round 1: the developer wrote after a turn that stated nothing (no card noted: tests/brief.test.ts), the agent
  // answered with needs_you done. Nothing to record, so no check turn, so no new fallback card, so no round 2.
  const d = turnEndDecision({ ...base, needsYouCalled: true, stillOpen: stillOpenAfterReply({ at: T0, ids: ["card"] }, T0, [], [], false) });
  assert.equal(d.any, false);
});
