import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { testStore, tempDir } from "./support/store-temp-dir";
import { Alerts, type AlertsStore, type CallPluginFn } from "../server/alerts";
import { AgentActions, type AgentActionDeps } from "../server/agent-actions";
import { attentionSetInput, linkReply, safeLink, withoutValue, type AttentionSetInput } from "../shared/alerts";
import { alertActRpc } from "../shared/contracts";
import { needsYou } from "../shared/attention";
import { dismissItem } from "../server/dismiss";
import type { State, Workspace } from "../shared/model";
import { clock, workspace } from "./fixtures";

// another-plugin-s-ask-is-one-needs-you-row (invariant 262), 2026-12-16: a plugin's button can open a link
// (`opens: "link"`, the RPC answers an https url) and take one input (`field`), and a plugin can ask to be told when
// its row is removed (`dismissRpc`). Every field value is a secret: it reaches the plugin and nothing else. Every
// string here is invented.

const SOURCE = "acme-sync";
const SENTINEL = "sentinel-Zq7xK2vP9wLm";
const link = { label: "Connect", plugin: SOURCE, rpc: "link.open", input: { target: "acme-drive" }, opens: "link" as const };
const linkWithField = { ...link, rpc: "link.finish", field: { name: "code", label: "Code", placeholder: "Paste the code", secret: true, submitLabel: "Finish" }, dismissRpc: "link.cancel" };
const set = (patch: Partial<AttentionSetInput> = {}): AttentionSetInput => attentionSetInput.parse({
  source: SOURCE,
  items: [
    { key: "drive", title: "Connect acme-drive", detail: "Agents can use it once you connect", severity: "warning", action: link },
    { key: "mail", workspaceId: "ws-tracked", title: "Connect acme-mail", severity: "warning", action: linkWithField },
  ],
  ...patch,
});

function fakeStore(list: Workspace[]): AlertsStore & { workspaces: Workspace[] } {
  const s = {
    workspaces: list,
    async snapshot() { return { workspaces: s.workspaces }; },
    async mutateWorkspace<T>(id: string, work: (w: Workspace) => T | Promise<T>): Promise<T> {
      const i = s.workspaces.findIndex(w => w.id === id);
      const draft = structuredClone(s.workspaces[i]!);
      const value = await work(draft);
      s.workspaces = s.workspaces.with(i, draft);
      return value;
    },
  };
  return s;
}

/** Everything written to the console while `work` runs. */
async function captureLogs<T>(work: () => Promise<T>): Promise<{ value: T; logs: string }> {
  const lines: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const kept = methods.map(m => console[m]);
  const write = process.stderr.write.bind(process.stderr), out = process.stdout.write.bind(process.stdout);
  for (const m of methods) console[m] = (...args: unknown[]) => { lines.push(args.map(a => typeof a === "string" ? a : JSON.stringify(a)).join(" ")); };
  process.stderr.write = ((chunk: unknown, ...rest: unknown[]) => { lines.push(String(chunk)); return true || write(chunk as never, ...rest as never[]); }) as typeof process.stderr.write;
  process.stdout.write = ((chunk: unknown, ...rest: unknown[]) => { lines.push(String(chunk)); return true || out(chunk as never, ...rest as never[]); }) as typeof process.stdout.write;
  try { return { value: await work(), logs: lines.join("\n") }; }
  finally { methods.forEach((m, i) => { console[m] = kept[i]!; }); process.stderr.write = write; process.stdout.write = out; }
}

/** Every file under `dir`, read as text. */
async function filesUnder(dir: string): Promise<string> {
  const names = await readdir(dir, { recursive: true, withFileTypes: true });
  const texts = await Promise.all(names.filter(n => n.isFile()).map(n => readFile(join(n.parentPath, n.name), "utf8").catch(() => "")));
  return texts.join("\n");
}

async function setup(t: { after(fn: () => Promise<void> | void): void }, answer: (method: string, input: unknown) => Awaited<ReturnType<CallPluginFn>>) {
  const dir = await tempDir(t, "attention-link-field-");
  const store = fakeStore([workspace({ id: "ws-tracked", title: "acme-web" })]);
  const calls: { method: string; input: unknown }[] = [];
  const alerts = testStore(Alerts, dir, store, (async (_plugin, method, input) => { calls.push({ method, input }); return answer(method, input); }) as CallPluginFn, () => clock);
  return { alerts, store, calls, dir };
}

