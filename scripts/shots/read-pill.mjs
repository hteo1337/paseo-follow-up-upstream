// --only read-pill: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["read-pill"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => readPillShots({ shoot, call, seeded }),
};

/**
 * An update's Read never covers its time (`--only read-pill`, invariant 34): acme-warehouse-order-export-nightly and
 * the update acme-product-reviews-moderation-queue are pinned from Home's row menu, then Home at 1440 light and dark, a 1024 window and a phone. On desktop every row with a
 * Read pill is measured: the pill, and every other part of the row, ends left of the time. Writes read-pill.json.
 */
async function readPillShots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, PHONE, READ_PILL_STATES, failures, inboxTicks, log, openHome, out } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const title = READ_PILL_STATES[0].title, pins = [READ_PILL_STATES[1].title, title];
  await call("follow.refresh", {}); await inboxTicks(null, 2);
  const checks = [];
  const size = { ...DESKTOP, height: 1000 };
  const park = async (page, vp) => { page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(500); };
  let pinned = false;
  const pin = async page => {
    if (pinned) return;
    for (const t of pins) {
      await (await homeRow(page, t)).click({ button: "right", position: { x: 60, y: 12 } });
      await page.getByRole("menu", { name: `Actions for ${t}` }).getByRole("menuitem", { name: "Pin to top" }).click();
      await page.getByText("Pinned", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(600);
    }
    pinned = true;
  };
  // Each row with a Read pill: the pill's and the time's boxes, and whether they overlap.
  const measure = async (page, name) => {
    await page.waitForTimeout(800);
    const rows = await page.evaluate(() => [...document.querySelectorAll('[id^="follow-up-row-"]')].flatMap(row => {
      const read = row.querySelector('[data-testid="follow-up-read"]'), time = row.querySelector('[data-testid="follow-up-row-time"]');
      if (!read || !time || !read.getClientRects().length) return [];
      const r = read.getBoundingClientRect(), t = time.getBoundingClientRect(), b = row.getBoundingClientRect();
      return [{ row: (row.getAttribute("aria-label") ?? "").split(". ")[0].slice(0, 60), read: [Math.round(r.left), Math.round(r.right)], time: [Math.round(t.left), Math.round(t.right)], rowRight: Math.round(b.right), over: r.right > t.left + 0.5 }];
    }));
    const ok = rows.length > 0 && rows.every(r => !r.over && r.time[1] <= r.rowRight + 0.5);
    checks.push({ name, ok, rows });
    log(`read-pill ${ok ? "ok" : "FAILED"}: ${name} ${JSON.stringify(rows)}`);
    if (!ok) failures.push(`read-pill: ${name}: a Read pill covers its time`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  const home = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page);
    await (await homeRow(page, title, { timeout: 60_000 })).waitFor();
    await pin(page);
    await page.getByText("Pinned", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
  };
  for (const theme of ["light", "dark"]) await shoot(`rp-home-1440-${theme}`, size, theme, async page => { await home(page, size); await park(page, size); await measure(page, `rp-home-1440-${theme}`); });
  const narrow = { width: 1024, height: 760 };
  await shoot("rp-home-1024-dark", narrow, "dark", async page => { await home(page, narrow); await park(page, narrow); await measure(page, "rp-home-1024-dark"); });
  await shoot("rp-home-phone-dark", PHONE, "dark", async page => { await home(page, PHONE); await page.waitForTimeout(800); });
  await fs.writeFile(join(out, "read-pill.json"), JSON.stringify(checks, null, 2));
}
