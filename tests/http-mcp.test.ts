import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { chmod, symlink, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { tempDir, testStore } from "./support/store-temp-dir";
import { callText, HttpMcpHost, listedReadTools, META_SERVER, META_TOOL, PLAIN_SERVER, readKeyFile, replyMessage } from "../server/http-mcp";
import { endpointError, netCode, SourceDirectory, type Run } from "../server/source-tools";
import { BriefSources } from "../server/brief-sources";
import { MorningBriefStore } from "../server/morning-brief";
import { mcpEndpointProblem, type McpEndpoint } from "../shared/http-mcp";
import { matchServers, sourcesChangeSchema } from "../shared/brief-sources";

// sources-need-no-proxy: the MCP endpoint host. A loopback Streamable HTTP MCP fixture stands in for an aggregating
// endpoint (mcpproxy's /mcp/all names its tools `<server>__<tool>`). Every server, tool, key and reply is invented.

const KEY = "acme-test-key-0000";

type Fixture = { url: string; requests: { method: string; headers: IncomingMessage["headers"] }[]; calls: { name: string; arguments: unknown }[]; forgetSessions(): void; close(): Promise<void> };

const TOOLS = [
  { name: "acme-tracker__list_issues", description: "List issues in the tracker.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { assignee: { type: "string" }, state: { type: "string" } } } },
  { name: "acme-tracker__get_issue", description: "Get one issue.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "acme-tracker__save_issue", description: "Create or update an issue.", annotations: { readOnlyHint: false }, inputSchema: { type: "object", properties: {} } },
  { name: "acme-tracker__update_issue", description: "Unannotated, but write-shaped.", inputSchema: { type: "object", properties: {} } },
  { name: "acme-chat__search_messages", description: "Search messages.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "describe_tool", description: "The endpoint's own tool.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } },
];

async function fixture(t: { after(fn: () => unknown): void }, opts: { header?: string; tools?: unknown[]; sse?: boolean } = {}): Promise<Fixture> {
  const header = (opts.header ?? "x-api-key").toLowerCase();
  const expected = header === "authorization" ? `Bearer ${KEY}` : KEY;
  const sessions = new Set<string>();
  const requests: Fixture["requests"] = []; const calls: Fixture["calls"] = [];
  let n = 0;
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => { raw += c; });
    req.on("end", () => {
      const msg = JSON.parse(raw) as { id?: number; method: string; params?: Record<string, unknown> };
      requests.push({ method: msg.method, headers: req.headers });
      if (req.headers[header] !== expected) { res.writeHead(401).end("unauthorized"); return; }
      const reply = (result: unknown, sse = false) => {
        const body = JSON.stringify({ jsonrpc: "2.0", id: msg.id, result });
        if (sse) { res.writeHead(200, { "content-type": "text/event-stream" }); res.end(`event: message\ndata: ${body}\n\n`); }
        else res.writeHead(200, { "content-type": "application/json" }).end(body);
      };
      if (msg.method === "initialize") { const sid = `acme-session-${++n}`; sessions.add(sid); res.setHeader("mcp-session-id", sid); return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "acme-endpoint", version: "0" } }); }
      if (!sessions.has(String(req.headers["mcp-session-id"]))) { res.writeHead(404).end("no session"); return; }
      if (msg.method === "notifications/initialized") { res.writeHead(202).end(); return; }
      if (msg.method === "tools/list") {
        // Two pages, to follow nextCursor.
        const all = opts.tools ?? TOOLS; const half = Math.ceil(all.length / 2);
        return msg.params?.cursor === "p2" ? reply({ tools: all.slice(half) }) : reply({ tools: all.slice(0, half), nextCursor: "p2" });
      }
      if (msg.method === "tools/call") {
        calls.push({ name: String(msg.params?.name), arguments: msg.params?.arguments });
        if (msg.params?.name === "acme-tracker__get_issue") return reply({ content: [{ type: "text", text: "Issue not found" }], isError: true }, opts.sse);
        return reply({ content: [{ type: "text", text: JSON.stringify({ issues: [{ id: "ACME-1", title: "Example issue" }] }) }] }, opts.sse);
      }
      res.writeHead(400).end();
    });
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const close = () => new Promise<void>(r => { server.closeAllConnections(); server.close(() => r()); });
  t.after(close);
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp/all`, requests, calls, forgetSessions: () => sessions.clear(), close };
}

async function keyFile(t: { after(fn: () => unknown): void }, mode = 0o600, key = KEY): Promise<string> {
  const dir = await tempDir(t, "follow-up-http-mcp-");
  const path = join(dir, "key");
  await writeFile(path, `${key}\n`);
  await chmod(path, mode);
  return path;
}

/** A `run` that records every CLI call: the endpoint host must not reach mcpproxy at all while it serves. */
function cli(reply: (args: string[]) => string = () => { throw Object.assign(new Error("spawn mcpproxy ENOENT"), { code: "ENOENT" }); }) {
  const runs: string[][] = [];
  const run: Run = async (_command, args) => { runs.push(args); return reply(args); };
  return { runs, run };
}

test("the key file: a regular file only its owner can read, one line; its errors never carry the key", async t => {
  assert.equal(await readKeyFile(await keyFile(t)), KEY);
  assert.equal(await readKeyFile(await keyFile(t, 0o400)), KEY);
  await assert.rejects(readKeyFile(await keyFile(t, 0o644)), /owner only/);
  const real = await keyFile(t);
  const link = `${real}-link`; await symlink(real, link);
  await assert.rejects(readKeyFile(link), /regular file/);
  await assert.rejects(readKeyFile(join(await tempDir(t, "follow-up-http-mcp-"), "missing")), /doesn't exist/);
  for (const bad of [await keyFile(t, 0o644), link]) await readKeyFile(bad).catch(e => assert.ok(!String(e.message).includes(KEY)));
});

test("the endpoint setting: http only on this machine, an absolute key file, a plain header name", () => {
  const ok: McpEndpoint = { url: "http://127.0.0.1:8080/mcp/all", keyFile: "/home/user/.config/acme/key", header: "X-API-Key" };
  assert.equal(mcpEndpointProblem(ok), null);
  assert.equal(mcpEndpointProblem({ ...ok, url: "https://mcp.example.com/mcp" }), null);
  assert.match(mcpEndpointProblem({ ...ok, url: "http://mcp.example.com/mcp" })!, /this machine/);
  assert.match(mcpEndpointProblem({ ...ok, url: "http://alice:secret@127.0.0.1/mcp" })!, /key file/);
  assert.match(mcpEndpointProblem({ ...ok, keyFile: "key" })!, /absolute/);
  assert.match(mcpEndpointProblem({ ...ok, header: "X-API-Key: x" })!, /header/);
  // The default header is Authorization (Bearer); the agent tool's input takes the same shape.
  assert.equal(sourcesChangeSchema.parse({ endpoint: { url: ok.url, keyFile: ok.keyFile } }).endpoint?.header, "Authorization");
});

test("listing: <server>__<tool> splits into sources; read-only and write-shaped rules; the endpoint's own tools skipped; a plain server is one source", () => {
  const listed = listedReadTools(TOOLS);
  assert.deepEqual(listed.map(l => `${l.tool.server}:${l.tool.name}`), ["acme-tracker:list_issues", "acme-tracker:get_issue", "acme-chat:search_messages"]);
  assert.deepEqual(listed[1].tool.required, ["id"]);
  const plain = listedReadTools([{ name: "list_events", inputSchema: { type: "object", properties: { day: { type: "string" } } } }, { name: "create_event" }]);
  assert.deepEqual(plain.map(l => [l.tool.server, l.tool.name, l.wire]), [[PLAIN_SERVER, "list_events", "list_events"]]);
  // Replies: plain JSON or an SSE stream; an error result throws its first line.
  assert.deepEqual(replyMessage("text/event-stream", `event: message\ndata: {"jsonrpc":"2.0","id":7,"result":{"ok":1}}\n\n`, 7).result, { ok: 1 });
  assert.throws(() => callText({ content: [{ type: "text", text: "Rate limited\nmore" }], isError: true }), /^Error: Rate limited$/);
  assert.equal(callText({ content: [{ type: "text", text: "[map[text:hello type:text]]" }] }), "hello");
});

// The MCP Proxy plugin's endpoint naming, as its `toolName` builds it: `<server>_<tool>`; a name that isn't
// ^[a-z][a-z0-9_]{0,63}$ is lowercased, normalized and ends in `_<FNV-1a hex>`.
function pluginToolName(server: string, tool: string): string {
  const raw = `${server}_${tool}`;
  if (/^[a-z][a-z0-9_]{0,63}$/.test(raw)) return raw;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
  return `${raw.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^(?=[^a-z])/, "m_").slice(0, 55)}_${(hash >>> 0).toString(16)}`;
}
const TRACKER_TOOLS = [
  { name: "list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { assignee: { type: "string" } } } },
  { name: "get_issue", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { id: { type: "string" } } } },
  { name: "list_teams", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } },
  { name: "save_issue", annotations: { readOnlyHint: false }, inputSchema: { type: "object", properties: {} } },
];
const CHAT_TOOLS = [
  { name: "search_public_and_private", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" }, filters: { type: "object" } } } },
  { name: "search_channels", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } } } },
  { name: "read_thread", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { channel_id: { type: "string" }, ts: { type: "string" } } } },
];
const named = (server: string, tools: readonly { name: string }[], name: (s: string, t: string) => string) => tools.map(t => ({ ...t, name: name(server, t.name) }));
const recipesOf = (listed: ReturnType<typeof listedReadTools>) => matchServers(listed.map(l => l.tool)).filter(m => m.recipe).map(m => [m.server, m.recipe]);

test("the tracker and chat recipes see through mcpproxy's <server>__<tool> naming (invented servers)", () => {
  const listed = listedReadTools([...named("acme-tracker", TRACKER_TOOLS, (s, t) => `${s}__${t}`), ...named("acme-chat", CHAT_TOOLS, (s, t) => `${s}__${t}`),
    { name: "retrieve_tools", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } } } },
    { name: "call_tool", annotations: { readOnlyHint: false }, inputSchema: { type: "object", properties: {} } }]);
  assert.deepEqual(recipesOf(listed), [["acme-tracker", "linear"], ["acme-chat", "chat"]]);
  assert.ok(!listed.some(l => /retrieve_tools|call_tool/.test(l.tool.name)), "the endpoint's own tools are skipped");
  assert.equal(listed.find(l => l.tool.name === "list_issues")?.wire, "acme-tracker__list_issues");
});

test("the tracker and chat recipes see through the plugin endpoint's <server>_<tool> naming, plain and hashed (invented servers)", () => {
  // Plain: lowercase ids stay `<server>_<tool>`.
  const plain = listedReadTools([...named("ovenbird", TRACKER_TOOLS, pluginToolName), ...named("parrot", CHAT_TOOLS, pluginToolName)]);
  assert.deepEqual(recipesOf(plain), [["ovenbird", "linear"], ["parrot", "chat"]]);
  assert.equal(plain.find(l => l.tool.server === "ovenbird" && l.tool.name === "get_issue")?.wire, "ovenbird_get_issue");
  // Hashed: hyphenated ids are normalized and every tool ends in _<hex>; a shared first segment doesn't merge them.
  const hashed = listedReadTools([...named("acme-tracker", TRACKER_TOOLS, pluginToolName), ...named("acme-chat", CHAT_TOOLS, pluginToolName)]);
  assert.ok(hashed.every(l => /_[0-9a-f]{1,8}$/.test(l.wire)), "the fixture names are hashed");
  assert.deepEqual(recipesOf(hashed), [["acme_tracker", "linear"], ["acme_chat", "chat"]]);
  const issue = hashed.find(l => l.tool.server === "acme_tracker" && l.tool.name === "list_issues")!;
  assert.equal(issue.wire, pluginToolName("acme-tracker", "list_issues"));
  // Never a write, in either form.
  assert.ok(![...plain, ...hashed].some(l => l.tool.name === "save_issue"));
  // A plain server (no prefix at all) is still one source, its names as they are.
  assert.deepEqual(recipesOf(listedReadTools(TRACKER_TOOLS)), [[PLAIN_SERVER, "linear"]]);
});

test("an endpoint that names each tool's server in _meta is grouped by it, exactly, before any naming rule (invented servers)", () => {
  const meta = (server: string, tools: readonly { name: string }[]) => tools.map(t => ({ ...t, name: pluginToolName(server, t.name), _meta: { [META_SERVER]: server, [META_TOOL]: t.name } }));
  const listed = listedReadTools([...meta("acme-tracker", TRACKER_TOOLS), ...meta("acme-chat", CHAT_TOOLS),
    { name: "mcp_search", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } } } },
    { name: "mcp_call", inputSchema: { type: "object", properties: {} } }]);
  assert.deepEqual(recipesOf(listed), [["acme-tracker", "linear"], ["acme-chat", "chat"]]);
  assert.ok(!listed.some(l => /^mcp_(search|call)$/.test(l.tool.name)), "the endpoint's own tools are skipped");
  const issue = listed.find(l => l.tool.server === "acme-tracker" && l.tool.name === "list_issues")!;
  assert.equal(issue.wire, pluginToolName("acme-tracker", "list_issues"));
  assert.ok(!listed.some(l => l.tool.name === "save_issue"));
});

test("configured, the endpoint serves discovery, health and reads in process, before mcpproxy; reads are counted per host", async t => {
  const f = await fixture(t, { sse: true });
  const endpoint: McpEndpoint = { url: f.url, keyFile: await keyFile(t), header: "X-API-Key" };
  const { runs, run } = cli(() => { throw new Error("mcpproxy must not be asked while the endpoint serves"); });
  const dir = new SourceDirectory(run);
  dir.useHttp(new HttpMcpHost(async () => endpoint));
  const d = await dir.discover();
  assert.equal(d.host, "http");
  assert.deepEqual(d.matched.map(m => [m.server, m.recipe]).filter(([, r]) => r), [["acme-tracker", "linear"]]);
  const ups = await dir.upstreams();
  assert.deepEqual(ups.map(u => [u.name, u.host, u.connected, u.tools]), [["acme-tracker", "http", true, 2], ["acme-chat", "http", true, 1]]);

  const text = await dir.callTool("acme-tracker", "list_issues", { assignee: "alice", extra: "dropped" }, { reason: "test", timeoutMs: 5_000 });
  assert.match(text, /ACME-1/);
  // Shaped to the tool's schema (invariant 441), called by its wire name.
  assert.deepEqual(f.calls, [{ name: "acme-tracker__list_issues", arguments: { assignee: "alice" } }]);
  // A tool's error is a SourceReadError with its own words.
  await assert.rejects(dir.callTool("acme-tracker", "get_issue", { id: "ACME-2" }, { reason: "test", timeoutMs: 5_000 }), (e: Error) => e.name === "SourceReadError" && e.message === "Issue not found");
  // Never a write: not listed, and refused by name.
  await assert.rejects(dir.callTool("acme-tracker", "save_issue", {}, { reason: "test", timeoutMs: 5_000 }), /isn't one of/);
  assert.deepEqual(dir.hostStats(), { served: "http", reads: { http: 1, mcpproxy: 0, agent: 0 }, endpointError: null });
  assert.deepEqual(runs, []);
  // The key went in the configured header, and one session served everything.
  assert.ok(f.requests.every(r => r.headers["x-api-key"] === KEY && r.headers.authorization === undefined));
  assert.equal(f.requests.filter(r => r.method === "initialize").length, 1);
});

test("the endpoint going away after discovery: the read says why in source health, and falls back to the usual host once", async t => {
  const f = await fixture(t);
  const endpoint: McpEndpoint = { url: f.url, keyFile: await keyFile(t), header: "X-API-Key" };
  const mcpproxyList = JSON.stringify([{ server_name: "acme-tracker", name: "list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } }]);
  const { runs, run } = cli(args => args[0] === "tools" ? mcpproxyList : JSON.stringify({ content: [{ type: "text", text: "via mcpproxy" }] }));
  const dir = new SourceDirectory(run);
  dir.useHttp(new HttpMcpHost(async () => endpoint));
  assert.equal((await dir.discover()).host, "http");
  await f.close();
  assert.equal(await dir.callTool("acme-tracker", "list_issues", {}, { reason: "test", timeoutMs: 5_000 }), "via mcpproxy");
  assert.deepEqual(runs.map(r => r[0]), ["tools", "call"]);
  const stats = dir.hostStats();
  assert.equal(stats.served, "mcpproxy");
  assert.deepEqual(stats.reads, { http: 0, mcpproxy: 1, agent: 0 });
  assert.match(stats.endpointError!, /^Couldn't read through the MCP endpoint, .*Nothing answered at the endpoint \(ECONNREFUSED\)\.$/);
});

test("an unreachable endpoint's reason is found anywhere in fetch's cause chain, never 'fetch failed'", () => {
  const refused = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:9"), { code: "ECONNREFUSED" });
  assert.equal(netCode(new TypeError("fetch failed", { cause: refused })), "ECONNREFUSED");
  assert.equal(netCode(new TypeError("fetch failed", { cause: new AggregateError([refused], "") })), "ECONNREFUSED");
  assert.equal(netCode(new TypeError("fetch failed", { cause: { cause: refused } })), "ECONNREFUSED");
  assert.match(endpointError(new TypeError("fetch failed", { cause: new AggregateError([refused], "") })), /: Nothing answered at the endpoint \(ECONNREFUSED\)\.$/);
  assert.match(endpointError(new TypeError("fetch failed")), /: Nothing answered at the endpoint\.$/);
});

test("Authorization is the default header (Bearer); a session the endpoint forgot is opened again once", async t => {
  const f = await fixture(t, { header: "Authorization" });
  const endpoint = { url: f.url, keyFile: await keyFile(t), header: "Authorization" };
  const host = new HttpMcpHost(async () => endpoint);
  assert.equal((await host.tools()).length, 3);
  f.forgetSessions();
  assert.match(await host.call("acme-chat", "search_messages", { query: "deploy" }, 5_000), /ACME-1/);
  assert.equal(f.requests.filter(r => r.method === "initialize").length, 2, JSON.stringify(f.requests.map(r => r.method)));
});

test("not configured: today's order unchanged (mcpproxy, then the agent reader); a failing endpoint falls back with its error kept, the key never in it", async t => {
  const mcpproxyList = JSON.stringify([{ server_name: "acme-tracker", name: "list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { assignee: { type: "string" } } } }]);
  const reply = (args: string[]) => args[0] === "tools" ? mcpproxyList : JSON.stringify({ content: [{ type: "text", text: "via mcpproxy" }] });
  {
    const { runs, run } = cli(reply);
    const dir = new SourceDirectory(run);
    dir.useHttp(new HttpMcpHost(async () => null));
    assert.equal((await dir.discover()).host, "mcpproxy");
    assert.equal(await dir.callTool("acme-tracker", "list_issues", {}, { reason: "test", timeoutMs: 5_000 }), "via mcpproxy");
    assert.deepEqual(runs.map(r => r[0]), ["tools", "call"]);
    assert.deepEqual(dir.hostStats().reads, { http: 0, mcpproxy: 1, agent: 0 });
  }
  // A wrong key: the endpoint refuses, mcpproxy serves, the error says why without the key.
  const f = await fixture(t);
  const wrong = "acme-wrong-key-1111";
  const { run } = cli(reply);
  const dir = new SourceDirectory(run);
  dir.useHttp(new HttpMcpHost(async () => ({ url: f.url, keyFile: await keyFile(t, 0o600, wrong), header: "X-API-Key" })));
  assert.equal((await dir.discover()).host, "mcpproxy");
  const err = dir.hostStats().endpointError!;
  assert.match(err, /^Couldn't read through the MCP endpoint, so sources are read the usual way: The endpoint refused the key \(HTTP 401\)\.$/);
  assert.ok(!err.includes(wrong) && !err.includes(KEY));
  // Nothing listening: the endpoint's error names it, and mcpproxy serves.
  await f.close();
  const down = new SourceDirectory(cli(reply).run);
  down.useHttp(new HttpMcpHost(async () => ({ url: f.url, keyFile: await keyFile(t), header: "X-API-Key" })));
  assert.equal((await down.discover()).host, "mcpproxy");
  assert.match(down.hostStats().endpointError!, /^Couldn't read through the MCP endpoint, .*: Nothing answered at the endpoint \(ECONNREFUSED\)\.$/);
  assert.equal(await down.callTool("acme-tracker", "list_issues", {}, { reason: "test", timeoutMs: 5_000 }), "via mcpproxy");
  // An endpoint that accepts and never answers: the listing's bound, then mcpproxy serves.
  const silent = createServer(() => { /* never answers */ });
  await new Promise<void>(r => silent.listen(0, "127.0.0.1", r));
  t.after(() => new Promise<void>(r => { silent.closeAllConnections(); silent.close(() => r()); }));
  const slow = new SourceDirectory(cli(reply).run);
  slow.useHttp(new HttpMcpHost(async () => ({ url: `http://127.0.0.1:${(silent.address() as AddressInfo).port}/mcp`, keyFile: await keyFile(t), header: "X-API-Key" }), undefined, 300));
  assert.equal((await slow.discover()).host, "mcpproxy");
  assert.match(slow.hostStats().endpointError!, /: it didn't answer in time\.$/);
});

