// --only prs-group-by-stack (invariant 1003): the Pull requests page grouped by stack, and a stacked row's rail when not.
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-group-by-stack"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => groupByStackShots({ shoot, call }),
};

/**
 * Three invented stacks (example/app roles: three open, ready base; example/app seats: two open over four merged, one
 * failing; example/web totals: two waiting on review) beside the plain PRs. Grouped at 1440, 1920 with a PR open, 2560,
 * a 480 px side panel and a phone, light and dark; the seats card with its merged PRs shown; and the plain list with
 * each stack's rail, at 1440 and a phone.
 */
async function groupByStackShots({ shoot, call }) {
  const { PHONE, openHome, out, scrollsSideways } = kit;
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const results = [];
  const toggle = page => page.getByRole("switch", { name: "Group by stack" }).filter({ visible: true }).first();
  const open = async (page, vp, grouped, params = {}) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url(params));
    await toggle(page).waitFor({ timeout: 60_000 });
    await page.locator("[data-pr-key]").first().waitFor({ timeout: 60_000 });
    const on = (await toggle(page).getAttribute("aria-checked")) === "true";
    if (on !== grouped) { await toggle(page).click(); await page.waitForTimeout(400); }
    await page.waitForTimeout(1200);
  };
  const facts = async (page, shot) => {
    const body = await page.locator("body").innerText();
    results.push({ shot, cards: (body.match(/Stack · \d+ open/g) ?? []).length, next: (body.match(/Next to merge/g) ?? []).length, overflow: await scrollsSideways(page) });
  };
  const sizes = [["1440", { width: 1440, height: 900 }], ["1920", { width: 1920, height: 1080 }], ["2560", { width: 2560, height: 1300 }], ["panel", { width: 480, height: 900 }], ["phone", PHONE]];
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of sizes) {
      const shot = `prs-group-by-stack-grouped-${size}-${theme}`;
      await shoot(shot, vp, theme, async page => { await open(page, vp, true); await facts(page, shot); });
    }
    const pane = `prs-group-by-stack-pane-1920-${theme}`;
    await shoot(pane, { width: 1920, height: 1080 }, theme, async page => { await open(page, { width: 1920, height: 1080 }, true, { item: "example/app#2221" }); await facts(page, pane); });
    const merged = `prs-group-by-stack-merged-open-1440-${theme}`;
    await shoot(merged, { width: 1440, height: 900 }, theme, async page => {
      await open(page, { width: 1440, height: 900 }, true);
      const fold = page.getByRole("button", { name: /merged pull requests, folded/ }).filter({ visible: true });
      if (await fold.count()) { await fold.first().scrollIntoViewIfNeeded(); await fold.first().click(); await page.waitForTimeout(400); }
      await facts(page, merged);
    });
    for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["phone", PHONE]]) {
      const shot = `prs-group-by-stack-flat-${size}-${theme}`;
      await shoot(shot, vp, theme, async page => { await open(page, vp, false); await facts(page, shot); });
    }
  }
  await fs.writeFile(join(out, "prs-group-by-stack.json"), JSON.stringify(results, null, 2));
  console.log("prs-group-by-stack", JSON.stringify(results));
}
