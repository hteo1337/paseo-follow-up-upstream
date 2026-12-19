// A read fits its tool's schema (invariant 441, a-read-fits-its-tools-schema). 2026-12-13: a chat server changed its
// search input `keywords` from text to a list of single words, with operators in `filters`; setup's test read still
// sent `keywords: "to:me"`, the server refused it, and the card showed mcpproxy's command line squeezed beside a
// one-letter-per-line label. Every server, tool, id and word here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { shapeArgs, ToolArgsError } from "../shared/tool-args";
import { parseReadTools, type ReadTool } from "../shared/brief-sources";
import { SourceDirectory, SourceReadError, readFailure, type Run } from "../server/source-tools";
import { validateCall } from "../shared/ask";
import { stateInline, testLine, VALUE_LINES } from "../shared/source-setup";
import { act, colors, create, createElement } from "./support/render";


// The chat search as servers list it now (a list of words, operators in filters) and as they listed it before (text).
const NEW_SHAPE = {
  server_name: "acme-chat", name: "search_messages_all", description: "Search messages.",
  inputSchema: { type: "object", required: [], properties: {
    keywords: { type: "array", items: { type: "string" }, description: "Each element a single word or a quoted phrase." },
    filters: { type: "string", description: "Search modifiers: from:, in:, after:" },
    natural_language_query: { type: "string" }, limit: { type: "integer" },
    response_format: { type: "string", enum: ["detailed", "concise"] }, include_context: { type: "boolean" },
  } },
};
const OLD_SHAPE = { ...NEW_SHAPE, inputSchema: { ...NEW_SHAPE.inputSchema, properties: { ...NEW_SHAPE.inputSchema.properties, keywords: { type: "string" } } } };
const CHANNELS = { server_name: "acme-chat", name: "search_channels", description: "", inputSchema: { type: "object", properties: { keywords: { type: "array", items: { type: "string" } } } } };
const tool = (shape: object): ReadTool => parseReadTools(JSON.stringify([shape]))[0];
// Setup's test read for a chat source (server/source-setup.ts testCall), as written.
const CHAT_TEST = { query: "to:me", keywords: "to:me", natural_language_query: "messages to me today", limit: 20 };

test("discovery keeps an input's item type and allowed values", () => {
  const t = tool(NEW_SHAPE);
  assert.deepEqual(t.params?.keywords, { type: "array", description: "Each element a single word or a quoted phrase.", items: "string" });
  assert.deepEqual(t.params?.response_format?.enum, ["detailed", "concise"]);
});

test("setup's chat test read fits the new shape: words as a list, to:me in filters, nothing the tool doesn't take", () => {
  assert.deepEqual(shapeArgs(tool(NEW_SHAPE), CHAT_TEST), { keywords: [], filters: "to:me", natural_language_query: "messages to me today", limit: 20 });
});

test("the old text shape keeps working as it did", () => {
  assert.deepEqual(shapeArgs(tool(OLD_SHAPE), CHAT_TEST), { keywords: "to:me", natural_language_query: "messages to me today", limit: 20 });
});

test("text becomes single words, quoted phrases stay whole, operators join the filters once", () => {
  const t = tool(NEW_SHAPE);
  assert.deepEqual(shapeArgs(t, { keywords: 'launch "release plan" from:<@U0ACME1> after:2026-01-02', filters: "after:2026-01-02" }),
    { keywords: ["launch", '"release plan"'], filters: "after:2026-01-02 from:<@U0ACME1>" });
  assert.deepEqual(shapeArgs(t, { keywords: ["two words", "<@U0ACME1>", "in:#acme-team"] }), { keywords: ["two", "words", "<@U0ACME1>"], filters: "in:#acme-team" });
  // A tool with no operator field keeps them as words.
  assert.deepEqual(shapeArgs(tool(CHANNELS), { keywords: "acme to:me" }), { keywords: ["acme", "to:me"] });
  // A URL is a word, not an operator.
  assert.deepEqual(shapeArgs(t, { keywords: "https://example.com/a" }), { keywords: ["https://example.com/a"] });
});

test("plain conversions: a list to text, a number or a switch written as text", () => {
  const t = tool({ ...NEW_SHAPE, inputSchema: { ...NEW_SHAPE.inputSchema, properties: { ...NEW_SHAPE.inputSchema.properties, filters: { type: "string" } } } });
  assert.deepEqual(shapeArgs(t, { filters: ["in:#acme", "after:2026-01-02"], limit: "20", include_context: "false" }), { filters: "in:#acme after:2026-01-02", limit: 20, include_context: false });
  assert.deepEqual(shapeArgs(tool({ ...CHANNELS, inputSchema: { type: "object", properties: { limit: { type: "string" } } } }), { limit: 20 }), { limit: "20" });
});

