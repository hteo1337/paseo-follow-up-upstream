// Invariant 893, content-you-cannot-see-takes-no-click (client/panel.tsx). 2026-12-16, the render checker: at 2560 the
// first click on a question card's More context in Home's pane did nothing, and a second click opened it (4 of 4 runs;
// 1920 was fine). The panel draws one column until it knows its width; once measured wide, it draws the columns, a new
// tree, so every card mounts again and a click that landed on the first one is lost. The columns also wait, invisible,
// for the cards' heights. Until the view is measured and placed, its cards are drawn but take no click.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import * as React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { testQueryClient } from "./support/query-client";
import { workspace, pr, snapshot, clock } from "./fixtures";
import { obligationSchema } from "../shared/model";
import { questionSchema } from "../shared/questions";

const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { unmount(): void }; act: (f: () => Promise<void> | void) => Promise<void> };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const root = join(import.meta.dirname, "..");
type Probe = { texts: number; inert: number; layouts: { testID?: string; onLayout: (e: unknown) => void }[]; rect?: (testID?: string) => { width: number; height: number }; slotMounts?: number };
type ViewModule = { WorkspaceView: (p: Record<string, unknown>) => unknown; publishDisplay: (v: Record<string, unknown>) => void };
/** WorkspaceView bundled for Node: React Native's views draw their children, and the probe counts every Text drawn. */
async function bundleView(): Promise<ViewModule> {
  const dir = join(root, "node_modules", ".cache", "follow-panel-held");
  await mkdir(dir, { recursive: true });
  const stub = join(dir, "stub.cjs");
  // Named exports are listed (esbuild's CommonJS interop copies own keys), read from the client's own imports.
  const names = new Set<string>();
  for (const f of (await readdir(join(root, "client"))).filter(f => /\.tsx?$/.test(f))) {
    const src = await readFile(join(root, "client", f), "utf8");
    for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*"(react-native|@getpaseo\/plugin\/client(?:\/ui)?)"/g)) for (const n of m[1]!.split(",")) { const name = n.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]; if (name) names.add(name); }
  }
  (globalThis as { __panelHeldReact?: unknown }).__panelHeldReact = React;
  await writeFile(stub, `const R = globalThis.__panelHeldReact;
const probe = globalThis.__panelHeldProbe;
const pass = p => R.createElement(R.Fragment, null, typeof p.children === "function" ? p.children({}) : p.children ?? null);
// A component draws its children; anything else (Easing.bezier, Animated.Value…) is an inert value of any shape.
const statics = new Set(["prototype", "$$typeof", "defaultProps", "displayName", "contextType", "contextTypes", "childContextTypes", "getDerivedStateFromProps", "propTypes", "compare", "render", "type", "then"]);
const deep = new Proxy(function Stub() {}, { get: (_t, k) => typeof k === "symbol" || statics.has(k) ? undefined : deep, construct: () => deep,
  apply: (_t, _self, args) => args[0] && typeof args[0] === "object" && !Array.isArray(args[0]) && args.length <= 2 ? pass(args[0]) : deep });
// A view that takes no clicks (pointerEvents "none") marks what it draws: the probe counts those texts apart.
const Inert = R.createContext(false);
// With probe.rect, a view is "in the page": its ref reads a size (getBoundingClientRect) before any paint.
const View = R.forwardRef((p, ref) => {
  R.useImperativeHandle(ref, () => probe.rect ? { getBoundingClientRect: () => probe.rect(p.testID) } : null);
  if (p.onLayout) probe.layouts.push({ testID: p.testID, onLayout: p.onLayout });
  R.useEffect(() => { if (p.onLayout && String(p.onLayout).includes("onHeight(")) probe.slotMounts = (probe.slotMounts ?? 0) + 1; }, []);
  const inert = R.useContext(Inert);
  return p.pointerEvents === "none" && !inert ? R.createElement(Inert.Provider, { value: true }, pass(p)) : pass(p);
});
const Text = p => { if (R.useContext(Inert)) probe.inert++; else probe.texts++; return pass(p); };
const FlatList = p => R.createElement(R.Fragment, null, ...(p.data ?? []).map((item, index) => R.createElement(R.Fragment, { key: p.keyExtractor ? p.keyExtractor(item, index) : index }, p.renderItem({ item, index }))));
const special = { View, Text, FlatList, useWindowDimensions: () => ({ width: 1280, height: 800, scale: 1, fontScale: 1 }), Platform: { OS: "web", select: o => o.web ?? o.default }, StyleSheet: { create: s => s, hairlineWidth: 1, flatten: s => s }, AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) }, AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  useRpc: () => async () => ({}), useToast: () => ({ show() {}, error() {} }), useTabState: (_k, init) => R.useState(init), useAgent: () => null, useSubscription: () => undefined };
for (const name of ${JSON.stringify([...names])}) exports[name] = special[name] ?? deep;`);
  const out = join(dir, "view.mjs");
  await build({
    stdin: { contents: `export { WorkspaceView } from "./client/panel"; export { publishDisplay } from "./client/display-store";`, resolveDir: root, loader: "ts" },
    bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent", jsx: "automatic",
    alias: { "react-native": stub, "@getpaseo/plugin/client/ui": stub, "@getpaseo/plugin/client": stub },
    external: ["react", "react/*", "zod", "@tanstack/*", "@getpaseo/plugin", "lucide-react-native"],
  });
  return import(`${pathToFileURL(out).href}?t=${Date.now()}`) as Promise<ViewModule>;
}

