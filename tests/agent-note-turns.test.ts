import test from "node:test";
import assert from "node:assert/strict";
import { foldTurn } from "../shared/turn";

/**
 * a-note-from-another-agent-is-its-own-turn. 2026-12-16, the #886 renders: a main agent that got 13 notes from its area
 * agent showed one Chat section running every reply together ("come in.Noted; folding it into the plan.Noted; …").
 * Paseo's live timeline projects another agent's note as an `agent_message` tool call; the Chat section read only the
 * marked user-message shape, so the note was no row, started no turn, and the replies on either side were joined.
 */
const dev = { type: "user_message", text: "Split the checkout rework by area." };
const reply = (text: string) => ({ type: "assistant_message", text });
const projected = (text: string, n: number) => ({ type: "tool_call", callId: `paseo-agent-message:m${n}`, name: "agent_message", status: "completed", agentMessage: { event: "message", sender: { id: "pay", title: "Payment step" }, text } });
const marked = (text: string, n: number) => ({ type: "user_message", text: `${text}\n\n<paseo-message kind="agent-message" message-id="m${n}" source-agent-id="pay" source-agent-title="Payment step" length="${text.length}"/>` });

for (const [shape, note] of [["projected (Paseo's live timeline)", projected], ["marked (a user message with Paseo's marker)", marked]] as const) {
  test(`a-note-from-another-agent-is-its-own-turn: ${shape}: the note is a 'From' row that starts the turn`, () => {
    const items = [dev, reply("Started an agent per area."), note("The card form validates on blur now.", 1), reply("Noted."), note("Saved cards load from the vault.", 2), reply("Noted again.")];
    assert.deepEqual(foldTurn(items as never, false).rows, [
      { kind: "message", from: "From Payment step", text: "Saved cards load from the vault." },
      { kind: "reply", text: "Noted again." },
    ]);
    // Reading back two turns: each note opens its own, and no reply is joined to another.
    assert.deepEqual(foldTurn(items as never, false, { turns: 2, full: true }).rows.map(r => r.kind === "reply" ? r.text : `${r.kind}`), ["message", "Noted.", "message", "Noted again."]);
  });
}

test("a-note-from-another-agent-is-its-own-turn: streamed chunks of one reply are still joined", () => {
  assert.deepEqual(foldTurn([dev, reply("Started an agent "), reply("per area.")] as never, false).rows, [{ kind: "you", text: dev.text }, { kind: "reply", text: "Started an agent per area." }]);
});

test("a-note-from-another-agent-is-its-own-turn: one recogniser (shared/message-sender.ts isAgentNote), no copies", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const files: string[] = [];
  const walk = async (dir: string) => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) await walk(p); else if (/\.(ts|tsx|mjs)$/.test(e.name) && !/-source\.ts$/.test(e.name)) files.push(p); } };
  for (const d of ["shared", "server", "client"]) await walk(d);
  files.push("index.server.ts", "index.client.tsx");
  const copies: string[] = [];
  for (const f of files) if (f !== join("shared", "message-sender.ts") && /paseo-agent-message:/.test(await readFile(f, "utf8"))) copies.push(f);
  assert.deepEqual(copies, [], "recognise a projected agent note with isAgentNote, not another copy of its shape");
});
