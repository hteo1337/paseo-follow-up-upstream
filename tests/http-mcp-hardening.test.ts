import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import * as fsp from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { chmod, symlink, unlink, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { tempDir } from "./support/store-temp-dir";
import { until } from "./support/until";
import { HttpMcpHost, MAX_REPLY_BYTES, readKeyFile, singleSplit } from "../server/http-mcp";
import type { McpEndpoint } from "../shared/http-mcp";

// sources-need-no-proxy, hardened (review of #863): a key never leaves for a URL that wasn't checked, a key file is
// checked and read as one open file, a reply is bounded while it streams, and grouping is linear. Invented data only.

const KEY = "acme-test-key-0000";
type T = { after(fn: () => unknown): void };

async function keyFile(t: T, key = KEY): Promise<string> {
  const path = join(await tempDir(t, "follow-up-http-mcp-"), "key");
  await writeFile(path, `${key}\n`); await chmod(path, 0o600);
  return path;
}

type Req = { method: string; headers: IncomingMessage["headers"]; id?: number; params?: Record<string, unknown> };
/** A loopback MCP endpoint whose replies the test writes: `handle` gets each JSON-RPC request. */
async function endpoint(t: T, handle: (msg: Req, res: ServerResponse) => void): Promise<{ url: string; requests: Req[] }> {
  const requests: Req[] = [];
  const server = createServer((req, res) => {
    let raw = ""; req.on("data", c => { raw += c; });
    req.on("end", () => { const m = JSON.parse(raw || "{}"); const r = { method: m.method, headers: req.headers, id: m.id, params: m.params }; requests.push(r); handle(r, res); });
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise<void>(r => { server.closeAllConnections(); server.close(() => r()); }));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, requests };
}
const json = (res: ServerResponse, id: number | undefined, result: unknown, headers: Record<string, string> = {}) =>
  res.writeHead(200, { "content-type": "application/json", ...headers }).end(JSON.stringify({ jsonrpc: "2.0", id, result }));
/** A plain endpoint: a session, one read tool. */
const plain = (msg: Req, res: ServerResponse) => {
  if (msg.method === "initialize") return json(res, msg.id, { protocolVersion: "2025-06-18", capabilities: {} }, { "mcp-session-id": "acme-s" });
  if (msg.method === "notifications/initialized") return void res.writeHead(202).end();
  if (msg.method === "tools/list") return json(res, msg.id, { tools: [{ name: "list_events", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } }] });
  return json(res, msg.id, { content: [{ type: "text", text: "ok" }] });
};

test("a redirect is never followed with the key: a 3xx is a plain-words error and the other URL gets nothing", async t => {
  const other = await endpoint(t, plain);
  const redirecting = await endpoint(t, (_m, res) => res.writeHead(307, { location: other.url }).end());
  const host = new HttpMcpHost(async () => ({ url: redirecting.url, keyFile: await keyFile(t), header: "X-API-Key" }));
  await assert.rejects(host.tools(), /redirect/i);
  assert.equal(other.requests.length, 0, "the redirect target got the key");
});

test("a session opening for one endpoint is never shared with a request for another: each key goes only to its own URL", async t => {
  const keyA = "acme-key-aaaa";
  let release!: () => void; const held = new Promise<void>(r => { release = r; });
  const a = await endpoint(t, (msg, res) => { void held.then(() => res.writeHead(503).end()); });
  const b = await endpoint(t, (msg, res) => msg.headers["x-api-key"] === KEY ? plain(msg, res) : res.writeHead(401).end());
  const A: McpEndpoint = { url: a.url, keyFile: await keyFile(t, keyA), header: "X-API-Key" };
  const B: McpEndpoint = { url: b.url, keyFile: await keyFile(t), header: "X-API-Key" };
  let config = A;
  const host = new HttpMcpHost(async () => config, undefined, 5_000);
  const first = host.tools().catch(e => e);
  await until(() => a.requests.length > 0, "endpoint A asked");
  config = B;
  const second = host.tools();
  setTimeout(release, 50);
  assert.equal((await second).length, 1);
  await first;
  assert.ok(b.requests.length > 0);
  assert.ok(b.requests.every(r => r.headers["x-api-key"] === KEY), "endpoint B got endpoint A's key");
});

