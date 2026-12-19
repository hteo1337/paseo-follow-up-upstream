// our-layers-never-fight-the-host (AGENTS.md invariant 431). A react-native Modal on the web holds react-native-web's
// focus trap (a document "focus" listener, capture phase, that pulls focus straight back into the topmost Modal). Paseo
// 0.21.1's overlays (the plugin approval sheet, host dialogs) keep focus inside themselves a microtask after each move.
// With both up, each pulled focus back from the other forever and the desktop renderer spun at full CPU behind the
// setup popup. Every Follow-up layer is client/layer.tsx's Layer, which lets a focus move to anything outside it go,
// and a popup that opens by itself waits while a host overlay is up.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement } from "react";
import { act, create } from "./support/render";

const { Platform } = await import("./support/native/react-native.mjs" as string) as { Platform: { OS: string } };
const { holdLayer, yieldsFocus, hostOverlayUp, useHostOverlayClear, OVERLAY_POLL_MS } = await import("../client/layer");

/** A small DOM: elements in a tree, focus with capture-phase "focus" then "focusin" from the window down. */
type Listener = { type: string; f: (e: Ev) => void; capture: boolean };
type Ev = { type: string; target: El; stopped: boolean; stopImmediatePropagation(): void };
class El {
  nodeType = 1; parentNode: El | null = null; kids: El[] = []; attrs: Record<string, string> = {}; listeners: Listener[] = [];
  constructor(public nodeName: string, public focusable = false, public dom?: Dom) {}
  add(kid: El) { kid.parentNode = this; kid.dom = this.dom; this.kids.push(kid); return kid; }
  contains(other: unknown): boolean { for (let n = other as El | null; n; n = n.parentNode) if (n === this) return true; return false; }
  getAttribute(n: string) { return this.attrs[n] ?? null; }
  focus() { if (this.focusable && this.dom) this.dom.focus(this); }
  addEventListener(type: string, f: (e: Ev) => void, capture = false) { this.listeners.push({ type, f, capture }); }
  removeEventListener(type: string, f: (e: Ev) => void, capture = false) { this.listeners = this.listeners.filter(l => !(l.type === type && l.f === f && l.capture === capture)); }
}
const LOOP_CAP = 5000;
class Dom {
  window = new El("#window"); document = new El("#document"); body: El; active: El | null = null; focusEvents = 0;
  constructor() { this.window.dom = this; this.window.nodeType = 0; this.document.dom = this; this.document.nodeType = 9; this.body = new El("BODY", false, this); this.body.parentNode = this.document; }
  focus(el: El) {
    if (this.active === el) return;
    this.active = el; this.focusEvents++;
    if (this.focusEvents > LOOP_CAP) return; // the real renderer never gets here: it spins
    for (const type of ["focus", "focusin"]) {
      const ev: Ev = { type, target: el, stopped: false, stopImmediatePropagation() { this.stopped = true; } };
      for (const node of [this.window, this.document]) {
        for (const l of [...node.listeners]) { if (l.type === type && l.capture && !ev.stopped) l.f(ev); }
        if (ev.stopped) break;
      }
    }
  }
}
const firstFocusable = (root: El): El | null => { if (root.focusable) return root; for (const k of root.kids) { const f = firstFocusable(k); if (f) return f; } return null; };

/** react-native-web 0.21's ModalFocusTrap, as Paseo ships it: on any focus outside the trap, focus the first inside. */
function rnwTrap(dom: Dom, trap: El) {
  let busy = false;
  const f = () => { if (busy) return; busy = true; try { if (dom.active && !trap.contains(dom.active)) firstFocusable(trap)?.focus(); } finally { busy = false; } };
  f(); dom.document.addEventListener("focus", f, true);
}
/** Paseo 0.21.1's overlay focus rule: a microtask after focus leaves the top overlay's scope, focus its first element. */
function hostTrap(dom: Dom, scope: El) {
  let queued = false;
  dom.document.addEventListener("focusin", (e: Ev) => {
    if (scope.contains(e.target) || queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; if (!scope.contains(dom.active)) firstFocusable(scope)?.focus(); });
  }, true);
}
/** The page: a Follow-up layer (the setup popup) and the host's approval sheet, both portalled on the body. */
function page() {
  const dom = new Dom();
  const portal = dom.body.add(new El("DIV")); const trap = portal.add(new El("DIV")); const mark = trap.add(new El("DIV"));
  mark.attrs["data-follow-up-layer"] = "1"; mark.add(new El("BUTTON", true));
  const overlayRoot = dom.body.add(new El("DIV")); const sheet = overlayRoot.add(new El("DIV")); sheet.attrs["aria-modal"] = "true";
  const allow = sheet.add(new El("BUTTON", true));
  return { dom, trap, mark, sheet, allow };
}
// The host trap refocuses in a microtask; setImmediate runs once every queued microtask has run.
const settle = () => new Promise(r => setImmediate(r));

test("without the guard the two focus traps never settle (the reported freeze)", async () => {
  const { dom, trap, sheet, allow } = page();
  rnwTrap(dom, trap); hostTrap(dom, sheet);
  allow.focus();
  await settle();
  assert.ok(dom.focusEvents > LOOP_CAP, `focus moved ${dom.focusEvents} times`);
});

