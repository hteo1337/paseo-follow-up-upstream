// --only pr-stats-off: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pr-stats-off"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => prStatsOffShots({ shoot }),
};

/** pr-stats-off only (no stats seeded): the page from ⌘K before any repository is on; Home shows no icon. */
async function prStatsOffShots({ shoot }) {
  const { DESKTOP, openHome } = kit;
  // Desktop only: with nothing on, a phone has no way in (no command palette, no Home icon, no Settings link). On a
  // phone the same section is Settings' PR statistics, rendered by pr-stats-settings.
  for (const theme of ["light", "dark"]) {
    await shoot(`pst-off-desktop-${theme}`, DESKTOP, theme, async page => {
      await page.setViewportSize(DESKTOP); await openHome(page);
      if (await page.getByRole("button", { name: "PR stats", exact: true }).filter({ visible: true }).count()) throw new Error("pr-stats-off: Home shows the PR stats icon with nothing on");
      await page.keyboard.press("Control+k"); await page.waitForTimeout(400);
      await page.keyboard.type("Follow-up: PR stats"); await page.waitForTimeout(500); await page.keyboard.press("Enter");
      await page.getByText(/See who opens, merges/).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
    });
  }
}
