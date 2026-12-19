// one-click-sidebar-where-paseo-allows-it (invariant 801). Paseo 0.21's client.sidebarView answers whether
// Follow-up's view is the sidebar and lets setup switch it in one click; an agent's use_sidebar_view switches each open
// client once. An older Paseo has no controller: the mount count and the picture stay, and requests are left alone.
// Rendered under the strict native stand-in (tests/support/native), as tests/native-render.test.ts does.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { createElement as ce } from "react";
import { SIDEBAR_REQUEST_FRESH_MS, sidebarRequestDue, sidebarSetupWay } from "../shared/sidebar-setup";
const createElement = (type: unknown, props: unknown, ...kids: unknown[]) => ce(type as never, props as never, ...(kids as never[]));

register("./support/native/hooks.mjs", import.meta.url);
type Node = { type: unknown; props: Record<string, unknown>; children: unknown[] };
const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { root: { findAll(f: (n: Node) => boolean): Node[] }; unmount(): void }; act: (f: () => unknown) => Promise<void> };
const inbox = await import("../client/inbox");
const { SidebarSetup } = await import("../client/sidebar-rows");
const { publishDisplayDoc, forgetDisplayDoc } = await import("../client/display-store");

const colors = new Proxy({}, { get: () => "#888888" });
const theme = new Proxy({ colors }, { get: (t, k) => (k in t ? t[k as keyof typeof t] : colors) }) as never;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(el: unknown) {
  let r: ReturnType<typeof create> | undefined;
  const orig = console.error; console.error = () => {};
  try { await act(async () => { r = create(el); }); } finally { console.error = orig; }
  return r!;
}
const texts = (r: Awaited<ReturnType<typeof render>>) => r.root.findAll(n => n.type === "Text" || (n.type as { displayName?: string })?.displayName === "Text")
  .flatMap(n => n.children).filter(c => typeof c === "string").join(" ");
const useButton = (r: Awaited<ReturnType<typeof render>>) => r.root.findAll(n => n.props.testID === "sidebar-setup-use-view" && typeof n.props.onPress === "function")[0];
const hasPicture = (r: Awaited<ReturnType<typeof render>>) => r.root.findAll(n => typeof n.props.accessibilityLabel === "string" && /Settings, Sidebar page/.test(n.props.accessibilityLabel as string)).length > 0;

/** A fake Paseo 0.21 controller: Follow-up's view is "needs-you"; select resolves or rejects. */
function fakeController(o: { fail?: boolean; failTimes?: number; noSelectDefault?: boolean } = {}) {
  let selected = "default"; const listeners = new Set<() => void>(); const selects: string[] = []; let fails = o.failTimes ?? 0;
  return {
    selects, set(id: string) { selected = id; listeners.forEach(l => l()); },
    api: {
      isActive: (id: string) => selected === `p/${id}`,
      select: async (id: string) => { selects.push(id); if (o.fail || fails-- > 0) throw new Error("refused"); selected = `p/${id}`; listeners.forEach(l => l()); },
      subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
      ...(o.noSelectDefault ? {} : { selectDefault: async () => { selects.push("<default>"); if (fails-- > 0) throw new Error("refused"); selected = "default"; listeners.forEach(l => l()); } }),
    },
  };
}

test("a request applies once per device, only while fresh", () => {
  const now = Date.parse("2026-12-15T10:00:00Z");
  const at = new Date(now - 60_000).toISOString();
  assert.equal(sidebarRequestDue({ at, by: "a" }, null, now), true);
  assert.equal(sidebarRequestDue({ at, by: "a" }, at, now), false, "already applied on this device");
  assert.equal(sidebarRequestDue({ at: new Date(now - SIDEBAR_REQUEST_FRESH_MS - 1).toISOString(), by: "a" }, null, now), false, "a device opened later never switches on an old ask");
  assert.equal(sidebarRequestDue(undefined, null, now), false);
  assert.equal(sidebarRequestDue({ at: "soon", by: "a" }, null, now), false);
  assert.equal(sidebarSetupWay(true), "button");
  assert.equal(sidebarSetupWay(false), "picture");
});

