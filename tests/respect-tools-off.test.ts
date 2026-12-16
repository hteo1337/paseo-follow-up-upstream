import test from "node:test";
import assert from "node:assert/strict";
import * as native from "../server/native-tools";
import { waitStatus } from "../server/wait";

// an-explicit-off-is-respected: a host whose Enable tools is explicitly off (daemon.tools.enabled: false) or a provider
// whose Paseo tools are explicitly off (agents.providers.<id>.paseoTools.enabled: false) gets none of Follow-up's tools,
// neither native nor the stdio bridge. Unset or default settings keep today's delivery, the stdio fallback included.

const request = { provider: "claude", tools: [] as unknown[] };
const delivery = (config: unknown, r: { provider: string; tools?: unknown } = request) =>
  (native as unknown as { toolDelivery?: (r: unknown, c: unknown) => string }).toolDelivery?.(r, config) ?? (native.nativeToolsAvailable(r as never, config as never) ? "native" : "stdio");

test("an explicit off gets no tools at all: no native tools and no stdio bridge", () => {
  assert.equal(delivery({ daemon: { tools: { enabled: false } } }), "off", "the host's Enable tools off");
  assert.equal(delivery({ agents: { providers: { claude: { paseoTools: { enabled: false } } } } }), "off", "the provider's Paseo tools off");
  assert.equal(delivery({ daemon: { tools: { enabled: false } } }, { provider: "claude" }), "off", "even on a host without request.tools");
});

test("unset or default settings keep today's delivery, the stdio fallback included", () => {
  assert.equal(delivery(null), "native");
  assert.equal(delivery({}), "native");
  assert.equal(delivery({ daemon: { tools: { enabled: true } } }), "native");
  assert.equal(delivery({}, { provider: "claude" }), "stdio", "Paseo 0.14 has no request.tools");
  // The legacy keys aren't the explicit switch the ruling names: they keep the stdio bridge, as before.
  assert.equal(delivery({ daemon: { mcp: { enabled: false } } }), "stdio");
  assert.equal(delivery({ daemon: { mcp: { injectIntoAgents: false } } }), "stdio");
  assert.equal(delivery({ agents: { providers: { claude: { paseoTools: { disabledTools: ["follow_needs_you"] } } } } }), "stdio");
  // Another provider's explicit off is that provider's alone.
  assert.equal(delivery({ agents: { providers: { codex: { paseoTools: { enabled: false } } } } }), "native");
});

test("Wait attaches nothing where the host's Enable tools is explicitly off", () => {
  assert.equal(waitStatus(true, { daemon: { tools: { enabled: false } } } as never).reason, "no-agent-tools");
  assert.equal(waitStatus(true, {}).active, true);
});

import { join } from "node:path";
import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import * as bridge from "../shared/agent-text.mjs";
import { INSTRUCTIONS_TOOL, withSystemPrompt, type PromptDeps } from "../server/session-prompt";
import { SessionCapabilities } from "../server/session-capabilities";
import { toolsOffText } from "../shared/provider-support";
import { tempDir, trackPersistence } from "./support/store-temp-dir";

const caps = (over: Partial<{ tools: boolean; appendSystemPrompt: boolean; mcpServers: boolean }> = {}) => ({ tools: false, disabledTools: [], appendSystemPrompt: true, mcpServers: true, ...over });
const OFF = { FOLLOW_UP_TOOLS: "off", FOLLOW_UP_ROOT: "1" };
const deps = (config: unknown): PromptDeps => ({ hostSupports: async () => true, providerSupports: async () => true, bridge: async () => bridge, config: async () => config, label: (id: string) => id === "codex" ? "Codex" : id });
const hostOff = { daemon: { tools: { enabled: false } } };

test("an explicit off: the agent is told why with the click path to turn it on, and gets no instructions tool", async () => {
  const r = await withSystemPrompt({ agentId: "a1", provider: "codex", purpose: "interactive", env: { ...OFF }, tools: [] as AgentToolDefinition[], capabilities: caps() }, deps(hostOff), { ours: [] });
  const prompt = (r.appendSystemPrompt ?? []).join("\n\n");
  assert.match(prompt, /none of Follow-up's tools/);
  assert.ok(prompt.includes(toolsOffText({ reasons: ["host"], sure: true }, "codex", "Codex")));
  assert.match(prompt, /Settings → this host → Agent tools → Enable tools/);
  // An ACP agent reads instructions through a tool, which an explicit off doesn't offer: the turn-end message carries them.
  const pending: string[] = [];
  const acp = await withSystemPrompt({ agentId: "a2", provider: "my-acp-agent", purpose: "interactive", env: { ...OFF }, tools: [] as AgentToolDefinition[], capabilities: caps({ appendSystemPrompt: false }) }, { ...deps(hostOff), pending: (_id, text) => pending.push(text) }, { ours: [] });
  assert.ok(!(acp.tools ?? []).some(t => t.name === INSTRUCTIONS_TOOL));
  assert.equal(pending.length, 1);
  assert.match(pending[0], /Enable tools/);
});

test("an explicit off shows in Settings with why, though Follow-up attached nothing", async t => {
  const dir = await tempDir(t, "respect-off-");
  const seen = trackPersistence(dir, new SessionCapabilities(join(dir, "provider-capabilities.json"), () => 1000));
  seen.record("codex", { agentId: "a1", capabilities: caps() } as never, [], { agents: { providers: { codex: { paseoTools: { enabled: false } } } } }, { off: true });
  assert.deepEqual(seen.row("codex", null), { acp: false, blockedTools: "all", toolsWhy: { reasons: ["provider"], sure: true } });
  await seen.flush();
});
