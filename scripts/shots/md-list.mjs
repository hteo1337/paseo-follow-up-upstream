// --only md-list: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["md-list"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => mdListShots({ shoot }),
};

/**
 * A question with a numbered list and nested bullets (`--only md-list`, rich-text-caller-style-is-the-outer-box), in
 * Home's pane and the side panel at 1440 and on a 390x844 phone, light and dark. A shot fails when an item's words start
 * more than 24 px after its marker (2.6.0-rc.0 drew them halfway across) or the page scrolls sideways.
 */
async function mdListShots({ shoot }) {
  const { DESKTOP, MD_LIST_STATES, PHONE, openChat, openHome } = kit;
  const spec = MD_LIST_STATES[0];
  const ready = name => async page => {
    const view = page.locator('[data-testid^="follow-up-view-"]').filter({ visible: true }).first();
    const first = view.getByText("invoice index rebuilds", { exact: false }).filter({ visible: true }).first();
    await first.waitFor({ timeout: 60_000 }); await first.scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
    const gaps = await view.evaluate(el => [...el.querySelectorAll('[role="list"]')].flatMap(list => [...list.children].map(row => {
      const [marker, words] = row.children; if (!marker || !words) return null;
      // The marker's ink, not its box: on 2.6.0-rc.0 the box itself grew to half the row.
      const ink = range => { const r = document.createRange(); r.selectNodeContents(range); return r.getBoundingClientRect(); };
      const m = ink(marker); const w = ink(words);
      return { item: (words.textContent ?? "").slice(0, 30), gap: Math.round(w.left - m.right) };
    })).filter(Boolean));
    if (!gaps.length) throw new Error(`${name}: no list rows on screen`);
    const far = gaps.filter(g => g.gap > 24);
    if (far.length) throw new Error(`${name}: an item's words start far from its marker: ${JSON.stringify(far)}`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (over) throw new Error(`${name} scrolls sideways`);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`md-list-home-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await openHome(page); await openHomeRow(page, spec.title); await ready("md-list-home")(page); });
    await shoot(`md-list-panel-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await ready("md-list-panel")(page);
    });
    await shoot(`md-list-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await ready("md-list-phone")(page); });
  }
}
