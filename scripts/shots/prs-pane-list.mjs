// --only prs-pane-list: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-pane-list"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsPaneListShots({ shoot, call }),
};

/**
 * prs-design (invariants 425-428): the Pull requests page's design pass at 1440, 2560 and the phone, light and dark.
 * The header: its title and picker at the same place in List and Stats, one repository picker in each view, and a
 * repository picked in Stats is the list's filter. The fold: the All section under each repository filter, rows drawn
 * and its "Show all N". A heading in #2205's description a size step above its text. The gear: List's lands on
 * Following → Pull requests, Stats' on PR statistics, in view. Writes prs-design.json; `--prs-design-before` shoots
 * the same states and checks nothing (the base's renders).
 */
/**
 * prs-pane-list (invariants 444, 445): the All card opened with Show all keeps every row when a PR's pane opens (it
 * folded back to five, and J stopped at the fold), and the pane's jump line counts what Conversation lists.
 */
async function prsPaneListShots({ shoot, call }) {
  const { PHONE, openHome } = kit;
  const results = [];
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const drawn = page => page.evaluate(() => [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0).length);
  const jumps = page => page.evaluate(() => [...document.querySelectorAll('[aria-label="Jump to"] [role="link"]')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.getAttribute("aria-label")));
  const SIZES = [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["phone", PHONE]];
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    const phone = size === "phone";
    if (!phone) await shoot(`prs-pane-list-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await visible(page.getByText("All", { exact: true })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
      await visible(page.getByText("All", { exact: true })).click(); await page.waitForTimeout(800);
      await visible(page.getByText(/^Show all \d+$/)).click(); await page.waitForTimeout(800);
      const before = await drawn(page);
      // Open the eighth row's pane, past the fold of five.
      const row = page.locator("[data-pr-key]").filter({ visible: true }).nth(7);
      await row.click({ position: { x: 260, y: 14 } }); await page.locator('[data-testid="follow-up-pr-pane"]').waitFor({ timeout: 30_000 }); await page.waitForTimeout(1500);
      const after = await drawn(page);
      await page.keyboard.press("j"); await page.waitForTimeout(800);
      results.push({ shot: `prs-pane-list-${size}-${theme}`, before, after, ok: after === before });
    });
    await shoot(`prs-pane-jumps-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url({ item: "example/app#2201" }));
      await page.locator('[aria-label="Jump to"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
      const j = await jumps(page);
      results.push({ shot: `prs-pane-jumps-${size}-${theme}`, jumps: j, ok: !j.some(l => /Conversation, 0$/.test(l ?? "")) });
    });
  }
  console.log("prs-pane-list", JSON.stringify(results));
}