test("older Paseo (no client.sidebarView): no controller, the place and its picture, the mount count decides", async () => {
  assert.equal(inbox.sidebarViewController({} as never), null);
  assert.equal(inbox.sidebarViewController({ sidebarView: { isActive: () => true } } as never), null, "a partial shape isn't trusted");
  const off = inbox.installSidebarViewChoice({} as never);
  inbox.markSidebarViewOffered();
  const r = await render(createElement(SidebarSetup, { theme, compact: false }));
  assert.match(texts(r), /Or make Follow-up the whole sidebar/);
  assert.equal(useButton(r), undefined, "no button where Paseo can't switch");
  assert.ok(hasPicture(r), "the picture of Paseo's picker");
  // The mount count still hides the group once the view is on screen.
  function Mounted() { inbox.useSidebarViewMounted(); return null; }
  let mounted: ReturnType<typeof create> | undefined;
  await act(async () => { mounted = create(createElement(Mounted, {})); });
  assert.doesNotMatch(texts(r), /Or make Follow-up the whole sidebar/);
  await act(async () => { mounted!.unmount(); });
  assert.match(texts(r), /Or make Follow-up the whole sidebar/, "back when the view goes");
  // A request is left alone (nothing to call).
  assert.doesNotThrow(() => publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at: new Date().toISOString(), by: "a" } } }));
  r.unmount(); off(); forgetDisplayDoc();
});

test("Paseo 0.21: isActive + subscribe decide, Use Follow-up's view selects, a fresh agent request switches once", async () => {
  try { (globalThis as { localStorage?: Storage }).localStorage?.clear(); } catch { /* none */ }
  const fake = fakeController();
  const off = inbox.installSidebarViewChoice({ sidebarView: fake.api } as never);
  inbox.markSidebarViewOffered();
  const r = await render(createElement(SidebarSetup, { theme, compact: false }));
  const button = useButton(r);
  assert.ok(button, "one click where Paseo allows it");
  assert.equal(hasPicture(r), false, "no picture beside the button");
  await act(async () => { (button.props.onPress as () => void)(); await Promise.resolve(); });
  assert.deepEqual(fake.selects, ["needs-you"]);
  assert.doesNotMatch(texts(r), /Or make Follow-up the whole sidebar/, "chosen: Paseo's own answer hides the group, no mount needed");
  assert.match(texts(r), /Follow-up is your sidebar now/, "says it happened (a phone's sidebar is a closed drawer)");
  await act(async () => { fake.set("default"); });
  assert.match(texts(r), /Or make Follow-up the whole sidebar/, "switched back in Paseo: offered again");
  // An agent's use_sidebar_view: a fresh request switches once; the same request again doesn't; an old one never does.
  const at = new Date().toISOString();
  await act(async () => { publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at, by: "a" } } }); await Promise.resolve(); });
  assert.deepEqual(fake.selects, ["needs-you", "needs-you"]);
  await act(async () => { fake.set("default"); publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at, by: "a" } } }); await Promise.resolve(); });
  assert.equal(fake.selects.length, 2, "once per request");
  await act(async () => { publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at: new Date(Date.now() - SIDEBAR_REQUEST_FRESH_MS - 5_000).toISOString(), by: "a" } } }); await Promise.resolve(); });
  assert.equal(fake.selects.length, 2, "an old request never switches");
  r.unmount(); off(); forgetDisplayDoc();
  assert.equal(inbox.sidebarViewController({} as never), null);
});

test("two hosts' requests over one localStorage: each applies, one key per request, old keys pruned (invariant 314)", async () => {
  const data = new Map<string, string>([["follow-up:sidebar-view-applied:2020-01-01T00:00:00.000Z", "1"]]);
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, String(v)); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; },
  };
  try {
    const fake = fakeController();
    const off = inbox.installSidebarViewChoice({ sidebarView: fake.api } as never);
    const newer = new Date(Date.now() - 1_000).toISOString(), older = new Date(Date.now() - 60_000).toISOString();
    // Host B's newer request lands first; host A's older one (still fresh) must still switch.
    await act(async () => { publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at: newer, by: "b" } } }); await Promise.resolve(); });
    await act(async () => { fake.set("default"); publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at: older, by: "a" } } }); await Promise.resolve(); });
    assert.equal(fake.selects.length, 2, "each host's request applies");
    assert.deepEqual([...data.keys()].sort(), [`follow-up:sidebar-view-applied:${newer}`, `follow-up:sidebar-view-applied:${older}`].sort(), "a key per request; the stale one is gone");
    off(); forgetDisplayDoc();
  } finally { delete (globalThis as { localStorage?: unknown }).localStorage; }
});

