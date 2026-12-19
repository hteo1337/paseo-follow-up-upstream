import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tempDir, testStore } from "./support/store-temp-dir";
import { mergeFound, parseClaudeMcpList, parsePiMcpConfig, parsePiMcpList, piHasMcpList } from "../shared/source-hosts";
import { briefSources, upstreamHealth } from "../shared/brief-sources";
import { scanCard } from "../shared/source-setup";
import { AgentReader, CODEX_ONLY, piOnly, SourceToolsStore } from "../server/source-hosts";
import { AiJobs } from "../server/ai-jobs";
import { enabledHarnesses } from "../server/agent-settings";

// The agent reader asks the harnesses the developer has on in Paseo's provider settings (Claude Code, Codex, Pi), and
// lists Pi's MCP servers: `pi mcp list --json` on Pi 0.99+, else pi-mcp-adapter's own config files. A Pi server is
// listed, never read: Follow-up has no per-call guard on a Pi turn. Every name, version and reply is invented.

const PI_LIST = JSON.stringify({
  servers: [
    { name: "acme-notes", scope: "global", enabled: true, exposure: "codemode", transport: "stdio", state: "connected", tools: ["list_notes", "get_note"] },
    { name: "acme-tracker", scope: "global", enabled: true, exposure: "codemode", transport: "http", state: "needs-auth", tools: [] },
    { name: "acme-broken", scope: "project", enabled: true, exposure: "direct", transport: "stdio", state: "failed", tools: [], error: "spawn ENOENT" },
    { name: "acme-off", scope: "global", enabled: false, exposure: "codemode", transport: "stdio", state: "disabled", tools: [] },
  ],
  errors: [],
}, null, 2);

test("Pi's lists: `pi mcp list --json` (health, enabled only) and pi-mcp-adapter's config (names only, not checked)", () => {
  const pi = parsePiMcpList(PI_LIST);
  assert.deepEqual(pi.map(s => [s.host, s.name, s.state]), [["pi", "acme-notes", "connected"], ["pi", "acme-tracker", "sign-in"], ["pi", "acme-broken", "failed"]]);
  assert.deepEqual(parsePiMcpList("not json"), []);
  const adapter = parsePiMcpConfig(JSON.stringify({ mcpServers: { "acme-wiki": { command: "npx", args: ["acme-wiki"] }, "acme-gone": { url: "https://mcp.example.com/x", enabled: false } } }));
  assert.deepEqual(adapter.map(s => [s.host, s.name, s.state]), [["pi", "acme-wiki", "pending"]]);
  // The adapter's older key, and a file that isn't JSON.
  assert.deepEqual(parsePiMcpConfig(JSON.stringify({ "mcp-servers": { "acme-old": { command: "acme-old" } } })).map(s => s.name), ["acme-old"]);
  assert.deepEqual(parsePiMcpConfig("{ oops"), []);
  // `pi mcp` exists from Pi 0.99.0; an older Pi would take "mcp list" as a prompt, so it's never asked.
  for (const v of ["0.99.0", "pi 1.10.0", "v2.0.1\n"]) assert.ok(piHasMcpList(v), v);
  for (const v of ["0.98.4", "0.73.1", "", "unknown"]) assert.ok(!piHasMcpList(v), v);
  // Claude Code's server wins a shared name, then Codex's, then Pi's.
  const claude = parseClaudeMcpList("acme-notes: npx acme-notes - ✔ Connected");
  assert.deepEqual(mergeFound(claude, [], pi).map(s => `${s.host}:${s.name}`), ["claude:acme-notes", "pi:acme-tracker", "pi:acme-broken"]);
});

test("the harnesses on in Paseo: a provider turned off isn't asked; no catalog yet asks every harness Follow-up knows", () => {
  const p = (id: string, reason: string | null) => ({ id, label: id, available: !reason, reason, models: [], modes: [], defaultMode: null });
  assert.deepEqual([...enabledHarnesses({ providers: [p("claude", null), p("codex", "Turned off in Paseo"), p("pi", "Still loading")], error: null, fetchedAt: "2026-01-02T03:04:05Z" })!].sort(), ["claude", "pi"]);
  assert.equal(enabledHarnesses(null), null);
  assert.equal(enabledHarnesses({ providers: [], error: "Paseo isn't connected yet", fetchedAt: null }), null);
});

