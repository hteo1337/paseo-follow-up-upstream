// another-plugin-s-ask-is-one-needs-you-row (invariant 262), 2026-12-16: a row's button says what it does. With the
// field empty it is the action and opens its link ("Connect", the link icon); with text it submits the field
// (`field.submitLabel`, else "Submit") and opens nothing, and Enter in the field presses it. Every string is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { act, create, createElement, theme, type TestNode } from "./support/render";
import { pressShape } from "../shared/alerts";
import { until } from "./support/until";

const { AlertAction } = await import("../client/alert-press");
const { rpcCalls, rpc, opened } = await import("./support/native/plugin-client.mjs" as string) as { rpcCalls: { name: string; input: unknown }[]; rpc: { reply: (name: string, input: unknown) => unknown }; opened: string[] };

const SENTINEL = "sentinel-Hq4mN8rT2xYw";
const action = { label: "Connect", opens: "link" as const, field: { name: "code", label: "Code", placeholder: "Paste the code from the sign-in page", secret: true, submitLabel: "Finish" } };

test("the button's words follow the field: the action while it is empty, its submit words once it has text", () => {
  assert.deepEqual(pressShape(action, "", "Submit"), { label: "Connect", link: true, submits: false });
  assert.deepEqual(pressShape(action, "   ", "Submit"), { label: "Connect", link: true, submits: false }, "spaces are empty");
  assert.deepEqual(pressShape(action, "abc", "Submit"), { label: "Finish", link: false, submits: true });
  assert.deepEqual(pressShape({ ...action, field: { ...action.field, submitLabel: undefined } }, "abc", "Submit"), { label: "Submit", link: false, submits: true }, "the app's word when the plugin gave none");
  assert.deepEqual(pressShape({ label: "Free memory" }, "", "Submit"), { label: "Free memory", link: false, submits: false });
});

test("typing switches the button to Finish without the link icon; Enter submits the value, and it is never shown back", async () => {
  rpcCalls.length = 0; opened.length = 0;
  const kept = rpc.reply;
  rpc.reply = () => ({ ok: true, text: "Connect: done. The row goes once acme-sync sees it fixed." });
  const shapes: { label: string; link: boolean }[] = [];
  const after: unknown[] = [];
  let r!: ReturnType<typeof create>;
  await act(() => { r = create(createElement(AlertAction, { theme, compact: false, id: "acme-sync/mail", action,
    button: (press: () => void, _busy: boolean, shape: { label: string; link: boolean }) => { shapes.push(shape); return createElement("button", { label: shape.label, link: shape.link, onPress: press }); },
    after: (reply: unknown) => after.push(reply) })); });
  const field = () => r.root.find((n: TestNode) => n.props?.accessibilityLabel === "Code" && typeof n.props?.onChangeText === "function");
  const button = () => r.root.find((n: TestNode) => n.type === "button");
  assert.deepEqual([button().props.label, button().props.link], ["Connect", true]);
  assert.equal(field().props.placeholder !== undefined, true);
  await act(() => { field().props.onChangeText(SENTINEL); });
  assert.deepEqual([button().props.label, button().props.link], ["Finish", false], "with text: Finish, no link icon");
  await act(async () => { field().props.onSubmitEditing(); await until(() => after.length === 1, "the press's answer"); });
  assert.deepEqual(rpcCalls.map(c => c.input), [{ id: "acme-sync/mail", value: SENTINEL }], "Enter submits the field's value");
  assert.deepEqual(opened, [], "a submit opens no link");
  assert.equal(field().props.value, "", "cleared after a press that worked");
  assert.deepEqual([button().props.label, button().props.link], ["Connect", true], "back to the action");
  assert.ok(!JSON.stringify(r.toJSON()).includes(SENTINEL), "the value is nowhere on screen after");
  assert.ok(!JSON.stringify(after).includes(SENTINEL));
  rpc.reply = kept;
  r.unmount();
});