test("the key file is checked and read through one open file: a link swapped in after the check is never read", async t => {
  const path = await keyFile(t);
  const other = join(await tempDir(t, "follow-up-http-mcp-"), "other");
  await writeFile(other, "acme-other-file\n"); await chmod(other, 0o644);
  // Swap the file for a link right after the first look at it (the window between a check and a read).
  let swapped = false;
  const swap = async () => { if (swapped) return; swapped = true; await unlink(path); await symlink(other, path); };
  const real = { lstat: fsp.lstat, stat: fsp.stat, open: fsp.open };
  const ns = (fsp as unknown as { default: Record<string, unknown> }).default;
  for (const name of ["lstat", "stat", "open"] as const) mock.method(ns as Record<string, (...a: unknown[]) => unknown>, name, async (...args: unknown[]) => { const r = await (real[name] as (...a: unknown[]) => Promise<unknown>)(...args); if (args[0] === path) await swap(); return r; });
  syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
  const got = await readKeyFile(path).catch(e => e as Error);
  assert.ok(swapped, "the test never reached the window");
  assert.notEqual(got, "acme-other-file", "the swapped-in link was read as the key");
});

test("a reply is bounded while it streams: a chunked reply with no length is cut at the limit, not buffered whole", async t => {
  const chunk = "x".repeat(1024 * 1024);
  const ep = await endpoint(t, (msg, res) => {
    if (msg.method !== "tools/list") return plain(msg, res);
    res.writeHead(200, { "content-type": "application/json" });
    res.write(`{"jsonrpc":"2.0","id":${msg.id},"result":{"tools":[],"pad":"`);
    // 12 MB, then held open: a reader that buffers the whole reply waits for an end that never comes.
    let sent = 0;
    const pump = () => { while (!res.destroyed && sent < 12) { sent++; if (!res.write(chunk)) return void res.once("drain", pump); } };
    pump();
  });
  const host = new HttpMcpHost(async () => ({ url: ep.url, keyFile: await keyFile(t), header: "X-API-Key" }), undefined, 4_000);
  await assert.rejects(host.tools(), /too big/);
  assert.ok(MAX_REPLY_BYTES <= 8 * 1024 * 1024);
});

test("grouping one-underscore names is linear: thousands of tools group in well under a second", () => {
  const rows = Array.from({ length: 6000 }, (_, i) => ({ name: `srv${i}_list_issues`, annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } }));
  const started = performance.now();
  const out = singleSplit(rows);
  const ms = performance.now() - started;
  assert.equal(out.length, 6000);
  assert.ok(ms < 1500, `took ${Math.round(ms)} ms`);
});

test("an endpoint's error that echoes the key never carries it: session start, JSON-RPC errors and a tool's error result", async t => {
  for (const where of ["initialize", "tools/list", "tools/call"]) {
    const ep = await endpoint(t, (msg, res) => {
      if (msg.method !== where) return plain(msg, res);
      if (where === "tools/call") return json(res, msg.id, { content: [{ type: "text", text: `Invalid API key: ${KEY}` }], isError: true });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32000, message: `Invalid API key: ${KEY}` } }));
    });
    const host = new HttpMcpHost(async () => ({ url: ep.url, keyFile: await keyFile(t), header: "X-API-Key" }));
    const err = await (where === "tools/call" ? host.tools().then(() => host.call("endpoint", "list_events", {}, 5_000)) : host.tools()).then(() => null, e => e as Error);
    assert.ok(err, `${where}: no error`);
    assert.ok(!err.message.includes(KEY), `${where}: ${err.message}`);
  }
});

