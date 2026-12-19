// --only copy-workspace: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["copy-workspace"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => copyWorkspaceShots({ shoot, call, seeded }),
};

/**
 * Archive workspace… in the row menu (--only archive): last in tidy on a working row, first in triage on a row ready to
 * archive, the confirm step (a directory workspace, and a worktree with uncommitted changes, unpushed commits and an
 * agent at work), Paseo refusing, and a real archive whose row then shows under Archived in search. Desktop (right-click)
 * and phone (long-press), light and dark, 2x. The worktree facts and the refusal are stand-ins on the page's daemon
 * socket (the harness seeds directory workspaces); the real archive goes to the harness daemon.
 */
/**
 * Copy workspace name / Copy workspace ID (`every-workspace-row-copies-its-name-and-id`) on every surface that draws
 * the row menu, light and dark, each shot the whole Paseo window: Home (1440 right-click, 390 long-press, then Copy
 * workspace ID picked with its toast and the clipboard read back), Follow-up's sidebar view (right-click), and the
 * workspace view's ⋯ in the tab (1440), the side panel (1440) and on a phone (390), with Display
 * the previous view (the default) and the new one (Display enable_workspace_view_beta on: the index and reader). Fails on sideways scroll.
 */
async function copyWorkspaceShots({ shoot: shootAny, call, seeded }) {
  const { BASE, DESKTOP, PHONE, VIEW, actPlanned, openHome } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { scale: 2, init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const title = "Billing retries";
  const ws = seeded.workspaces.find(w => w.key === "billing");
  const TAB = DESKTOP;
  const touch = async (page, x, y, ms) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    // The page's clock is fixed: move it on, or the sheet's guard (no pick within 350 ms of the lift) never arms.
    page.copyClock = (page.copyClock ?? BASE + VIEW) + 1000;
    await page.clock.setFixedTime(page.copyClock);
    await page.waitForTimeout(400);
  };
  const item = (page, name) => page.getByRole("menuitem", { name }).filter({ visible: true }).first();
  const shown = async (page, name) => {
    for (const label of ["Copy workspace name", "Copy workspace ID"]) await item(page, label).waitFor({ timeout: 20_000 });
    await item(page, "Copy workspace ID").scrollIntoViewIfNeeded();
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const more = async (page, place) => {
    const button = view(page, place).getByRole("button", { name: "More actions for this workspace" }).first();
    await button.waitFor({ timeout: 30_000 }); await button.click(); await page.waitForTimeout(400);
  };
  const openWs = async page => { await page.getByText(title, { exact: true }).first().click({ timeout: 30_000 }); await page.waitForTimeout(1500); };
  const openTab = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
  };
  const openPanel = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
  };
  const openPhone = async page => {
    await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, title);
    await view(page, "home").waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
  };
  const homeMenu = async (page, vp) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await openHome(page);
    if (vp === PHONE) await page.setViewportSize(PHONE);
    const row = await homeRow(page, title); await row.scrollIntoViewIfNeeded();
    if (vp === PHONE) { const b = await row.boundingBox(); await touch(page, b.x + 80, b.y + b.height / 2, 900); await page.waitForTimeout(500); }
    else await row.click({ button: "right", position: { x: 160, y: 18 } });
    await shown(page, "Home's row menu");
  };
  const copied = async (page, vp, capture) => {
    const el = item(page, "Copy workspace ID");
    if (vp === PHONE) { const b = await el.boundingBox(); await touch(page, b.x + b.width / 2, b.y + b.height / 2, 60); } else await el.click();
    await page.getByText("Workspace ID copied").filter({ visible: true }).first().waitFor();
    await capture();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    if (text !== ws.workspaceId) throw new Error(`the clipboard holds ${JSON.stringify(text)}, not the workspace's id`);
  };
  const sidebarView = async page => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
    await openHome(page); await page.setViewportSize(TAB);
    const row = page.getByTestId("plugin-sidebar-view").getByRole("button", { name: new RegExp(`^${title}`) }).first();
    await row.waitFor({ timeout: 60_000 }); await row.click({ button: "right" });
    await shown(page, "the sidebar view's row menu");
  };
  const setView = on => actPlanned(call, ws.agentId, "set_display", { values: { enable_workspace_view_beta: on } });
  for (const setting of ["off", "on"]) {
    await setView(setting === "on");
    for (const theme of ["light", "dark"]) {
      const tag = `${setting}-${theme}`;
      for (const [size, vp] of [["desktop", TAB], ["phone", PHONE]]) {
        await shoot(`copy-workspace-home-${size}-${tag}`, vp, theme, async page => { await homeMenu(page, vp); });
        // The toast closes before a settled frame: catch it the moment it shows (shoot.now), then check the clipboard.
        await shoot(`copy-workspace-picked-${size}-${tag}`, vp, theme, async page => { await homeMenu(page, vp); await copied(page, vp, () => shootAny.now(`copy-workspace-toast-${size}-${tag}`, page, theme)); });
      }
      await shoot(`copy-workspace-tab-${tag}`, TAB, theme, async page => { await openTab(page); await more(page, "tab"); await shown(page, "the tab's ⋯"); });
      await shoot(`copy-workspace-panel-${tag}`, TAB, theme, async page => { await openPanel(page); await more(page, "panel"); await shown(page, "the side panel's ⋯"); });
      await shoot(`copy-workspace-view-phone-${tag}`, PHONE, theme, async page => { await openPhone(page); await more(page, "home"); await shown(page, "the phone view's ⋯"); });
      if (setting === "off") await shoot(`copy-workspace-sidebar-view-${theme}`, TAB, theme, async page => { await sidebarView(page); });
    }
  }
  await setView(false);
}
