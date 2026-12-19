// the-sidebar-list-ends-above-the-footer (AGENTS.md invariant 413). The sidebar view's list ends inside its frame, so its
// last row sits above Paseo's sidebar footer on a phone and in the panel. 2026-12-11, the developer on a phone (2.8.0-beta.7):
// the last rows of the list showed through Paseo's footer and a plugin's meter row under it. FrameGuard (2.8.0-beta.2)
// floors a collapsed frame to the window's height; once a frame measured short for one layout (the phone drawer's
// first layout, the keyboard up), the list kept that height for good, because a real frame, the window less the footer,
// is always shorter than the floor and the "grew to hold it" rule read any shorter frame as one. Every value is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { createElement as ce } from "react";
import { frameFloor, FRAME_MIN } from "../shared/sidebar-hosts";
const createElement = (type: unknown, props: unknown, ...kids: unknown[]) => ce(type as never, props as never, ...(kids as never[]));

test("a frame that measured short once gets its flex share back once it has a real height of its own", () => {
  // Phone: 844 high, the list's frame starts at 230 under the filter and the chips, Paseo's footer takes the last 96.
  const first = frameFloor({ frame: 0, top: 230, windowHeight: 844 });
  assert.ok(first, "a 0-high frame is floored");
  const floored = first.height + first.marginTop;
  const real = 844 - 230 - 96;
  assert.ok(real >= FRAME_MIN && real < floored, "the real frame is shorter than the floor");
  assert.equal(frameFloor({ frame: real, top: 230, windowHeight: 844, floored }), null, "the real frame: the flex share, ending above the footer");
  // Only a frame that grew to exactly the floored height (an indefinite parent holding the list) stays floored.
  assert.ok(frameFloor({ frame: floored, top: 230, windowHeight: 844, floored }));
  assert.ok(frameFloor({ frame: floored + 1, top: 230, windowHeight: 844, floored }));
  assert.equal(frameFloor({ frame: floored - 40, top: 230, windowHeight: 844, floored }), null);
});

register("./support/native/hooks.mjs", import.meta.url);
const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { root: { findAll(f: (n: { type: unknown; props: Record<string, any> }) => boolean): { props: Record<string, any> }[] }; unmount(): void }; act: (f: () => Promise<void> | void) => Promise<void> };
const { FrameGuard } = await import("../client/sidebar-view");
const { Text } = await import("react-native");

test("FrameGuard: short for one layout, then the drawer's real frame: the list fits the frame again", async () => {
  const rows = ["acme checkout", "acme payments"].map(t => createElement(Text, { key: t }, t));
  let r: ReturnType<typeof create> | undefined;
  await act(() => { r = create(createElement(FrameGuard, null, rows)); });
  const frame = () => r!.root.findAll(n => n.props.testID === "follow-up-frame")[0]!;
  const list = () => r!.root.findAll(n => n.props.testID === "follow-up-frame-list")[0]!;
  const flat = (st: unknown) => ([st].flat(9) as object[]).reduce((a: object, x: object) => ({ ...a, ...(x ?? {}) }), {}) as Record<string, unknown>;
  const layout = (height: number) => act(() => { frame().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } }); });
  await layout(0);
  const floored = flat(list().props.style).height as number;
  assert.ok(typeof floored === "number", "floored while the frame has no height");
  await layout(floored - 96);
  assert.equal(flat(list().props.style).flex, 1, "a real frame shorter than the floor: the flex share, so the list ends with its frame");
  assert.equal(flat(list().props.style).height, undefined);
  await act(() => { r!.unmount(); });
});

test("on a phone the list leaves Paseo's floating controls their room after its last item, and the Undo bar sits above them", async () => {
  const { PHONE_END_ROOM, PHONE_BAR_TOP } = await import("../shared/sidebar-hosts");
  // Paseo 0.21's floatingBarClearance with no safe area: the bar's 12 px gap, its 48 px controls, the 48 px scrim.
  assert.ok(PHONE_END_ROOM >= 12 + 48 + 48, `end room ${PHONE_END_ROOM}`);
  assert.ok(PHONE_BAR_TOP >= 12 + 48, `bar top ${PHONE_BAR_TOP}`);
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../client/sidebar-view.tsx", import.meta.url), "utf8");
  assert.match(src, /endRoom=\{touch \? end\.endRoom : undefined\}/, "the sidebar's HomeList leaves the room on touch (phoneEnd)");
  assert.match(src, /bottom: touch \? end\.undo : 8 \}\}><UndoBar/, "the Undo bar sits above the floating controls on touch (phoneEnd)");
  const list = fs.readFileSync(new URL("../client/home-list.tsx", import.meta.url), "utf8");
  assert.match(list, /contentContainerStyle=\{\{ paddingBottom: endRoom \}\}/, "HomeList's scroll content ends with that room");
});

