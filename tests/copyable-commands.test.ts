// Every fenced block RichText draws has Copy (tests/markdown.test.ts); an agent's command for the developer has its
// own field since invariant 1001 (tests/open-in-terminal.test.ts). And the sidebar sync comes
// before the final reply, with needs_you, so the turn-end hold rarely continues the turn after it (the hold stays).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as text from "../shared/agent-text.mjs";
import { turnEndDecision } from "../shared/turn-checks.mjs";

const root = join(import.meta.dirname, "..");

test("needs_you says where a command goes: its own one-line field (invariant 1001), not a ```sh block", async () => {
  assert.match(text.needsYouInstruction, /to run: command\)/);
  assert.doesNotMatch(text.needsYouInstruction, /```sh block in context/);
  const mcp = await readFile(join(root, "server/mcp.mjs"), "utf8");
  assert.match(mcp.split("\n").find(l => l.includes('["needs_you",'))!, /\bcommand: \{/, "needs_you's command field");
});

test("the workspace text asks for sync_workspace before the final reply", () => {
  for (const contributor of [false]) {
    const t = text.workspaceText({ contributor, workflow: undefined, native: true, clientEntry: "x", bridge: "y" });
    if (!contributor) assert.match(t, /Before your final reply after changes, sync the sidebar: (?:follow_)?sync_workspace/);
  }
});

test("the sync hold stays: needs_you doesn't excuse an unsynced change", () => {
  const f = { role: "main", root: true, changed: true, synced: false, bookkeeping: false, needsYouCalled: true, nudgeOn: true, trigger: "hook", developerTurn: true, now: 0 };
  assert.equal(turnEndDecision(f as never).sync, true);
});
