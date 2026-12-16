import test from "node:test";
import assert from "node:assert/strict";
import { AgentActions } from "../server/agent-actions";
import { AgentApprovals } from "../server/approvals";
import { rpcBridge } from "../server/rpc-bridge";
import { RPC_TOOLS } from "../server/agent-parity";
import { turnOnTools } from "../server/tools-turn-on";
import { approvalIdOf } from "../shared/approvals";
import { turnOnTargets, turnOnPatch, turnOnWords } from "../shared/tools-off";
import { turnOnToolsRpc } from "../shared/contracts";
import { until } from "./support/until";

/**
 * Invariant 918 (tools-turn-on-waits-for-a-person). 2026-12-16: a developer whose
 * agents got none of Follow-up's tools asked whether Follow-up could just fix it. It can, through Paseo's own config
 * API (the plugin SDK's `paseo.config.patch`, the call Paseo's Settings toggle makes), but only when a person presses
 * it: the developer's button runs it, and an agent's confirm only files an Approve/Decline row in Needs you.
 * All data here is invented.
 */

const AGENT = "agent-acme-7";
const HOST_OFF = { daemon: { tools: { enabled: false } } };
const PI_OFF = { agents: { providers: { pi: { paseoTools: { enabled: false } } } } };

function paseo(config: unknown) {
  const patches: unknown[] = [];
  let now = structuredClone(config) as any;
  return {
    patches,
    deps: {
      config: async () => now,
      patch: async (p: any) => {
        patches.push(p);
        // Paseo's own merge (daemon-config-store.ts deepMerge), mapped back to the file's shape.
        if (p.tools) now = { ...now, daemon: { ...now?.daemon, tools: { ...now?.daemon?.tools, ...p.tools } } };
        for (const [id, v] of Object.entries(p.providers ?? {})) now = { ...now, agents: { ...now?.agents, providers: { ...now?.agents?.providers, [id]: { ...now?.agents?.providers?.[id], ...(v as object), paseoTools: { ...now?.agents?.providers?.[id]?.paseoTools, ...(v as any).paseoTools } } } } };
        return { config: { tools: { enabled: now?.daemon?.tools?.enabled ?? true }, providers: Object.fromEntries(Object.entries(now?.agents?.providers ?? {}).map(([k, v]: [string, any]) => [k, { paseoTools: v.paseoTools }])) } };
      },
    },
  };
}

test("a Turn on is offered only for an explicit off in Paseo's settings, never for a provider that can't take tools", () => {
  assert.deepEqual(turnOnTargets({ reasons: ["host"], sure: true }, HOST_OFF, "codex"), ["host"]);
  assert.deepEqual(turnOnTargets({ reasons: ["provider"], sure: true }, PI_OFF, "pi"), ["provider"]);
  assert.deepEqual(turnOnTargets({ reasons: ["host", "provider"], sure: true }, { ...HOST_OFF, ...PI_OFF }, "pi"), ["host", "provider"]);
  assert.deepEqual(turnOnTargets({ reasons: ["no-mcp"], sure: true }, {}, "pi"), [], "Pi without MCP: nothing a setting fixes");
  assert.deepEqual(turnOnTargets({ reasons: ["host", "provider", "daemon"], sure: false }, null, "pi"), [], "a guess never gets a button");
  assert.deepEqual(turnOnTargets({ reasons: ["host"], sure: true }, {}, "codex"), [], "already back on in Paseo: no button");
  assert.deepEqual(turnOnPatch(["host"], "codex"), { tools: { enabled: true } });
  assert.deepEqual(turnOnPatch(["provider"], "pi"), { providers: { pi: { paseoTools: { enabled: true } } } });
});

test("the confirm names a host-wide flip, and the result says to start a new agent", () => {
  const host = turnOnWords(["host"], "Codex");
  assert.match(host.confirm, /every provider on this host/);
  assert.match(host.done, /start a new agent/i);
  const pi = turnOnWords(["provider"], "Pi");
  assert.doesNotMatch(pi.confirm, /every provider/);
  assert.match(pi.confirm, /Pi/);
});

test("the developer's Turn on patches only what is off, reads it back, and says to start a new agent", async () => {
  const p = paseo({ ...HOST_OFF, ...PI_OFF });
  const out = await turnOnTools({ provider: "pi", turn_on: ["host", "provider"] }, p.deps);
  assert.deepEqual(p.patches, [{ tools: { enabled: true }, providers: { pi: { paseoTools: { enabled: true } } } }]);
  assert.deepEqual(out.changed, ["host", "provider"]);
  assert.match(out.text, /start a new agent/i);
  const again = await turnOnTools({ provider: "pi", turn_on: ["host", "provider"] }, p.deps);
  assert.equal(p.patches.length, 1, "already on: nothing is written again");
  assert.deepEqual(again.changed, []);
});

test("a Paseo that can't change its settings from a plugin says where to click instead", async () => {
  await assert.rejects(turnOnTools({ provider: "codex", turn_on: ["host"] }, { config: async () => HOST_OFF, patch: null }), /Settings → this host → Agent tools → Enable tools/);
});

// The hard rule: an agent can plan it, never confirm it. Its confirm files a Needs-you row; only a person's Approve runs it.
test("an agent's plan and its own confirm change nothing; only the developer's Approve turns the tools on", async () => {
  const p = paseo(HOST_OFF);
  const handlers = new Map<string, { input: { parseAsync(i: unknown): Promise<unknown> }; run: (i: any, c: any) => unknown }>([
    ["follow.agent-settings", { input: { parseAsync: async i => i }, run: () => ({ toolsOff: [] }) }],
    [turnOnToolsRpc.name, { input: { parseAsync: i => turnOnToolsRpc.input.parseAsync(i) }, run: (i: any) => turnOnTools(i, p.deps) }],
  ]);
  const bridge = rpcBridge(handlers as never, () => ({}));
  const approvals = new AgentApprovals({ run: bridge.callApproved });
  const actions = new AgentActions({
    store: { snapshot: async () => ({ version: 1, workspaces: [] }) }, inbox: { noteAction: async () => undefined },
    rpc: bridge, approvals, agentTitle: async () => "Setup helper",
  } as never);
  assert.ok(RPC_TOOLS.some(t => t.name === "turn_on_paseo_tools" && t.kind === "planned"));
  const args = { provider: "codex", turn_on: ["host"] };
  const plan = await actions.run(AGENT, "turn_on_paseo_tools" as never, args) as { planId: string; needsApproval?: string };
  assert.match(String(plan.needsApproval), /every provider on this host/, "the plan says it is host-wide");
  const out = await actions.run(AGENT, "turn_on_paseo_tools" as never, { confirm: true, planId: plan.planId }) as { ran: boolean };
  assert.equal(out.ran, false);
  assert.deepEqual(p.patches, [], "the agent's own confirm never changes Paseo's settings");
  await assert.rejects(bridge.call(turnOnToolsRpc.name, args, { kind: "agent", agentId: AGENT, title: null }), /approval/, "nor does a direct call");
  const rows = approvals.rows();
  assert.equal(rows.length, 1, "one Needs-you row for a person to press");
  assert.match(rows[0]!.title, /every provider on this host\?$/);
  const id = approvalIdOf(rows[0]!)!;
  await assert.rejects(approvals.act(id, "approve", { kind: "agent", agentId: AGENT, title: null }), /Only the developer/, "an agent can't approve its own plan");
  assert.deepEqual(p.patches, []);
  await approvals.act(id, "approve", { kind: "developer" });
  await until(() => p.patches.length > 0, "the approved change");
  assert.deepEqual(p.patches, [{ tools: { enabled: true } }]);
});
