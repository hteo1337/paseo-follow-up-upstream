// --only chat-images: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["chat-images"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => chatImageShots({ shoot }),
};

/** Images in agent text (`--only chat-images`): Home's pane, the side panel and a phone, light and dark, then the viewer. */
async function chatImageShots({ shoot }) {
  const { CHAT_IMG_STATES, DESKTOP, PHONE, openChat, openHome } = kit;
  const spec = CHAT_IMG_STATES[0];
  const steps = page => page.getByRole("button", { name: /^Chat(,|$)/ }).filter({ visible: true }).first();
  const ready = name => async page => {
    await steps(page).waitFor({ timeout: 60_000 });
    if ((await steps(page).getAttribute("aria-expanded")) === "false") await steps(page).click();
    const view = page.locator('[data-testid^="follow-up-view-"]').filter({ visible: true }).first();
    const thumb = view.getByRole("button", { name: "View image" }).filter({ visible: true }).first();
    await thumb.waitFor({ timeout: 60_000 }); await thumb.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid^="follow-up-view-"] img')].some(i => i.complete && i.naturalWidth > 0), null, { timeout: 30_000 });
    await page.waitForTimeout(600);
    const raw = await view.getByText(/!\[|paseo-attachments|example\.com\/acme/).filter({ visible: true }).count();
    if (raw) throw new Error(`${name}: a raw image link is still in the Chat section`);
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw new Error(`${name} scrolls sideways`);
    return thumb;
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`chat-images-home-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await openHome(page); await openHomeRow(page, spec.title); await ready("chat-images-home")(page); });
    await shoot(`chat-images-panel-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt.replace(/\n[\s\S]*/, ""));
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await ready("chat-images-panel")(page);
    });
    await shoot(`chat-images-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await ready("chat-images-phone")(page); });
    // The reply's chips, scrolled into view: the remote image's link and the cleared attachment's inert chip.
    for (const [name, vp] of [["chips-panel", { ...DESKTOP, height: 1000 }], ["chips-phone", PHONE]]) {
      await shoot(`chat-images-${name}-${theme}`, vp, theme, async page => {
        await openHome(page); if (vp === PHONE) await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await ready(`chat-images-${name}`)(page);
        const chip = page.locator('[aria-label*="no longer on this machine"]').filter({ visible: true }).last();
        await chip.waitFor({ timeout: 30_000 }); await chip.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(500);
        if (!(await page.getByRole("link", { name: "Open image: the checkout spacing spec" }).filter({ visible: true }).count())) throw new Error(`chat-images-${name}: the remote chip isn't a link`);
      });
    }
    await shoot(`chat-images-viewer-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => {
      await openHome(page); await openHomeRow(page, spec.title);
      const thumb = await ready("chat-images-viewer")(page); await thumb.click();
      await page.getByRole("button", { name: "Close image" }).first().waitFor({ timeout: 15_000 }); await page.waitForTimeout(500);
    });
  }
}
