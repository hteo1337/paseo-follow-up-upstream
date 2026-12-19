// --only question-hover: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["question-hover"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => questionHoverShots({ shoot }),
};

/**
 * needs-you-chips (invariant 200): the chip line and Read's full question card on desktop Home (1440), the sidebar view
 * (Paseo 0.16+, skipped on 0.15) and a phone (390x844), light and dark: at rest, the card open (Home's peek after Read,
 * the sheet on a phone and in the sidebar view, then scrolled to its options), and a pick held with its Undo (the
 * frame is taken mid-window; the shot itself is the row after Undo: chips back, nothing sent). Every pick is undone,
 * so the seeded questions stay open throughout.
 * With --gifs: one frame sequence per surface (row -> Read -> pick -> Undo) as gif-<name>/NNNN.png plus frames.json
 * ({file, ms}[]); any GIF encoder turns it into a GIF. Writes needs-you-chips.json (overflow checks).
 */
/**
 * A cut ask line and a cut option show themselves whole (invariant 258), and a wrapped chip line reads as one block.
 * Sidebar view and Home at 1440, light and dark: the long question's line hovered (the card beside the row, past the
 * sidebar's edge: hit-tested), the short one hovered (no card), the long one near the window's bottom, keyboard focus,
 * a cut option hovered (label, Recommended, consequence), on Home too (its row's question peek closes for it); Home's
 * line hovered peeks the question card as before (invariant 200).
 * Crops of the two-line chip row in the sidebar, Home and a 390 phone. `--qh-before` names every shot `before-` and only
 * records (run it on main's client). Writes `question-hover.json`; a failed check fails the run.
 */