test("a listing longer than the page bound fails (never read as complete), and one deadline bounds the whole listing", async t => {
  const endless = await endpoint(t, (msg, res) => msg.method === "tools/list"
    ? json(res, msg.id, { tools: [{ name: `list_page_${msg.params?.cursor ?? 0}`, annotations: { readOnlyHint: true } }], nextCursor: String(Number(msg.params?.cursor ?? 0) + 1) })
    : plain(msg, res));
  const host = new HttpMcpHost(async () => ({ url: endless.url, keyFile: await keyFile(t), header: "X-API-Key" }));
  await assert.rejects(host.tools(), /pages/);
  // Each step answers in 150 ms; four steps (initialize, notification, two pages) pass a 400 ms deadline.
  const slow = await endpoint(t, (msg, res) => { setTimeout(() => msg.method === "tools/list" && !msg.params?.cursor
    ? json(res, msg.id, { tools: [], nextCursor: "p2" }) : plain(msg, res), 150); });
  const bounded = new HttpMcpHost(async () => ({ url: slow.url, keyFile: await keyFile(t), header: "X-API-Key" }), undefined, 400);
  const started = Date.now();
  await assert.rejects(bounded.tools(), (e: Error) => e.name === "TimeoutError");
  assert.ok(Date.now() - started < 550, `took ${Date.now() - started} ms`);
});

