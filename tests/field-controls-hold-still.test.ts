// Invariant 902, field-controls-hold-still (client/home-chrome.tsx QueryField). 2026-12-16, the render checker: at a
// desktop width, pressing the Home ask's mic started nothing. The press blurred the field, the blur brought back the
// shortcut chip after the mic, and the mic slid ~75 px left before the mouse came up, so the click landed on the row.
// What focus hides in a field keeps its room, so nothing in the field moves while a press on it is under way.
import test from "node:test";
import assert from "node:assert/strict";
import { createElement as ce, createRef } from "react";
import { create, act, theme, type Rendered, type TestNode } from "./support/render";

const { QueryField } = await import("../client/home-chrome");
const { Platform } = await import("react-native" as string) as { Platform: { OS: string } };

const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

for (const chip of ["Ctrl+Shift+K", "node"] as const) test(`field-controls-hold-still: focus keeps the shortcut chip's room (${chip === "node" ? "a drawn chip" : "a text chip"})`, async () => {
  const os = Platform.OS; Platform.OS = "web";
  const slashHint = chip === "node" ? ce("Chip" as never, { testID: "chip" } as never) : chip;
  let r: Rendered | undefined;
  try {
    await act(() => { r = create(ce(QueryField as never, { theme, value: "", onChange: () => undefined, placeholder: ["Search, or ask the Assistant"], icon: "Search", dense: false, inputRef: createRef(), slashHint, trailing: ce("Mic" as never, { testID: "mic" } as never) } as never)); });
    const holder = () => r!.root.findAll((n: TestNode) => typeof n.type === "string" && (chip === "node" ? n.findAll((m: TestNode) => m.props.testID === "chip").length > 0 && n.props.accessibilityElementsHidden : n.props.children === chip));
    assert.ok(holder().length > 0, "blurred: the chip shows");
    assert.notEqual(flat(holder()[0]!.props.style).opacity, 0);
    const input = r!.root.findAll((n: TestNode) => typeof n.props.onFocus === "function")[0]!;
    await act(() => { input.props.onFocus(); });
    assert.ok(holder().length > 0, "focused: the chip keeps its place, so the mic beside it never moves");
    assert.equal(flat(holder()[0]!.props.style).opacity, 0, "and it's unseen");
  } finally {
    Platform.OS = os;
    await act(() => { r?.unmount(); });
  }
});
