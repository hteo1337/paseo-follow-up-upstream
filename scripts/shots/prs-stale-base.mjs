// --only prs-stale-base (invariant 1014): a PR whose parent merged while its branch stayed. The row, the pane and the
// stack rail say "Base #2236 merged" (what happened) beside Retarget to main (what to do), in place of Merge. Invented data only.
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-stale-base"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsStaleBaseShots({ shoot, call }),
};

async function prsStaleBaseShots({ shoot, call }) {
  const { PHONE, openHome, out, scrollsSideways } = kit;
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const results = [];
  const word = page => page.getByText("Base #2236 merged", { exact: true }).filter({ visible: true }).first();
  for (const theme of ["light", "dark"]) {
    // The list: #2237's row says why it can't merge and offers Retarget to main.
    await shoot(`prs-stale-base-list-1440-${theme}`, { width: 1440, height: 900 }, theme, async page => {
      await page.setViewportSize({ width: 1440, height: 900 }); await openHome(page); await page.goto(url());
      // The row's word: the list redraws once its read lands, so wait for it to settle before scrolling to it.
      await word(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
      await page.getByText("Stream invoice exports to storage").filter({ visible: true }).first().scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => undefined);
      results.push({ shot: `prs-stale-base-list-1440-${theme}`, retarget: await page.getByText("Retarget to main").count() > 0, repeats: await page.getByText("merged: retarget").count() > 0, overflow: await scrollsSideways(page) });
    });
    // The pane on #2237: the stack rail with #2236 merged, its pill and the Retarget buttons.
    for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["phone", PHONE]]) await shoot(`prs-stale-base-pane-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url({ item: "example/app#2237" }));
      const rail = page.locator('[aria-label="Stack"]').filter({ visible: true }).first();
      await rail.waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500); await rail.scrollIntoViewIfNeeded();
      const text = await rail.innerText();
      results.push({ shot: `prs-stale-base-pane-${size}-${theme}`, pill: /Base #2236 merged/.test(text), repeats: /Base #2236 merged: retarget/.test(text), button: /Retarget to main/.test(text), noMerge: !/Merge stack/.test(text), overflow: await scrollsSideways(page) });
    });
  }
  await fs.writeFile(join(out, "prs-stale-base.json"), JSON.stringify(results, null, 2));
  console.log("prs-stale-base", JSON.stringify(results));
}
