// --only needs-you-chips: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["needs-you-chips"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => needsYouChipShots({ shoot, call, seeded }),
};

async function needsYouChipShots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, PHONE, SIDEBAR, actPlanned, argv, log, openHome, out, paseo016 } = kit;
  // Paseo 0.19 asks "Allow plugin in this app?" in a fresh browser; the developer has allowed Follow-up already.
  // (An init runs in the page, so it can't call another: the GIF's cursor init sets the same key itself.)
  const TRUST = () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } };
  const shoot = Object.assign((name, vp, theme, drive, opts = {}) => shootAny(name, vp, theme, drive, { init: TRUST, ...opts }), { now: shootAny.now });
  const checks = [];
  const LONG_READ = /^Read Q1 in full: Where should exports/;
  const LONG_PICK = /^Answer Q1 with C, Stream exports/;
  const SHORT_READ = /^Read Q1 in full: Date in the export/;
  const UNDO = /^Undo: don't send/;
  const visible = l => l.filter({ visible: true }).first();
  const SURFACES = {
    home: { viewport: DESKTOP, open: async page => { await openHome(page); await page.setViewportSize(DESKTOP); await visible(page.getByRole("button", { name: LONG_READ })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(700); return page; },
},
    phone: { viewport: PHONE, open: async page => { await openHome(page); await page.setViewportSize(PHONE); await visible(page.getByRole("button", { name: LONG_READ })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(700); return page; },
},
    sidebar: { viewport: SIDEBAR, open: async page => {
      await page.goto(`${kit.ORIGIN}/settings/sidebar`);
      await page.getByText("Default view", { exact: true }).first().click();
      await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
      await openHome(page);
      await page.setViewportSize(SIDEBAR);
      const view = page.getByTestId("plugin-sidebar-view");
      await visible(view.getByRole("button", { name: LONG_READ })).waitFor({ timeout: 60_000 });
      // The chip line fits itself once measured: let it settle before a click lands on it.
      await page.waitForTimeout(700);
      return view;
    } },
  };
  const surfaces = Object.entries(SURFACES).filter(([name]) => name !== "sidebar" || paseo016);
  if (!paseo016) log("needs-you-chips: the sidebar view needs Paseo 0.16+ (HARNESS_PASEO=0.16); skipped");
  // Every option's letter disc stays round, even when its label is cut ("C · Stream exports to o…").
  const discs = async (page, name) => { const d = await page.locator('[aria-label^="Answer Q1 with"]').filter({ visible: true }).evaluateAll(es => es.map(e => { const r = e.firstElementChild?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; }).filter(Boolean)); checks.push({ name: `discs-${name}`, d, ok: d.length > 0 && d.every(x => Math.abs(x.w - x.h) <= 1) }); };
  const overflow = async (page, name, width) => { const w = await page.evaluate(() => document.documentElement.scrollWidth); checks.push({ name, scrollWidth: w, width, ok: w <= width }); if (w > width) log(`needs-you-chips: ${name} scrolls sideways: ${w} > ${width}`); };
  /** Scrolls the open card's scroll box (the peek's or the sheet's) to its end, so the options and Send show. */
  const toEnd = async (card, frac = 1) => card.evaluate((el, f) => {
    const boxes = [];
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) { boxes.push(e); break; }
    for (const b of boxes) b.scrollTop = (b.scrollHeight - b.clientHeight) * f;
    return boxes.length;
  }, frac);
  // The card's own first words (the phone sheet has no dialog role): what Read waits on and where the scroll box is found from.
  const LONG_TEXT = /^Tenants on the Scale plan/, SHORT_TEXT = /^Should export files be named/;
  const cardText = (page, text) => visible(page.getByText(text));
  const read = async (page, scope, surface, name = LONG_READ) => {
    await visible(scope.getByRole("button", { name })).click();
    const card = cardText(page, name === LONG_READ ? LONG_TEXT : SHORT_TEXT);
    await card.waitFor({ timeout: 15_000 });
    await page.waitForTimeout(500);
    return card;
  };
  const closeCard = async (page, surface) => {
    if (surface === "home") { await page.keyboard.press("Escape"); return; }
    const close = page.getByRole("button", { name: /^Close/ }).filter({ visible: true });
    if (await close.count()) await close.last().click(); else await page.keyboard.press("Escape");
    await cardText(page, LONG_TEXT).waitFor({ state: "hidden", timeout: 5000 }).catch(() => undefined);
  };
  // --held-only: just the held and undone states (a change to what a held row shows).
  const heldOnly = argv.includes("--held-only");
  for (const [surface, { viewport, open }] of surfaces) for (const theme of ["light", "dark"]) {
    const tag = `${surface}-${theme}`;
    if (!heldOnly) await shoot(`nyc-${surface}-rest-${theme}`, viewport, theme, async page => { const scope = await open(page); await page.mouse.move(2, 2); await page.waitForTimeout(500); if (surface === "phone") await overflow(page, `rest-${tag}`, PHONE.width);
      // Read's target and its neighbours' boxes (hitSlop is not in the DOM box: client/row-chips.tsx adds 6 + 6 on touch).
      const boxes = await scope.locator('[aria-label^="Read Q1 in full"], [aria-label^="Answer Q1 with"]').evaluateAll(es => es.filter(e => e.getBoundingClientRect().width > 0).map(e => { const r = e.getBoundingClientRect(); return { label: e.getAttribute("aria-label").slice(0, 48), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }));
      // A phone chip's target: its box plus the 6 + 6 hitSlop must reach 44 pt.
      await discs(page, tag);
      checks.push({ name: `boxes-${tag}`, boxes, ...(surface === "phone" ? { ok: boxes.length > 0 && boxes.every(b => b.h + 12 >= 44) } : {}) }); });
    if (!heldOnly) await shoot(`nyc-${surface}-read-${theme}`, viewport, theme, async page => { const scope = await open(page); await read(page, scope, surface); if (surface === "phone") await overflow(page, `read-${tag}`, PHONE.width); page.keepPointer = true; });
    if (!heldOnly) await shoot(`nyc-${surface}-read-end-${theme}`, viewport, theme, async page => { const scope = await open(page); const card = await read(page, scope, surface); await toEnd(card); await page.waitForTimeout(300); page.keepPointer = true; });
    // Held: the frame is taken the moment the row says "Sending C · … [Undo]"; the shot is the row after Undo.
    await shoot(`nyc-${surface}-undone-${theme}`, viewport, theme, async page => {
      const scope = await open(page);
      await visible(scope.getByRole("button", { name: LONG_PICK })).click();
      await visible(page.getByRole("button", { name: UNDO })).waitFor({ timeout: 4000 });
      await page.mouse.move(2, 2);
      await shoot.now(`nyc-${surface}-held-${theme}`, page, theme);
      // The held row's Undo is the only one, on every surface: no toast over the list.
      checks.push({ name: `held-no-toast-${tag}`, ok: !(await page.getByText(/^Answering Q1 with/).filter({ visible: true }).count()) });
      if (surface === "phone") {
        await overflow(page, `held-${tag}`, PHONE.width);
        const undo = await visible(scope.getByRole("button", { name: UNDO })).boundingBox();
        checks.push({ name: `undo-target-${tag}`, h: undo && Math.round(undo.height), ok: !!undo && undo.height + 12 >= 44 });
      }
      await visible(page.getByRole("button", { name: UNDO })).click();
      await visible(scope.getByRole("button", { name: LONG_PICK })).waitFor({ timeout: 4000 });
    });
  }
  // A 1280 window: no room beside the row, so the peek goes below or above it and must never cover the row or its chips.
  const LAPTOP = { width: 1280, height: 800 };
  if (!heldOnly) for (const theme of ["light", "dark"]) await shoot(`nyc-home1280-read-${theme}`, LAPTOP, theme, async page => {
    await openHome(page); await page.setViewportSize(LAPTOP);
    const readBtn = visible(page.getByRole("button", { name: LONG_READ })); await readBtn.waitFor({ timeout: 60_000 }); await page.waitForTimeout(700);
    await read(page, page, "home");
    const peek = await page.locator("[data-follow-peek]").first().boundingBox();
    const row = await page.locator("[id^='follow-up-row-']").filter({ has: page.getByRole("button", { name: LONG_READ }) }).first().boundingBox();
    const overlaps = !!peek && !!row && peek.y < row.y + row.height && row.y < peek.y + peek.height && peek.x < row.x + row.width && row.x < peek.x + peek.width;
    checks.push({ name: `peek-clear-of-row-1280-${theme}`, peek, row, ok: !overlaps });
    if (overlaps) log(`needs-you-chips: the 1280 peek covers its row (${theme})`);
    page.keepPointer = true;
  });
  // Read under the pointer at 1440: a link, never a filled pill (the rest peek may open beside it).
  if (!heldOnly) for (const theme of ["light", "dark"]) await shoot(`nyc-home-read-hover-${theme}`, DESKTOP, theme, async page => {
    await SURFACES.home.open(page);
    await visible(page.getByRole("button", { name: SHORT_READ })).hover(); await page.waitForTimeout(200);
    await shoot.now(`nyc-home-read-hover-${theme}`, page, theme);
    page.keepPointer = true;
  });
  // The short question's card too (two options: a short card, no scroll).
  if (!heldOnly) for (const [surface, { viewport, open }] of surfaces) await shoot(`nyc-${surface}-read-short-light`, viewport, "light", async page => { const scope = await open(page); await read(page, scope, surface, SHORT_READ); page.keepPointer = true; });
  // The new workspace view (the beta, Paseo 0.16+): the same chip line on the index's Needs-you
  // question rows, in the tab at 1440, the side panel and the phone; at rest and with a pick held (no toast over the
  // list: the row's Undo is the only one). Read opens the row in the reader.
  if (paseo016) {
    const long = seeded.workspaces.find(w => w.key === "nyc-long");
    await actPlanned(call, long.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
    const TAB = { width: 1440, height: 900 };
    const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
    const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
    const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
    const openWs = async page => { await page.getByText("Large CSV exports", { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
    const ready = async page => { await visible(index(page).getByRole("button", { name: LONG_PICK })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(700); return index(page); };
    const OPEN = {
      tab: [TAB, async page => { await page.setViewportSize(TAB); await openWs(page); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await view(page, "tab").waitFor({ timeout: 60_000 }); return ready(page); }],
      panel: [TAB, async page => {
        await page.setViewportSize(TAB); await openWs(page);
        await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
        await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
        await view(page, "panel").waitFor({ timeout: 60_000 }); return ready(page);
      }],
      phone: [PHONE, async page => {
        await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, "Large CSV exports");
        await view(page, "home").waitFor({ timeout: 60_000 }); return ready(page);
      }],
    };
    for (const [place, [vp, open]] of Object.entries(OPEN)) for (const theme of ["light", "dark"]) {
      if (!heldOnly) await shoot(`nyc-view-${place}-rest-${theme}`, vp, theme, async page => { await open(page); await rest(page); if (place === "phone") await overflow(page, `view-rest-${place}-${theme}`, PHONE.width); await discs(page, `view-${place}-${theme}`); });
      await shoot(`nyc-view-${place}-undone-${theme}`, vp, theme, async page => {
        const scope = await open(page);
        await visible(scope.getByRole("button", { name: LONG_PICK })).click();
        await visible(scope.getByRole("button", { name: UNDO })).waitFor({ timeout: 4000 });
        await rest(page);
        await shoot.now(`nyc-view-${place}-held-${theme}`, page, theme);
        checks.push({ name: `view-held-no-toast-${place}-${theme}`, ok: !(await page.getByText(/^Answering Q1 with/).filter({ visible: true }).count()) });
        await visible(scope.getByRole("button", { name: UNDO })).click();
        await visible(scope.getByRole("button", { name: LONG_PICK })).waitFor({ timeout: 4000 });
      });
    }
    // Read on the phone's index opens the row in the reader (the whole question there).
    if (!heldOnly) for (const theme of ["light", "dark"]) await shoot(`nyc-view-phone-read-${theme}`, PHONE, theme, async page => {
      const scope = await OPEN.phone[1](page);
      await visible(scope.getByRole("button", { name: LONG_READ })).click();
      await cardText(page, LONG_TEXT).waitFor({ timeout: 15_000 }); await page.waitForTimeout(500);
    });
    await actPlanned(call, long.agentId, "set_display", { values: { enable_workspace_view_beta: false } });
  }
  await fs.writeFile(join(out, "needs-you-chips.json"), JSON.stringify(checks, null, 2));
  if (!argv.includes("--gifs")) return;

  // ---- GIF frames: row -> Read (the whole question) -> pick -> Undo, with a drawn cursor (Playwright's video has none).
  const cursor = () => {
    try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ }
    const install = () => {
      const a = document.createElement("div");
      a.style.cssText = "position:fixed;top:0;left:0;width:22px;height:26px;pointer-events:none;z-index:2147483647;opacity:0";
      a.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 1px 3px rgba(0,0,0,.55))"><path d="M3 2.2 L3 20.4 L7.7 15.9 L10.7 22.9 L13.6 21.7 L10.6 14.8 L17.2 14.4 Z" fill="#ffffff" stroke="#111111" stroke-width="1.3" stroke-linejoin="round"/></svg>';
      const ring = document.createElement("div");
      ring.style.cssText = "position:fixed;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;pointer-events:none;z-index:2147483646;box-shadow:0 0 0 2px rgba(52,211,153,.9);background:rgba(52,211,153,.35);opacity:0";
      document.documentElement.append(ring, a);
      let x = -100, y = -100;
      addEventListener("mousemove", e => { x = e.clientX; y = e.clientY; a.style.opacity = "1"; a.style.transform = `translate(${x}px,${y}px)`; }, true);
      addEventListener("mousedown", () => { a.style.transform = `translate(${x}px,${y}px) scale(.85)`; ring.style.left = `${x}px`; ring.style.top = `${y}px`; ring.style.opacity = "1"; }, true);
      addEventListener("mouseup", () => { a.style.transform = `translate(${x}px,${y}px)`; setTimeout(() => { ring.style.opacity = "0"; }, 250); }, true);
    };
    if (document.documentElement) install(); else addEventListener("DOMContentLoaded", install, { once: true });
  };
  const GIF_VIEW = { home: { width: 1280, height: 800 }, phone: PHONE, sidebar: { width: 960, height: 860 } };
  for (const [surface, { open }] of surfaces) {
    const name = `nyc-${surface}`;
    const dir = join(out, `gif-${name}`);
    await fs.rm(dir, { recursive: true, force: true }); await fs.mkdir(dir, { recursive: true });
    const viewport = GIF_VIEW[surface];
    await shoot(`${name}-gif-end-dark`, viewport, "dark", async page => {
      const frames = []; let pos = { x: viewport.width / 2, y: viewport.height - 40 };
      const snap = async ms => { const file = `${String(frames.length).padStart(4, "0")}.png`; await page.screenshot({ path: join(dir, file), caret: "hide" }); frames.push({ file, ms }); };
      const glide = async (locator, steps = 10) => {
        await locator.scrollIntoViewIfNeeded();
        const b = await locator.boundingBox(); const to = { x: b.x + Math.min(b.width / 2, 40), y: b.y + b.height / 2 };
        for (let i = 1; i <= steps; i++) { await page.mouse.move(pos.x + (to.x - pos.x) * i / steps, pos.y + (to.y - pos.y) * i / steps); await snap(40); }
        pos = to; await snap(650);
      };
      const tap = async (hold = 900) => { await page.mouse.down(); await snap(120); await page.mouse.up(); await page.waitForTimeout(300); await snap(hold); };
      const scope = await open(page);
      if (surface !== "phone") await page.setViewportSize(viewport);
      await page.mouse.move(pos.x, pos.y); await snap(1200);
      // Read: the whole question, then down to its options.
      await glide(visible(scope.getByRole("button", { name: LONG_READ })));
      await tap(200);
      const card = cardText(page, LONG_TEXT);
      await card.waitFor({ timeout: 15_000 }); await page.waitForTimeout(400); await snap(2200);
      for (const f of [0.35, 0.7, 1]) { await toEnd(card, f); await page.waitForTimeout(150); await snap(f === 1 ? 2200 : 1200); }
      // Back to the row, then the recommended pick from the chips.
      await closeCard(page, surface); await page.waitForTimeout(300); await snap(600);
      await glide(visible(scope.getByRole("button", { name: LONG_PICK })));
      await tap(200);
      await visible(page.getByRole("button", { name: UNDO })).waitFor({ timeout: 4000 }); await snap(1600);
      await glide(visible(page.getByRole("button", { name: UNDO })), 8);
      await tap(200);
      await visible(scope.getByRole("button", { name: LONG_PICK })).waitFor({ timeout: 4000 }); await page.waitForTimeout(200); await snap(2200);
      await fs.writeFile(join(dir, "frames.json"), JSON.stringify(frames));
      page.keepPointer = true;
    }, { init: cursor, scale: 1 });
  }
}
