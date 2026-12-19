// --only working-filter: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["working-filter"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded }) => workingFilterShots({ shoot, seeded }),
};

/**
 * The Working filter (`--only working-filter`, invariant 240 working-lists-every-running-workspace), on the
 * running-needs seed: acme-invoices is in Needs you (Merge) while its agent runs, acme-search is a plain Working row,
 * acme-tax-rates needs you and is idle. Home's status row and the sidebar view's strip, then each with Working picked,
 * light and dark at 1440, in the full Paseo window. Logs the chip's label and the rows the filter lists; fails when the
 * chip's number isn't the rows listed, or acme-invoices is missing from them.
 */
async function workingFilterShots({ shoot: shootAny, seeded }) {
  const { DESKTOP, log, openHome } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  void seeded;
  const size = { ...DESKTOP, height: 1000 };
  const park = async page => { page.keepPointer = true; await page.mouse.move(Math.round(size.width / 2), 6); await page.waitForTimeout(500); };
  const sidebarView = async page => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
  };
  // The rows on the surface after the pick, and the chip's own number: they must agree, and include acme-invoices.
  const check = async (page, where, chip, name) => {
    await page.waitForTimeout(900);
    const label = await chip.getAttribute("aria-label");
    const n = Number(/(\d+)/.exec(label ?? "")?.[1]);
    const titles = await page.evaluate(w => {
      const rows = w === "sidebar" ? [...document.querySelectorAll('[data-testid="plugin-sidebar-view"] [role="button"]')]
        : [...document.querySelectorAll('[id^="follow-up-row-"]')].filter(el => !el.closest('[data-testid="plugin-sidebar-view"]'));
      return rows.filter(el => el.getClientRects().length).map(el => el.getAttribute("aria-label") ?? "").filter(l => /^acme-/.test(l)).map(l => l.split(". ").slice(0, 3).join(". "));
    }, where);
    log(`${name}: chip "${label}"; ${titles.length} row(s): ${titles.join(" | ")}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
    if (titles.length !== n) throw new Error(`${name}: the chip says ${n}, the list shows ${titles.length}`);
    if (!titles.some(t => t.startsWith("acme-invoices"))) throw new Error(`${name}: acme-invoices (needs you, running) isn't listed`);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`wf-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await (await homeRow(page, "acme-invoices")).waitFor(); await park(page);
    });
    await shoot(`wf-home-working-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await (await homeRow(page, "acme-invoices")).waitFor();
      const chip = page.getByRole("button", { name: /^Working, \d+\. Show only these/ }).filter({ visible: true }).first();
      await chip.click();
      const on = page.getByRole("button", { name: /^Working, \d+\. Showing only these/ }).filter({ visible: true }).first();
      await on.waitFor({ timeout: 30_000 }); await park(page); await check(page, "home", on, `wf-home-working-1440-${theme}`);
    });
    await shoot(`wf-sidebar-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page); await openHome(page);
      const view = page.getByTestId("plugin-sidebar-view");
      await view.getByRole("button", { name: /^acme-invoices/ }).first().waitFor({ timeout: 60_000 }); await park(page);
    });
    await shoot(`wf-sidebar-working-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page); await openHome(page);
      const view = page.getByTestId("plugin-sidebar-view");
      await view.getByRole("button", { name: /^acme-invoices/ }).first().waitFor({ timeout: 60_000 });
      await view.getByRole("button", { name: /^\d+ Working\. Show only these/ }).first().click();
      const on = view.getByRole("button", { name: /^\d+ Working\. Showing only these/ }).first();
      await on.waitFor({ timeout: 30_000 }); await park(page); await check(page, "sidebar", on, `wf-sidebar-working-1440-${theme}`);
    });
  }
}