test("a value that doesn't fit is refused before the call, naming the field", () => {
  const t = tool(NEW_SHAPE);
  const refused = (args: Record<string, unknown>) => { try { shapeArgs(t, args); return null; } catch (e) { assert.ok(e instanceof ToolArgsError); return { field: e.field, message: e.message }; } };
  assert.deepEqual(refused({ keywords: { a: 1 } }), { field: "keywords", message: "search_messages_all's keywords takes a list, not an object" });
  assert.deepEqual(refused({ keywords: [1] }), { field: "keywords", message: "search_messages_all's keywords takes a list of text, not a number in it" });
  assert.deepEqual(refused({ response_format: "full" }), { field: "response_format", message: 'search_messages_all\'s response_format takes one of detailed, concise, not "full"' });
  assert.deepEqual(refused({ limit: "many" }), { field: "limit", message: "search_messages_all's limit takes a whole number, not text" });
  const needs = tool({ ...NEW_SHAPE, inputSchema: { ...NEW_SHAPE.inputSchema, required: ["natural_language_query"] } });
  assert.throws(() => shapeArgs(needs, { keywords: "acme" }), (e: unknown) => e instanceof ToolArgsError && e.field === "natural_language_query" && e.message === "search_messages_all needs natural_language_query");
});

test("Ask's plan check uses the same rule", () => {
  const v = validateCall([tool(NEW_SHAPE)], { tool: "search_messages_all", args: { response_format: "full" } });
  assert.deepEqual(v, { ok: false, error: 'search_messages_all\'s response_format takes one of detailed, concise, not "full"' });
});

/** A directory over a fake mcpproxy: the listing above, and every tool-read's arguments recorded. */
function directory(shapes: object[], reply: (args: string[]) => Promise<string> = async () => JSON.stringify({ content: [{ text: JSON.stringify({ messages: [{}, {}] }) }] })) {
  const reads: Record<string, unknown>[] = [];
  const run: Run = async (command, args) => {
    if (args[0] === "tools") return JSON.stringify(shapes);
    const json = args.find(a => a.startsWith("--json_args="));
    reads.push(JSON.parse(json!.slice("--json_args=".length)) as Record<string, unknown>);
    return reply(args);
  };
  return { d: new SourceDirectory(run, () => Date.parse("2026-03-04T09:00:00Z")), reads };
}

test("every read path shapes its arguments: a recipe read and a read by name", async () => {
  const { d, reads } = directory([NEW_SHAPE, CHANNELS]);
  await d.call("chat", "messages", CHAT_TEST, { reason: "test", timeoutMs: 5_000 });
  await d.callTool("acme-chat", "search_messages_all", CHAT_TEST, { reason: "test", timeoutMs: 5_000 });
  assert.deepEqual(reads, [
    { keywords: [], filters: "to:me", natural_language_query: "messages to me today", limit: 20 },
    { keywords: [], filters: "to:me", natural_language_query: "messages to me today", limit: 20 },
  ]);
});

test("a refused shape never reaches the server", async () => {
  const { d, reads } = directory([NEW_SHAPE, CHANNELS]);
  await assert.rejects(d.callTool("acme-chat", "search_messages_all", { response_format: "full" }, { reason: "test", timeoutMs: 5_000 }), ToolArgsError);
  assert.equal(reads.length, 0);
});

/** What execFile rejects with when mcpproxy exits non-zero: the command line first. */
const execError = (o: { stdout?: string; stderr?: string; killed?: boolean; signal?: string }) => Object.assign(
  new Error(`Command failed: mcpproxy call tool-read --tool-name=acme-chat:search_messages_all --json_args={"keywords":"to:me"} --reason=Follow-up: test\n${o.stderr ?? ""}`),
  { code: o.killed ? null : 1, stdout: o.stdout ?? "", stderr: o.stderr ?? "", killed: !!o.killed, signal: o.signal ?? null });

