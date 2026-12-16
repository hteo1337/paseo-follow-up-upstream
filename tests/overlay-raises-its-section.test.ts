// Invariant 899, overlay-takes-clicks-where-it-draws (client/raise-over.tsx). 2026-12-16, the render checker: in a
// PR's Description, the floating Comment button over selected text couldn't be clicked where it overlapped
// Conversation's header ("<div> intercepts pointer events"): on the web each section is its own stacking context, so
// the later section won the hit test though the button painted on top. An overlay out of its section raises it.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { createElement as ce, useState } from "react";

register("./support/native/hooks.mjs", import.meta.url);
type Node = { type: unknown; props: Record<string, any>; findAll(f: (n: Node) => boolean): Node[] };
const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { root: Node; unmount(): void }; act: (f: () => Promise<void> | void) => Promise<void> };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { Raisable, useRaiseWhile, RAISED_Z } = await import("../client/raise-over");
const { readFile } = await import("node:fs/promises");

const z = (n: Node) => [n.props.style].flat(Infinity).reduce((acc: unknown, s: any) => s && s.zIndex !== undefined ? s.zIndex : acc, undefined);

test("overlay-takes-clicks-where-it-draws: an overlay out of its section raises that section and every one around it", async () => {
  let show: (v: boolean) => void = () => undefined;
  function Overlay() { const [out, setOut] = useState(false); show = setOut; useRaiseWhile(out); return null; }
  let r: ReturnType<typeof create> | undefined;
  await act(() => { r = create(ce(Raisable as never, { style: { gap: 18 } } as never, ce(Raisable as never, { style: { maxWidth: 720 } } as never, ce(Overlay)), ce(Raisable as never, {} as never))); });
  const sections = () => r!.root.findAll(n => typeof n.type !== "string" && (n.type as { name?: string }).name === "Raisable").map(n => n.findAll(m => m.props.collapsable === false)[0]!);
  assert.deepEqual(sections().map(z), [undefined, undefined, undefined], "at rest no section is raised");
  await act(() => { show(true); });
  assert.deepEqual(sections().map(z), [RAISED_Z, RAISED_Z, undefined], "its section and the column around it rise; the later section doesn't");
  await act(() => { show(false); });
  assert.deepEqual(sections().map(z), [undefined, undefined, undefined], "and settle back once it's gone");
  await act(() => { r!.unmount(); });
});

test("overlay-takes-clicks-where-it-draws: the PR Comment button raises its section, and the PR's sections are Raisables", async () => {
  const review = await readFile(new URL("../client/pr-review.tsx", import.meta.url), "utf8");
  assert.match(review, /useRaiseWhile\(!!selection && !composing\)/, "ReviewBodyView raises its section while the Comment button shows");
  const detail = await readFile(new URL("../client/pr-detail.tsx", import.meta.url), "utf8");
  for (const anchor of ["description", "conversation"]) assert.match(detail, new RegExp(`<Raisable viewRef=\\{anchors\\?\\.${anchor}\\}`), `${anchor} is a Raisable`);
});
