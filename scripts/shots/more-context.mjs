// --only more-context: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["more-context"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => moreContextShots({ shoot, call }),
};

/**
 * more-context (more-context-is-the-same-on-every-surface): More context on a question outside Catch up, on the
 * panel's Needs you card (desktop), Home's detail pane (desktop) and Home on a phone, light and dark: closed (the quiet
 * link), open (I don't get it first, then your own words), pending (asked from the panel, shown everywhere) and replied
 * (the answer through follow.context-reply as the asked agent, shown everywhere).
 */
async function moreContextShots({ shoot, call }) {
  const { DESKTOP, PHONE, openChat, openHome, pick } = kit;
  const TALL = { width: DESKTOP.width, height: 1000 };
  const lone = pick("ny-lone");
  const visible = l => l.filter({ visible: true }).first();
  const surfaces = {
    panel: [TALL, async page => { await page.setViewportSize(TALL); await openChat(page, lone.title, lone.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await visible(page.getByText("Missing keys")).waitFor(); }],
    home: [DESKTOP, async page => { await openHome(page); await openHomeRow(page, lone.title); await visible(page.getByText("Missing keys")).waitFor(); }],
    "home-phone": [PHONE, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, lone.title); await visible(page.getByText("Missing keys")).waitFor(); }],
  };
  const link = page => visible(page.getByRole("button", { name: "More context on Q1" }));
  const settle = async (page, l) => { await l.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); };
  const each = async (state, then) => { for (const theme of ["light", "dark"]) for (const [where, [frame, open]] of Object.entries(surfaces)) await shoot(`mc-${state}-${where}-${theme}`, frame, theme, async page => { await open(page); await then(page); }); };
  await each("closed", async page => settle(page, await link(page)));
  await each("open", async page => { await (await link(page)).click(); await settle(page, visible(page.getByLabel("What do you want to know?"))); });
  // What happens while the agent answers sits behind the ? beside the panel's title: hover on desktop, a tap on a phone.
  // Home on a phone doesn't open the sheet in this harness (Home's phone pane doesn't scroll), so the hint's phone shot
  // is the panel on a phone, the same card.
  const hintSurfaces = { panel: surfaces.panel, home: surfaces.home, "panel-phone": [PHONE, async page => { await openChat(page, lone.title, lone.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await page.setViewportSize(PHONE); await visible(page.getByText("Missing keys")).waitFor(); }] };
  const eachHint = async then => { for (const theme of ["light", "dark"]) for (const [where, [frame, open]] of Object.entries(hintSurfaces)) await shoot(`mc-hint-${where}-${theme}`, frame, theme, async page => { await open(page); await then(page); }); };
  await eachHint(async page => {
    await (await link(page)).click(); await settle(page, visible(page.getByLabel("What do you want to know?")));
    // A click pins it (a tap on a phone), so the bubble stays open for the shot; hover shows the same bubble.
    page.keepFocus = true;
    await visible(page.locator("[data-catch-up-more]").getByRole("button", { name: "About More context" })).click();
    await visible(page.getByText(/^Keep going meanwhile/)).waitFor(); await page.waitForTimeout(300);
    // The bubble sits over the ask chips under the title, never over the field it is about.
    const bubble = await visible(page.getByText(/^Keep going meanwhile/)).boundingBox(), field = await visible(page.getByLabel("What do you want to know?")).boundingBox();
    if (bubble && field && bubble.y + bubble.height > field.y) throw new Error("mc-hint: the bubble covers the ask field");
  });
  // Asked once, from the panel: every surface shows it pending.
  await shoot("mc-ask-panel-dark", TALL, "dark", async page => {
    await surfaces.panel[1](page); await (await link(page)).click();
    await visible(page.getByRole("button", { name: /^Ask the agent/ })).click();
    await settle(page, visible(page.getByText(/the answer shows here when it comes/)));
  });
  const asked = (await call("follow.context-list", {})).requests.filter(r => r.state === "asking").at(-1);
  if (!asked) throw new Error("more-context: the ask from the panel wasn't recorded");
  if (!/^ws:.*\|Q1$/.test(asked.cardKey)) throw new Error(`more-context: the panel asked under ${asked.cardKey}, not the question's own card`);
  await each("pending", async page => settle(page, visible(page.getByText(/the answer shows here when it comes/))));
  await call("follow.context-reply", { agentId: asked.askedOf, requestId: asked.id, text: "Both languages are missing the key only for strings added this sprint. **The English text** keeps the page readable for customers; **the key itself** makes the gap obvious to translators but shows raw ids like checkout.total to users. Most teams show English in production and the key in staging." });
  await each("replied", async page => settle(page, visible(page.getByText(/Most teams show English in production/))));
}
