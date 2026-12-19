// --only reviewers-click: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["reviewers-click"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => reviewersClickShots({ shoot }),
};

/**
 * reviewers-click (a-click-on-add-reviewers-asks, a-clicked-row-holds-its-place, invariant 320): five PRs without
 * reviewers, whose asks are one Needs-you card, "Add Ravi and Mina as reviewers on 5 PRs". Before; one click on its
 * "Add to 5 PRs" mid-request (the fake gh answers in 3.5 s); then the card gone and the PR list in its order. The panel
 * on desktop and Home's detail pane on a phone, light and dark, each on its own workspace (a request is one-shot).
 */
async function reviewersClickShots({ shoot }) {
  const { DESKTOP, PHONE, REVIEWERS_CLICK_STATES, openChat, openHome } = kit;
  // Invariant 320 (alike asks are one row): the five PRs' "add Ravi and Mina" asks are one Needs-you card with one
  // button, "Add to 5 PRs". One click asks on all five; the workspace's PR list keeps its order while they go out.
  const TALL = { width: DESKTOP.width, height: 1100 };
  // The card's button reads "Add to N PRs" (then "Asked"); its accessible name is the card's title. N is read, not
  // assumed: another set in the same run may hold some of these numbers in its own fixture.
  const button = page => page.getByRole("button", { name: /^Add Ravi and Mina as reviewers on \d+ PRs$/ }).filter({ visible: true }).first();
  // The panel redraws as its reads land, so the button can be replaced between finding and scrolling to it.
  const settle = async page => { for (let i = 0; ; i++) { try { await button(page).scrollIntoViewIfNeeded({ timeout: 5_000 }); return; } catch (e) { if (i === 5) throw e; await page.waitForTimeout(500); } } };
  const order = async page => page.evaluate(() => [...document.body.innerText.matchAll(/example\/app#(\d+)/g)].map(m => Number(m[1])).filter((n, i, a) => a.indexOf(n) === i));
  const open = { panel: async (page, w) => { await page.setViewportSize(TALL); await openChat(page, w.title, w.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); },
    phone: async (page, w) => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, w.title); } };
  for (const w of REVIEWERS_CLICK_STATES) {
    const [, size, theme] = w.key.split("-");
    await shoot(`rc-${size}-${theme}`, size === "panel" ? TALL : PHONE, theme, async page => {
      await open[size](page, w);
      await button(page).waitFor({ timeout: 60_000 });
      await settle(page);
      await shoot.now(`rc-before-${size}-${theme}`, page, theme);
      const before = await order(page);
      await button(page).click();
      await page.waitForTimeout(400);
      await shoot.now(`rc-requesting-${size}-${theme}`, page, theme);
      // Asked on all five: the button says so, or the card has left Needs you once the requests are read back.
      for (let i = 0; ; i++) {
        const gone = !(await button(page).count());
        if (gone || /Asked/.test(await button(page).innerText().catch(() => ""))) break;
        if (i === 120) throw new Error("reviewers-click: the five were never asked");
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(1500);
      const after = await order(page);
      if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error(`reviewers-click: rows moved: ${before} -> ${after}`);
    // A request is one-shot: a wide copy run after the click would find the card already asked.
    }, { noWide: true });
  }
}