test("an SSE answer settles when it arrives, though the endpoint keeps the stream open", async t => {
  const ep = await endpoint(t, (msg, res) => {
    if (msg.method !== "tools/list") return plain(msg, res);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "list_events", annotations: { readOnlyHint: true } }] } })}\n\n`);
    // Held open.
  });
  const host = new HttpMcpHost(async () => ({ url: ep.url, keyFile: await keyFile(t), header: "X-API-Key" }), undefined, 3_000);
  const started = Date.now();
  assert.equal((await host.tools()).length, 1);
  assert.ok(Date.now() - started < 1_000);
});

test("a read the endpoint fails mid-way is made once more on the host discovery picks: the endpoint again, or the usual host with its own name and schema", async t => {
  const { SourceDirectory } = await import("../server/source-tools");
  // The endpoint again: one tools/call fails (HTTP 500), the listing still works, so the retry goes to the endpoint.
  let failed = 0;
  const flaky = await endpoint(t, (msg, res) => msg.method === "tools/call" && !failed++ ? res.writeHead(500).end() : plain(msg, res));
  const noCli = async () => { throw new Error("mcpproxy must not be asked"); };
  const dir = new SourceDirectory(noCli);
  dir.useHttp(new HttpMcpHost(async () => ({ url: flaky.url, keyFile: await keyFile(t), header: "X-API-Key" })));
  assert.equal((await dir.discover()).host, "http");
  assert.equal(await dir.callTool("endpoint", "list_events", {}, { reason: "test", timeoutMs: 5_000 }), "ok");
  assert.equal(flaky.requests.filter(r => r.method === "tools/call").length, 2);
  assert.equal(dir.hostStats().endpointError, null);
  assert.equal(dir.hostStats().reads.http, 1);

  // The usual host: the endpoint dies; mcpproxy lists the tool with a different input, and the retry is shaped to it.
  let alive = true;
  const dying = await endpoint(t, (msg, res) => alive ? (msg.method === "tools/list"
    ? json(res, msg.id, { tools: [{ name: "acme-tracker__list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { assignee: { type: "string" } } } }] })
    : plain(msg, res)) : res.destroy());
  const runs: string[][] = [];
  const mcpproxy = async (_c: string, args: string[]) => { runs.push(args); return args[0] === "tools"
    ? JSON.stringify([{ server_name: "acme-tracker", name: "list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { owner: { type: "string" } } } }])
    : JSON.stringify({ content: [{ type: "text", text: "via mcpproxy" }] }); };
  const dir2 = new SourceDirectory(mcpproxy);
  dir2.useHttp(new HttpMcpHost(async () => ({ url: dying.url, keyFile: await keyFile(t), header: "X-API-Key" })));
  assert.equal((await dir2.discover()).host, "http");
  alive = false;
  assert.equal(await dir2.callTool("acme-tracker", "list_issues", { assignee: "alice", owner: "alice" }, { reason: "test", timeoutMs: 5_000 }), "via mcpproxy");
  const call = runs.find(r => r[0] === "call")!;
  assert.ok(call.includes(`--json_args=${JSON.stringify({ owner: "alice" })}`), call.join(" "));
});

test("setting the endpoint: the whole change is checked before anything is kept, and a check already running is followed by a new one", async t => {
  const { SourceDirectory } = await import("../server/source-tools");
  const { BriefSources } = await import("../server/brief-sources");
  const { MorningBriefStore } = await import("../server/morning-brief");
  const { testStore } = await import("./support/store-temp-dir");
  const ep = await endpoint(t, plain);
  const store = testStore(MorningBriefStore, await tempDir(t, "follow-up-http-mcp-store-"));
  let release: (() => void) | null = null;
  const run = async (_c: string, args: string[]) => {
    // The first listing is slow: it is the check running when the endpoint is saved.
    if (args[0] === "tools" && !release) await new Promise<void>(r => { release = r; });
    return args[0] === "tools" ? JSON.stringify([{ server_name: "acme-tracker", name: "list_issues", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } }]) : "[]";
  };
  const tools = new SourceDirectory(run);
  tools.useHttp(new HttpMcpHost(async () => (await store.read()).sources.endpoint));
  const sources = new BriefSources({ store, tools, deviceZone: () => "UTC", ranker: async () => ({ lastRunAt: null, health: {}, errors: {} }), sweep: async () => null, githubAccounts: async () => ["alice"], probe: async () => {} });
  const ok: McpEndpoint = { url: ep.url, keyFile: await keyFile(t), header: "X-API-Key" };

  void sources.check();
  await until(() => !!release, "the slow listing started");
  await assert.rejects(sources.set({ endpoint: ok, on: { "mcp:missing": true } }));
  assert.equal((await store.read()).sources.endpoint, null, "a refused change kept the endpoint");

  await sources.set({ endpoint: ok });
  (release as unknown as () => void)();
  await until(() => tools.host() === "http", "the saved endpoint's check", 5_000);
  await sources.settled();
  assert.deepEqual((await store.read()).sources.endpoint, ok);
});

test("a key that crosses the 200-character cut never leaks in part: the key is replaced before any error text is cut", async t => {
  const long = `${"x".repeat(190)}${KEY} trailing`;
  for (const where of ["initialize", "tools/list", "tools/call"]) {
    const ep = await endpoint(t, (msg, res) => {
      if (msg.method !== where) return plain(msg, res);
      if (where === "tools/call") return json(res, msg.id, { content: [{ type: "text", text: long }], isError: true });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32000, message: long } }));
    });
    const host = new HttpMcpHost(async () => ({ url: ep.url, keyFile: await keyFile(t), header: "X-API-Key" }));
    const err = await (where === "tools/call" ? host.tools().then(() => host.call("endpoint", "list_events", {}, 5_000)) : host.tools()).then(() => null, e => e as Error);
    assert.ok(err, `${where}: no error`);
    // Any prefix of the key that survived a cut is a leak.
    assert.ok(!err.message.includes(KEY.slice(0, 6)), `${where}: ${err.message.slice(180)}`);
  }
});

test("a request waiting on a session another request is opening keeps its own deadline", async t => {
  const ep = await endpoint(t, (msg, res) => msg.method === "initialize" ? void setTimeout(() => plain(msg, res), 2_000) : plain(msg, res));
  // One setting for both requests, so the second waits on the first's opening.
  const setting: McpEndpoint = { url: ep.url, keyFile: await keyFile(t), header: "X-API-Key" };
  const host = new HttpMcpHost(async () => setting);
  const long = host.tools(10_000);
  await until(() => ep.requests.length > 0, "the slow opening started");
  const started = Date.now();
  await assert.rejects(host.tools(300), (e: Error) => e.name === "TimeoutError");
  assert.ok(Date.now() - started < 1_000, `the short request waited ${Date.now() - started} ms on the long one's opening`);
  assert.equal((await long).length, 1, "the long request still gets its session");
});
