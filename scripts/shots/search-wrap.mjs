// --only search-wrap: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["search-wrap"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, out }) => searchWrapShots({ shoot, out }),
};

/**
 * search-wrap (a-placeholder-never-wraps, invariant 153): Home's search on a phone, 360 and 390 wide, at the normal
 * font and a large one (Android's font size; `text-size-adjust: 130%` in Chromium as a phone browser grows every
 * text and no box, as the system font scale does), light and dark. Checks each one-line field's placeholder fits its
 * text room in the drawn font (the browser's own measure); writes `search-wrap.json`, a misfit fails the run.
 * `--search-wrap-before` names the shots `before-` and records without failing. The web clips where Android wraps:
 * only a phone shows the wrap itself.
 */
async function searchWrapShots({ shoot, out }) {
  const { argv, openHome } = kit;
  const before = argv.includes("--search-wrap-before");
  const checks = [];
  for (const width of [360, 390]) for (const scale of [1, 1.3]) for (const theme of ["light", "dark"]) {
    const name = `${before ? "before-" : ""}search-wrap-${width}-${scale === 1 ? "font100" : "font130"}-${theme}`;
    // A rule on every element: react-native-web's reset pins text-size-adjust to 100% on the page's own elements.
    const init = `document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "* { -webkit-text-size-adjust: ${scale * 100}% !important; text-size-adjust: ${scale * 100}% !important; }"; document.head.appendChild(s); });`;
    await shoot(name, { width, height: 844 }, theme, async page => {
      await openHome(page); await page.setViewportSize({ width, height: 844 });
      const search = page.locator('[data-follow-up-search="1"]').filter({ visible: true }).first();
      await search.waitFor();
      await page.waitForTimeout(600);
      const fields = await page.evaluate(() => [...document.querySelectorAll("input")].filter(i => i.getClientRects().length && i.placeholder).map(i => {
        const css = getComputedStyle(i);
        const ctx = document.createElement("canvas").getContext("2d"); ctx.font = css.font;
        const room = i.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
        return { placeholder: i.placeholder, label: i.getAttribute("aria-label"), fontSize: css.fontSize, room: Math.round(room), text: Math.ceil(ctx.measureText(i.placeholder).width), fits: ctx.measureText(i.placeholder).width <= room + 0.5, height: i.getBoundingClientRect().height };
      }));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      checks.push({ name, width, scale, theme, fields, overflow });
      if (!before && (overflow || fields.some(f => !f.fits))) throw new Error(`${name}: ${overflow ? "horizontal overflow" : `placeholder over its room: ${JSON.stringify(fields.filter(f => !f.fits))}`}`);
      const box = await page.locator('[data-follow-up-search="1"]').filter({ visible: true }).first().boundingBox();
      return { x: 0, y: 0, width, height: Math.min(844, Math.ceil((box?.y ?? 0) + (box?.height ?? 0) + 260)) };
    }, { init, mobile: true });
  }
  await fs.writeFile(join(out, `${before ? "before-" : ""}search-wrap.json`), JSON.stringify(checks, null, 2));
}