test("a held Follow-up layer lets the host keep focus, and focus settles in the host's overlay", async () => {
  const { dom, trap, mark, sheet, allow } = page();
  const release = holdLayer(mark, dom.window);
  try {
    rnwTrap(dom, trap); hostTrap(dom, sheet);
    allow.focus();
    await settle();
    assert.equal(dom.active, allow, "focus stays on the host's button");
    assert.ok(dom.focusEvents < 10, `focus moved ${dom.focusEvents} times`);
  } finally { release(); }
  assert.equal(dom.window.listeners.length, 0, "the window listener goes with the last layer");
});

test("focus inside a Follow-up layer is never stopped, so Tab still wraps and nested layers still stack", () => {
  const { dom, trap, mark } = page();
  const inside = trap.add(new El("DIV", true));
  assert.equal(yieldsFocus(inside, [mark]), false);
  assert.equal(yieldsFocus(firstFocusable(mark), [mark]), false);
  assert.equal(yieldsFocus(dom.window, [mark]), false, "the window's own focus isn't an element");
  assert.equal(yieldsFocus(inside, []), false, "no layer open, nothing to yield");
});

test("a host overlay counts only when it is visible and isn't ours", () => {
  const modal = (opts: { ours?: boolean; hidden?: boolean }) => ({
    contains: () => false, closest: () => null, querySelector: (s: string) => (opts.ours && s === "[data-follow-up-layer]" ? {} : null),
    getClientRects: () => ({ length: opts.hidden ? 0 : 1 }),
  });
  const doc = (...els: ReturnType<typeof modal>[]) => ({ querySelectorAll: () => els });
  assert.equal(hostOverlayUp(doc()), false);
  assert.equal(hostOverlayUp(doc(modal({}))), true, "the approval sheet");
  assert.equal(hostOverlayUp(doc(modal({ ours: true }))), false, "our own popup");
  assert.equal(hostOverlayUp(doc(modal({ hidden: true }))), false, "a closed sheet kept mounted");
  assert.equal(hostOverlayUp(undefined), false, "no DOM (the phone app)");
});

test("the phone's approval sheet counts too: a bottom sheet with no aria-modal (invariant 431)", () => {
  // 2026-12-13, the #746 harness on Paseo 0.21.1 at 390x844: the approval sheet is a bottom sheet (role=slider in the
  // compact shell) and nothing on the page is aria-modal, so Setup's Welcome opened over it and covered its Allow.
  // The sheet's one name in both layouts is its test id. The fake answers selectors the way a browser does.
  type Node = { attrs: Record<string, string>; hidden?: boolean; ours?: boolean };
  const matches = (n: Node, sel: string) => sel.split(",").some(part => {
    const m = /^\s*\[([\w-]+)="([^"]*)"\]\s*$/.exec(part);
    return !!m && n.attrs[m[1]!] === m[2];
  });
  const el = (n: Node) => ({
    contains: () => false, closest: () => null, querySelector: (s: string) => (n.ours && s === "[data-follow-up-layer]" ? {} : null),
    getClientRects: () => ({ length: n.hidden ? 0 : 1 }),
  });
  const doc = (...nodes: Node[]) => ({ querySelectorAll: (sel: string) => nodes.filter(n => matches(n, sel)).map(el) });
  const phoneSheet = { attrs: { "data-testid": "plugin-execution-approval" } };
  assert.equal(hostOverlayUp(doc(phoneSheet, { attrs: { role: "slider" } })), true, "the phone's approval sheet");
  assert.equal(hostOverlayUp(doc({ ...phoneSheet, hidden: true })), false, "a closed sheet kept mounted");
  assert.equal(hostOverlayUp(doc({ attrs: { role: "slider" } }, { attrs: { "data-testid": "compact-shell" } })), false, "the shell alone");
  assert.equal(hostOverlayUp(doc({ attrs: { "aria-modal": "true" } })), true, "desktop's modal still counts");
});

test("a popup that opens by itself waits while a host overlay is up, and steps aside when one opens over it", async (t) => {
  const saved = Platform.OS; Platform.OS = "web"; t.after(() => { Platform.OS = saved; });
  mock.timers.enable({ apis: ["setInterval"] }); t.after(() => mock.timers.reset());
  let up = true; const seen: boolean[] = [];
  const read = () => up;
  function Probe() { seen.push(useHostOverlayClear(true, read)); return null; }
  let r!: { unmount(): void };
  await act(() => { r = create(createElement(Probe)); });
  assert.equal(seen.at(-1), false, "the approval sheet is up: wait");
  up = false;
  await act(() => { mock.timers.tick(OVERLAY_POLL_MS); });
  assert.equal(seen.at(-1), true, "the sheet closed: open");
  up = true;
  await act(() => { mock.timers.tick(OVERLAY_POLL_MS); });
  assert.equal(seen.at(-1), false, "a host overlay opened over it: step aside");
  await act(() => r.unmount());
});

test("every react-native Modal in the client goes through Layer", async () => {
  const dir = join(import.meta.dirname, "..", "client");
  const offenders: string[] = [];
  for (const f of await readdir(dir)) {
    if (!/\.tsx?$/.test(f) || f === "layer.tsx") continue;
    const src = await readFile(join(dir, f), "utf8");
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*"react-native"/g)) if (/\bModal\b/.test(m[1])) offenders.push(f);
  }
  assert.deepEqual(offenders, [], "import Layer from client/layer.tsx instead of react-native's Modal");
});
