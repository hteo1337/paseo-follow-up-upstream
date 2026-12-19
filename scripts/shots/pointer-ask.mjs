// --only pointer-ask: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";
import { openCatchUp } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pointer-ask"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => pointerAskShots({ shoot }),
};

/**
 * pointer-ask (invariant 302): Home with the pointer's workspace selected, the workspace view (the chat's Follow-up panel),
 * desktop light and dark, and Catch up on a phone. After the fix the pointer's row and card are Q1 itself; the mixed
 * ask keeps its card. Fails when Home overflows.
 */
async function pointerAskShots({ shoot }) {
  const { DESKTOP, PHONE, PTR_STATES, argv, openChat, openHome } = kit;
  const name = n => `${argv.includes("--pointer-ask-before") ? "before-" : ""}ptr-${n}`;
  const spec = key => PTR_STATES.find(s => s.key === key);
  const TALL = { width: DESKTOP.width, height: 1100 };
  const overflow = async page => { if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("the page overflows"); };
  if (!argv.includes("--pointer-ask-phone")) for (const theme of ["light", "dark"]) {
    for (const key of ["ptr-export", "ptr-mixed"]) {
      await shoot(name(`home-${key.slice(4)}-desktop-${theme}`), TALL, theme, async page => {
        await openHome(page); await page.setViewportSize(TALL);
        await (await homeRow(page, spec(key).title)).click(); await page.waitForTimeout(1500); await overflow(page);
      });
      await shoot(name(`view-${key.slice(4)}-desktop-${theme}`), TALL, theme, async page => {
        await page.setViewportSize(TALL); await openChat(page, spec(key).title, spec(key).prompt);
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await page.waitForTimeout(2000); await overflow(page);
      });
    }
  }
  for (const theme of ["dark", "light"]) await shoot(name(`catchup-phone-${theme}`), PHONE, theme, async page => {
    await openHome(page); await page.setViewportSize(PHONE);
    await openCatchUp(page);
    // Skip to the pointer's workspace: its card (after the fix, Q1 itself).
    const card = () => page.locator("[data-catch-up-card]").getByText(/Which format should the billing export write|Waiting on your answer to Q1/).filter({ visible: true }).first();
    for (let i = 0; !(await card().isVisible()); i++) {
      if (i > 20) throw new Error("catch-up: no Billing export card");
      await page.getByRole("button", { name: /^Skip this (?!workspace)/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(250);
    }
    await page.waitForTimeout(1200); await overflow(page);
  });
}