test("Paseo 0.21 refusing the switch: the group says so and names the place", async () => {
  const fake = fakeController({ fail: true });
  const off = inbox.installSidebarViewChoice({ sidebarView: fake.api } as never);
  const r = await render(createElement(SidebarSetup, { theme, compact: true }));
  await act(async () => { (useButton(r).props.onPress as () => void)(); await Promise.resolve(); await Promise.resolve(); });
  assert.match(texts(r), /Paseo didn't switch/);
  assert.match(texts(r), /Settings → Sidebar → View → Follow-up: Needs you/);
  r.unmount(); off();
});

test("an agent's request for Paseo's default view switches back with selectDefault, else select(\"default\")", async () => {
  try { (globalThis as { localStorage?: Storage }).localStorage?.clear(); } catch { /* none */ }
  for (const noSelectDefault of [false, true]) {
    const fake = fakeController({ noSelectDefault });
    fake.set("p/needs-you");
    const off = inbox.installSidebarViewChoice({ sidebarView: fake.api } as never);
    const at = new Date(Date.now() - (noSelectDefault ? 2_000 : 1_000)).toISOString();
    await act(async () => { publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at, by: "a", view: "default" } } }); await Promise.resolve(); });
    assert.deepEqual(fake.selects, [noSelectDefault ? "default" : "<default>"], "back to Paseo's own list, never Follow-up's");
    assert.equal(fake.api.isActive("needs-you"), false);
    off(); forgetDisplayDoc();
  }
});

test("a switch that failed is not applied: the same request switches on its next delivery, never twice at once", async () => {
  try { (globalThis as { localStorage?: Storage }).localStorage?.clear(); } catch { /* none */ }
  for (const view of ["follow-up", "default"] as const) {
    const fake = fakeController({ failTimes: 1 });
    if (view === "default") fake.set("p/needs-you");
    const off = inbox.installSidebarViewChoice({ sidebarView: fake.api } as never);
    const at = new Date(Date.now() - (view === "default" ? 3_000 : 4_000)).toISOString();
    const deliver = () => publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at, by: "a", view } } });
    // Two deliveries before the first switch settles: one call in flight, not two.
    await act(async () => { deliver(); deliver(); await Promise.resolve(); await Promise.resolve(); });
    assert.equal(fake.selects.length, 1, `${view}: one switch in flight`);
    await act(async () => { deliver(); await Promise.resolve(); await Promise.resolve(); });
    assert.equal(fake.selects.length, 2, `${view}: the failed switch is tried again`);
    assert.equal(fake.api.isActive("needs-you"), view === "follow-up");
    await act(async () => { deliver(); await Promise.resolve(); await Promise.resolve(); });
    assert.equal(fake.selects.length, 2, `${view}: applied once it worked`);
    off(); forgetDisplayDoc();
  }
});

test("two hosts' requests in the same millisecond for different views: both apply (the applied key names the view)", async () => {
  try { (globalThis as { localStorage?: Storage }).localStorage?.clear(); } catch { /* none */ }
  const fake = fakeController();
  const off = inbox.installSidebarViewChoice({ sidebarView: fake.api } as never);
  const at = new Date(Date.now() - 5_000).toISOString();
  await act(async () => { publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at, by: "a" } } }); await Promise.resolve(); await Promise.resolve(); });
  await act(async () => { publishDisplayDoc({ status: "ready", values: { sidebar_view_request: { at, by: "b", view: "default" } } }); await Promise.resolve(); await Promise.resolve(); });
  assert.deepEqual(fake.selects, ["needs-you", "<default>"]);
  off(); forgetDisplayDoc();
});
