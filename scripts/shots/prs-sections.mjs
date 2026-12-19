// --only prs-sections: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-sections"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsSectionsShots({ shoot, call }),
};

/**
 * prs-sections (invariant 375, prs-sections-on-the-page): custom sections on the Pull requests page at 1440, 2560 and
 * 390, light and dark: the Add section form (typed, from the sections column; on a phone from the end of the list), a
 * custom section's card with its gear open, and a card whose filter GitHub refused. Checks each, and no sideways
 * scroll; writes prs-sections.json.
 */
async function prsSectionsShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?param.n=${Date.now()}`;
  const visible = l => l.filter({ visible: true }).first();
  await call("follow.set-pr-sections", { custom: [
    { id: "billing", name: "Billing", filter: "label:billing" },
    { id: "roles", name: "Roles stack", filter: "repo:example/app base:kai/roles-1" },
    { id: "omar", name: "Omar's", filter: "author:omar-nope" },
  ], prefs: {} });
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url());
    await visible(page.getByText("Retry failed webhook deliveries with backoff")).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(600);
  };
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const menuText = page => page.evaluate(() => [...document.querySelectorAll('[role="menu"]')].map(m => m.innerText).join("\n"));
  const gear = (page, name) => page.getByRole("button", { name: `${name} settings` }).filter({ visible: true }).first();
  const BIG = { width: 2560, height: 1440 }; const MID = { width: 1440, height: 900 };
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of [["1440", MID], ["2560", BIG], ["phone", PHONE]]) {
      const phone = size === "phone";
      await shoot(`prs-sections-add-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        const add = visible(page.getByRole("button", { name: "Add section" }));
        await add.scrollIntoViewIfNeeded(); await add.click(); await page.waitForTimeout(500);
        await visible(page.getByLabel("Section name")).fill("Release fixes");
        await visible(page.getByLabel("Filter, in GitHub's search words")).fill("base:release label:fix");
        await page.waitForTimeout(400);
        const save = await page.getByRole("button", { name: "Add section" }).filter({ visible: true }).count();
        results.push({ shot: `prs-sections-add-${size}-${theme}`, save, ok: save >= 1 && !(await overflow(page)) });
      });
      await shoot(`prs-sections-gear-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        const g = gear(page, "Billing");
        await g.scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
        if (!phone) await page.evaluate(() => window.scrollBy(0, 0));
        await g.click(); await page.waitForTimeout(600);
        const text = phone ? await page.evaluate(() => document.body.innerText) : await menuText(page);
        results.push({ shot: `prs-sections-gear-${size}-${theme}`, text: text.slice(0, 400), ok: /Sort/.test(text) && /Start folded/.test(text) && /Rename/.test(text) && /Edit filter/.test(text) && /Delete/.test(text) && !(await overflow(page)) });
      });
      await shoot(`prs-sections-refused-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        const card = visible(page.getByText("GitHub couldn't search this filter"));
        await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
        const edit = await page.getByRole("button", { name: "Edit filter" }).filter({ visible: true }).count();
        const words = await page.getByText(/cannot be searched/).filter({ visible: true }).count();
        results.push({ shot: `prs-sections-refused-${size}-${theme}`, edit, words, ok: edit >= 1 && words >= 1 && !(await overflow(page)) });
      });
    }
  }
  await fs.writeFile(join(out, "prs-sections.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-sections: ${JSON.stringify(bad)}`);
}
