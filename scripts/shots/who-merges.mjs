// --only who-merges: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["who-merges"],
  review: true,
  traits: ["fixture-owners"],
  init: k => { kit = k; },
  run: ({ shoot }) => whoMergesShots({ shoot }),
};

/**
 * who-merges (a-pr-you-cant-merge-never-asks-you): a PR in a repository the developer can only read reads "Maintainers
 * merge" in its workspace's Pull requests and its sheet says who it waits on, with no Merge; a merge row carries "Let the
 * agent merge in example/app". Desktop and phone, light and dark. Checks: no Merge offered for #290 anywhere on screen,
 * and no horizontal overflow; writes who-merges.json.
 */
async function whoMergesShots({ shoot }) {
  const { DESKTOP, PHONE, WHO_MERGES_STATES, fail, openHome, out } = kit;
  const [outside, merge] = WHO_MERGES_STATES;
  const results = [];
  const visible = l => l.filter({ visible: true }).first();
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const open = async (page, vp, title) => { await openHome(page); await page.setViewportSize(vp); await openHomeRow(page, title); };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    await shoot(`wm-merge-row-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, merge.title);
      await visible(page.getByRole("button", { name: "Let the agent merge in example/app" })).waitFor({ timeout: 60000 });
      results.push({ shot: `wm-merge-row-${size}-${theme}`, link: true, overflow: await overflow(page) });
    });
    await shoot(`wm-outside-row-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, outside.title);
      await visible(page.getByText("Waits on maintainers")).waitFor({ timeout: 60000 });
      const merges = await page.getByRole("button", { name: /Merge.*#?290/ }).filter({ visible: true }).count();
      results.push({ shot: `wm-outside-row-${size}-${theme}`, mergeButtons: merges, overflow: await overflow(page) });
    });
    await shoot(`wm-outside-sheet-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, outside.title);
      await visible(page.getByRole("button", { name: /^Pull request 290: / })).click();
      await visible(page.getByText("Waits on acme/plugin-registry's maintainers. Your GitHub access there can't merge it.")).waitFor({ timeout: 60000 });
      const merges = await page.getByRole("button", { name: /Merge.*#?290/ }).filter({ visible: true }).count();
      results.push({ shot: `wm-outside-sheet-${size}-${theme}`, mergeButtons: merges, overflow: await overflow(page) });
    });
  }
  await fs.writeFile(join(out, "who-merges.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => r.overflow || r.mergeButtons);
  if (bad.length) fail(`who-merges: ${JSON.stringify(bad)}`);
}