test("the contract: opens is only \"link\", a field has a key-like name and needs an object input, dismissRpc is an RPC name", () => {
  const item = { key: "k", title: "Connect acme-drive", severity: "warning" as const };
  const ok = (action: Record<string, unknown>) => attentionSetInput.safeParse({ source: SOURCE, items: [{ ...item, action }] }).success;
  assert.equal(ok(link), true);
  assert.equal(ok(linkWithField), true);
  assert.equal(ok({ ...link, opens: "tab" }), false);
  assert.equal(ok({ ...linkWithField, field: { ...linkWithField.field, name: "has space" } }), false);
  assert.equal(ok({ ...linkWithField, field: { ...linkWithField.field, label: "" } }), false);
  assert.equal(ok({ ...linkWithField, input: ["a"] }), false, "the value needs an object to go into");
  assert.equal(ok({ ...linkWithField, input: undefined }), true);
  assert.equal(ok({ ...link, dismissRpc: "" }), false);
  // Kept on the item as sent: the field's words are the plugin's, never a value.
  const rows = set().items.map(i => i.action);
  assert.deepEqual(rows[1], linkWithField);
});

test("links: https only, and a reply without one is fine only when a value went with the press", () => {
  assert.equal(safeLink("https://auth.example.com/authorize?x=1"), "https://auth.example.com/authorize?x=1");
  for (const bad of ["http://auth.example.com/", "javascript:alert(1)", "file:///etc/passwd", "data:text/html,hi", "https://", "not a url", 7, null, `https://a.example.com/${"x".repeat(4100)}`]) assert.equal(safeLink(bad), null, String(bad).slice(0, 40));
  assert.deepEqual(linkReply({ url: "https://auth.example.com/a" }, SOURCE, undefined), { url: "https://auth.example.com/a" });
  assert.deepEqual(linkReply({}, SOURCE, undefined), { url: null, failed: "acme-sync didn't send a link." });
  assert.deepEqual(linkReply({}, SOURCE, SENTINEL), { url: null, failed: null }, "the plugin took the input instead");
  assert.match((linkReply({ url: "http://auth.example.com/a" }, SOURCE, undefined) as { failed: string }).failed, /isn't https/);
  assert.match((linkReply({ url: `https://auth.example.com/?c=${SENTINEL}` }, SOURCE, SENTINEL) as { failed: string }).failed, /sent back what you typed/);
  assert.equal(withoutValue(`bad code ${SENTINEL} (${encodeURIComponent(SENTINEL)})`, SENTINEL), "bad code [hidden] ([hidden])");
});

test("a link button answers the https url it got; a non-https or missing link fails on the row like any button", async t => {
  let reply: unknown = { url: "https://auth.example.com/authorize?state=abc" };
  const { alerts, calls } = await setup(t, () => ({ status: "ok", value: reply }));
  await alerts.set(set());
  const out = await alerts.act(SOURCE, "drive");
  assert.deepEqual(out, { ok: true, url: "https://auth.example.com/authorize?state=abc", text: "Connect: open https://auth.example.com/authorize?state=abc" });
  assert.deepEqual(calls, [{ method: "link.open", input: { target: "acme-drive" } }]);
  reply = { url: "http://auth.example.com/authorize" };
  const plain = await alerts.act(SOURCE, "drive");
  assert.deepEqual([plain.ok, plain.url], [false, undefined]);
  assert.equal((await alerts.homeRows())[0]!.failed!.text, "acme-sync sent a link that isn't https, so it wasn't opened.");
  reply = {};
  assert.equal((await alerts.act(SOURCE, "drive")).text, "acme-sync didn't send a link.");
  reply = { url: "https://auth.example.com/again" };
  assert.equal((await alerts.act(SOURCE, "drive")).ok, true);
  assert.equal((await alerts.homeRows())[0]!.failed, null, "a working press clears the failure");
  await assert.rejects(alerts.act(SOURCE, "drive", "x"), /takes no input/, "a value for a row with no field is refused, not dropped");
});

test("the field's value goes to the plugin under its name for that one press, and nowhere else: state, logs, results, history", async t => {
  // The plugin's error echoes its input, as careless code does.
  let fail = true;
  const { alerts, calls, store, dir } = await setup(t, (_method, input) => fail
    ? { status: "unknown", reason: "error", message: `rejected ${JSON.stringify(input)}` }
    : { status: "ok", value: {} });
  await alerts.set(set());
  const { value: results, logs } = await captureLogs(async () => {
    const failed = await alerts.act(SOURCE, "mail", SENTINEL);
    fail = false;
    const done = await alerts.act(SOURCE, "mail", SENTINEL);
    return [failed, done];
  });
  assert.deepEqual(calls.map(c => c.input), [{ target: "acme-drive", code: SENTINEL }, { target: "acme-drive", code: SENTINEL }], "the plugin gets it, both times");
  assert.equal(results[0]!.ok, false);
  assert.equal(results[0]!.text, 'rejected {"target":"acme-drive","code":"[hidden]"}', "the plugin's echo is hidden");
  assert.equal(results[1]!.ok, true, "no link back is fine once a value went with the press");
  await alerts.flush();
  const kept = JSON.stringify(store.workspaces) + await filesUnder(dir);
  assert.ok(!kept.includes(SENTINEL), "never in the workspace's alert, attention.json or any file");
  assert.ok(!JSON.stringify(results).includes(SENTINEL), "never in a result");
  assert.ok(!logs.includes(SENTINEL), "never logged");
  // Needs you, Catch up and every surface read the item from state: nothing there carries it.
  assert.ok(!JSON.stringify(needsYou(store.workspaces[0]!, clock)).includes(SENTINEL));
  // A field the developer left empty sends the input as it is.
  calls.length = 0;
  await alerts.act(SOURCE, "mail", "  ");
  assert.deepEqual(calls[0]!.input, { target: "acme-drive" });
});

test("alert_action takes the value, and neither its dry run nor its confirm shows it", async t => {
  const { alerts, calls, store, dir } = await setup(t, (_method, input) => ({ status: "unknown", reason: "error", message: `bad ${(input as { code?: string }).code}` }));
  await alerts.set(set());
  const state = { version: 1, workspaces: store.workspaces } as unknown as State;
  const notes: string[] = [];
  const rpc = {
    async validate(method: string, input: unknown) { assert.equal(method, "follow.alert-act"); return alertActRpc.input.parse(input); },
    async call(method: string, input: unknown) {
      if (method === "follow.alerts") return alerts.list();
      const { id, value } = input as { id: string; value?: string };
      const [source, key] = id.split("/") as [string, string];
      return alerts.act(source, key, value);
    },
  };
  const agent = new AgentActions({ store: { snapshot: async () => state, mutate: async <T>(fn: (s: State) => T) => fn(state) }, prActions: {} as AgentActionDeps["prActions"], engine: {} as AgentActionDeps["engine"],
    inbox: { list: async () => ({ enabled: true, rows: [] }), act: async () => ({ results: [] }), noteAction: async (by: string, agentId: string, action: string) => { notes.push(`${by}>${agentId}:${action}`); } }, rpc } as unknown as AgentActionDeps);
  const { value: results, logs } = await captureLogs(async () => {
    const plan = await agent.run("helper", "alert_action", { id: `${SOURCE}/mail`, value: SENTINEL }) as { planId: string; change: Record<string, unknown> };
    assert.equal(plan.change.value, "(hidden)");
    const done = await agent.run("helper", "alert_action", { confirm: true, planId: plan.planId });
    return [plan, done];
  });
  assert.equal(calls.at(-1)!.input && (calls.at(-1)!.input as { code: string }).code, SENTINEL, "the plugin got it");
  assert.ok(!JSON.stringify(results).includes(SENTINEL), "dry run and confirm never echo it");
  assert.ok(!logs.includes(SENTINEL));
  assert.ok(!notes.join().includes(SENTINEL), "the ledger names the tool only");
  await alerts.flush();
  assert.ok(!(JSON.stringify(store.workspaces) + await filesUnder(dir)).includes(SENTINEL));
  // A link button pressed by an agent: the url comes back as text, to hand the developer.
  const linked = await setup(t, () => ({ status: "ok", value: { url: "https://auth.example.com/authorize?state=abc" } }));
  await linked.alerts.set(set());
  assert.match((await linked.alerts.act(SOURCE, "drive")).text, /https:\/\/auth\.example\.com\/authorize\?state=abc/);
});

test("Remove tells the plugin when its action has a dismissRpc; otherwise it says it only hides the row", async t => {
  let answer: Awaited<ReturnType<CallPluginFn>> = { status: "ok", value: {} };
  const { alerts, calls, store } = await setup(t, () => answer);
  await alerts.set(set({ items: [...set().items, { key: "home-cancel", title: "Connect acme-chat", severity: "warning", action: { ...linkWithField, input: { target: "acme-chat" } } }] }));
  // A Home-level row without dismissRpc.
  await alerts.dismissHome(SOURCE, "drive");
  assert.equal(await alerts.tellRemoved(SOURCE, "drive", null), "This only hides the row; acme-sync still has it.");
  assert.deepEqual(calls, [], "nothing to tell");
  // A Home-level row with one: called with the action's input, on the source only.
  await alerts.dismissHome(SOURCE, "home-cancel");
  assert.equal(await alerts.tellRemoved(SOURCE, "home-cancel", null), "acme-sync was told to drop it.");
  assert.deepEqual(calls, [{ method: "link.cancel", input: { target: "acme-chat" } }]);
  // A workspace's row, through the one dismiss path, then the same tell.
  await store.mutateWorkspace("ws-tracked", w => { dismissItem(w, `alert:${SOURCE}/mail`, { kind: "developer" } as never, clock); });
  answer = { status: "absent", reason: "not-installed" };
  assert.equal(await alerts.tellRemoved(SOURCE, "mail", "ws-tracked"), "This only hid the row: acme-sync isn't running. Open it to fix this there.");
  assert.equal(calls.length, 2, "told again, and the failure said");
});
