// --only prs: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsShots({ shoot, call }),
};

/**
 * The empty Pull requests page: GitHub's search answers nothing, and when a GitLab flow shares the run (`--only
 * prs,prs-gitlab`) every merge request list in the fake glab's fixture answers nothing too, or the page lists those MRs
 * and never draws its empty state. Returns the undo, which puts the full lists back.
 */
async function emptyPrsFixture() {
  const { PRS_FIXTURE } = kit;
  PRS_FIXTURE.empty = true;
  const file = kit.GL_FIXTURE_FILE; const before = file ? await fs.readFile(file, "utf8") : null;
  if (file) await fs.writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(before)).map(([k, v]) => [k, /^\S+ merge_requests\?/.test(k) ? [] : v]))));
  return async () => { PRS_FIXTURE.empty = false; if (file) await fs.writeFile(file, before); };
}

async function prsShots({ shoot, call }) {
  const { DESKTOP, PHONE, PRS_UNREAD, fail, openHome, openSettingsAt, out, prsImagePng, statsHeaderAligned } = kit;
  const results = [];
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const check = async (page, name) => {
    const text = await page.evaluate(() => document.body.innerText);
    const bad = text.match(/Something went wrong|Couldn't read your pull requests|Invalid input|Plugin failed/i);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    results.push({ shot: name, overflow, error: bad?.[0] ?? null });
  };
  const open = async (page, vp, params, wait) => {
    await page.setViewportSize(vp);
    await openHome(page);
    await page.goto(url(params));
    await visible(page.getByText(wait)).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(600);
  };
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  // A mixed page: the dot means unread, so most rows are marked read up front (several per section), including every
  // row a shot opens (opening one marks it read, which would make a later theme's list differ). Only PRS_UNREAD keep it.
  for (const p of view.prs ?? []) if (!PRS_UNREAD.includes(p.number)) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const dots = {};
  const dotted = async (page, name) => {
    // Every row that draws the dot, by its title; a read row with one fails, and light and dark must agree.
    const rows = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Unread"]')].filter(el => el.getBoundingClientRect().width > 0)
      .map(el => el.closest('[role="button"]')?.getAttribute("aria-label") ?? "?"));
    const unreadTitles = PRS_UNREAD.map(n => (view.prs ?? []).find(p => p.number === n)?.title).filter(Boolean);
    const wrong = rows.filter(l => !unreadTitles.some(t => l.includes(t)));
    dots[name] = rows.length;
    results.push({ shot: `${name}-dots`, dots: rows.length, readRowsDotted: wrong });
    if (wrong.length) results.push({ shot: name, error: `read rows dotted: ${wrong.join(" | ")}` });
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    const phone = size === "phone";
    await shoot(`prs-list-${size}-${theme}`, vp, theme, async page => { await open(page, vp, {}, "Retry failed webhook deliveries with backoff"); await check(page, `prs-list-${size}-${theme}`); await dotted(page, `prs-list-${size}-${theme}`); });
    await shoot(`prs-pr-${size}-${theme}`, vp, theme, async page => {
      // #2210's description image exists only once drawn (prsImagePng, as prs-review does); without it the chip is right.
      await prsImagePng(page);
      if (phone) await open(page, vp, { item: "example/app#2210" }, "WEBHOOK_RETRY_MAX");
      else {
        await open(page, vp, {}, "Retry failed webhook deliveries with backoff");
        await visible(page.getByRole("button", { name: /Retry failed webhook deliveries with backoff/ })).click();
        await visible(page.getByText("WEBHOOK_RETRY_MAX")).waitFor({ timeout: 60_000 });
      }
      // The description's image draws as its thumbnail, never the grey chip it shows while loading (fix-description-image-source).
      const thumb = visible(page.getByRole("button", { name: /View image: Delivery log with retries/ }));
      const drawn = await thumb.waitFor({ timeout: 30_000 }).then(() => true, () => false);
      if (!drawn) results.push({ shot: `prs-pr-${size}-${theme}`, error: "the description's image stayed a chip: no drawn thumbnail" });
      await page.waitForTimeout(800);
      await check(page, `prs-pr-${size}-${theme}`);
    });
    // The plugin page's 7th slide (scripts/cover.mjs, `slide-prs`): the page with a PR open, dark, Paseo's sidebar left out.
    if (!phone && theme === "dark") await shoot("slide-prs", vp, "dark", async page => {
      await prsImagePng(page);
      await open(page, vp, {}, "Retry failed webhook deliveries with backoff");
      await visible(page.getByRole("button", { name: /Retry failed webhook deliveries with backoff/ })).click();
      await visible(page.getByRole("button", { name: /View image: Delivery log with retries/ })).waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      // The page's own title: the largest "Pull requests" on screen (the sidebar row and the tab say it too, smaller).
      const heading = await page.evaluate(() => {
        const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
        const hits = [...document.querySelectorAll("div,span,h1,h2")].filter(e => own(e) === "Pull requests" && e.getBoundingClientRect().width > 0);
        const big = hits.sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0];
        const r = big.getBoundingClientRect();
        return { x: r.x, y: r.y };
      });
      const left = Math.max(0, Math.floor(heading.x) - 26);
      const top = Math.max(0, Math.floor(heading.y) - 24);
      return { x: left, y: top, width: vp.width - left, height: vp.height - top };
    }, { scale: 3, noWide: true });
    // The stack's PR in the pane: the stack rail.
    if (!phone) await shoot(`prs-stack-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, {}, "Backfill roles for existing members");
      await visible(page.getByRole("button", { name: /Backfill roles for existing members/ })).click();
      await visible(page.getByLabel("Stack")).waitFor({ timeout: 60_000 });
      await page.waitForTimeout(800);
      await check(page, `prs-stack-${size}-${theme}`);
    });
    // The pane's conversation (invariants 329, 330): #2201's open threads with Reply and Resolve, the resolved one folded.
    const threadsOpen = async page => {
      if (phone) await open(page, vp, { item: "example/app#2201" }, "A short change. See the commits for details.");
      else {
        await open(page, vp, {}, "Move the audit log writes off the request path");
        await visible(page.getByRole("button", { name: /Move the audit log writes off the request path/ })).click();
      }
      const convo = visible(page.getByTestId("follow-up-pr-conversation"));
      await convo.waitFor({ timeout: 60_000 });
      await convo.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(600);
    };
    await shoot(`prs-threads-${size}-${theme}`, vp, theme, async page => { await threadsOpen(page); await check(page, `prs-threads-${size}-${theme}`); });
    // Reply open on the first thread with words typed, and the resolved thread unfolded.
    await shoot(`prs-reply-${size}-${theme}`, vp, theme, async page => {
      await threadsOpen(page);
      await visible(page.getByRole("button", { name: /^1 resolved thread/ })).click();
      await visible(page.getByRole("button", { name: "Reply", exact: true })).click();
      const field = visible(page.getByLabel("Reply on src/audit/writer.ts:58"));
      await field.fill("Added the counter in the last push, and the flush loop logs it once a minute.");
      await field.evaluate(el => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(500);
      await check(page, `prs-reply-${size}-${theme}`);
    });
    // The pane's files (invariant 331): the anchor line's Files jumps there, and the first file opens its patch.
    await shoot(`prs-files-${size}-${theme}`, vp, theme, async page => {
      await threadsOpen(page);
      await visible(page.getByRole("link", { name: /^Files, 14/ })).click();
      await page.waitForTimeout(700);
      await visible(page.getByRole("button", { name: /^src\/audit\/writer\.ts, modified/ })).click();
      await visible(page.getByTestId("follow-up-pr-patch")).waitFor({ timeout: 60_000 });
      await page.waitForTimeout(600);
      await check(page, `prs-files-${size}-${theme}`);
    });
    await shoot(`prs-select-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, {}, "Retry failed webhook deliveries with backoff");
      // A phone starts selecting from the header's Select; on desktop a row's checkbox shows on hover, then on every row.
      if (phone) await visible(page.getByRole("button", { name: "Select", exact: true })).click();
      else { await visible(page.getByText("Cache the plan lookup per request", { exact: true })).hover(); await page.waitForTimeout(300); }
      for (const n of [2205, 2220, 2207]) await visible(page.getByRole("checkbox", { name: `Select #${n}` })).click();
      await visible(page.getByLabel("Selection")).waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      await check(page, `prs-select-${size}-${theme}`);
    });
    await shoot(`prs-stats-${size}-${theme}`, vp, theme, async page => { await open(page, vp, { view: "stats" }, "alice"); if (size === "desktop") await statsHeaderAligned(page, `prs-stats-${size}-${theme}`); await check(page, `prs-stats-${size}-${theme}`); });
    await shoot(`prs-settings-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openSettingsAt(page, "following", vp);
      const sw = visible(page.getByRole("switch", { name: /Pull requests/ }));
      await sw.waitFor({ timeout: 30_000 }); await sw.evaluate(el => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(500);
      await check(page, `prs-settings-${size}-${theme}`);
    });
  }
  for (const size of ["desktop", "phone"]) if (dots[`prs-list-${size}-light`] !== dots[`prs-list-${size}-dark`]) results.push({ shot: `prs-list-${size}`, error: `light draws ${dots[`prs-list-${size}-light`]} dots, dark ${dots[`prs-list-${size}-dark`]}` });
  // The empty page last: the search answers nothing from here on.
  const unempty = await emptyPrsFixture();
  await call("follow.pr-inbox", { fresh: true });
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    await shoot(`prs-empty-${size}-${theme}`, vp, theme, async page => { await open(page, vp, {}, /Nothing to review, merge or answer/); await check(page, `prs-empty-${size}-${theme}`); });
  }
  // Back to the full list, so a flow after this one in the same run (prs-markdown, prs-keys) reads the PRs.
  await unempty();
  await call("follow.pr-inbox", { fresh: true });
  await fs.writeFile(join(out, "prs.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => r.overflow || r.error);
  if (bad.length) fail(`prs: ${JSON.stringify(bad)}`);
}