const at = new Date(clock).toISOString();
const ask = (n: number) => questionSchema.parse({ id: `Q${n}`, title: `Pick a rollout window ${n}`, question: "Which window should the migration run in?", options: [{ letter: "A", label: "Tonight" }, { letter: "B", label: "Tomorrow" }], askedBy: "main-agent", askedAt: at, mode: "stop" });
// A busy workspace, the way the panel's cost shows: open questions in Needs you, a stack of PRs and a list of tasks.
const busy = workspace({
  questions: [1, 2, 3].map(ask),
  prs: Array.from({ length: 8 }, (_, i) => pr({ key: `example/app#${i + 1}`, number: i + 1, parent: i ? `example/app#${i}` : null, snapshot: snapshot({ title: `Migration step ${i + 1}`, url: `https://github.com/example/app/pull/${i + 1}` }) })),
  obligations: Array.from({ length: 10 }, (_, i) => obligationSchema.parse({ id: `t${i}`, title: `Backfill table ${i}`, status: "waiting", afterPrs: [], evidence: "", enable_follow_up: true, revision: 0 })),
});


test("content-you-cannot-see-takes-no-click: where the size is only known after a paint, the cards take clicks once measured and placed", { timeout: 60_000 }, async () => {
  const probe: Probe = { texts: 0, inert: 0, layouts: [] };
  (globalThis as { __panelHeldProbe?: Probe }).__panelHeldProbe = probe;
  const { WorkspaceView, publishDisplay } = await bundleView();
  publishDisplay({ enable_workspace_view_beta: false });
  const theme = { colors: new Proxy({}, { get: () => "#000" }) };
  const open = new Set<string>(["needs", "prs", "tasks", "activity"]);
  const props = { theme, layout: { compact: false }, workspace: busy, folds: { isOpen: (k: string) => open.has(k), toggle: () => undefined }, openSettings: () => undefined, openOverview: () => undefined, resize: null, place: "panel" };
  const client = testQueryClient({ defaultOptions: { queries: { retry: false } } });
  let r: { unmount(): void } | undefined;
  try {
    await act(() => { r = create(createElement(QueryClientProvider, { client }, createElement(WorkspaceView as never, props as never))); });
    assert.ok(probe.inert > 20, `before its width is known the cards are drawn but take no click (${probe.inert} inert texts, ${probe.texts} live)`);
    const view = probe.layouts.filter(l => l.testID === "follow-up-view-panel").at(-1)!;
    const mark = probe.layouts.length;
    probe.inert = 0; probe.texts = 0;
    await act(() => { view.onLayout({ nativeEvent: { layout: { width: 1600, height: 900, x: 0, y: 0 } } }); });
    assert.ok(probe.inert > 20, `measured wide, the columns wait for the cards' heights without taking a click (${probe.inert} inert texts)`);
    const slots = probe.layouts.slice(mark).filter(l => !l.testID && /\bonHeight\(/.test(String(l.onLayout)));
    probe.inert = 0; probe.texts = 0;
    await act(() => { for (const s of slots) s.onLayout({ nativeEvent: { layout: { width: 400, height: 200, x: 0, y: 0 } } }); });
    assert.ok(probe.texts > 20, `placed, the cards take clicks (${probe.texts} live texts)`);
    // A couple of texts sit in views that never take clicks by design (a hidden measuring copy, a tap-through label).
    assert.ok(probe.inert < 5, `and none of the cards is held (${probe.inert} inert, ${probe.texts} live)`);
  } finally {
    await act(() => { r?.unmount(); });
    client.clear();
  }
});

test("content-you-cannot-see-takes-no-click: on the web the width and heights are read before the first paint, so the columns come first", { timeout: 60_000 }, async () => {
  const probe: Probe = { texts: 0, inert: 0, layouts: [], slotMounts: 0, rect: id => id === "follow-up-view-panel" ? { width: 1600, height: 900 } : { width: 400, height: 200 } };
  (globalThis as { __panelHeldProbe?: Probe }).__panelHeldProbe = probe;
  const { WorkspaceView, publishDisplay } = await bundleView();
  publishDisplay({ enable_workspace_view_beta: false });
  const theme = { colors: new Proxy({}, { get: () => "#000" }) };
  const open = new Set<string>(["needs", "prs", "tasks", "activity"]);
  const props = { theme, layout: { compact: false }, workspace: busy, folds: { isOpen: (k: string) => open.has(k), toggle: () => undefined }, openSettings: () => undefined, openOverview: () => undefined, resize: null, place: "panel" };
  const client = testQueryClient({ defaultOptions: { queries: { retry: false } } });
  let r: { unmount(): void } | undefined;
  try {
    // One act: the mount and its layout effects, the part before the browser paints. No onLayout is ever called.
    await act(() => { r = create(createElement(QueryClientProvider, { client }, createElement(WorkspaceView as never, props as never))); });
    const slots = probe.layouts.filter(l => !l.testID && /\bonHeight\(/.test(String(l.onLayout)));
    assert.ok(slots.length >= 5, `the first paint is the columns, every card in a measured slot (${slots.length})`);
    probe.inert = 0; probe.texts = 0;
    await act(() => { (r as unknown as { update(el: unknown): void }).update(createElement(QueryClientProvider, { client }, createElement(WorkspaceView as never, { ...props } as never))); });
    assert.ok(probe.texts > 20 && probe.inert < 5, `placed from real heights and nothing held, with no onLayout (${probe.texts} live, ${probe.inert} inert)`);
    // A card that stays in its column is the same element from here on: a later onLayout mounts nothing again.
    const mounts = probe.slotMounts!;
    await act(() => { for (const s of slots) s.onLayout({ nativeEvent: { layout: { width: 400, height: 200, x: 0, y: 0 } } }); });
    assert.equal(probe.slotMounts, mounts, "the onLayout that follows the paint remounts no card");
  } finally {
    await act(() => { r?.unmount(); });
    client.clear();
  }
});
