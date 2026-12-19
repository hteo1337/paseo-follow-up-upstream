// --only pr-now: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pr-now"],
  review: true,
  traits: ["fixture-owners"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => prNowShots({ shoot, call, seeded }),
};

/** The PR fallback on both surfaces: project identity and observed status, with no horizontal overflow. */
async function prNowShots({ shoot, call, seeded }) {
  const { DESKTOP, PHONE, PR_NOW_STATES, argv, openChat, openHome, until } = kit;
  for (const spec of PR_NOW_STATES) {
    const w = seeded.workspaces.find(w => w.key === spec.key);
    await until(`${spec.key} repository`, async () => (await call("follow.get", { workspaceId: w.workspaceId })).workspace?.repo === "example/app");
  }
  const visible = (page, line) => page.getByText(line, { exact: true }).filter({ visible: true }).first();
  for (const theme of ["light", "dark"]) {
    for (const [i, spec] of PR_NOW_STATES.entries()) {
      if (argv.includes("--pr-now-revision") && ![1, 3].includes(i)) continue;
      const line = `${i < 2 ? "" : "acme/widgets"}#${8801 + i} · ${i % 2 ? "Checking" : "In review"}`;
      for (const [device, viewport] of [["desktop", { width: DESKTOP.width, height: 1000 }], ["phone", PHONE]]) {
        await shoot(`pr-now-panel-${8801 + i}-${device}-${theme}`, viewport, theme, async page => {
          await openChat(page, spec.title, spec.prompt);
          await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
          await page.setViewportSize(viewport);
          await visible(page, line).waitFor({ timeout: 60_000 });
          const row = page.getByRole("button", { name: new RegExp(`^Pull request ${8801 + i}: `) }).filter({ visible: true }).first();
          const words = await row.innerText();
          if (!words.includes(line.split(" · ")[0]) || !words.includes(line.split(" · ")[1])) throw new Error("PR row and agent line disagree");
          if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("PR line overflows");
        });
      }
    }
    for (const [device, viewport] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      if (argv.includes("--pr-now-revision") && device === "phone" && theme === "light") continue;
      await shoot(`pr-now-home-${device}-${theme}`, viewport, theme, async page => {
        await openHome(page);
        await page.setViewportSize(viewport);
        const row = await homeRow(page, PR_NOW_STATES[2].title);
        await row.scrollIntoViewIfNeeded();
        if (!(await row.innerText()).includes("acme/widgets#8803 · In review")) throw new Error("Home omitted the PR fallback");
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("Home overflows");
      });
    }
  }
}