async function piHost(t: test.TestContext, o: { version?: string | null; harnesses?: string[] | null; adapter?: string } = {}) {
  const dir = await tempDir(t, "source-hosts-pi-");
  const agentDir = join(dir, "pi-agent");
  await mkdir(agentDir, { recursive: true });
  if (o.adapter) await writeFile(join(agentDir, "mcp-adapter.json"), o.adapter);
  const enoent = () => Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });
  const cli: string[][] = [];
  const run = async (command: string, args: string[]) => {
    cli.push([command, ...args]);
    if (command === "claude") return "acme-cc: npx acme-cc - ✔ Connected";
    if (command === "codex") return JSON.stringify([{ name: "acme-cx", enabled: true }]);
    if (command === "pi") {
      if (o.version === null) throw enoent();
      if (args[0] === "--version") return `${o.version ?? "1.10.0"}\n`;
      // `pi mcp list` exits 1 when an enabled server isn't connected; its list is still on stdout.
      if (args.join(" ") === "mcp list --json") throw Object.assign(new Error("Command failed: pi mcp list --json"), { code: 1, stdout: PI_LIST });
    }
    throw enoent();
  };
  const reader = new AgentReader({ jobs: new AiJobs(), store: testStore(SourceToolsStore, dir), run, claude: "claude", piAgentDir: agentDir,
    harnesses: async () => o.harnesses === undefined ? null : o.harnesses === null ? null : new Set(o.harnesses),
    role: async () => ({ provider: "claude", model: null }), wanted: async () => new Set(["acme-notes"]), gatherMs: 5 });
  return { reader, cli };
}

test("Pi's servers are listed with their health and a line saying why the brief can't read them; a read is refused", async t => {
  const h = await piHost(t, { harnesses: ["claude", "codex", "pi"] });
  const ups = await h.reader.upstreams(true);
  assert.deepEqual(ups.map(u => [u.host, u.name]), [["claude", "acme-cc"], ["codex", "acme-cx"], ["pi", "acme-notes"], ["pi", "acme-tracker"], ["pi", "acme-broken"]]);
  const notes = ups.find(u => u.name === "acme-notes")!;
  assert.equal(notes.summary, piOnly());
  assert.notEqual(piOnly(), CODEX_ONLY);
  assert.deepEqual(upstreamHealth(notes), { health: "off", detail: piOnly() });
  await assert.rejects(h.reader.read("acme-notes", "list_notes", {}, { reason: "test", timeoutMs: 1000 }), new RegExp(piOnly().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(h.reader.turns, 0, "no model turn for a Pi server");
  // The version is asked before `pi mcp list`, and nothing but the two read-only commands runs.
  assert.deepEqual(h.cli.filter(c => c[0] === "pi").map(c => c.slice(1).join(" ")), ["--version", "mcp list --json"]);
  // The Sources card and setup's scan show it as Pi's, off, with that line.
  const rows = briefSources({ upstreams: ups, matched: [], on: { "mcp:acme-notes": true }, reads: {}, github: { accounts: 1 }, defaultsOff: true });
  const row = rows.find(r => r.server === "acme-notes")!;
  assert.equal(row.via, "pi");
  assert.equal(row.canToggle, false);
  assert.equal(row.adds, piOnly());
  const found = scanCard({ sources: rows, connectors: new Set(), tested: {} }).found.find(f => f.server === "acme-notes")!;
  assert.deepEqual([found.via, found.tone], ["Pi", "off"]);
});

test("only the harnesses on in Paseo are asked: Pi off asks no `pi`, Claude Code off asks no `claude`", async t => {
  const a = await piHost(t, { harnesses: ["claude", "codex"] });
  await a.reader.upstreams(true);
  assert.deepEqual([...new Set(a.cli.map(c => c[0]))], ["claude", "codex"]);
  const b = await piHost(t, { harnesses: ["pi"] });
  assert.deepEqual((await b.reader.upstreams(true)).map(u => u.host), ["pi", "pi", "pi"]);
  assert.deepEqual([...new Set(b.cli.map(c => c[0]))], ["pi"]);
  // Paseo's providers not read yet: every harness Follow-up knows, each skipped when its CLI isn't installed.
  const c = await piHost(t, { harnesses: null, version: null });
  assert.deepEqual((await c.reader.upstreams(true)).map(u => u.host), ["claude", "codex"]);
});

test("a Pi older than 0.99 is never asked `pi mcp list`: pi-mcp-adapter's config lists its servers", async t => {
  const h = await piHost(t, { harnesses: ["pi"], version: "0.98.2", adapter: JSON.stringify({ mcpServers: { "acme-wiki": { command: "acme-wiki" } } }) });
  const ups = await h.reader.upstreams(true);
  assert.deepEqual(ups.map(u => [u.host, u.name, u.summary]), [["pi", "acme-wiki", piOnly()]]);
  assert.deepEqual(h.cli.filter(c => c[0] === "pi").map(c => c.slice(1).join(" ")), ["--version"]);
});