test("the setting: Settings and set_compass inputs keep it (checked first), source health shows which host served and its reads", async t => {
  const f = await fixture(t);
  const dirPath = await tempDir(t, "follow-up-http-mcp-store-");
  const store = testStore(MorningBriefStore, dirPath);
  const mcpproxyList = JSON.stringify([{ server_name: "acme-tracker", name: "list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } }]);
  const tools = new SourceDirectory(cli(args => args[0] === "tools" ? mcpproxyList : args[0] === "upstream" ? "[]" : "{}").run);
  tools.useHttp(new HttpMcpHost(async () => (await store.read()).sources.endpoint));
  const sources = new BriefSources({ store, tools, deviceZone: () => "UTC", ranker: async () => ({ lastRunAt: null, health: {}, errors: {} }), sweep: async () => null, githubAccounts: async () => ["alice"], probe: async () => {} });

  await assert.rejects(sources.set({ endpoint: { url: f.url, keyFile: await keyFile(t, 0o644), header: "X-API-Key" } }), /owner only/);
  await assert.rejects(sources.set({ endpoint: { url: "http://mcp.example.com/mcp", keyFile: "/home/user/key", header: "X-API-Key" } }), /this machine/);
  assert.equal((await store.read()).sources.endpoint, null);

  const endpoint = { url: f.url, keyFile: await keyFile(t), header: "X-API-Key" };
  await sources.set({ endpoint }); await sources.settled();
  const v = await sources.view(); await sources.settled();
  assert.equal(v.host, "http");
  assert.deepEqual(v.hosts?.endpoint, endpoint);
  assert.equal(v.hosts?.served, "http");
  assert.ok(v.sources.filter(s => s.server).every(s => s.via === "http"));
  assert.ok(!JSON.stringify(v).includes(KEY), "the view carries the key");
  assert.ok(!JSON.stringify(await store.read()).includes(KEY), "the settings file carries the key");

  // Unreachable: source health says so in plain words, and the usual hosts serve (mcpproxy here).
  await f.close();
  await sources.set({ check: true }); await sources.settled();
  const down = await sources.view();
  assert.match(down.hosts!.endpointError!, /^Couldn't read through the MCP endpoint, .*Nothing answered at the endpoint \(ECONNREFUSED\)\.$/);
  assert.equal(down.hosts?.served, "mcpproxy");

  await sources.set({ endpoint: null }); await sources.settled();
  assert.equal((await store.read()).sources.endpoint, null);
  assert.equal((await sources.view()).hosts?.endpoint, null);
});
