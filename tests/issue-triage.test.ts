import { test } from "node:test";
import assert from "node:assert/strict";
import { DECISION, DECISION_ORDER, canUndo, decisionOfKey, issueNumberOf, likelyDuplicates, nextAfter, TRIAGE_UNDO_MS } from "../shared/issue-triage";

test("one plain key per decision, none the list walk uses", () => {
  const keys = DECISION_ORDER.map(d => DECISION[d].key);
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.ok(!["J", "K", "O", "G", "S", "X", "U"].includes(k), k);
  assert.equal(decisionOfKey({ key: "n" }), "not_planned");
  assert.equal(decisionOfKey({ key: "n", metaKey: true }), null);
  assert.equal(decisionOfKey({ key: "Enter" }), null);
});

test("the next issue is the one below, else above, skipping decided ones", () => {
  assert.equal(nextAfter([5, 4, 3, 2], 4, new Set([3])), 2);
  assert.equal(nextAfter([5, 4, 3], 3, new Set()), 4);
  assert.equal(nextAfter([5], 5, new Set()), null);
});

test("duplicate input takes a number or this repository's issue link only", () => {
  assert.equal(issueNumberOf("#12", "example/app"), 12);
  assert.equal(issueNumberOf("https://github.com/example/app/issues/7", "example/app"), 7);
  assert.equal(issueNumberOf("https://github.com/other/app/issues/7", "example/app"), null);
  assert.equal(issueNumberOf("twelve", "example/app"), null);
});

test("looks-alike ranks shared title words and never offers the issue itself", () => {
  const out = likelyDuplicates({ number: 3, title: "Webhook retries hammer the endpoint" }, [
    { number: 3, title: "Webhook retries hammer the endpoint", createdAt: 3 },
    { number: 2, title: "Retries on webhook 5xx don't back off", createdAt: 2 },
    { number: 1, title: "Export to CSV", createdAt: 1 },
  ]);
  assert.deepEqual(out.map(o => o.number), [2]);
});

test("Undo is offered inside its window, once", () => {
  const r = { repo: "example/app", number: 1, title: "x", decision: "not_planned" as const, at: 0, by: "developer" as const, state: "done" as const };
  assert.ok(canUndo(r, TRIAGE_UNDO_MS - 1));
  assert.ok(!canUndo(r, TRIAGE_UNDO_MS));
  assert.ok(!canUndo({ ...r, undone: 5 }, 10));
});

test("looks-alike stays quiet on a single shared word (Q324: an importer bug offered for a CSV export bug)", () => {
  const out = likelyDuplicates({ number: 7417, title: "Export to CSV drops the last row" }, [
    { number: 7411, title: "Old v1 importer fails on new export files", createdAt: 1 },
  ]);
  assert.deepEqual(out, []);
  const hit = likelyDuplicates({ number: 7418, title: "Webhook retries hammer the endpoint after a 5xx" }, [
    { number: 7416, title: "Retries on webhook 5xx don't back off", createdAt: 1 },
  ]);
  assert.deepEqual(hit.map(o => o.number), [7416]);
});