async function questionHoverShots({ shoot: shootAny }) {
  const { DESKTOP, PHONE, SIDEBAR, argv, fail, log, openHome, out, paseo016 } = kit;
  const TRUST = () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } };
  const before = argv.includes("--qh-before");
  const tag = n => before ? `before-${n}` : n;
  const shoot = (name, vp, theme, drive) => shootAny(tag(name), vp, theme, drive, { init: TRUST });
  const checks = [];
  const visible = l => l.filter({ visible: true }).first();
  const LONG_READ = /^Read Q1 in full: Where should exports/, SHORT_READ = /^Read Q1 in full: Date in the export/, WRAP_READ = /^Read Q1 in full: After you merge the green PRs/;
  const LONG_CHIP = /^Answer Q1 with C, Stream exports/;
  const open = {
    home: async page => { await openHome(page); await page.setViewportSize(DESKTOP); await visible(page.getByRole("button", { name: LONG_READ })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(700); return page.locator("body"); },
    sidebar: async page => {
      await page.goto(`${kit.ORIGIN}/settings/sidebar`);
      await page.getByText("Default view", { exact: true }).first().click();
      await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
      await openHome(page); await page.setViewportSize(SIDEBAR);
      const view = page.getByTestId("plugin-sidebar-view");
      await visible(view.getByRole("button", { name: LONG_READ })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(700);
      return view;
    },
    phone: async page => { await openHome(page); await page.setViewportSize(PHONE); await visible(page.getByRole("button", { name: SHORT_READ })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(700); return page.locator("body"); },
  };
  // `has` resolves inside each row, so its inner locator is a bare role query (one rooted at the view matches nothing).
  const row = (scope, read) => scope.locator("[id^='follow-up-row-']").filter({ has: scope.page().getByRole("button", { name: read }) }).filter({ visible: true }).first();
  const card = page => page.locator("[data-follow-line-card]").filter({ visible: true });
  /** The card's box, whether the page draws it on top at its centre (nothing clips or covers it), and its words. */
  const cardFacts = async page => {
    const c = card(page);
    if (!(await c.count())) return null;
    return c.first().evaluate(el => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20)); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), onTop: !!hit && el.contains(hit), text: el.textContent.slice(0, 160), vh: innerHeight, vw: innerWidth }; });
  };
  const hoverLine = async (page, r) => { const b = await r.boundingBox(); await page.mouse.move(b.x + Math.min(120, b.width / 2), b.y + 26); await page.waitForTimeout(800); };
  const crop = async (page, r, name, theme) => { const b = await r.boundingBox(); if (!b) return; await fs.writeFile(join(out, `${tag(name)}.png`), await page.screenshot({ clip: { x: Math.max(0, b.x - 4), y: Math.max(0, b.y - 4), width: b.width + 8, height: b.height + 8 }, animations: "disabled" })); };
  const sidebarRight = async page => page.getByTestId("plugin-sidebar-view").evaluate(el => Math.round(el.getBoundingClientRect().right));
  const check = (name, ok, facts = {}) => { checks.push({ name, ok: before ? null : ok, ...facts }); if (!before && !ok) log(`question-hover: ${name} failed ${JSON.stringify(facts).slice(0, 300)}`); };
  for (const theme of ["light", "dark"]) {
    // Rest, and the two-line chip row cropped close (before/after the row gap).
    for (const surface of ["sidebar", "home", "phone"]) await shoot(`qh-${surface}-rest-${theme}`, surface === "sidebar" ? SIDEBAR : surface === "phone" ? PHONE : DESKTOP, theme, async page => {
      const scope = await open[surface](page); await page.mouse.move(2, 2); await page.waitForTimeout(400);
      // "Export file names" wraps its chips (A, then B and Read) on every surface.
      const r = row(scope, SHORT_READ); await r.scrollIntoViewIfNeeded(); await page.mouse.move(2, 2); await page.waitForTimeout(300);
      await crop(page, r, `qh-${surface}-chips-crop-${theme}`, theme);
      // The two chip lines' boxes: the gap between them.
      const boxes = await r.locator('[aria-label^="Answer Q1 with"], [aria-label^="Read Q1 in full"]').evaluateAll(es => es.filter(e => e.getBoundingClientRect().width > 0).map(e => { const b = e.getBoundingClientRect(); return { label: e.getAttribute("aria-label").slice(0, 30), top: Math.round(b.top), bottom: Math.round(b.bottom) }; }));
      const tops = [...new Set(boxes.map(b => b.top))].sort((a, b) => a - b);
      const gap = tops.length > 1 ? tops[1] - Math.max(...boxes.filter(b => b.top === tops[0]).map(b => b.bottom)) : null;
      checks.push({ name: `chip-gap-${surface}-${theme}`, lines: tops.length, gap, boxes });
      if (surface === "phone") { const w = await page.evaluate(() => document.documentElement.scrollWidth); check(`no-overflow-phone-${theme}`, w <= PHONE.width, { w }); }
    });
    if (!paseo016) { log("question-hover: the sidebar view needs Paseo 0.16+"); continue; }
    await shoot(`qh-sidebar-long-hover-${theme}`, SIDEBAR, theme, async page => {
      const scope = await open.sidebar(page); await hoverLine(page, row(scope, LONG_READ));
      const f = await cardFacts(page); const edge = await sidebarRight(page);
      check(`sidebar-long-card-${theme}`, !!f && f.onTop && f.x >= edge && /Where should exports over 100 k rows run/.test(f.text), { ...f, edge });
      page.keepPointer = true;
    });
    await shoot(`qh-sidebar-short-hover-${theme}`, SIDEBAR, theme, async page => {
      const scope = await open.sidebar(page); await hoverLine(page, row(scope, SHORT_READ));
      check(`sidebar-short-no-card-${theme}`, !(await cardFacts(page)));
      page.keepPointer = true;
    });
    await shoot(`qh-sidebar-bottom-${theme}`, SIDEBAR, theme, async page => {
      const scope = await open.sidebar(page);
      const r = row(scope, WRAP_READ); const b = await r.boundingBox();
      await page.setViewportSize({ width: SIDEBAR.width, height: Math.round(b.y + b.height + 12) }); await page.waitForTimeout(500);
      await hoverLine(page, r);
      const f = await cardFacts(page);
      check(`sidebar-bottom-card-in-window-${theme}`, !!f && f.onTop && f.y + f.h <= f.vh - 4, f ?? {});
      page.keepPointer = true;
    });
    await shoot(`qh-sidebar-focus-${theme}`, SIDEBAR, theme, async page => {
      const scope = await open.sidebar(page); await page.mouse.move(SIDEBAR.width - 4, SIDEBAR.height - 4);
      await row(scope, LONG_READ).focus(); await page.waitForTimeout(800);
      const f = await cardFacts(page);
      check(`sidebar-focus-card-${theme}`, !!f && f.onTop, f ?? {});
      await page.keyboard.press("Escape"); await page.waitForTimeout(200);
      check(`sidebar-esc-closes-${theme}`, !(await cardFacts(page)));
      await row(scope, LONG_READ).blur(); await row(scope, LONG_READ).focus(); await page.waitForTimeout(800);
      page.keepPointer = true;
    });
    await shoot(`qh-sidebar-chip-hover-${theme}`, SIDEBAR, theme, async page => {
      const scope = await open.sidebar(page);
      await visible(scope.getByRole("button", { name: LONG_CHIP })).hover(); await page.waitForTimeout(800);
      const f = await cardFacts(page); const edge = await sidebarRight(page);
      check(`sidebar-chip-card-${theme}`, !!f && f.onTop && f.x >= edge && /Stream exports to object storage in 50 k-row chunks/.test(f.text) && /Recommended/.test(f.text) && /interleave/.test(f.text), { ...f, edge });
      page.keepPointer = true;
    });
    // Home: a cut option gets the same card, and the row's question peek (which sits in the same place) closes for it.
    await shoot(`qh-home-chip-hover-${theme}`, DESKTOP, theme, async page => {
      await open.home(page);
      // From the row's line onto the chip: the row's peek opens first, then the chip's card takes its place.
      const r = row(page.locator("body"), LONG_READ); const b = await r.boundingBox(); await page.mouse.move(b.x + 200, b.y + 12); await page.waitForTimeout(700);
      await visible(page.getByRole("button", { name: LONG_CHIP })).hover(); await page.waitForTimeout(900);
      const f = await cardFacts(page); const peeks = await page.locator("[data-follow-peek]").filter({ visible: true }).count();
      check(`home-chip-card-${theme}`, !!f && f.onTop && /Stream exports to object storage in 50 k-row chunks/.test(f.text) && peeks === 0, { ...f, peeks });
      page.keepPointer = true;
    });
    await shoot(`qh-home-line-hover-${theme}`, DESKTOP, theme, async page => {
      await open.home(page);
      const r = row(page.locator("body"), LONG_READ); const b = await r.boundingBox(); await page.mouse.move(b.x + 200, b.y + 12); await page.waitForTimeout(900);
      page.keepPointer = true;
    });
  }
  await fs.writeFile(join(out, `${before ? "before-" : ""}question-hover.json`), JSON.stringify(checks, null, 2));
  const failed = checks.filter(c => c.ok === false);
  if (failed.length) fail(`question-hover: ${failed.map(c => c.name).join(", ")}`);
}
