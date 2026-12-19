// row-actions-go-to-the-rows-host (invariant 903), issue 882. With two hosts, Home's Read on an answer that lives on the second
// host went to the mounted host, which refused it ("No question ..."): the question store every answer card acts
// through (client/more-context.tsx) was the mounted copy's own extras, set once at load, so the fleet's owner routing
// (fleet.extras.questionAction) was never reached. The same flaw sat in every surface that called Paseo's useRpc
// directly with a workspace or agent id. Every id and title here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement as ce } from "react";
import { FLEET_CONTRACT } from "../shared/sidebar-hosts";
const createElement = (type: unknown, props: unknown, ...kids: unknown[]) => ce(type as never, props as never, ...(kids as never[]));

register("./support/native/hooks.mjs", import.meta.url);
const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { unmount(): void }; act: (f: () => Promise<void> | void) => Promise<void> };
const { createFleetSources, setFleetRouter } = await import("../client/fleet");
const { setContextSource } = await import("../client/context-source");
const { useQuestionActs, useWorkspaceQuestions } = await import("../client/your-questions");

type Ask = { id: string; workspaceId: string; state: string };
function fakeCopy(key: string, hostId: string, workspaceId: string, context: Ask[]) {
  const store = { subscribe: () => () => undefined, version: () => 0 };
  const calls: string[] = [];
  const ws = { id: workspaceId, name: "acme ledger", project: "acme", activityAt: null };
  const extras = { ...store, context: () => context, agentActivity: () => null,
    questionAction: async (input: { id: string; action: string }) => {
      calls.push(`${input.action}:${input.id}`);
      const request = context.find(r => r.id === input.id);
      if (!request) throw new Error(`No question ${input.id}.`);
      return { request };
    },
    askContext: async (input: { workspaceId: string }) => { calls.push(`ask:${input.workspaceId}`); return { request: context[0] }; } };
  const sources = {
    paseo: { ...store, all: () => [ws], get: (id: string) => (id === workspaceId ? ws : undefined), stop: async () => undefined },
    live: { ...store, all: () => [], archived: () => [], get: () => undefined, refresh() {}, nudge() {}, resync() {}, revisionOf: () => undefined },
    inbox: { ...store, enabled: () => true, rows: () => [], subagents: () => ({}), overseer: () => null },
    extras,
  };
  return { copy: { key, contract: FLEET_CONTRACT, hostId, label: hostId, online: true, sources: sources as never, rpc: (async () => ({})) as never, paseo: {} as never, openView() {}, dockSide() {} }, calls, extras };
}

const hosts = [{ serverId: "srv-a", label: "host-a", status: "online" }, { serverId: "srv-b", label: "host-b", status: "online" }];

test("882: Read, Reply, Make a task and Ask again on another host's answer go to that host", async () => {
  const a = fakeCopy("copy-a", "srv-a", "wks_a1", [{ id: "ctx-a1", workspaceId: "wks_a1", state: "answered" }]);
  const b = fakeCopy("copy-b", "srv-b", "wks_b1", [{ id: "ctx-b1", workspaceId: "wks_b1", state: "answered" }]);
  // index.client.tsx hands the mounted copy's own extras to the question store at load.
  setContextSource(a.extras as never);
  const fleet = createFleetSources(a.copy as never, [a.copy, b.copy] as never, hosts, []);
  const off = setFleetRouter(fleet);
  let acts: ReturnType<typeof useQuestionActs> | null = null;
  let listed: string[] = [];
  const Probe = () => { acts = useQuestionActs(); listed = useWorkspaceQuestions("wks_b1").all.map(r => r.id); return null; };
  let r: { unmount(): void } | undefined;
  try {
    await act(() => { r = create(createElement(Probe, {})); });
    assert.deepEqual(listed, ["ctx-b1"], "a workspace on host-b shows host-b's questions");
    for (const action of ["read", "reply", "task", "again"]) await acts!.act("ctx-b1", action as never, action === "reply" ? { text: "Use the staging copy." } : {});
    await acts!.ask({ workspaceId: "wks_b1", ask: "Why?", via: "more" });
    assert.deepEqual(b.calls, ["read:ctx-b1", "reply:ctx-b1", "task:ctx-b1", "again:ctx-b1", "ask:wks_b1"]);
    assert.deepEqual(a.calls, [], "nothing reached the mounted host");
  } finally { await act(() => { r?.unmount(); }); off(); setContextSource(null); }
});

test("882: with no fleet on screen the store is the mounted copy's own, as before", async () => {
  const a = fakeCopy("copy-a", "srv-a", "wks_a1", [{ id: "ctx-a1", workspaceId: "wks_a1", state: "answered" }]);
  setContextSource(a.extras as never);
  let acts: ReturnType<typeof useQuestionActs> | null = null;
  const Probe = () => { acts = useQuestionActs(); return null; };
  let r: { unmount(): void } | undefined;
  try {
    await act(() => { r = create(createElement(Probe, {})); });
    await acts!.act("ctx-a1", "read" as never);
    assert.deepEqual(a.calls, ["read:ctx-a1"]);
  } finally { await act(() => { r?.unmount(); }); setContextSource(null); }
});

test("882: no client surface calls Paseo's own useRpc; every call goes through the fleet's routed one", async () => {
  // Paseo's useRpc always reaches the mounted host. useRoutedRpc is exactly that call with no fleet drawn, and sends a
  // call about a workspace or agent another host owns to that host's copy (fleet-sources-route-to-the-owner).
  const dir = join(import.meta.dirname, "..", "client");
  const files = (await readdir(dir, { recursive: true })).filter(f => /\.tsx?$/.test(f) && f !== "fleet.ts");
  const raw: string[] = [];
  for (const f of files) {
    const src = await readFile(join(dir, f), "utf8");
    if (/import\s*\{[^}]*\buseRpc\b[^}]*\}\s*from\s*"@getpaseo\/plugin\/client"/.test(src)) raw.push(f);
  }
  assert.deepEqual(raw, [], "import { useRoutedRpc as useRpc } from \"./fleet\" instead");
});
