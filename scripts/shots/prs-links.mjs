// --only prs-links: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-links"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsLinksShots({ shoot, call }),
};

/**
 * prs-links (invariants 421, 422): the page's repository filter and a review bot's image links, at 1440, 2560 and the
 * phone, light and dark. The filter: a click opens a menu listing All repositories and each repository, the list stays
 * as it was until a pick, a pick narrows it and Escape closes it; the Stats view's repository picker the same. The
 * links: #2205's two bot comments read as one link each (an image and its words), no raw `[`, `](` or URL. The pane
 * (invariant 423): at 1440 it opens as wide straight away as after Stats then List, its facts column's width. Writes
 * prs-links.json; `--prs-links-before` shoots the same states and checks nothing (main's renders).
 */
async function prsLinksShots({ shoot, call }) {
  const { PHONE, argv, fail, openHome, out } = kit;
  const before = argv.includes("--prs-links-before");
  const results = [];
  const paneWidths = {};
  const title = "Cache the plan lookup per request";
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const rowsShown = page => page.evaluate(() => [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0).map(el => el.getAttribute("data-pr-key")));
  const menuItems = page => page.evaluate(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="dialog"] [role="button"]')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.innerText.trim()));
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const SIZES = [["1440", { width: 1440, height: 900 }], ["1920", { width: 1920, height: 1080 }], ["2560", { width: 2560, height: 1440 }], ["phone", PHONE]];
  // The pane's default (invariant 423, `prPaneFraction`): half the page, the wide pane (722) while the list keeps 560.
  const curve = total => Math.round(total * Math.min(0.7, Math.max(0.5, Math.min(722, total - 560) / total)));
  // What the list and the pane draw with the pane open: titles cut, rows without their +/- (the Changes facts), and
  // the description's table stacked into per-row cards ("Row 1") instead of a grid.
  const fit = page => page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0);
    const cut = rows.filter(r => [...r.querySelectorAll("*")].some(el => el.childElementCount === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow === "ellipsis")).map(r => r.getAttribute("data-pr-key"));
    const noChanges = rows.filter(r => !/\+\d+\s*[−-]\d+/.test(r.innerText)).map(r => r.getAttribute("data-pr-key"));
    const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0);
    const stacked = !!pane && [...pane.querySelectorAll('[aria-label="Row 1"]')].some(el => el.getBoundingClientRect().width > 0);
    return { rows: rows.length, cut, noChanges, stacked };
  });
  // Invariant 430: the description's table head words that break across lines (a grid's head cell narrower than a word).
  const headBreaks = page => page.evaluate(() => {
    const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0);
    const out = [];
    for (const t of pane?.querySelectorAll('[aria-label^="Table, "]') ?? []) {
      const head = t.firstElementChild?.firstElementChild;
      if (!head || t.querySelector('[aria-label="Row 1"]')) continue;
      for (const cell of head.children) {
        const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/\S+/g)) {
          const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) out.push(m[0]);
        }
      }
    }
    return out;
  });
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    const phone = size === "phone";
    // The list's filter, opened.
    await shoot(`prs-links-filter-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      const button = visible(page.getByRole("button", { name: /^Repository: All repositories/ }));
      await button.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
      const rows0 = await rowsShown(page);
      await button.click(); await page.waitForTimeout(500);
      const items = await menuItems(page);
      const rows1 = await rowsShown(page);
      const label = await visible(page.getByRole("button", { name: /^Repository: / })).getAttribute("aria-label");
      results.push({ shot: `prs-links-filter-${size}-${theme}`, items, label, unchanged: rows0.join() === rows1.join(), overflow: await overflow(page),
        ok: before || (items[0] === "All repositories" && items.includes("example/app") && items.includes("example/web") && rows0.join() === rows1.join() && /All repositories/.test(label ?? "")) });
    });
    // A pick narrows the list to that repository; the button says it; Escape closes a reopened menu.
    if (!before) await shoot(`prs-links-picked-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url());
      const button = visible(page.getByRole("button", { name: /^Repository: All repositories/ }));
      await button.waitFor({ timeout: 60_000 }); await button.click();
      await visible(page.getByRole("menuitem", { name: /example\/web/ })).click(); await page.waitForTimeout(600);
      const rows = await rowsShown(page);
      const picked = visible(page.getByRole("button", { name: /^Repository: example\/web/ }));
      const named = await picked.count() > 0;
      await picked.click(); await page.waitForTimeout(300);
      const opened = (await menuItems(page)).length > 0;
      await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      const closed = (await menuItems(page)).length === 0;
      // The keyboard: reopen, End moves to the last repository, Enter picks it.
      let keyed = true;
      if (!phone) {
        await picked.click(); await page.waitForTimeout(300);
        const last = (await menuItems(page)).at(-1);
        await page.keyboard.press("End"); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
        keyed = !!last && await visible(page.getByRole("button", { name: new RegExp(`^Repository: ${last.replace(/[/.]/g, "\\$&")}`) })).count() > 0 && (await menuItems(page)).length === 0;
      }
      results.push({ shot: `prs-links-picked-${size}-${theme}`, rows: rows.length, named, opened, closed, keyed, ok: rows.length > 0 && rows.every(k => k.startsWith("example/web#")) && named && opened && closed && keyed && !(await overflow(page)) });
    });
    // The Stats view's repository picker.
    await shoot(`prs-links-stats-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url({ view: "stats" }));
      const button = visible(page.getByRole("button", { name: /^Repository:? example\/app/ }));
      await button.waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
      await button.click(); await page.waitForTimeout(500);
      const items = await menuItems(page);
      results.push({ shot: `prs-links-stats-${size}-${theme}`, items, ok: before || (items.some(i => i.startsWith("example/app")) && items.length >= 2) });
    });
    // The pane's width (invariant 423): straight to a row, and Stats then List then the row, in the same window.
    if (!phone) for (const via of ["direct", "stats"]) await shoot(`prs-links-pane-${via}-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url(via === "stats" ? { view: "stats" } : {}));
      if (via === "stats") {
        await visible(page.getByRole("tab", { name: "Stats" })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
        await visible(page.getByRole("tab", { name: "List" })).click();
      }
      await visible(page.getByRole("button", { name: new RegExp(title) })).click();
      await visible(page.getByTestId("follow-up-prs-split-side")).waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
      const w = await page.evaluate(() => { const side = [...document.querySelectorAll('[data-testid="follow-up-prs-split-side"]')].find(el => el.getBoundingClientRect().width > 0); const split = side?.parentElement; return { side: Math.round(side?.getBoundingClientRect().width ?? 0), total: Math.round(split?.getBoundingClientRect().width ?? 0) }; });
      paneWidths[`${via}-${theme}-${w.total}`] = w;
      // At a 1440 window the list keeps its titles and row facts and the description's table stays a grid.
      const f = size === "1440" && w.total < 1300 ? await fit(page) : null;
      const fits = !f || (!f.cut.length && !f.noChanges.length && !f.stacked);
      const broken = await headBreaks(page);
      results.push({ shot: `prs-links-pane-${via}-${size}-${theme}`, ...w, want: curve(w.total), ...(f ? { fit: f } : {}), headBreaks: broken,
        ok: before || (Math.abs(w.side - curve(w.total)) <= 2 && fits && !broken.length && (via === "direct" || Math.abs(w.side - (paneWidths[`direct-${theme}-${w.total}`]?.side ?? -99)) <= 2)) });
    });
    // The bot's two links in #2205's Conversation.
    await shoot(`prs-links-bot-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page);
      if (phone) await page.goto(url({ item: "example/app#2205" }));
      else { await page.goto(url()); await visible(page.getByRole("button", { name: new RegExp(title) })).click(); }
      const said = visible(page.getByText("The cache is never cleared when a request throws."));
      await said.waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
      await said.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(400);
      const s = await page.evaluate(() => {
        const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0) ?? document.body;
        const links = [...pane.querySelectorAll("a[href]")].filter(a => a.href.includes("review-bot.example.com/open")).map(a => ({ text: a.innerText.replace(/\s+/g, " ").trim(), label: a.getAttribute("aria-label") }));
        // Invariant 424: every block head (a Block's uppercase label, never a description's own heading) has something under it.
        const bareHeads = [...pane.querySelectorAll('[role="heading"]')].filter(h => h.getBoundingClientRect().width > 0 && getComputedStyle(h).textTransform === "uppercase").filter(h => {
          // A head with an action sits in its own row (head wrapper + action): the block is the row's parent.
          const head = h.parentElement?.children.length === 1 ? h.parentElement.parentElement : h;
          const block = head?.parentElement; if (!block || block.firstElementChild !== head) return false;
          return [...block.children].slice(1).every(x => x.getBoundingClientRect().height < 2);
        }).map(h => h.innerText);
        return { text: pane.innerText, links, bareHeads };
      });
      const raw = /\]\(|review-bot\.example\.com\/open|^\[$|\*\*|<sub>/m.test(s.text) || !s.text.includes("the review helper for Review Bot");
      results.push({ shot: `prs-links-bot-${size}-${theme}`, raw, links: s.links, bareHeads: s.bareHeads, overflow: await overflow(page),
        ok: before || (!s.bareHeads.length && !raw && s.links.length === 2 && s.links.every(l => /Fix (All )?in Editor/.test(`${l.text} ${l.label}`)) && !(await overflow(page))) });
    });
  }
  await fs.writeFile(join(out, "prs-links.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-links: ${JSON.stringify(bad)}`);
}
