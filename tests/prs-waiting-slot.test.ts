// Invariant 874 (`the-waiting-line-holds-its-place`): when the workspace tracking a PR waits on the developer, the PR
// pane's head holds the waiting line's place from the first frame. Home knows it before the PR's own read, so the
// head skeleton draws the slot with the real row's flex and nothing moves when the PR's text lands. 12-15: with no
// slot, that line could wrap into the head as the PR's text lands (asked for with the 0.145 shift, invariant 874.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { act, create, createElement, theme, type TestNode } from "./support/render";
import { waitingForPr } from "../shared/home";

const flat = (style: unknown): Record<string, unknown> => Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style ?? {}) as Record<string, unknown>;

test("Home says whether a workspace tracking the PR waits on the developer, by the PR's key", () => {
  const item = (pr: string | null, workspaceId: string | null = "ws-1") => ({ key: `ws:${workspaceId}`, workspaceId, pr: pr ? { url: pr } : null });
  const model = { groups: [{ id: "needs", items: [item("https://github.com/acme/orchard/pull/52")] }, { id: "quiet", items: [item("https://github.com/acme/orchard/pull/53")] }] } as never;
  assert.equal(waitingForPr(model, "acme/orchard#52"), true);
  assert.equal(waitingForPr(model, "acme/orchard#53"), false, "a quiet workspace doesn't wait");
  assert.equal(waitingForPr(model, "acme/orchard#54"), false);
});

test("the head skeleton holds the waiting line's slot with the real actions row's flex", async () => {
  const { PaneHeadSkeleton } = await import("../client/prs-skeleton");
  let r!: ReturnType<typeof create>;
  await act(() => { r = create(createElement(PaneHeadSkeleton, { theme, compact: false, title: true, actions: true, waiting: true })); });
  const slot = r.root.findAll((n: TestNode) => n.props?.testID === "follow-up-pr-waiting-slot" && typeof n.type === "string");
  assert.equal(slot.length, 1, "the waiting line's slot is drawn before the read");
  const s = flat(slot[0]!.props.style);
  // ActionsRow's waiting group: grows, a 260 px basis, so a narrow pane wraps it to its own line as the real row does.
  assert.equal(s.flexGrow, 1); assert.equal(s.flexBasis, 260); assert.equal(s.minHeight, 32);
  let up: TestNode | null = slot[0]!.parent;
  while (up && !(typeof up.type === "string" && flat(up.props.style).flexDirection === "row")) up = up.parent;
  assert.equal(flat(up?.props.style).flexWrap, "wrap", "the actions row wraps like the real one");
  await act(() => { r.update(createElement(PaneHeadSkeleton, { theme, compact: false, title: true, actions: true })); });
  assert.equal(r.root.findAll((n: TestNode) => n.props?.testID === "follow-up-pr-waiting-slot").length, 0, "no slot when nothing waits");
  r.unmount();
});

test("the linked pane asks Home before the read and the page wires it", () => {
  const prs = readFileSync(new URL("../client/prs.tsx", import.meta.url), "utf8");
  assert.match(prs, /<PaneHeadSkeleton [^>]*waiting=\{!phone && !!ctx\.waitingForPr\?\.\(target\.key\)\}/);
  const index = readFileSync(new URL("../index.client.tsx", import.meta.url), "utf8");
  assert.match(index, /waitingForPr: key => waitingForPr\(home, key\)/);
});

// Invariant 874.2 (`a-split-draws-its-share-from-the-first-frame`): the side pane of a ResizableSplit is its share of
// the split from the first frame, before the split's onLayout. 12-15: it drew 0 px wide until measured, then jumped to
// 560 px at 1440 and pushed the list and the pane's head over: the PR page's deep link shifted 0.145 cold, 0.70 warm.
test("a split's side pane draws at its share before the split has measured itself", async () => {
  const { ResizableSplit } = await import("../client/split");
  const { prPaneFraction } = await import("../shared/split");
  for (const [defaultFraction, want] of [[prPaneFraction, "50%"], [0.42, "42%"]] as const) {
    let r!: ReturnType<typeof create>;
    await act(() => { r = create(createElement(ResizableSplit, { theme, main: null, side: null, fraction: undefined, defaultFraction, minSide: 360, minMain: 380, range: [0.3, 0.75], onCommit: () => undefined, label: "pane", testID: "split" } as never)); });
    const side = r.root.findAll((n: TestNode) => n.props?.testID === "split-side" && typeof n.type === "string");
    assert.equal(side.length, 1);
    assert.equal(flat(side[0]!.props.style).width, want, "no 0 px first frame that jumps once measured");
  }
});
