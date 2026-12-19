// --only prs-design: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-design"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsDesignShots({ shoot, call }),
};

async function prsDesignShots({ shoot, call }) {
  const { PHONE, argv, fail, openHome, out } = kit;
  const before = argv.includes("--prs-design-before");
  const results = [];
  const title = "Cache the plan lookup per request";
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const pickers = page => page.evaluate(() => [...document.querySelectorAll('[aria-label^="Repository"]')].filter(el => el.getBoundingClientRect().width > 0).map(el => { const r = el.getBoundingClientRect(); return { label: el.getAttribute("aria-label"), x: Math.round(r.x), y: Math.round(r.y) }; }));
  const headBox = page => page.evaluate(() => { const h = [...document.querySelectorAll('[role="heading"]')].find(el => el.getBoundingClientRect().width > 0 && /^Pull requests/.test(el.innerText)); const r = h?.getBoundingClientRect(); return r ? { x: Math.round(r.x), y: Math.round(r.y) } : null; });
  const SIZES = [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["phone", PHONE]];
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    const phone = size === "phone";
    // The header in List, then Stats (invariant 428).
    let listHead = null; let listPick = null;
    await shoot(`prs-design-list-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await visible(page.getByRole("tab", { name: "Stats" })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
      listHead = await headBox(page); listPick = (await pickers(page))[0] ?? null;
      results.push({ shot: `prs-design-list-${size}-${theme}`, head: listHead, pickers: await pickers(page), ok: before || !(await overflow(page)) });
    });
    await shoot(`prs-design-stats-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await visible(page.getByRole("tab", { name: "Stats" })).click();
      await visible(page.getByRole("button", { name: /^Repository: example\/app/ })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1000);
      const head = await headBox(page); const p = await pickers(page);
      const still = !phone ? !!head && !!listHead && Math.abs(head.x - listHead.x) <= 1 && Math.abs(head.y - listHead.y) <= 1 : true;
      const samePlace = !!listPick && !!p[0] && Math.abs(p[0].x - listPick.x) <= 1 && Math.abs(p[0].y - listPick.y) <= 1;
      results.push({ shot: `prs-design-stats-${size}-${theme}`, head, listHead, pickers: p, listPick, still, samePlace, ok: before || (still && p.length === 1 && (phone || samePlace) && !(await overflow(page))) });
    });
    // A repository picked in Stats is the list's filter.
    if (!before) await shoot(`prs-design-shared-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url({ view: "stats" }));
      const button = visible(page.getByRole("button", { name: /^Repository: example\/app/ }));
      await button.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600); await button.click();
      await visible(page.getByRole("menuitem", { name: /example\/web/ })).click(); await page.waitForTimeout(800);
      const inStats = await visible(page.getByRole("button", { name: /^Repository: example\/web/ })).count() > 0;
      await visible(page.getByRole("tab", { name: "List" })).click(); await page.waitForTimeout(1000);
      const inList = await visible(page.getByRole("button", { name: /^Repository: example\/web/ })).count() > 0;
      const rows = await page.evaluate(() => [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0).map(el => el.getAttribute("data-pr-key")));
      results.push({ shot: `prs-design-shared-${size}-${theme}`, inStats, inList, rows: rows.length, ok: inStats && inList && rows.length > 0 && rows.every(k => k.startsWith("example/web#")) });
    });
    // The fold (invariant 425): the All section under each filter.
    if (!phone) await shoot(`prs-design-fold-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      await visible(page.getByRole("button", { name: /^All, / })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
      const seen = [];
      for (const repo of ["All repositories", "example/app", "example/web"]) {
        await visible(page.getByRole("button", { name: /^Repository: / })).click(); await page.waitForTimeout(300);
        await visible(page.getByRole("menuitem", { name: new RegExp(`^${repo.replace(/[/.]/g, "\\$&")}`) })).click(); await page.waitForTimeout(600);
        const all = visible(page.getByRole("button", { name: /^All, / }));
        if (!/aria-selected="true"/.test(await all.evaluate(el => el.outerHTML.slice(0, 400)))) await all.click();
        await page.waitForTimeout(600);
        const s = await page.evaluate(() => ({ rows: [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0).length,
          showAll: [...document.querySelectorAll('[role="button"]')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.innerText.trim()).find(t => /^Show all \d+/.test(t)) ?? null }));
        const n = Number(/\d+/.exec(s.showAll ?? "")?.[0] ?? 0);
        seen.push({ repo, ...s, hides: n ? n - s.rows : 0 });
      }
      results.push({ shot: `prs-design-fold-${size}-${theme}`, seen, ok: before || seen.every(x => !x.showAll || x.hides > 2) });
    });
    // A heading in #2205's description, a size step above its text (invariant 426).
    await shoot(`prs-design-heading-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page);
      if (phone) await page.goto(url({ item: "example/app#2205" }));
      else { await page.goto(url()); await visible(page.getByRole("button", { name: new RegExp(title) })).click(); }
      const head = visible(page.getByText("Numbers", { exact: true }));
      await head.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
      await head.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(300);
      const f = await page.evaluate(() => {
        const px = el => el ? parseFloat(getComputedStyle(el).fontSize) : 0;
        const h = [...document.querySelectorAll("*")].find(el => el.childElementCount === 0 && el.textContent === "Numbers" && el.getBoundingClientRect().width > 0);
        const p = [...document.querySelectorAll("*")].find(el => el.childElementCount === 0 && /^Plan lookups hit the database/.test(el.textContent ?? "") && el.getBoundingClientRect().width > 0);
        return { heading: px(h), body: px(p) };
      });
      results.push({ shot: `prs-design-heading-${size}-${theme}`, ...f, ok: before || (f.heading >= f.body + 2 && f.body > 0) });
    });
    // The gear (invariant 427): List's and Stats' each land on their own settings, in view.
    for (const v of ["list", "stats"]) await shoot(`prs-design-gear-${v}-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url(v === "stats" ? { view: "stats" } : {}));
      const gear = visible(page.getByRole("button", { name: /^Pull requests settings$/ }));
      await gear.waitFor({ timeout: 60_000 }); await page.waitForTimeout(800); await gear.click(); await page.waitForTimeout(2500);
      const want = v === "stats" ? "PR statistics" : "Pull requests";
      const at = await page.evaluate(w => { const h = [...document.querySelectorAll("*")].filter(el => el.childElementCount === 0 && el.textContent?.trim() === w && el.getBoundingClientRect().width > 0).map(el => el.getBoundingClientRect()).find(r => r.top >= 60 && r.bottom <= window.innerHeight); return h ? Math.round(h.top) : null; }, want);
      results.push({ shot: `prs-design-gear-${v}-${size}-${theme}`, want, at, ok: before || at !== null });
    });
  }
  await fs.writeFile(join(out, "prs-design.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-design: ${JSON.stringify(bad)}`);
}
