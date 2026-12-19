// A hidden measuring node never widens the page (invariant 1025). 2026-12-17 full scan on Paseo 0.21.5: 12 phone scenes
// failed "scrolls sideways" (scrollWidth about twice the window) with nothing visible past the edge. Paseo's composer measures text in a
// hidden <textarea> on <body>, sized at the desktop width a harness page opens at and never resized after the scene
// narrows to phone width. Every harness page reads documentElement.scrollWidth without such a node, inside the read only (a lasting
// CSS rule broke agent-card's side panel); the scenes' own checks stay as they are.
import test from "node:test";
import assert from "node:assert/strict";
import * as harnessBrowser from "../scripts/harness-browser.mjs";

const { launchBrowser, launchPersistentContext } = harnessBrowser;
const mod = harnessBrowser as Record<string, unknown>;

type Script = { fn: unknown; arg: unknown };
const fakeContext = () => {
  const scripts: Script[] = [];
  return { scripts, async addInitScript(fn: unknown, arg: unknown) { scripts.push({ fn, arg }); }, async newPage() { return { once() {} }; }, async close() {} };
};
const installs = (scripts: Script[]) => mod.WIDTH_WITHOUT_MEASURERS !== undefined && scripts.some(s => s.fn === mod.WIDTH_WITHOUT_MEASURERS && s.arg === mod.HIDDEN_MEASURER);

test("a measurer is only a hidden textarea placed directly on <body>", () => {
  // A hidden layer can hold children that show later; only a childless textarea is a pure measurer.
  assert.equal(mod.HIDDEN_MEASURER, 'body > textarea[style*="visibility: hidden"]');
});

test("every launched context and a persistent context read the width without measurers", async () => {
  const contexts: ReturnType<typeof fakeContext>[] = [];
  const chromium = { launch: async () => ({ newContext: async () => { const c = fakeContext(); contexts.push(c); return c; } }) };
  const browser = await launchBrowser(chromium, { headless: true });
  await browser.newContext({});
  await browser.newPage({});
  const persistent = fakeContext();
  await launchPersistentContext({ launchPersistentContext: async () => persistent }, "/tmp/profile", {});
  assert.equal(contexts.length, 2);
  assert.ok([...contexts, persistent].every(c => installs(c.scripts)), "every harness page gets WIDTH_WITHOUT_MEASURERS");
});

test("the page width leaves a hidden measurer out, counts what is drawn, and restores the node", () => {
  const fn = mod.WIDTH_WITHOUT_MEASURERS as (selector: string) => void;
  assert.equal(typeof fn, "function");
  const g = globalThis as Record<string, unknown>;
  const saved = { Element: g.Element, document: g.document };
  // A fake page: the window is 100 wide, a drawn box reaches `drawn`, and the measurer reaches 200 unless it is fixed.
  let drawn = 100;
  const measurer = { style: { props: new Map<string, [string, string]>([["position", ["absolute", ""]]]),
    getPropertyValue(k: string) { return this.props.get(k)?.[0] ?? ""; }, getPropertyPriority(k: string) { return this.props.get(k)?.[1] ?? ""; },
    setProperty(k: string, v: string, p = "") { this.props.set(k, [v, p]); measurer.attr = "visibility: hidden; position: " + v + (p ? " !important" : "") + ";"; },
    removeProperty(k: string) { this.props.delete(k); measurer.attr = "visibility: hidden;"; } },
    // The page's own style text, as written: any style write reserializes it (CodeRabbit on #1025).
    attr: "visibility: hidden;position:absolute;width:200px" as string | null,
    getAttribute(k: string) { return k === "style" ? this.attr : null; },
    setAttribute(k: string, v: string) { if (k === "style") { this.attr = v; this.style.props.set("position", [/position:\s*fixed/.test(v) ? "fixed" : "absolute", ""]); } },
    removeAttribute(k: string) { if (k === "style") { this.attr = null; this.style.props.delete("position"); } } };
  class Element { clientWidth = 100; }
  Object.defineProperty(Element.prototype, "scrollWidth", { configurable: true,
    get() { return Math.max(this.clientWidth, drawn, measurer.style.getPropertyValue("position") === "fixed" ? 0 : 200); } });
  const root = new Element();
  g.Element = Element;
  g.document = { documentElement: root, querySelectorAll: (sel: string) => sel === "SEL" ? [measurer] : [] };
  try {
    fn("SEL");
    assert.equal((root as any).scrollWidth, 100, "the measurer alone doesn't widen the page");
    assert.equal(measurer.style.getPropertyValue("position"), "absolute", "the node is put back as it was");
    assert.equal(measurer.attr, "visibility: hidden;position:absolute;width:200px", "its style attribute is put back as written");
    drawn = 150;
    assert.equal((root as any).scrollWidth, 150, "drawn content past the edge still counts");
    assert.equal((new Element() as any).scrollWidth, 200, "any other element reads its own width unchanged");
    g.Element = undefined;
    assert.doesNotThrow(() => fn("SEL"), "a page without Element never breaks");
  } finally { g.Element = saved.Element; g.document = saved.document; }
});
