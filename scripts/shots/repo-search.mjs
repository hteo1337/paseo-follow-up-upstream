// --only repo-search: the Pull requests page's searchable repository menu (invariant 866), one file per scene (AGENTS.md
// "Screenshots and the gallery"). Its 14 extra repositories are PRS_FIXTURE's (REPO_SEARCH_REPOS in scripts/screenshots.mjs).
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["repo-search"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call, out }) => repoSearchShots({ shoot, call, out }),
};

/**
 * repo-search (invariant 866, a-long-list-is-searchable): the Pull requests page's repository menu with 16
 * repositories, at 1440 and 390, light and dark: opened (the search field on top and focused, All repositories first,
 * the rows scrolling inside the menu and the menu inside the window), and with "acme" typed. Then the keys (1440 light):
 * typing "web", ArrowDown and Enter pick the second match (the menu lists repositories by name); Escape clears a query, then closes; and the pick is still there after a
 * reload (invariant 500). Writes repo-search.json.
 */
async function repoSearchShots({ shoot, call, out }) {
  const { PHONE, openHome, fail } = kit;
  const results = [];
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?param.n=${Date.now()}`;
  const visible = l => l.filter({ visible: true }).first();
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  // The menu's rows, whether its field has focus, and whether the menu sits inside the window.
  const menu = page => page.evaluate(() => {
    const m = [...document.querySelectorAll('[role="menu"]')].find(el => el.getBoundingClientRect().width > 0);
    if (!m) return null;
    const r = m.getBoundingClientRect();
    const field = m.querySelector('input[aria-label="Search the list"]');
    return { items: [...m.querySelectorAll('[role="menuitem"]')].map(el => el.innerText.trim()), focused: !!field && document.activeElement === field,
      inside: r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.left >= 0 && r.right <= window.innerWidth + 1, scrolls: [...m.querySelectorAll("*")].some(el => el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) };
  });
  const open = async page => {
    const button = visible(page.getByRole("button", { name: /^Repository: / }));
    await button.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
    await button.click(); await page.waitForTimeout(500);
    return button;
  };
  const SIZES = [["1440", { width: 1440, height: 900 }], ["390", PHONE]];
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    await shoot(`repo-search-open-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await open(page);
      const m = await menu(page);
      results.push({ shot: `repo-search-open-${size}-${theme}`, ...m, overflow: await overflow(page),
        ok: !!m && m.items[0] === "All repositories" && m.items.length >= 17 && m.inside && m.scrolls && (size === "390" || m.focused) && !(await overflow(page)) });
    });
    await shoot(`repo-search-query-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await open(page);
      await page.getByLabel("Search the list").fill("acme"); await page.waitForTimeout(300);
      const m = await menu(page);
      results.push({ shot: `repo-search-query-${size}-${theme}`, ...m,
        ok: !!m && m.items.join() === ["All repositories", "acme/docs", "acme/infra", "acme/mobile", "acme/web"].join() && m.inside && !(await overflow(page)) });
    });
  }
  await shoot("repo-search-keys-1440-light", { width: 1440, height: 900 }, "light", async page => {
    await page.setViewportSize({ width: 1440, height: 900 }); await openHome(page); await page.goto(url());
    await open(page);
    await page.keyboard.type("acme"); await page.waitForTimeout(200);
    await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    const cleared = await menu(page);
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    const closed = !(await menu(page));
    await open(page);
    await page.keyboard.type("web"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await page.waitForTimeout(600);
    const picked = await visible(page.getByRole("button", { name: /^Repository: / })).getAttribute("aria-label");
    await page.goto(url());
    const kept = visible(page.getByRole("button", { name: /^Repository: / }));
    await kept.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
    const after = await kept.getAttribute("aria-label");
    results.push({ shot: "repo-search-keys-1440-light", cleared: cleared?.items.length, closed, picked, after,
      ok: !!cleared && cleared.items.length >= 17 && closed && picked === "Repository: example/web" && after === picked });
    // Leave the page as it was for any later shot.
    await open(page); await visible(page.getByRole("menuitem", { name: "All repositories" })).click();
  });
  await fs.writeFile(join(out, "repo-search.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`repo-search: ${JSON.stringify(bad)}`);
}
