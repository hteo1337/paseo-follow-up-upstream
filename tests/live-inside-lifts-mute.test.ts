// Invariant 920, live-inside-lifts-the-mute (client/live-inside.ts). 2026-12-16, the render checker: with Compass off,
// its settings are muted (opacity 0.5, still editable, as designed), and a recording in "How to read your sources" was
// muted with them: its red stop button, bar and Done looked disabled while they were live. A control that is live
// (the dictation bar, a focused field) raises "live inside", and the muted area shows at full strength until it ends.
import test from "node:test";
import assert from "node:assert/strict";
import { createElement as ce, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { create, act, type Rendered, type TestNode } from "./support/render";
import { testQueryClient } from "./support/query-client";

const { FeatureBody } = await import("../client/features");
const { useLiveInside } = await import("../client/live-inside");
const { publishDisplay } = await import("../client/display-store");
// Compass off (its settings shown muted, still editable).
publishDisplay({ enable_compass: false } as never);

const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

test("live-inside-lifts-the-mute: an Off feature's settings show at full strength while a control inside is live, then mute again", async () => {
  let setLive: (v: boolean) => void = () => undefined;
  function Bar() { const [live, set] = useState(false); setLive = set; useLiveInside(live); return null; }
  const client = testQueryClient({ defaultOptions: { queries: { retry: false } } });
  let r: Rendered | undefined;
  try {
    await act(() => { r = create(ce(QueryClientProvider, { client }, ce(FeatureBody as never, { id: "compass" } as never, ce(Bar)))); });
    const body = () => r!.root.find((n: TestNode) => n.props.testID === "feature-body-compass");
    assert.equal(flat(body().props.style).opacity, 0.5, "Compass off: its settings are muted, as designed");
    await act(() => { setLive(true); });
    assert.notEqual(flat(body().props.style).opacity, 0.5, "a live recording inside: nothing muted, so its stop and Done never look disabled");
    await act(() => { setLive(false); });
    assert.equal(flat(body().props.style).opacity, 0.5, "and muted again once it ends");
  } finally {
    await act(() => { r?.unmount(); });
    client.clear();
  }
});

test("live-inside-lifts-the-mute: a focused field inside lifts it too, and the dictation bar raises it", async () => {
  const client = testQueryClient({ defaultOptions: { queries: { retry: false } } });
  let r: Rendered | undefined;
  try {
    await act(() => { r = create(ce(QueryClientProvider, { client }, ce(FeatureBody as never, { id: "compass" } as never, ce("Field" as never, {} as never)))); });
    const body = () => r!.root.find((n: TestNode) => n.props.testID === "feature-body-compass");
    assert.equal(typeof body().props.onFocus, "function", "the area hears focus inside it");
    await act(() => { body().props.onFocus({}); });
    assert.notEqual(flat(body().props.style).opacity, 0.5, "focused: full strength");
    await act(() => { body().props.onBlur({ relatedTarget: null }); });
    assert.equal(flat(body().props.style).opacity, 0.5, "blurred: muted again");
  } finally {
    await act(() => { r?.unmount(); });
    client.clear();
  }
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../client/dictation.tsx", import.meta.url), "utf8");
  assert.match(src, /function EngineBar[\s\S]{0,400}useLiveInside\(/, "the dictation bar raises live inside while it shows");
});
