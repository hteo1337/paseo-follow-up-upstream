// --only prs-stack-merged: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-stack-merged"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsStackMergedShots({ shoot, call }),
};

/**
 * prs-stack-merged (invariant 488): #2235's Stack section, one open head over four merged PRs, folded and opened, at 1440
 * and a phone, light and dark. On a build before 488 there is no fold row, so "open" draws the same rail.
 */
async function prsStackMergedShots({ shoot, call }) {
  const { PHONE, openHome, out, scrollsSideways } = kit;
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const results = [];
  const rail = page => page.locator('[aria-label="Stack"]').filter({ visible: true }).first();
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url({ item: "example/app#2235" }));
    await rail(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
    await rail(page).scrollIntoViewIfNeeded();
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["phone", PHONE]]) {
    await shoot(`prs-stack-merged-folded-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp);
      const text = await rail(page).innerText();
      results.push({ shot: `prs-stack-merged-folded-${size}-${theme}`, fold: /4 merged/.test(text) && !/Add a seats table/.test(text), overflow: await scrollsSideways(page) });
    });
    await shoot(`prs-stack-merged-open-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp);
      const fold = rail(page).getByRole("button", { name: /merged pull requests, folded/ });
      if (await fold.count()) { await fold.first().click(); await page.waitForTimeout(500); }
      const text = await rail(page).innerText();
      const order = ["Show seat usage", "Email owners", "Bill seats", "Count seats", "Add a seats table"].map(t => text.indexOf(t));
      results.push({ shot: `prs-stack-merged-open-${size}-${theme}`, all: order.every(i => i >= 0), ordered: order.every((v, i) => !i || v > order[i - 1]), hide: /Hide 4 merged/.test(text), overflow: await scrollsSideways(page) });
    });
  }
  await fs.writeFile(join(out, "prs-stack-merged.json"), JSON.stringify(results, null, 2));
  console.log("prs-stack-merged", JSON.stringify(results));
}
