// --only chip-clip: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["chip-clip"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => chipClipShots({ shoot }),
};

/**
 * chip-clip (invariant 200): Home with the row selected (its chips and the detail pane's) and the workspace view, desktop
 * light and dark. Fails when a short option's label is drawn cut (its text box narrower than its text).
 */
async function chipClipShots({ shoot }) {
  const { CC_STATES, DESKTOP, argv, openChat, openHome } = kit;
  const name = n => `${argv.includes("--chip-clip-before") ? "before-" : ""}cc-${n}`;
  const spec = CC_STATES[0];
  const TALL = { width: DESKTOP.width, height: 1100 };
  const cut = page => page.evaluate(() => [...document.querySelectorAll("[data-follow-chip] div[dir=auto], [data-follow-chip] [dir=auto]")].filter(e => /^(CSV|JSON|XML)$/.test(e.textContent ?? "") && e.scrollWidth > e.clientWidth + 0.5).map(e => e.textContent));
  const check = async page => { const c = await cut(page); if (c.length && !argv.includes("--chip-clip-before")) throw new Error(`cut chips: ${c.join(", ")}`); if (c.length) console.log(`[shots] cut chips: ${c.join(", ")}`); };
  for (const theme of ["light", "dark"]) {
    await shoot(name(`home-desktop-${theme}`), TALL, theme, async page => {
      await openHome(page); await page.setViewportSize(TALL);
      await (await homeRow(page, spec.title)).click(); await page.waitForTimeout(1500); await check(page);
    });
    await shoot(name(`view-desktop-${theme}`), TALL, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, spec.title, spec.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.waitForTimeout(2000); await check(page);
    });
  }
}
