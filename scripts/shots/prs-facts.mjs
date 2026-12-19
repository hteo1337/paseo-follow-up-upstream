// --only prs-facts: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-facts"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsFactsShots({ shoot, call }),
};

/**
 * prs-facts (invariant 376, pr-facts-ride-the-pane-read): #334's pane (the developer's own, a failed check, Rin asked,
 * two assignees, an issue it closes and a Linear key in its branch). 2560: the wide facts column with View all opened;
 * 1440: the narrow pane's folded lines with Linked opened; phone: the folded lines with Reviewers (Add, Refresh) and
 * Assignees opened. Light and dark, no sideways scroll; writes prs-facts.json.
 */
async function prsFactsShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const title = "Lazy-load the chart bundle";
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const open = async (page, vp, phone) => {
    await page.setViewportSize(vp); await openHome(page);
    if (phone) await page.goto(url({ item: "example/web#334" }));
    else { await page.goto(url()); await visible(page.getByRole("button", { name: new RegExp(title) })).click(); }
    await visible(page.getByText("Edit on GitHub")).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(900);
  };
  const state = page => page.evaluate(() => {
    const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0) ?? document.body;
    return { text: pane.innerText, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  for (const theme of ["light", "dark"]) {
    await shoot(`prs-facts-wide-2560-${theme}`, { width: 2560, height: 1440 }, theme, async page => {
      await open(page, { width: 2560, height: 1440 }, false);
      await visible(page.getByRole("button", { name: "View all 3" })).click(); await page.waitForTimeout(400);
      const s = await state(page);
      results.push({ shot: `prs-facts-wide-2560-${theme}`, overflow: s.overflow, ok: !s.overflow && /ASSIGNEES/i.test(s.text) && s.text.includes("Omar Saleh") && s.text.includes("Charts load on every page")
        && s.text.includes("ACME-41") && s.text.includes("Show fewer") && s.text.includes("build") && /LINKED/i.test(s.text) });
    });
    await shoot(`prs-facts-narrow-1440-${theme}`, { width: 1440, height: 900 }, theme, async page => {
      await open(page, { width: 1440, height: 900 }, false);
      const line = visible(page.getByRole("button", { name: /^Linked: / }));
      const folded = await line.count() > 0;
      if (folded) { await line.click(); await page.waitForTimeout(400); }
      const s = await state(page);
      results.push({ shot: `prs-facts-narrow-1440-${theme}`, folded, overflow: s.overflow, ok: !s.overflow && s.text.includes("Charts load on every page") && s.text.includes("ACME-41") });
    });
    await shoot(`prs-facts-phone-${theme}`, PHONE, theme, async page => {
      await open(page, PHONE, true);
      // One fold opens at a time: Reviewers first (Add + Refresh in place), then Assignees, its own line.
      await visible(page.getByRole("button", { name: /^Reviewers: / })).click(); await page.waitForTimeout(400);
      const r = await state(page);
      const reviewers = r.text.includes("Refresh") && r.text.includes("Add");
      await visible(page.getByRole("button", { name: /^Assignees: / })).click(); await page.waitForTimeout(400);
      await visible(page.getByRole("button", { name: /^Reviewers: / })).evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(300);
      const s = await state(page);
      const own = await page.getByRole("button", { name: /^Assignees: Kai Doe, Omar Saleh$/ }).filter({ visible: true }).count();
      results.push({ shot: `prs-facts-phone-${theme}`, overflow: r.overflow || s.overflow, reviewers, assigneesLine: own, ok: !r.overflow && !s.overflow && reviewers && own === 1 && s.text.includes("Omar Saleh") });
    });
  }
  await fs.writeFile(join(out, "prs-facts.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-facts: ${JSON.stringify(bad)}`);
}
