import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import * as bridge from "../shared/agent-text.mjs";
import { INSTRUCTIONS_TOOL, withSystemPrompt, type PromptDeps } from "../server/session-prompt";
import { SessionCapabilities, withoutCapabilities } from "../server/session-capabilities";
import { blockedTools, blockedToolsNote, openCapabilities, providerNotes } from "../shared/provider-support";
import { tempDir, trackPersistence } from "./support/store-temp-dir";

// paseo-says-what-a-session-takes: on Paseo 0.21+ each session's own capabilities (agent.open.before
// request.capabilities) decide how Follow-up's instructions reach it and which of its tools the developer's Paseo tool
// policy blocks; ACP_PROVIDERS and the host checks are only the fallback for a host that sends none. The capabilities
// are never returned changed.

const ROOT = { FOLLOW_UP_TOOLS: "native", FOLLOW_UP_ROOT: "1", FOLLOW_UP_WAIT: "1" };
const caps = (over: Partial<{ tools: boolean; disabledTools: string[]; appendSystemPrompt: boolean; mcpServers: boolean }> = {}) =>
  Object.freeze({ tools: true, disabledTools: Object.freeze([] as string[]), appendSystemPrompt: true, mcpServers: true, ...over });
const open = (provider: string, capabilities?: object) => ({ agentId: "a1", provider, purpose: "interactive", env: { ...ROOT }, tools: [] as AgentToolDefinition[], ...(capabilities ? { capabilities } : {}) });
/** An older host's answers: 0.17+ takes a system prompt (host), Claude takes it. A 0.21 open never asks the host. */
const deps = (host = true, pending?: PromptDeps["pending"]): PromptDeps => ({ hostSupports: async () => host, providerSupports: async () => true, bridge: async () => bridge, ...(pending ? { pending } : {}) });
const toolNames = (r: { tools?: { name: string }[] }) => (r.tools ?? []).map(t => t.name);

test("an older host sends no capabilities: the ACP list and the host check decide, as before", async () => {
  assert.equal(openCapabilities({}), null);
  assert.equal(openCapabilities({ capabilities: { tools: "yes" } }), null);
  // copilot is in ACP_PROVIDERS: its instructions come from the tool.
  const acp = await withSystemPrompt(open("copilot"), deps());
  assert.deepEqual(toolNames(acp), [INSTRUCTIONS_TOOL]);
  assert.equal(acp.appendSystemPrompt, undefined);
  // opencode isn't: the system prompt carries them.
  const plain = await withSystemPrompt(open("opencode"), deps());
  assert.deepEqual(toolNames(plain), []);
  assert.equal(plain.appendSystemPrompt?.length, 1);
});

test("Paseo 0.21: the session's appendSystemPrompt decides, whatever the list says", async () => {
  // An ACP-listed provider whose session takes a system prompt gets it there, no tool.
  const takes = await withSystemPrompt(open("copilot", caps()), deps(false));
  assert.deepEqual(toolNames(takes), []);
  assert.equal(takes.appendSystemPrompt?.length, 1, "0.21 implies a host that takes a system prompt");
  // A provider off the list whose session doesn't take one reads them from the tool.
  const tool = await withSystemPrompt(open("my-acp-agent", caps({ appendSystemPrompt: false })), deps());
  assert.deepEqual(toolNames(tool), [INSTRUCTIONS_TOOL]);
  assert.equal(tool.appendSystemPrompt, undefined);
});

