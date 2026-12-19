// --only prs-reviewers: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-reviewers"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsReviewersShots({ shoot, call }),
};

/**
 * prs-undo (invariant 372, prs-undo-takes-it-back): the Undo toast at 1440, 2560 and 390, light and dark: after a row's
 * Auto-merge (Waiting on others), and after the batch bar's Auto-merge on two selected rows (one toast for the batch).
 * Checks the toast's words and its Undo button, and no sideways scroll; writes prs-undo.json.
 */
/**
 * prs-reviewers (invariant 395): No reviewers yet names whom each row's Add reviewers asks and where they came from;
 * a row with nobody reads Pick reviewers…; the card's Add reviewers to all and the batch bar's Add reviewers N; the
 * pane's Add reviewers with Pick others…. 1440, 2560 and a phone, light and dark. Writes prs-reviewers.json.
 */
async function prsReviewersShots({ shoot, call }) {
  const { PHONE, PRS_FIXTURE, openHome, out } = kit;
  const results = [];
  PRS_FIXTURE.reviewers = true;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const open = async (page, vp, params = {}, wait = "Validate webhook URLs on save") => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url(params));
    await visible(page.getByText(wait)).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(600);
  };
  const card = page => page.getByLabel("No reviewers yet", { exact: true }).first();
  const note = async (page, name) => {
    const text = await card(page).innerText().catch(() => "");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    results.push({ shot: name, overflow, names: /asked on #/.test(text), nobody: /Nobody to suggest yet/.test(text), all: /Add (reviewers to )?all 2/.test(text) });
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["390", PHONE]]) {
    const phone = size === "390";
    await shoot(`prs-rev-list-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp); await card(page).scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await note(page, `prs-rev-list-${size}-${theme}`);
    });
    await shoot(`prs-rev-pane-${size}-${theme}`, vp, theme, async page => {
      if (phone) await open(page, vp, { item: "example/app#2224" });
      else { await open(page, vp); await visible(page.getByRole("button", { name: /Validate webhook URLs on save/ })).click(); await page.waitForTimeout(900); }
      const pane = await page.evaluate(() => document.body.innerText);
      results.push({ shot: `prs-rev-pane-${size}-${theme}`, pickOthers: /Pick others/.test(pane), overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) });
    });
    await shoot(`prs-rev-bar-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp);
      if (phone) await visible(page.getByRole("button", { name: "Select", exact: true })).click();
      else await page.locator('[data-pr-key="example/app#2224"]').first().hover();
      for (const n of [2224, 330, 41]) await visible(page.getByRole("checkbox", { name: `Select #${n}` })).click();
      await visible(page.getByLabel("Selection")).waitFor({ timeout: 30_000 });
      const bar = await page.getByLabel("Selection").first().innerText();
      results.push({ shot: `prs-rev-bar-${size}-${theme}`, bar, ok: /Add reviewers 2/.test(bar) });
    });
  }
  PRS_FIXTURE.reviewers = false;
  await call("follow.pr-inbox", { fresh: true });
  await fs.writeFile(join(out, "prs-reviewers.json"), JSON.stringify(results, null, 2));
}
