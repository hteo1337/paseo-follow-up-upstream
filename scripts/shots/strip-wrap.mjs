// --only strip-wrap: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["strip-wrap"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, out }) => stripWrapShots({ shoot, out }),
};

/**
 * strip-wrap (nothing-hides-past-the-edge, invariant 155): Home's status strip on a phone, 360 and 390 wide, at the
 * normal font and a large one (search-wrap's text-size-adjust), light and dark. Checks every chip of the strip lies
 * inside the viewport and the strip has nothing scrolled out of sight; writes `strip-wrap.json`, a chip past the edge
 * fails the run. `--strip-wrap-before` names the shots `before-` and records without failing.
 */
async function stripWrapShots({ shoot, out }) {
  const { argv, openHome } = kit;
  const before = argv.includes("--strip-wrap-before");
  const checks = [];
  for (const width of [360, 390]) for (const scale of [1, 1.3]) for (const theme of ["light", "dark"]) {
    const name = `${before ? "before-" : ""}strip-wrap-${width}-${scale === 1 ? "font100" : "font130"}-${theme}`;
    const init = `document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "* { -webkit-text-size-adjust: ${scale * 100}% !important; text-size-adjust: ${scale * 100}% !important; }"; document.head.appendChild(s); });`;
    await shoot(name, { width, height: 844 }, theme, async page => {
      await openHome(page); await page.setViewportSize({ width, height: 844 });
      const strip = page.locator('[aria-label="Status"]').filter({ visible: true }).first();
      await strip.waitFor();
      await page.waitForTimeout(600);
      const result = await strip.evaluate(el => {
        const vw = window.innerWidth;
        const scroller = [el, ...el.querySelectorAll("*")].find(n => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible");
        const chips = [...el.querySelectorAll('[role="button"]')].map(b => { const r = b.getBoundingClientRect(); return { label: b.getAttribute("aria-label"), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top) }; });
        return { vw, hidden: scroller ? scroller.scrollWidth - scroller.clientWidth : 0, chips, past: chips.filter(c => c.right > vw || c.left < 0).map(c => c.label), lines: new Set(chips.map(c => c.top)).size };
      });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      checks.push({ name, width, scale, theme, ...result, overflow });
      if (!before && (overflow || result.past.length || result.hidden > 0)) throw new Error(`${name}: ${JSON.stringify({ past: result.past, hidden: result.hidden, overflow })}`);
      const box = await strip.boundingBox();
      return { x: 0, y: 0, width, height: Math.min(844, Math.ceil((box?.y ?? 0) + (box?.height ?? 0) + 140)) };
    }, { init, mobile: true });
  }
  await fs.writeFile(join(out, `${before ? "before-" : ""}strip-wrap.json`), JSON.stringify(checks, null, 2));
}
