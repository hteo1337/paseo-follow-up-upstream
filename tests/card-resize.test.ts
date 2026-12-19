// Invariant 149, a-card-resize-redraws-no-other-card (client/panel.tsx Columns). 2026-11-27, the developer: "Needs you
// question open felt laggy". The broad perf check found why on the web's wide panel: every card reported its measured
// height to WorkspaceView's own state, so a question picked or closed in Needs you (its card grows or shrinks) redrew
// the whole panel, 3,400-3,600 components (every PR row, task and Activity row) for one tap. The heights now live in
// the columns: a card that changes height redraws the columns alone, and every card in them is skipped.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { testQueryClient } from "./support/query-client";
import { bundleClient } from "./support/view-probe";
import { workspace, pr, snapshot, clock } from "./fixtures";
import { obligationSchema } from "../shared/model";
import { questionSchema } from "../shared/questions";

const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { unmount(): void }; act: (f: () => Promise<void> | void) => Promise<void> };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const root = join(import.meta.dirname, "..");
type Probe = { texts: number; layouts: { testID?: string; onLayout: (e: unknown) => void }[] };
type ViewModule = { WorkspaceView: (p: Record<string, unknown>) => unknown; publishDisplay: (v: Record<string, unknown>) => void };
/** WorkspaceView bundled for Node (tests/support/view-probe.ts): views draw their children, the probe counts every Text drawn. */
const bundleView = () => bundleClient(root, "follow-card-resize", `export { WorkspaceView } from "./client/panel"; export { publishDisplay } from "./client/display-store";`, `Object.assign(special, {
  View: R.forwardRef((p, _ref) => { if (p.onLayout) probe().layouts.push({ testID: p.testID, onLayout: p.onLayout }); return pass(p); }),
  Text: p => { probe().texts++; return pass(p); }, useRpc: () => async () => ({}), ActivityIndicator: deep, Icon: deep, TextInput: deep, Pressable: deep, usePaseo: deep, useWindowDimensions: () => ({ width: 1280, height: 800, scale: 1, fontScale: 1 }), useTabState: (_k, init) => R.useState(init) });`) as Promise<ViewModule>;

const at = new Date(clock).toISOString();
const ask = (n: number) => questionSchema.parse({ id: `Q${n}`, title: `Pick a rollout window ${n}`, question: "Which window should the migration run in?", options: [{ letter: "A", label: "Tonight" }, { letter: "B", label: "Tomorrow" }], askedBy: "main-agent", askedAt: at, mode: "stop" });
// A busy workspace, the way the panel's cost shows: open questions in Needs you, a stack of PRs and a list of tasks.
const busy = workspace({
  questions: [1, 2, 3].map(ask),
  prs: Array.from({ length: 8 }, (_, i) => pr({ key: `example/app#${i + 1}`, number: i + 1, parent: i ? `example/app#${i}` : null, snapshot: snapshot({ title: `Migration step ${i + 1}`, url: `https://github.com/example/app/pull/${i + 1}` }) })),
  obligations: Array.from({ length: 10 }, (_, i) => obligationSchema.parse({ id: `t${i}`, title: `Backfill table ${i}`, status: "waiting", afterPrs: [], evidence: "", enable_follow_up: true, revision: 0 })),
});

// The previous workspace view's columns (the default; the new view, a beta, has no card
// columns, so this pins the previous one rather than reading whatever the default is.
test("a-card-resize-redraws-no-other-card: a card that grows in the previous view's wide panel redraws no card", { timeout: 60_000 }, async () => {
  const probe: Probe = { texts: 0, layouts: [] };
  (globalThis as { __viewProbe?: Probe }).__viewProbe = probe;
  const { WorkspaceView, publishDisplay } = await bundleView();
  publishDisplay({ enable_workspace_view_beta: false });
  const theme = { colors: new Proxy({}, { get: () => "#000" }) };
  const open = new Set<string>(["needs", "prs", "tasks", "activity"]);
  const props = { theme, layout: { compact: false }, workspace: busy, folds: { isOpen: (k: string) => open.has(k), toggle: () => undefined }, openSettings: () => undefined, openOverview: () => undefined, resize: null, place: "panel" };
  const client = testQueryClient({ defaultOptions: { queries: { retry: false } } });
  let r: { unmount(): void } | undefined;
  // Unmounted whatever an assertion says: a view left mounted keeps its timers, and the run never exits.
  try {
    await act(() => { r = create(createElement(QueryClientProvider, { client }, createElement(WorkspaceView as never, props as never))); });
    // The panel is measured wide (three columns), then every card reports its height once.
    const view = probe.layouts.filter(l => l.testID === "follow-up-view-panel").at(-1);
    assert.ok(view, "the view reports its width");
    const mark = probe.layouts.length, drawnNarrow = probe.texts;
    await act(() => { view.onLayout({ nativeEvent: { layout: { width: 1600, height: 900, x: 0, y: 0 } } }); });
    assert.ok(probe.texts - drawnNarrow > 50, `the wide panel draws its cards (${probe.texts - drawnNarrow} texts)`);
    // Each card's slot reports its height (Slot's onLayout); the scroll and Activity measure themselves for other reasons.
    const slots = probe.layouts.slice(mark).filter(l => !l.testID && /\bonHeight\(/.test(String(l.onLayout)));
    assert.ok(slots.length >= 5, `the cards sit in measured slots (${slots.length})`);
    await act(() => { for (const s of slots) s.onLayout({ nativeEvent: { layout: { width: 400, height: 200, x: 0, y: 0 } } }); });
    // One card grows (a question opened, picked or closed in Needs you).
    const drawn = probe.texts;
    await act(() => { slots[0]!.onLayout({ nativeEvent: { layout: { width: 400, height: 260, x: 0, y: 0 } } }); });
    assert.equal(probe.texts - drawn, 0, `one card's new height redrew ${probe.texts - drawn} texts: the heights belong to the columns, never WorkspaceView`);
  } finally {
    await act(() => { r?.unmount(); });
    client.clear();
  }
});
