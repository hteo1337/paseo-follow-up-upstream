import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { chmod, readdir, readFile, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { tempDir, testStore } from "./support/store-temp-dir";
import { HttpMcpHost } from "../server/http-mcp";
import { sourceDirectory } from "../server/source-tools";
import { liveRankSources } from "../server/ranker";
import { liveSources } from "../server/about";
import { liveLinkedSources } from "../server/linked";
import { LinearIssues } from "../server/linear-issues";
import { mcpproxyChat, MorningBriefStore } from "../server/morning-brief";
import { BriefSources } from "../server/brief-sources";
import { AiJobs } from "../server/ai-jobs";
import type { McpEndpoint } from "../shared/http-mcp";

// one-source-host-chain: every source read in the worker goes through its one host chain (the MCP endpoint, then
// mcpproxy, then the agent reader) and is counted in one place. 2026-12-16: the ranker built a second directory with no
// endpoint, so its chat and calendar reads shelled out to mcpproxy while Settings said the endpoint served, and
// hosts.reads never showed them. Every server, tool, key and reply here is invented.

const KEY = "example-test-key-0000";
const ro = { readOnlyHint: true };
const obj = (...props: string[]) => ({ type: "object", properties: Object.fromEntries(props.map(p => [p, { type: p === "limit" ? "integer" : p === "keywords" ? "array" : "string" }])) });
const TOOLS = [
  { name: "example-chat__search_messages", description: "Search messages.", annotations: ro, inputSchema: obj("keywords", "filters", "limit", "sort", "response_format") },
  { name: "example-chat__search_channels", description: "Search channels.", annotations: ro, inputSchema: obj("keywords", "limit") },
  { name: "example-chat__search_users", description: "Search users.", annotations: ro, inputSchema: obj("keywords", "limit") },
  { name: "example-chat__read_thread", description: "Read a thread.", annotations: ro, inputSchema: obj("channel_id", "message_ts", "limit") },
  { name: "example-calendar__list-events", description: "List the user's events in a time range.", annotations: ro, inputSchema: obj("timeMin", "timeMax", "timeZone") },
  { name: "example-tracker__list_issues", description: "List issues.", annotations: ro, inputSchema: obj("assignee", "state", "limit") },
  { name: "example-tracker__get_issue", description: "Get one issue.", annotations: ro, inputSchema: obj("id") },
  { name: "example-tracker__list_teams", description: "List teams.", annotations: ro, inputSchema: obj() },
];

/** A loopback Streamable HTTP MCP endpoint: lists TOOLS, answers every call with `reply(tool)`. */
async function endpoint(t: { after(fn: () => unknown): void }): Promise<{ url: string; calls: string[] }> {
  const calls: string[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => { raw += c; });
    req.on("end", () => {
      const msg = JSON.parse(raw) as { id?: number; method: string; params?: { name?: string } };
      if (req.headers["x-api-key"] !== KEY) { res.writeHead(401).end(); return; }
      const reply = (result: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
      if (msg.method === "initialize") { res.setHeader("mcp-session-id", "example-session"); return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "example-endpoint", version: "0" } }); }
      if (msg.method === "notifications/initialized") { res.writeHead(202).end(); return; }
      if (msg.method === "tools/list") return reply({ tools: TOOLS });
      if (msg.method === "tools/call") {
        const name = String(msg.params?.name); calls.push(name);
        const text = name.endsWith("list-events") ? JSON.stringify({ events: [{ title: "Example sync", start: "2026-11-24T10:00:00Z" }] })
          : name.endsWith("get_issue") ? JSON.stringify({ id: "EX-1", title: "Example issue", status: "Todo", url: "https://example.com/EX-1" })
          : name.endsWith("list_teams") ? JSON.stringify({ teams: [{ key: "EX", name: "Example" }] })
          : "1. DM with example-person - example-person: an invented message 2026-11-24 08:00:00 UTC";
        return reply({ content: [{ type: "text", text }] });
      }
      res.writeHead(400).end();
    });
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise<void>(r => { server.closeAllConnections(); server.close(() => r()); }));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, calls };
}

