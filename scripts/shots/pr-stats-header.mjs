// --only pr-stats-header: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pr-stats-header"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prStatsHeaderShots({ shoot, call }),
};

/**
 * pr-stats-header only (invariant 412): the Pull requests page's Stats view at 1024 (a narrow window), 1440, 1920, 2560
 * and the phone, light and dark, on the prs fixture. Every desktop size runs statsHeaderAligned before the shot.
 */
async function prStatsHeaderShots({ shoot, call }) {
  const { PHONE, openHome, statsHeaderAligned } = kit;
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ "param.view": "stats", "param.n": String(Date.now()) })}`;
  await call("follow.pr-inbox", { fresh: true, wait: true });
  const SIZES = [["1024", { width: 1024, height: 900 }], ["1440", { width: 1440, height: 1000 }], ["1920", { width: 1920, height: 1080 }], ["2560", { width: 2560, height: 1440 }], ["phone", { width: PHONE.width, height: 1300 }]];
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    await shoot(`pst-header-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await page.getByText("alice", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(600);
      if (size !== "phone") await statsHeaderAligned(page, `pst-header-${size}-${theme}`);
    }, { noWide: true });
    // Sorting still works from the header: Wait sorts, its label is bold with the arrow, and the columns still line up.
    if (size === "1440") await shoot(`pst-header-sort-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await page.getByRole("button", { name: /^Sort by Median wait for a first review$/ }).filter({ visible: true }).first().click({ timeout: 60_000 });
      await page.getByRole("button", { name: /^Sort by Median wait for a first review, sorted/ }).filter({ visible: true }).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(500);
      await statsHeaderAligned(page, `pst-header-sort-${size}-${theme}`);
    }, { noWide: true });
  }
}
