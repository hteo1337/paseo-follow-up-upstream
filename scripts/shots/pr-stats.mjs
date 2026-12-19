// --only pr-stats: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pr-stats"],
  review: true,
  traits: ["pr-stats"],
  init: k => { kit = k; },
  run: ({ shoot }) => prStatsShots({ shoot }),
};

async function prStatsShots({ shoot }) {
  const { DESKTOP, PHONE, openHome, statsHeaderAligned } = kit;
  const TALL = { width: DESKTOP.width, height: 1100 }, PHONE_TALL = { width: PHONE.width, height: 1500 };
  const healthy = async (page, vp) => {
    const body = await page.evaluate(() => document.body.innerText);
    const bad = body.match(/Something went wrong|Invalid input|Couldn't read PR stats|expected/i);
    if (bad) throw new Error(`pr-stats: the page shows "${bad[0]}"`);
    if (vp.width === PHONE.width && await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error("pr-stats: the phone page scrolls sideways");
    return body;
  };
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page);
    await page.getByRole("button", { name: "PR stats", exact: true }).filter({ visible: true }).first().click({ timeout: 30_000 });
    await page.getByText("alice", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
    const body = await healthy(page, vp);
    // Africa/Cairo's week (Friday–Saturday weekend, nothing saved) starts on Sunday: invariant 75.
    if (!body.includes("Sun, Mar 1 – now")) throw new Error("pr-stats: This week doesn't start on the zone's Sunday");
  };
  const repo = async (page, vp, name, wait) => {
    await open(page, vp);
    await page.getByRole("button", { name: /^Repository: example\/app/ }).filter({ visible: true }).first().click();
    await page.getByRole("menuitem", { name }).filter({ visible: true }).last().click();
    await page.getByText(wait).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
    await healthy(page, vp);
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", TALL], ["phone", PHONE_TALL]]) {
    const phone = size === "phone";
    await shoot(`pst-board-${size}-${theme}`, vp, theme, async page => { await open(page, vp); if (!phone) await statsHeaderAligned(page, `pst-board-${size}-${theme}`); });
    await shoot(`pst-sort-wait-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp);
      if (phone) { await page.getByRole("button", { name: /^Sorted by PRs opened/ }).filter({ visible: true }).first().click(); await page.getByRole("radio", { name: /Median wait for a first review/ }).filter({ visible: true }).last().click(); }
      else await page.getByRole("button", { name: /^Sort by Median wait for a first review/ }).filter({ visible: true }).first().click();
      await page.waitForTimeout(400); await healthy(page, vp);
      if (!phone) await statsHeaderAligned(page, `pst-sort-wait-${size}-${theme}`);
    });
    await shoot(`pst-person-${size}-${theme}`, phone ? PHONE : DESKTOP, theme, async page => {
      await open(page, vp);
      await page.getByRole("button", { name: /^alice: / }).filter({ visible: true }).first().click();
      await page.getByText("Opened by alice").filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await page.setViewportSize(phone ? PHONE : DESKTOP); await page.waitForTimeout(400); await healthy(page, phone ? PHONE : DESKTOP);
    });
    await shoot(`pst-reading-${size}-${theme}`, vp, theme, async page => { await repo(page, vp, /^example\/web/, /Partly read/); });
    await shoot(`pst-refused-${size}-${theme}`, vp, theme, async page => { await repo(page, vp, /^example\/docs/, /GitHub returned 404/); await page.getByText(/No PRs opened or reviewed this week/).first().waitFor(); });
    await shoot(`pst-solo-${size}-${theme}`, vp, theme, async page => { await repo(page, vp, /^example\/solo/, /Opened by alice/); });
  }
}
