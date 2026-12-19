// --only sidebar-locate: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["sidebar-locate"],
  review: true,
  traits: ["repo-ops"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => sidebarLocateShots({ shoot, call, seeded }),
};

/**
 * Where am I (`--only sidebar-locate`, the-current-row-is-always-drawn, the-current-row-is-always-findable), review
 * only, Paseo 0.16+: 40 invented workspaces with Follow-up as the sidebar view; the open workspace's row on screen,
 * scrolled off below and above (the edge marker, then pressed), inside a folded Quiet, filtered out by Display's
 * Active filter, after a switch from outside the list (a deep link), on Home at 1440 with its selected row scrolled
 * off, and in a phone's drawer. Light and dark. `--before` names every shot `before-` (run it on main's client with
 * this script copied in). Writes sidebar-locate-<before|after>.json: per shot, whether the current row is drawn, on
 * screen, and the marker's side.
 */
async function sidebarLocateShots({ shoot: shootAny, call, seeded }) {
  const { AF_NOW_MIN, AF_RECENT, BASE, PHONE, actPlanned, argv, log, openHome, out, setDaemonClock } = kit;
  const tag = argv.includes("--before") ? "before" : "after";
  const shoot = (name, vp, theme, drive) => shootAny(`sl-${tag}-${name}-${theme}`, vp, theme, async page => { await page.clock.setFixedTime(BASE + AF_NOW_MIN * 60_000); return drive(page); },
    { scale: 2, noWide: true, init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  await setDaemonClock(BASE + AF_NOW_MIN * 60_000);
  const caller = seeded.workspaces[0].agentId;
  await actPlanned(call, caller, "set_display", { values: { home_active: "any", sidebar_active: "any" } });
  await new Promise(r => setTimeout(r, 2000));
  const report = {};
  const size = { width: 1440, height: 900 };
  const bar = page => page.getByTestId("plugin-sidebar-view").filter({ visible: true }).first();
  const useSidebarView = async page => {
    await actPlanned(call, caller, "set_display", { values: { sidebar_active: "any" } });
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText(/^(Follow-up: Needs you|Default view)$/).first().click();
    await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
    await page.waitForTimeout(300);
    await openHome(page);
    await bar(page).locator('[id^="follow-up-row-"]').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(600);
  };
  // Quiet and its project folds open (the sidebar folds Quiet per project), then the list back to its top.
  const unfold = async (page, root) => {
    for (const b of await root.getByRole("button", { name: /^Quiet, \d+\. Expand$/i }).all()) { await b.click().catch(() => {}); await page.waitForTimeout(300); }
    for (let i = 0; i < 6; i++) { const b = root.getByRole("button", { name: /^(app|web|ops), \d+\. Expand$/ }).first(); if (!await b.count()) break; await b.click().catch(() => {}); await page.waitForTimeout(300); }
  };
  const scroll = (root, to) => root.evaluate((el, to) => { for (const n of el.querySelectorAll("*")) if (n.scrollHeight > n.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(n).overflowY)) n.scrollTop = to === "top" ? 0 : n.scrollHeight; }, to);
  const pick = async (page, root, title) => { const row = root.getByText(title, { exact: true }).first(); await row.scrollIntoViewIfNeeded(); await row.click(); await page.waitForTimeout(1500); };
  const state = (page, root, title) => root.evaluate((el, title) => {
    const box = el.getBoundingClientRect();
    const row = [...el.querySelectorAll('[id^="follow-up-row-"]')].find(r => r.textContent?.includes(title));
    const r = row?.getBoundingClientRect();
    const marker = el.querySelector('[data-testid^="follow-up-current-waypoint-"]');
    return { drawn: !!row, onScreen: !!r && r.top >= box.top && r.bottom <= box.bottom, marked: !!row?.parentElement?.parentElement?.querySelector('[data-testid="follow-up-current-mark"]'),
      marker: marker?.dataset.testid?.replace("follow-up-current-waypoint-", "") ?? null, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  }, title);
  const clip = async page => { const b = await bar(page).boundingBox(); return { x: Math.max(0, b.x), y: 0, width: Math.min(b.width + 8, size.width), height: size.height }; };
  const note = async (name, page, root, title) => { report[name] = await state(page, root, title); log(`sidebar-locate ${name}: ${JSON.stringify(report[name])}`); };
  const top = AF_RECENT[2][0], deep = "acme-legacy-carts", old = "acme-invoice-numbers";
  for (const theme of ["light", "dark"]) {
    await shoot("onscreen", size, theme, async page => { await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, top); await scroll(r, "top"); await page.waitForTimeout(600); await note(`onscreen-${theme}`, page, r, top); return clip(page); });
    await shoot("below", size, theme, async page => { await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, top); await scroll(r, "bottom"); await page.waitForTimeout(900); await note(`below-${theme}`, page, r, top); return clip(page); });
    await shoot("above", size, theme, async page => { await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, deep); await scroll(r, "top"); await page.waitForTimeout(900); await note(`above-${theme}`, page, r, deep); return clip(page); });
    if (tag === "after") await shoot("pressed", size, theme, async page => {
      await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, deep); await scroll(r, "top"); await page.waitForTimeout(900);
      await r.locator('[data-testid^="follow-up-current-waypoint-"]').first().click(); await page.waitForTimeout(1200); await note(`pressed-${theme}`, page, r, deep); return clip(page);
    });
    await shoot("folded", size, theme, async page => {
      await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, deep);
      await r.getByRole("button", { name: /^Quiet, \d+\. Collapse$/i }).first().click(); await page.waitForTimeout(400); await scroll(r, "top"); await page.waitForTimeout(900); await note(`folded-${theme}`, page, r, deep); return clip(page);
    });
    await shoot("filtered", size, theme, async page => {
      await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, old);
      await actPlanned(call, caller, "set_display", { values: { sidebar_active: "7" } }); await page.waitForTimeout(2500); await scroll(r, "top"); await page.waitForTimeout(900);
      await note(`filtered-${theme}`, page, r, old); return clip(page);
    });
    // A switch from outside the list: the deep row's chat by its link, as a notification or another surface opens it.
    await shoot("switch", size, theme, async page => {
      await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, deep); const link = page.url(); await pick(page, r, top); await scroll(r, "top");
      await page.goto(link); await bar(page).locator('[id^="follow-up-row-"]').first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500); await note(`switch-${theme}`, page, bar(page), deep); return clip(page);
    });
    await shoot("home", size, theme, async page => {
      await page.setViewportSize(size); await useSidebarView(page);
      await page.goto(`${kit.ORIGIN}/settings/sidebar`); await page.getByText(/^(Follow-up: Needs you|Default view)$/).first().click(); await page.getByText("Default view", { exact: true }).last().click(); await openHome(page); await page.waitForTimeout(800);
      const home = page.locator("main, body").first();
      for (const b of await page.getByRole("button", { name: /^Quiet, \d+\. Expand$/i }).filter({ visible: true }).all()) { await b.click().catch(() => {}); await page.waitForTimeout(300); }
      for (let i = 0; i < 6; i++) { const b = page.getByRole("button", { name: /^(app|web|ops), \d+\. Expand$/ }).filter({ visible: true }).first(); if (!await b.count()) break; await b.click().catch(() => {}); await page.waitForTimeout(300); }
      const row = page.locator('[id^="follow-up-row-"]').filter({ hasText: deep }).filter({ visible: true }).first(); await row.scrollIntoViewIfNeeded(); await row.click(); await page.waitForTimeout(1200);
      await page.evaluate(() => { for (const n of document.querySelectorAll("*")) if (n.scrollTop > 0 && !n.closest('[data-testid="plugin-sidebar-view"]')) n.scrollTop = 0; }); await page.waitForTimeout(900);
      report[`home-${theme}`] = await home.evaluate((el, title) => { const row = [...el.querySelectorAll('[id^="follow-up-row-"]')].find(r => r.textContent?.includes(title)); const m = el.querySelector('[data-testid^="follow-up-current-waypoint-"]'); return { drawn: !!row, marker: m?.dataset.testid ?? null }; }, deep);
      log(`sidebar-locate home-${theme}: ${JSON.stringify(report[`home-${theme}`])}`);
    });
    await shoot("phone", PHONE, theme, async page => {
      await page.setViewportSize(size); await useSidebarView(page); const r = bar(page); await unfold(page, r); await pick(page, r, deep);
      await page.setViewportSize(PHONE); await page.waitForTimeout(600);
      for (let i = 0; i < 3 && !await bar(page).isVisible().catch(() => false); i++) {
        const lead = await page.evaluate(() => [...document.querySelectorAll('[role="button"], button')].map(b => ({ r: b.getBoundingClientRect() })).filter(({ r }) => r.width && r.top < 100 && r.left < 120).map(({ r }) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))[0] ?? null);
        if (!lead) break; await page.mouse.click(lead.x, lead.y); await page.waitForTimeout(1500);
      }
      await page.waitForTimeout(1200); await note(`phone-${theme}`, page, bar(page), deep);
    });
  }
  await fs.writeFile(join(out, `sidebar-locate-${tag}.json`), JSON.stringify(report, null, 2));
}
