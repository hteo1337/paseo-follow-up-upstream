// pill-registers-only-agents-on-screen: Paseo 0.20+ mounts a declarative pill item on each visible agent composer
// (addComposerPillItem). There the Follow-up pill registers a descriptor pill only for agents whose composer is on
// screen, instead of one per inbox row and tracked main agent at app open (hundreds on a busy host). Older hosts keep
// one per wanted agent.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import * as React from "react";

const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { update(el: unknown): void; unmount(): void }; act: (f: () => Promise<void> | void) => Promise<void> };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const root = join(import.meta.dirname, "..");

type PillModule = { contributeFollowUpPill: (client: unknown, deps: unknown) => () => void };
async function bundlePill(): Promise<PillModule> {
  const dir = join(root, "node_modules", ".cache", "follow-pill-on-screen");
  await mkdir(dir, { recursive: true });
  const stub = join(dir, "stub.cjs");
  const names = new Set<string>();
  for (const f of (await readdir(join(root, "client"))).filter(f => /\.tsx?$/.test(f))) {
    const src = await readFile(join(root, "client", f), "utf8");
    for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*"(react-native|@getpaseo\/plugin\/client(?:\/ui)?)"/g)) for (const n of m[1]!.split(",")) { const name = n.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]; if (name) names.add(name); }
  }
  await writeFile(stub, `const deep = new Proxy(function Stub() {}, { get: (_t, k) => typeof k === "symbol" || k === "then" || k === "prototype" ? undefined : deep, construct: () => deep, apply: () => deep });
const special = { Platform: { OS: "web", select: o => o.web ?? o.default }, StyleSheet: { create: s => s, hairlineWidth: 1, flatten: s => s } };
for (const name of ${JSON.stringify([...names])}) exports[name] = special[name] ?? deep;`);
  const out = join(dir, "pill.mjs");
  await build({
    stdin: { contents: `export { contributeFollowUpPill } from "./client/pill";`, resolveDir: root, loader: "ts" },
    bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent", jsx: "automatic",
    alias: { "react-native": stub, "@getpaseo/plugin/client/ui": stub, "@getpaseo/plugin/client": stub },
    external: ["react", "react/*", "zod", "@tanstack/*", "@getpaseo/plugin", "lucide-react-native"],
  });
  return import(`${pathToFileURL(out).href}?t=${Date.now()}`) as Promise<PillModule>;
}

// 40 agents the developer follows, each with a pill to show (Done's undo window: every row has one).
const rows = Array.from({ length: 40 }, (_, i) => ({ agentId: `agent-${i}`, workspaceId: `ws-${i}`, status: "idle", needs: [], snooze: null, brief: null, enable_finish_flags: true }));
const deps = () => ({
  inbox: { rows: () => rows, recent: () => null, doneWindow: () => true, subscribe: () => () => undefined, version: () => 0 },
  live: { all: () => [], get: () => undefined, subscribe: () => () => undefined, version: () => 0 },
  openPanel() {}, openNext() {},
});
function fakeHost(withItems: boolean) {
  const pills: { agentId: string; workspaceId: string; removed: boolean }[] = [];
  let Item: ((p: { agentId: string; workspaceId: string }) => unknown) | null = null;
  const client = {
    addComposerPill(input: { agentId: string; workspaceId: string }) { const p = { agentId: input.agentId, workspaceId: input.workspaceId, removed: false }; pills.push(p); return { update() {}, remove() { p.removed = true; } }; },
    ...(withItems ? { addComposerPillItem(item: { Component: typeof Item }) { Item = item.Component; return () => { Item = null; }; } } : {}),
  };
  return { client, pills, item: () => Item, shown: () => pills.filter(p => !p.removed).map(p => p.agentId).sort() };
}

test("pill-registers-only-agents-on-screen: with pill items, no pill registers at mount; one per composer on screen", { timeout: 60_000 }, async () => {
  const { contributeFollowUpPill } = await bundlePill();
  const host = fakeHost(true);
  const stop = contributeFollowUpPill(host.client, deps());
  const tree = (ids: number[]) => React.createElement(React.Fragment, null, ...ids.map(i => React.createElement(host.item() as never, { key: i, agentId: `agent-${i}`, workspaceId: `ws-${i}` })));
  let r: { update(el: unknown): void; unmount(): void } | undefined;
  try {
    assert.equal(host.pills.length, 0, `registered ${host.pills.length} pills at mount with no composer on screen`);
    assert.ok(host.item(), "one pill item is registered");
    await act(() => { r = create(tree([3])); });
    assert.deepEqual(host.shown(), ["agent-3"], "the composer on screen gets its pill");
    await act(() => { r!.update(tree([3, 7])); });
    assert.deepEqual(host.shown(), ["agent-3", "agent-7"], "a second pane gets its own");
    await act(() => { r!.update(tree([7])); });
    assert.deepEqual(host.shown(), ["agent-7"], "a composer that leaves the screen loses its pill");
    assert.equal(host.pills.length, 2, "nothing else ever registered");
  } finally {
    await act(() => { r?.unmount(); });
    stop();
  }
  assert.equal(host.item(), null, "teardown removes the pill item");
  assert.deepEqual(host.shown(), []);
});

test("pill-registers-only-agents-on-screen: a host without pill items keeps one pill per wanted agent", { timeout: 60_000 }, async () => {
  const { contributeFollowUpPill } = await bundlePill();
  const host = fakeHost(false);
  const stop = contributeFollowUpPill(host.client, deps());
  try { assert.equal(host.shown().length, rows.length); } finally { stop(); }
  assert.deepEqual(host.shown(), []);
});