test("Paseo 0.21: no plugin tools and no system prompt: the first turn-end message carries the instructions", async () => {
  const pending: string[] = [];
  const request = open("my-acp-agent", caps({ appendSystemPrompt: false, tools: false }));
  const r = await withSystemPrompt(request, deps(true, (_id, text) => pending.push(text)), { ours: ["needs_you", "wait_start"] });
  assert.deepEqual(toolNames(r), []);
  assert.equal(pending.length, 1);
  assert.match(pending[0], /none of Follow-up's tools/);
  // The instructions tool itself blocked by the policy: the same.
  const blocked: string[] = [];
  await withSystemPrompt(open("my-acp-agent", caps({ appendSystemPrompt: false, disabledTools: [INSTRUCTIONS_TOOL] })), deps(true, (_id, text) => blocked.push(text)));
  assert.equal(blocked.length, 1);
});

test("Paseo 0.21: a tool policy that blocks Follow-up's tools is said plainly to the agent", async () => {
  const r = await withSystemPrompt(open("claude", caps({ disabledTools: ["needs_you", "speak", "other_plugin_tool"] })), deps(), { ours: ["needs_you", "wait_start"] });
  const prompt = (r.appendSystemPrompt ?? []).join("\n\n");
  assert.match(prompt, /Paseo's tool policy blocks these Follow-up tools in this session: needs_you\./);
  assert.doesNotMatch(prompt, /other_plugin_tool/, "only Follow-up's own tools are named");
  // On an ACP session the instructions tool carries the line instead.
  const acp = await withSystemPrompt(open("my-acp-agent", caps({ appendSystemPrompt: false, disabledTools: ["needs_you"] })), deps(), { ours: ["needs_you"] });
  const text = (acp.tools ?? []).find(t => t.name === INSTRUCTIONS_TOOL)!;
  assert.match(JSON.stringify(await text.execute({} as never, {} as never)), /blocks these Follow-up tools in this session: needs_you/);
  // Nothing blocked: no line.
  const none = await withSystemPrompt(open("claude", caps()), deps(), { ours: ["needs_you"] });
  assert.doesNotMatch((none.appendSystemPrompt ?? []).join(""), /tool policy/);
  // An older host: nothing to say, nothing said.
  const old = await withSystemPrompt(open("claude"), deps(), { ours: ["needs_you"] });
  assert.doesNotMatch((old.appendSystemPrompt ?? []).join(""), /tool policy/);
});

test("capabilities never leave the hook changed: the result carries none", async () => {
  const c = caps({ disabledTools: ["needs_you"] });
  const r = withoutCapabilities(await withSystemPrompt(open("claude", c), deps(), { ours: ["needs_you"] }));
  assert.equal("capabilities" in r, false);
  assert.deepEqual(c.disabledTools, ["needs_you"], "the request's own object is untouched");
  // An older host's result has none to drop.
  const old = withoutCapabilities({ agentId: "a1" } as { agentId: string; capabilities?: unknown });
  assert.deepEqual(old, { agentId: "a1" });
});

test("Settings → Agents and agent_settings say which provider's policy blocks Follow-up's tools", async t => {
  const dir = await tempDir(t, "open-caps-");
  const file = join(dir, "provider-capabilities.json");
  const seen = trackPersistence(dir, new SessionCapabilities(file, () => 1000));
  // No session seen yet: the config/list fallback, nothing blocked.
  assert.deepEqual(seen.row("copilot", null), { acp: true });
  assert.deepEqual(seen.row("codex", null), { acp: false });
  seen.record("codex", { capabilities: caps({ disabledTools: ["needs_you", "follow_show_card"] }) }, ["needs_you", "follow_show_card", "wait_start"]);
  seen.record("copilot", { capabilities: caps() }, ["needs_you"]);
  seen.record("pi", { capabilities: caps({ tools: false }) }, ["needs_you"]);
  seen.record("opencode", {}, ["needs_you"]); // an older host: nothing recorded
  assert.deepEqual(seen.row("codex", null), { acp: false, blockedTools: ["needs_you", "follow_show_card"] });
  assert.deepEqual(seen.row("copilot", null), { acp: false }, "its session took the system prompt");
  // No config and the default caps (mcpServers true): only the candidates Follow-up couldn't rule out (tools-blocked-says-why).
  const unsure = { reasons: ["host", "provider", "daemon"], sure: false };
  assert.deepEqual(seen.row("pi", null), { acp: false, blockedTools: "all", toolsWhy: unsure });
  assert.equal(seen.get("opencode"), null);
  // A session Follow-up gave no tools keeps the provider's earlier answer.
  seen.record("codex", { capabilities: caps() }, []);
  assert.deepEqual(seen.row("codex", null).blockedTools, ["needs_you", "follow_show_card"]);
  // Kept across a worker restart.
  await seen.flush();
  assert.deepEqual(trackPersistence(dir, new SessionCapabilities(file, () => 2000)).row("pi", null), { acp: false, blockedTools: "all", toolsWhy: unsure });

  const providers = ["codex", "pi", "copilot"].map(id => ({ id, label: id === "pi" ? "Pi" : id === "codex" ? "Codex" : "Copilot", available: true, reason: null, ...seen.row(id, null) }));
  const notes = providerNotes(providers, "claude");
  assert.ok(notes.includes(blockedToolsNote("Codex", ["needs_you", "follow_show_card"])!));
  assert.ok(notes.some(l => /^Agents on Pi get none of Follow-up's tools/.test(l)));
  assert.ok(!notes.some(l => /Copilot reads Follow-up's instructions from a tool/.test(l)), "Copilot's session took the system prompt");
});

test("blockedTools: only Follow-up's own tools, all of them when the session gets no plugin tools", () => {
  assert.deepEqual(blockedTools(null, ["a"]), []);
  assert.deepEqual(blockedTools(openCapabilities({ capabilities: caps({ disabledTools: ["b", "x"] }) }), ["a", "b"]), ["b"]);
  assert.equal(blockedTools(openCapabilities({ capabilities: caps({ tools: false }) }), ["a"]), "all");
  assert.deepEqual(blockedTools(openCapabilities({ capabilities: caps({ tools: false }) }), []), []);
});
