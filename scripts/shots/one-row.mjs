// --only one-row: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["one-row"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => oneRowShots({ shoot, call, seeded }),
};

/**
 * One row per workspace (`--only one-row`, invariant 279): acme-kite-telemetry asks Q1 while its main agent works and
 * Auto-send queues the conflict's repair behind that turn. Both workspaces are pinned (Paseo's pin, from Follow-up's row
 * menu), then the sidebar view's Pinned and Home's Pinned at 1440, light and dark, in the full Paseo window. Logs every
 * row of the pinned workspace and fails when it shows more than once, so the same shot on main records the bug.
 * Needs Paseo 0.17+ for pins (HARNESS_PASEO=0.16 runs the ~/.local CLI).
 */
async function oneRowShots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, ONE_ROW_STATES, inboxTicks, log, openHome, until } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const kite = seeded.workspaces.find(w => w.key === "or-kite");
  const title = ONE_ROW_STATES[0].title;
  await call("follow.control", { workspaceId: kite.workspaceId, enable_auto_sends: true });
  await until("acme-kite-telemetry's repair queued behind its turn, Q1 open", async () => {
    await call("follow.refresh", {});
    const w = (await call("follow.list", {})).workspaces.find(x => x.id === kite.workspaceId);
    return !!w?.batches.some(b => b.state === "pending") && !!w?.questions.some(q => !q.answer && !q.closed);
  }, { tries: 120, every: 500 });
  await inboxTicks(null, 1);
  const size = { ...DESKTOP, height: 1000 };
  const park = async (page, vp) => { page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(500); };
  let pinned = false;
  const pinBoth = async (page, list) => {
    if (pinned) return;
    for (const t of [ONE_ROW_STATES[1].title, title]) {
      await list.getByRole("button", { name: new RegExp(`^${t}`) }).first().click({ button: "right", position: { x: 60, y: 12 } });
      await page.getByRole("menu", { name: `Actions for ${t}` }).getByRole("menuitem", { name: "Pin to top" }).click();
      await list.getByText("Pinned", { exact: true }).first().waitFor({ timeout: 30000 });
    }
    pinned = true;
  };
  // Every visible row naming the workspace, on the surface given: one is the fix; two is the screenshot's bug.
  const rowsOf = async (page, where, name) => {
    await page.waitForTimeout(800);
    const labels = await page.evaluate(([w, t]) => {
      const rows = w === "sidebar" ? [...document.querySelectorAll('[data-testid="plugin-sidebar-view"] [role="button"]')]
        : [...document.querySelectorAll('[id^="follow-up-row-"]')].filter(el => !el.closest('[data-testid="plugin-sidebar-view"]'));
      return rows.filter(el => el.getClientRects().length).map(el => el.getAttribute("aria-label") ?? "").filter(l => l.startsWith(t));
    }, [where, title]);
    log(`${name}: ${labels.length} row(s): ${labels.map(l => l.slice(0, 160)).join(" | ")}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
    if (labels.length !== 1) throw new Error(`${name}: ${title} shows ${labels.length} times`);
  };
  const sidebarView = async page => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`or-sidebar-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page); await openHome(page);
      const view = page.getByTestId("plugin-sidebar-view");
      await view.getByRole("button", { name: new RegExp(`^${title}`) }).first().waitFor({ timeout: 60_000 });
      await pinBoth(page, view);
      await park(page, size); await rowsOf(page, "sidebar", `or-sidebar-1440-${theme}`);
    });
    await shoot(`or-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await (await homeRow(page, title)).waitFor();
      await page.getByText("Pinned", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await park(page, size); await rowsOf(page, "home", `or-home-1440-${theme}`);
    });
  }
}