test("a failed read says why in plain words; the command line only behind its detail", async () => {
  const cases: [ReturnType<typeof execError>, string][] = [
    [execError({ stderr: "Error: upstream acme-chat: invalid_arguments\n" }), "upstream acme-chat: invalid_arguments"],
    [execError({ stdout: JSON.stringify({ content: [{ text: "keywords must be an array\nat line 3" }], isError: true }) }), "keywords must be an array"],
    [execError({ killed: true, signal: "SIGTERM" }), "It didn't answer within 60 s."],
    [execError({}), "The read failed."],
  ];
  for (const [e, reason] of cases) {
    const plain = readFailure(e, 60_000);
    assert.ok(plain instanceof SourceReadError);
    assert.equal(plain.message, reason);
    assert.doesNotMatch(plain.message, /Command failed|--tool-name|json_args/);
    assert.match((plain as SourceReadError).detail ?? "", /Command failed: mcpproxy call tool-read/);
  }
  const { d } = directory([NEW_SHAPE, CHANNELS], async () => { throw execError({ stderr: "Error: upstream acme-chat: invalid_arguments\n" }); });
  await assert.rejects(d.call("chat", "messages", CHAT_TEST, { reason: "test", timeoutMs: 60_000 }), (e: unknown) => e instanceof SourceReadError && e.message === "upstream acme-chat: invalid_arguments");
});

test("the card's line says the reason, never the command", () => {
  assert.equal(testLine({ ok: false, error: "upstream acme-chat: invalid_arguments" }), "Couldn't read it: upstream acme-chat: invalid_arguments");
  assert.equal(stateInline("Read 23 messages"), true);
  assert.equal(stateInline("Couldn't read it: Upstream acme-chat: invalid_arguments"), false);
});

// The card under the native stand-in: the name keeps its width, a long error goes under it, clamped, with Details.
type Node = { type: unknown; props: Record<string, any>; children: unknown[] };
type Rendered = { root: { findAll(f: (n: Node) => boolean): Node[] }; unmount(): void };
const { SetupCardView } = await import("../client/source-setup");
const textOf = (n: Node): string => n.children.map(k => typeof k === "string" ? k : textOf(k as Node)).join("");
const flat = (style: unknown): Record<string, unknown> => Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style ?? {}) as Record<string, unknown>;

for (const compact of [false, true]) test(`a failed test read's card keeps the name whole and the error readable (${compact ? "phone" : "panel"})`, async () => {
  const error = `Couldn't read it: Upstream acme-chat refused the search: ${"keywords_must_be_a_list_of_single_words_".repeat(6)}and more after it`;
  const detail = `Command failed: mcpproxy call tool-read --tool-name=acme-chat:search_messages_all --json_args={"keywords":"to:me"}\nError: ${error}`;
  let r!: Rendered;
  await act(() => { r = create(createElement(SetupCardView, { card: { kind: "test", server: "acme-chat", label: "acme-chat", ok: false, line: error, detail }, c: colors, compact })); });
  const texts = r.root.findAll(n => n.type === "Text" || (n.type as { displayName?: string })?.displayName === "Text");
  const name = texts.find(n => textOf(n) === "acme-chat")!;
  assert.ok(name, "the name is drawn");
  // The name's row: it takes the free width (flex 1, minWidth 0) and nothing beside it is a long, unshrinkable value.
  assert.equal(flat(name.props.style).flex, 1);
  const value = texts.find(n => textOf(n) === error)!;
  assert.ok(value, "the error is drawn");
  assert.notEqual(flat(value.props.style).flexShrink, 0, "the error never takes the name's width");
  assert.equal(value.props.numberOfLines, VALUE_LINES, "clamped until More");
  assert.ok(!texts.some(n => textOf(n) === detail), "the command line is hidden until Details");
  const press = (label: string) => r.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === "function")[0];
  await act(() => press("More").props.onPress());
  assert.equal(r.root.findAll(n => textOf(n) === error && n.props.numberOfLines !== undefined).length, 0, "More shows it all");
  await act(() => press("Details").props.onPress());
  assert.ok(r.root.findAll(n => textOf(n) === detail).length > 0, "Details shows the whole message");
  await act(() => r.unmount());
});

test("a passing test read keeps its short line beside the name", async () => {
  let r!: Rendered;
  await act(() => { r = create(createElement(SetupCardView, { card: { kind: "test", server: "acme-chat", label: "acme-chat", ok: true, line: "Read 2 messages", detail: null }, c: colors, compact: false })); });
  const line = r.root.findAll(n => textOf(n) === "Read 2 messages" && n.props.style !== undefined)[0];
  assert.equal(flat(line.props.style).flexShrink, 0);
  assert.equal(r.root.findAll(n => n.props.accessibilityLabel === "Details").length, 0);
  await act(() => r.unmount());
});
