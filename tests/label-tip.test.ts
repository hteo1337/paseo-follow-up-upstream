/**
 * Invariant 1009: an icon's long-press label shows above any dialog and never goes through the toast list (an Undo
 * keeps its place; three errors don't swallow the label). A control with words gets no onLongPress, since even an
 * empty one makes a held press skip onPress.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { drawLabel, LABEL_ID, labelPalette, labelPlace, labelTouches, type LabelDoc, type LabelEl } from "../shared/hover-title";

register("./support/native/hooks.mjs", import.meta.url);

function fakeDoc() {
  const order: LabelEl[] = [];
  const els = new Map<string, LabelEl>();
  const doc: LabelDoc = {
    getElementById: id => els.get(id) ?? null,
    createElement: () => {
      const el: LabelEl = { id: "", textContent: null, style: { cssText: "", opacity: "" }, setAttribute() {} };
      return el;
    },
    body: { appendChild: el => { const i = order.indexOf(el); if (i >= 0) order.splice(i, 1); order.push(el); els.set(el.id, el); } },
  };
  return { doc, order, other: (o: LabelEl) => order.push(o) };
}

test("web: the label is one element appended last on the body, above any layer opened before it", () => {
  const { doc, order, other } = fakeDoc();
  drawLabel(doc, "Close image");
  other({ id: "modal-portal", textContent: null, style: { cssText: "", opacity: "" }, setAttribute() {} });
  const el = drawLabel(doc, "Remove fernwick.png")!;
  assert.equal(order.at(-1), el);
  assert.equal(order.filter(e => e.id === LABEL_ID).length, 1);
  assert.equal(el.textContent, "Remove fernwick.png");
  assert.match(el.style.cssText, /position:fixed/);
  assert.match(el.style.cssText, /pointer-events:none/);
});

test("a control with words gets no long-press handler; an icon-only one does", async () => {
  const { hoverTitle } = await import("../client/hover-title");
  assert.ok(!("onLongPress" in hoverTitle(null)));
  assert.ok(!("onLongPress" in hoverTitle("   ")));
  assert.equal(typeof hoverTitle("Read the marsh log again").onLongPress, "function");
});

test("native: a long-press label never enters the toast list, so an Undo keeps its place", async () => {
  const { hoverTitle } = await import("../client/hover-title");
  const { pushToast, toastsNow } = await import("../client/toast-store");
  const { labelNow } = await import("../client/label-tip");
  pushToast("error", "Couldn't read heronfield");
  pushToast("error", "Couldn't read lanternby");
  pushToast("success", "Archived 3 rows", [{ kind: "undo", label: "Undo", onPress() {} }]);
  const before = toastsNow().map(t => t.id);
  hoverTitle("Close image").onLongPress!();
  assert.deepEqual(toastsNow().map(t => t.id), before);
  assert.equal(labelNow().host, null);
});

test("the label is the theme's inverse: a solid fill, a border and a shadow, never translucent", () => {
  const { doc } = fakeDoc();
  const dark = labelPalette({ foreground: "#ececef", surface0: "#161618", border: "#2e2e33" });
  const el = drawLabel(doc, "Close image", dark)!;
  assert.match(el.style.cssText, /background:#ececef;/);
  assert.match(el.style.cssText, /color:#161618;/);
  assert.match(el.style.cssText, /border:1px solid #2e2e33;/);
  assert.match(el.style.cssText, /box-shadow:[^;]+;/);
  assert.doesNotMatch(drawLabel(doc, "Clear")!.style.cssText, /background:rgba/);
});

// Tom's ruling for the PR preview (invariant 1015) holds for a long-press label too: it sits right against the control
// it names, under it or above it when there's no room, inside the window, never at the bottom of the screen.
test("a long-press label touches the control it names, on every window size, inside the window", () => {
  const views = [{ width: 401, height: 1187 }, { width: 777, height: 1711 }, { width: 1466, height: 1203 }, { width: 333, height: 499 }];
  const sizes = [{ width: 120, height: 34 }, { width: 300, height: 90 }];
  for (const view of views) for (const size of sizes) for (const fx of [0, 0.02, 0.5, 0.97]) for (const fy of [0, 0.03, 0.5, 0.95]) {
    const left = Math.round(fx * (view.width - 44)), top = Math.round(fy * (view.height - 44));
    const control = { left, top, right: left + 44, bottom: top + 44 };
    const at = labelPlace(control, size, view);
    const box = { left: at.left, top: at.top, right: at.left + size.width, bottom: at.top + size.height };
    const where = JSON.stringify({ view, size, control, box });
    assert.ok(labelTouches(control, box), `touches: ${where}`);
    assert.ok(box.left >= 0 && box.right <= view.width && box.top >= 0 && box.bottom <= view.height, `on screen: ${where}`);
    assert.ok(box.top >= control.bottom - 1 || box.bottom <= control.top + 1, `never over the control: ${where}`);
  }
});

test("web: a label drawn for a control is placed against it, not at the bottom of the screen", () => {
  const { doc } = fakeDoc();
  const g = globalThis as { innerWidth?: number; innerHeight?: number };
  const was = [g.innerWidth, g.innerHeight];
  g.innerWidth = 761; g.innerHeight = 1703;
  try {
    const control = { left: 297, top: 233, right: 371, bottom: 309 };
    const el = drawLabel(doc, "Fernmoor: not read yet.", undefined, control, { width: 377, height: 67 })!;
    const left = Number(/left:(-?[\d.]+)px/.exec(el.style.cssText)?.[1]), top = Number(/top:(-?[\d.]+)px/.exec(el.style.cssText)?.[1]);
    assert.doesNotMatch(el.style.cssText, /bottom:/);
    assert.ok(labelTouches(control, { left, top, right: left + 377, bottom: top + 67 }), el.style.cssText);
  } finally { g.innerWidth = was[0]; g.innerHeight = was[1]; }
});

// CodeRabbit on #1017: on a pointer device a held click on a labeled icon (Dispatch's Close) must still press it, so the
// long-press handler exists only where there is no hover, decided when the control renders.
test("a labeled icon gets no long-press handler where there is hover, so a held click still presses it", async () => {
  const { Platform } = await import("react-native");
  const { hoverTitle } = await import("../client/hover-title");
  const g = globalThis as { matchMedia?: (q: string) => { matches: boolean } };
  const was = { os: Platform.OS, mm: g.matchMedia };
  try {
    (Platform as { OS: string }).OS = "web";
    g.matchMedia = q => ({ matches: q !== "(hover: none)" });
    assert.ok(!("onLongPress" in hoverTitle("Close Dispatch")), "desktop: hover title only");
    g.matchMedia = q => ({ matches: q === "(hover: none)" });
    assert.equal(typeof hoverTitle("Close Dispatch").onLongPress, "function", "touch screen: the long-press label");
  } finally { (Platform as { OS: string }).OS = was.os; g.matchMedia = was.mm; }
});

// CodeRabbit on #1017: Interface size reaches the web label too, not only native Text.
test("the web label's text follows Interface size", async () => {
  const { doc } = fakeDoc();
  const el = drawLabel(doc, "Close image", { ...labelPalette({ foreground: "#ececef", surface0: "#161618", border: "#2e2e33" }), fontPx: 17 })!;
  assert.match(el.style.cssText, /font:500 17px\//);
  assert.match(drawLabel(doc, "Close image")!.style.cssText, /font:500 13px\//, "no size given: the written 13px");
  const toasts = (await import("node:fs")).readFileSync(new URL("../client/toasts.tsx", import.meta.url), "utf8");
  assert.match(toasts, /useScaledSize\(13\)/, "the leading ToastHost hands the scaled size over with the palette");
});

// CodeRabbit on #1017: a card sits in a clipped frame (overflow hidden). If its ToastHost mounted a LabelHost, the most
// recent host would take every label, and a label for a control outside the card would be cut off.
test("a ToastHost inside a card never hosts long-press labels", async () => {
  const fs = await import("node:fs");
  const dir = new URL("../client/", import.meta.url);
  const cards = fs.readdirSync(dir).filter(f => /^card-.*\.tsx$/.test(f));
  let seen = 0;
  for (const f of cards) {
    for (const m of fs.readFileSync(new URL(f, dir), "utf8").matchAll(/<ToastHost\b[^>]*\/>/g)) {
      seen++;
      assert.match(m[0], /labels=\{false\}/, `${f}: ${m[0]}`);
    }
  }
  assert.ok(seen > 0, "a card mounts a ToastHost (the PRs card)");
});