/** An `mcpproxy` first on PATH that logs every spawn: a read that goes around the chain shows up here. */
async function spyMcpproxy(t: { after(fn: () => unknown): void }): Promise<() => Promise<string[]>> {
  const dir = await tempDir(t, "one-chain-bin-");
  const log = join(dir, "spawns.log");
  await writeFile(join(dir, "mcpproxy"), `#!/bin/sh\necho "$*" >> "${log}"\nexit 1\n`);
  await chmod(join(dir, "mcpproxy"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  t.after(() => { process.env.PATH = path; });
  return async () => (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean);
}

test("one-source-host-chain: the ranker built the way index.server.ts builds it reads through the endpoint, never mcpproxy, and hosts.reads counts it; so do the other readers' defaults", async t => {
  const f = await endpoint(t);
  const spawns = await spyMcpproxy(t);
  const keyDir = await tempDir(t, "one-chain-key-");
  const keyFile = join(keyDir, "key");
  await writeFile(keyFile, `${KEY}\n`); await chmod(keyFile, 0o600);
  const config: McpEndpoint = { url: f.url, keyFile, header: "X-API-Key" };
  // As index.server.ts wires it: the endpoint is set once, on the worker's directory.
  sourceDirectory().useHttp(new HttpMcpHost(async () => config));
  const store = testStore(MorningBriefStore, await tempDir(t, "one-chain-store-"));
  const sources = new BriefSources({
    store, tools: sourceDirectory(), deviceZone: () => "UTC",
    ranker: async () => ({ lastRunAt: null, health: {}, errors: {} }), sweep: async () => null, githubAccounts: async () => [], probe: async () => {},
  });
  // The ranker exactly as the worker builds it: no `tools` of its own.
  const rank = liveRankSources(new AiJobs(), { slackUser: null, gate: async () => ({ on: true }) });
  assert.ok((await rank.slack(Date.parse("2026-11-24T00:00:00Z"))).length >= 1);
  assert.equal((await rank.calendar!({ start: "2026-11-24T00:00:00Z", end: "2026-11-25T00:00:00Z", timeZone: "UTC" }))[0]?.title, "Example sync");
  assert.deepEqual(f.calls, ["example-chat__search_messages", "example-calendar__list-events"]);
  assert.deepEqual(await spawns(), [], "no read went around the chain to mcpproxy");
  const view = await sources.view();
  assert.equal(view.hosts?.served, "http");
  assert.deepEqual(view.hosts?.reads, { http: 2, mcpproxy: 0, agent: 0 }, "the ranker's reads show in Settings' hosts.reads");

  // Every other reader's default is the same chain and the same count.
  await liveSources().slack("C0EXAMPLE", "1700000000.000100");
  await new LinearIssues().get("EX-1").catch(() => null);
  await mcpproxyChat().people("example");
  await liveLinkedSources().teams().catch(() => null);
  assert.deepEqual(f.calls.slice(2), ["example-chat__read_thread", "example-tracker__get_issue", "example-chat__search_users", "example-tracker__list_teams"]);
  assert.deepEqual(await spawns(), []);
  assert.deepEqual((await sources.view()).hosts?.reads, { http: 6, mcpproxy: 0, agent: 0 });
  await sources.settled();
});

test("one-source-host-chain: the worker has one directory; nothing in the worker builds its own or a second chain", async () => {
  assert.equal(sourceDirectory(), sourceDirectory());
  assert.equal(sourceDirectory.length, 0, "no per-run directories");
  const files = [...(await readdir("server")).filter(f => f.endsWith(".ts")).map(f => join("server", f)), ...(await readdir("shared")).filter(f => f.endsWith(".ts")).map(f => join("shared", f)), "index.server.ts"];
  for (const file of files) {
    if (file === "server/source-tools.ts") continue;
    const src = await readFile(file, "utf8");
    assert.doesNotMatch(src, /new SourceDirectory\(/, `${file} builds a SourceDirectory of its own; read through sourceDirectory()`);
    assert.doesNotMatch(src, /sourceDirectory\([^)]/, `${file} passes something to sourceDirectory()`);
  }
});
