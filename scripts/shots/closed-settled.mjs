// --only closed-settled: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["closed-settled"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => closedSettledShots({ shoot }),
};

/**
 * closed-settled (closed-prs-are-settled): an all-closed workspace and a merged + closed + open one, the panel at 1280
 * and Home's detail pane at 420, light and dark, each waiting for its header bar's words.
 */
async function closedSettledShots({ shoot }) {
  const { CLOSED_SETTLED_STATES, openChat, openHome, settle } = kit;
  const WIDE = { width: 1280, height: 1000 }, NARROW_PHONE = { width: 420, height: 900 };
  const cases = [
    { ...CLOSED_SETTLED_STATES[0], key: "closed", header: "All 5 PRs closed" },
    { ...CLOSED_SETTLED_STATES[1], key: "mixed", header: "2 of 4 PRs merged, 1 closed" },
  ];
  const bar = (page, r) => page.getByRole("progressbar", { name: r.header }).filter({ visible: true }).first().waitFor({ timeout: 90_000 });
  // The Pull requests card, its settled-stacks fold opened: the stack rows' counts and the closed rows.
  const prCard = async page => {
    const fold = page.getByRole("button", { name: /settled stacks? · / }).filter({ visible: true }).first();
    await fold.waitFor({ timeout: 60_000 });
    if ((await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
    const card = page.getByRole("button", { name: /^Pull requests(,|$)/ }).filter({ visible: true }).first();
    await card.evaluate(el => el.scrollIntoView({ block: "start" })); await page.waitForTimeout(400);
  };
  const panel = async (page, r) => { await page.setViewportSize(WIDE); await openChat(page, r.title, r.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await bar(page, r); await settle(page); };
  const phone = async (page, r) => { await openHome(page); await page.setViewportSize(NARROW_PHONE); await openHomeRow(page, r.title); await bar(page, r); await settle(page); };
  for (const theme of ["light", "dark"]) for (const r of cases) {
    await shoot(`cs-${r.key}-panel-1280-${theme}`, WIDE, theme, page => panel(page, r));
    await shoot(`cs-${r.key}-home-420-${theme}`, NARROW_PHONE, theme, page => phone(page, r));
    await shoot(`cs-${r.key}-prs-1280-${theme}`, WIDE, theme, async page => { await panel(page, r); await prCard(page); });
    await shoot(`cs-${r.key}-prs-420-${theme}`, NARROW_PHONE, theme, async page => { await phone(page, r); await prCard(page); });
  }
}
