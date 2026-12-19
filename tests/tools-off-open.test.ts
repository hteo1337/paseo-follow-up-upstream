import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { SessionCapabilities } from "../server/session-capabilities";
import { isDevelopersAgent, noteOpen, type AgentSnapshot } from "../server/tools-off-open";
import type { ToolsOffCard } from "../shared/tools-off";
import { tempDir, trackPersistence } from "./support/store-temp-dir";

// tools-off-is-the-developers-agent: Paseo 0.21.5 opens its own helper agents (commit messages, branch names) as
// interactive sessions with tools off and every setting on. They never become Home's notice, Settings' note or a card.

const caps = (over: Partial<{ tools: boolean; mcpServers: boolean }> = {}) =>
  Object.freeze({ tools: true, disabledTools: Object.freeze([] as string[]), appendSystemPrompt: true, mcpServers: true, ...over });
const request = (agentId: string, c: object) => ({ agentId, capabilities: c });

function harness(t: Parameters<typeof tempDir>[0], snapshots: Record<string, AgentSnapshot[]>) {
  const cards: Array<[string, ToolsOffCard]> = [];
  const reads: string[] = [];
  let clock = 1000;
  return (async () => {
    const dir = await tempDir(t, "tools-off-open-");
    const seen = trackPersistence(dir, new SessionCapabilities(join(dir, "provider-capabilities.json"), () => clock));
    const deps = {
      record: (...args: Parameters<SessionCapabilities["record"]>) => seen.record(...args),
      offer: (agentId: string, card: ToolsOffCard) => { cards.push([agentId, card]); },
      label: (p: string) => p === "claude" ? "Claude Code" : p,
      refresh: async (id: string) => { reads.push(id); return (snapshots[id] ?? []).shift() ?? null; },
      now: () => clock,
      sleep: async (ms: number) => { clock += ms; },
      delays: [0, 1000, 3000],
    };
    return { seen, cards, reads, deps, tick: (ms: number) => { clock += ms; } };
  })();
}

test("Paseo's own helper agent (internal) with tools off puts nothing on Home, in Settings or in a chat", async t => {
  const h = await harness(t, { helper: [{ internal: true }] });
  await noteOpen("claude", request("helper", caps({ tools: false })), ["needs_you"], {}, false, h.deps);
  assert.deepEqual(h.seen.toolsOff(p => p), []);
  assert.equal(h.seen.get("claude"), null);
  assert.deepEqual(h.cards, []);
});

test("an agent Paseo never shows says nothing; one it shows a moment later is the developer's", async t => {
  const h = await harness(t, { ghost: [], late: [null, { internal: false }] });
  await noteOpen("codex", request("ghost", caps({ tools: false })), ["needs_you"], {}, false, h.deps);
  assert.deepEqual(h.seen.toolsOff(p => p), []);
  assert.equal(h.reads.filter(id => id === "ghost").length, 3);
  await noteOpen("codex", request("late", caps({ tools: false })), ["needs_you"], {}, false, h.deps);
  const rows = h.seen.toolsOff(p => p);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].agentId, "late");
  assert.deepEqual(rows[0].why, { reasons: ["daemon"], sure: false });
  assert.deepEqual(h.cards.map(([id]) => id), ["late"]);
});

test("a session with its tools is recorded at once, without reading the agent", async t => {
  const h = await harness(t, {});
  await noteOpen("codex", request("a1", caps()), ["needs_you"], {}, false, h.deps);
  assert.deepEqual(h.reads, []);
  assert.deepEqual(h.seen.row("codex", null), { acp: false });
});

test("a late record never overwrites what a newer session said", async t => {
  const h = await harness(t, {});
  const opened = 1000;
  h.tick(5000);
  h.seen.record("codex", request("newer", caps()), ["needs_you"], {}, false);
  h.seen.record("codex", request("older", caps({ tools: false })), ["needs_you"], {}, false, opened);
  assert.deepEqual(h.seen.toolsOff(p => p), []);
});

test("isDevelopersAgent: a read that throws is retried, internal is never the developer's", async () => {
  let n = 0;
  assert.equal(await isDevelopersAgent("x", async () => { if (n++ === 0) throw new Error("not yet"); return {}; }, async () => {}, [0, 1]), true);
  assert.equal(await isDevelopersAgent("x", async () => ({ internal: true }), async () => {}, [0]), false);
});
