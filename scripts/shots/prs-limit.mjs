// --only prs-limit: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-limit"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call, billing }) => prsLimitShots({ shoot, call, billing }),
};

/**
 * prs-limit (invariant 438, `a-github-limit-shows-the-last-read`): GitHub's limit stops the pane's fresh read, and the
 * pane shows its last read with "GitHub limit reached, updates again at <time>": the Pull requests page at 1440 and the
 * workspace panel's PR sheet, light and dark. Each PR is read once first, then the fake answers the limit and the
 * daemon's clock steps past OPEN_MS (60 s), so the pane reads again. Writes prs-limit.json with each line's box.
 */
async function prsLimitShots({ shoot, call, billing }) {
  const { ACT_TRUST, PHONE, activityLinkBox, clockFile, fail, log, openChat, openHome, out, setDaemonClock } = kit;
  const results = [];
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  for (const key of ["example/web#334", "example/app#142"]) await call("follow.pr-detail", { key });
  // The browser's clock is real, so the reset is real time (the line hides once it passes); the daemon's clock steps
  // past OPEN_MS, so a kept read holding a running check (#334) or one the list doesn't show (#142) reads again.
  kit.PRS_LIMIT_RESET = Date.now() + 42 * 60_000;
  { const c = JSON.parse(await fs.readFile(clockFile, "utf8")); await setDaemonClock(Math.round(c.fake + (Date.now() - c.real) * c.rate) + 61_000); }
  const line = async page => {
    const l = visible(page.getByTestId("follow-up-pr-limit"));
    await l.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
    const box = await l.boundingBox();
    return { text: await l.innerText(), box: box && [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)], overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) };
  };
  const MID = { width: 1440, height: 900 };
  for (const theme of ["light", "dark"]) {
    await shoot(`prs-limit-page-1440-${theme}`, MID, theme, async page => {
      // #334 holds a running check, so its kept read is fresh only OPEN_MS and the pane asks GitHub again (a settled read
      // at the same head is kept and asks nothing, limit or not).
      await page.setViewportSize(MID); await openHome(page); await page.goto(url());
      await visible(page.getByRole("button", { name: /Lazy-load the chart bundle/ })).click();
      const s = await line(page);
      const body = await page.evaluate(() => document.body.innerText);
      results.push({ shot: `prs-limit-page-1440-${theme}`, ...s, ok: !s.overflow && /^GitHub limit reached, updates again at /.test(s.text) && !body.includes("Couldn't read the description") });
    });
    await shoot(`prs-limit-panel-${theme}`, MID, theme, async page => {
      await page.setViewportSize(MID);
      await openChat(page, "Billing retries", billing.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.getByRole("button", { name: /^Pull request #?142: / }).filter({ visible: true }).first().click();
      await page.getByText("Pull request #142").filter({ visible: true }).first().waitFor();
      const s = await line(page);
      const body = await page.evaluate(() => document.body.innerText);
      results.push({ shot: `prs-limit-panel-${theme}`, ...s, ok: !s.overflow && /^GitHub limit reached, updates again at /.test(s.text) && body.includes("Soft declines") && !body.includes("Couldn't read the description") });
    });
  }
  // The page header's limit notice links to Follow-up activity's GitHub section (See GitHub use →): the page's own
  // search answers GitHub's limit, so the list keeps its last read and the header says why.
  kit.PRS_SEARCH_LIMITED = kit.PRS_LIMIT_RESET;
  await call("follow.pr-inbox", { fresh: true, wait: true }).catch(e => log(`act-link: limited search ${e.message}`));
  for (const [theme, vp] of [["light", MID], ["dark", PHONE]]) {
    const key = `act-link-github-use-${vp.width < 768 ? "phone" : "desktop"}-${theme}`;
    await shoot(key, vp, theme, async page => { await page.setViewportSize(vp); await openHome(page); await page.goto(url()); await activityLinkBox(page, key, "follow-up-prs-github-use"); }, { init: ACT_TRUST });
  }
  kit.PRS_LIMIT_RESET = 0; kit.PRS_SEARCH_LIMITED = 0;
  await fs.writeFile(join(out, "prs-limit.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-limit: ${JSON.stringify(bad)}`);
}
