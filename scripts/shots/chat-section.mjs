// --only chat-section: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["chat-section"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => chatSectionShots({ shoot }),
};

/**
 * The Chat section (`--only chat-section`, invariant 135): the body at its steady height in the main tab and on a phone's
 * Home, at the newest step; the developer's long message opened with Show more; and one turn read back with Show earlier
 * messages. Light and dark. A shot fails when the steps' box changes height between them or the page scrolls sideways.
 */
async function chatSectionShots({ shoot }) {
  const { PHONE, RS_STATES, openChat, openHome } = kit;
  const spec = RS_STATES[0];
  const TAB = { width: 1320, height: 1000 };
  const steps = page => page.getByRole("button", { name: /^Chat(,|$)/ }).filter({ visible: true }).first();
  const box = page => page.locator("[data-follow-steps]").filter({ visible: true }).first();
  const heights = {};
  const settle = name => async page => {
    await steps(page).waitFor({ timeout: 60_000 });
    if ((await steps(page).getAttribute("aria-expanded")) === "false") await steps(page).click();
    await page.getByText("Done, the export no longer times out", { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 60_000 }).catch(() => undefined);
    await page.waitForTimeout(900);
    const b = await box(page).boundingBox().catch(() => null);
    if (b) { const key = name.replace(/-(light|dark)$/, "").replace(/-(more|earlier)$/, ""); heights[key] ??= Math.round(b.height); if (Math.abs(heights[key] - Math.round(b.height)) > 1) throw new Error(`${name}: the steps' box is ${Math.round(b.height)} px, was ${heights[key]}`); console.log(`${name}: steps box ${Math.round(b.height)} px`); }
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  const tab = async page => { await page.setViewportSize(TAB); await openChat(page, spec.title, spec.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); };
  const home = async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); };
  const toTop = async page => { await box(page).evaluate(el => { const sc = [el, ...el.querySelectorAll("*")].find(n => n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)); if (sc) sc.scrollTop = 0; }); await page.waitForTimeout(400); };
  const more = async page => { await toTop(page); const b = box(page).getByRole("button", { name: "Show the whole message" }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(400); } await toTop(page); };
  const earlier = async page => { await toTop(page); const b = box(page).getByRole("button", { name: "Show earlier messages" }).first(); await b.click(); await page.waitForTimeout(1500); await toTop(page); };
  const opener = async (page, name) => { if (!await page.getByRole("button", { name: /^Open .*'s chat$/ }).filter({ visible: true }).count()) throw new Error(`${name}: no Open chat button in Chat's header`); };
  const panelBeside = async page => {
    await page.setViewportSize(TAB); await openChat(page, spec.title, spec.prompt);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    const v = page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first(); await v.waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    if (await v.getByRole("button", { name: /^Chat(,|$)/ }).filter({ visible: true }).count()) throw new Error("chat-panel-beside: Chat shows beside its own agent's chat");
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`chat-panel-beside-${theme}`, TAB, theme, panelBeside);
    await shoot(`chat-tab-${theme}`, TAB, theme, async page => { await tab(page); await settle(`chat-tab-${theme}`)(page); await opener(page, `chat-tab-${theme}`); });
    await shoot(`chat-tab-more-${theme}`, TAB, theme, async page => { await tab(page); await settle(`chat-tab-more-${theme}`)(page); await more(page); });
    await shoot(`chat-tab-earlier-${theme}`, TAB, theme, async page => { await tab(page); await settle(`chat-tab-earlier-${theme}`)(page); await earlier(page); });
    await shoot(`chat-phone-${theme}`, PHONE, theme, async page => { await home(page); await settle(`chat-phone-${theme}`)(page); await opener(page, `chat-phone-${theme}`); await box(page).evaluate(el => el.scrollIntoView({ block: "center" })); });
    await shoot(`chat-phone-more-${theme}`, PHONE, theme, async page => { await home(page); await settle(`chat-phone-more-${theme}`)(page); await box(page).evaluate(el => el.scrollIntoView({ block: "center" })); await more(page); });
  }
}