// The end gap: Paseo 0.21.2 (#13046) bounds plugin sidebar views above the phone's floating controls itself, and the
// room above doubled it: on a 390x844 phone the last row ended 108 px above the bound. Whether a host bounds the view is
// read from the view's frame (`phoneEnd`): a frame that stops above the controls gets no second clearance; a frame
// that runs under them (0.21.0, 0.21.1) keeps the room. Every value is invented.
test("a host that bounds the view above its controls gets no second clearance; one that doesn't keeps the room", async () => {
  const { phoneEnd, PHONE_END_ROOM, PHONE_BAR_TOP, PHONE_BOUNDED_END_ROOM } = await import("../shared/sidebar-hosts");
  // Paseo 0.21.2+: the frame ends at Paseo's floatingBarTop (12 + 48, plus any bottom safe area) above the window's bottom.
  assert.deepEqual(phoneEnd(60), { endRoom: PHONE_BOUNDED_END_ROOM, undo: 8 }, "bounded: a little air, the Undo bar at the view's bottom");
  assert.deepEqual(phoneEnd(60 + 34), { endRoom: PHONE_BOUNDED_END_ROOM, undo: 8 }, "bounded with a home-indicator safe area");
  assert.ok(PHONE_BOUNDED_END_ROOM <= 16, "no band under the last row");
  // Paseo 0.21.0/0.21.1: the controls float over the view's bottom; the frame reaches the window's bottom.
  assert.deepEqual(phoneEnd(0), { endRoom: PHONE_END_ROOM, undo: PHONE_BAR_TOP + 8 });
  assert.deepEqual(phoneEnd(2), { endRoom: PHONE_END_ROOM, undo: PHONE_BAR_TOP + 8 }, "a rounding pixel is still unbounded");
  // Not measured yet: today's room.
  assert.deepEqual(phoneEnd(null), { endRoom: PHONE_END_ROOM, undo: PHONE_BAR_TOP + 8 });
});

test("FrameGuard reports the window under the frame after a layout, so the body picks the end room", async () => {
  const run = async (top: number, height: number) => {
    const seen: number[] = [];
    // The stand-in window is 390x844; the node mock stands in for the native frame's measureInWindow.
    const createNodeMock = () => ({ measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, top, 390, height) });
    let r: { root: { findAll(f: (n: { props: Record<string, any> }) => boolean): { props: Record<string, any> }[] }; unmount(): void } | undefined;
    await act(() => { r = (create as unknown as (el: unknown, o: unknown) => typeof r)(createElement(FrameGuard, { onBelow: (b: number) => seen.push(b) }, createElement(Text, null, "acme checkout")), { createNodeMock }); });
    await act(() => { r!.root.findAll(n => n.props.testID === "follow-up-frame")[0]!.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } }); });
    await act(() => { r!.unmount(); });
    return seen.at(-1) ?? null;
  };
  const { phoneEnd, PHONE_END_ROOM, PHONE_BOUNDED_END_ROOM } = await import("../shared/sidebar-hosts");
  assert.equal(await run(230, 554), 60, "0.21.2+: the frame stops at the controls' top");
  assert.equal(phoneEnd(await run(230, 554)).endRoom, PHONE_BOUNDED_END_ROOM);
  assert.equal(await run(230, 614), 0, "0.21.0/0.21.1: the frame runs under the controls");
  assert.equal(phoneEnd(await run(230, 614)).endRoom, PHONE_END_ROOM);
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../client/sidebar-view.tsx", import.meta.url), "utf8");
  assert.match(src, /<FrameGuard onBelow=\{touch \? setBelow : undefined\}>/, "the phone body listens; desktop never does");
});
