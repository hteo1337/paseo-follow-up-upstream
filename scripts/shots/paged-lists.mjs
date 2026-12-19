// --only paged-lists: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["paged-lists"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => pagedListShots({ shoot }),
};

/**
 * paged-lists (every list pages): PAGED_STATES' workspace. The panel's Activity folded, then its first page and a later
 * one after Show all, the Questions tab's second page, a search's paged hits, and the Tasks card opened with its pager;
 * the larger view on a phone, first and later page; light and dark. A shot fails on more rows than a page, a pager
 * that doesn't say where it is, or a phone page that scrolls sideways.
 */
async function pagedListShots({ shoot }) {
  const { DESKTOP, PAGED_STATES, PHONE, openChat } = kit;
  const spec = PAGED_STATES[0];
  const TALL = { width: DESKTOP.width, height: 1300 };
  const activity = page => page.getByRole("button", { name: /^Show all \d+$/ }).filter({ visible: true }).first();
  const check = async (page, vp, label) => {
    const body = await page.evaluate(() => document.body.innerText);
    const bad = body.match(/Too big|expected array|Invalid input|Something went wrong/i);
    if (bad) throw new Error(`paged-lists: the page shows "${bad[0]}"`);
    if (vp?.width === PHONE.width && await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error("paged-lists: the phone page scrolls sideways");
    if (label && !(await page.getByText(label, { exact: true }).filter({ visible: true }).count())) throw new Error(`paged-lists: no pager reading "${label}"`);
  };
  const panel = async page => {
    await page.setViewportSize(TALL); await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await activity(page).waitFor({ timeout: 90_000 });
  };
  const next = async (page, times) => { for (let i = 0; i < times; i++) { await page.getByRole("button", { name: "Next page", exact: true }).filter({ visible: true }).last().click(); await page.waitForTimeout(300); } };
  const pager = page => page.getByText(/^\d+–\d+ of \d+$/).filter({ visible: true }).last();
  const showAll = async page => { const b = activity(page); await b.click(); await pager(page).waitFor(); };
  const into = async (page, loc) => { await loc.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(200); };
  for (const theme of ["light", "dark"]) {
    await shoot(`pl-activity-folded-${theme}`, TALL, theme, async page => { await panel(page); await into(page, activity(page)); await check(page); });
    await shoot(`pl-activity-page1-${theme}`, TALL, theme, async page => { await panel(page); await showAll(page); await into(page, pager(page)); await check(page, null, await pager(page).innerText()); });
    await shoot(`pl-activity-page4-${theme}`, TALL, theme, async page => { await panel(page); await showAll(page); await next(page, 3); await into(page, pager(page)); const l = await pager(page).innerText(); if (!l.startsWith("76–100")) throw new Error(`paged-lists: page 4 reads ${l}`); await check(page, null, l); });
    await shoot(`pl-questions-page2-${theme}`, TALL, theme, async page => {
      await panel(page); await page.getByRole("tab", { name: /^Questions/ }).filter({ visible: true }).first().click(); await showAll(page); await next(page, 1);
      await into(page, pager(page)); await check(page, null, await pager(page).innerText());
    });
    await shoot(`pl-search-${theme}`, TALL, theme, async page => {
      await panel(page); await page.getByRole("button", { name: "Search activity", exact: true }).filter({ visible: true }).first().click();
      await page.keyboard.type("staging"); await page.waitForTimeout(800); await into(page, pager(page)); await check(page);
    });
    await shoot(`pl-tasks-${theme}`, TALL, theme, async page => {
      await panel(page); { const f = page.getByRole("button", { name: /^Agent's tasks, / }).filter({ visible: true }).first(); await f.waitFor({ timeout: 60000 }); if (await f.getAttribute("aria-expanded") !== "true") await f.click(); } await pager(page).waitFor();
      await next(page, 1); await into(page, pager(page)); await check(page, null, await pager(page).innerText());
    });
    const phone = async page => {
      await panel(page);
      await activity(page).waitFor({ timeout: 60_000 }); await page.setViewportSize(PHONE); await activity(page).waitFor({ timeout: 60_000 });
    };
    await shoot(`pl-phone-page1-${theme}`, PHONE, theme, async page => { await phone(page); await showAll(page); await into(page, pager(page)); await check(page, PHONE, await pager(page).innerText()); });
    await shoot(`pl-phone-page3-${theme}`, PHONE, theme, async page => { await phone(page); await showAll(page); await next(page, 2); await into(page, pager(page)); await check(page, PHONE, await pager(page).innerText()); });
  }
}
