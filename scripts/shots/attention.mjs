// --only attention: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["attention"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => attentionShots({ shoot, call, seeded }),
};

async function attentionShots({ shoot: shootAny, call, seeded }) {
  const { ATTENTION_STATES, DESKTOP, PHONE, failures, log, openHome, until } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const spec = key => ATTENTION_STATES.find(w => w.key === key);
  const images = ws("at-images"), search = ws("at-search");
  // What three invented plugins send, as each would through the kit's callPlugin. None of them is installed, so a
  // button's call comes back absent and the row says so (the failed state).
  const sets = [
    { source: "disk-watch", ttlMs: 3_600_000, items: [{ key: "data", workspaceId: images.workspaceId, title: "Disk at 97%", detail: "3 GB left on /data; the image cache holds 41 GB", severity: "critical",
      action: { label: "Clear image cache", plugin: "disk-watch", rpc: "cache.clear", input: { volume: "/data" } } }] },
    { source: "ram-watch", ttlMs: 3_600_000, items: [{ key: "ram", title: "RAM at 96%", detail: "14.9 of 15.5 GB used; 6 agents loaded", severity: "critical",
      action: { label: "Unload idle agents", plugin: "ram-watch", rpc: "agents.unload-idle" } }] },
    { source: "resume-guard", ttlMs: 3_600_000, items: [{ key: "resume", agentId: search.agentId, title: "An agent couldn't resume", detail: "Its plan limit reset, but the retry failed twice", severity: "warning" }] },
  ];
  for (const input of sets) log(`attention: ${input.source} ${JSON.stringify(await call("follow.attention-set", input))}`);
  // resume-guard names only its agent: Follow-up places it under acme-search, the workspace it knows holds that agent.
  await until("the Home-level row and the agent-only item on its workspace", async () => { const a = await call("follow.alerts", {}); return a.home.length === 1 && a.workspaces.some(w => w.workspaceId === search.workspaceId && w.alerts.some(x => x.source === "resume-guard")); }, { tries: 60, every: 500 });
  const size = { ...DESKTOP, height: 1000 };
  const park = async (page, vp) => { page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(500); };
  const report = async (page, name) => {
    const seen = await page.evaluate(() => [...document.querySelectorAll("[aria-label]")].filter(el => el.getClientRects().length)
      .map(el => el.getAttribute("aria-label")).filter(l => /needs you|disk|ram|resume|urgent/i.test(l)).slice(0, 30));
    log(`${name}: ${[...new Set(seen)].join(" | ") || "nothing labelled"}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) failures.push(`attention: ${name} scrolls sideways`);
  };
  const sidebarView = async (page, on) => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    // The picker opens from "Default view"; once a plugin view is set, the row reads "View" and opens from its value.
    if (!await page.getByText("Default view", { exact: true }).first().click({ timeout: 5000 }).then(() => true, () => false)) await page.getByText(/^(Follow-up: Needs you|Default view)$/).first().click();
    await page.getByText(on ? "Follow-up: Needs you" : "Default view", { exact: true }).last().click();
  };
  const ramRow = page => page.getByText("RAM at 96%", { exact: true }).filter({ visible: true }).first();
  for (const theme of ["light", "dark"]) {
    await shoot(`at-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page); await ramRow(page).waitFor({ timeout: 60_000 });
      await park(page, size); await report(page, `at-home-1440-${theme}`);
    });
    // The workspace's own item in Home's detail pane: the plugin's words and its one button.
    await shoot(`at-home-pane-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await openHomeRow(page, spec("at-images").title);
      await page.getByRole("button", { name: /^Clear image cache/ }).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800); await park(page, size); await report(page, `at-home-pane-1440-${theme}`);
    });
    // The button on a plugin that isn't there: the row says why, in red, and stays.
    await shoot(`at-home-failed-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page); await ramRow(page).waitFor({ timeout: 60_000 });
      await page.getByRole("button", { name: /^Unload idle agents/ }).filter({ visible: true }).first().click();
      await page.getByText(/Didn't work: ram-watch/).filter({ visible: true }).first().waitFor({ timeout: 30_000 }).catch(() => log(`at-home-failed-1440-${theme}: no failure line`));
      await page.waitForTimeout(1200); await park(page, size); await report(page, `at-home-failed-1440-${theme}`);
    });
    await shoot(`at-sidebar-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
      await page.getByTestId("plugin-sidebar-view").getByText("RAM at 96%").first().waitFor({ timeout: 60_000 });
      await park(page, size); await report(page, `at-sidebar-1440-${theme}`);
    });
    await shoot(`at-sidebar-workspace-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
      await page.getByTestId("plugin-sidebar-view").getByText(spec("at-images").title).first().click({ timeout: 60_000 });
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click().catch(() => log(`at-sidebar-workspace-1440-${theme}: no Follow-up button`));
      await page.getByRole("button", { name: /^Clear image cache/ }).filter({ visible: true }).first().waitFor({ timeout: 30_000 }).catch(() => log(`at-sidebar-workspace-1440-${theme}: no button in the workspace view`));
      await page.waitForTimeout(1200); await park(page, size); await report(page, `at-sidebar-workspace-1440-${theme}`);
    });
    await shoot(`at-phone-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await ramRow(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(600); await report(page, `at-phone-390-${theme}`);
    });
    // Invariant 311: the brief's Needs you today lists what Needs you lists, other plugins' asks first.
    await shoot(`at-phone-brief-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await ramRow(page).waitFor({ timeout: 60_000 });
      await page.getByText("Morning brief", { exact: true }).filter({ visible: true }).first().click();
      await page.getByText(/^Needs you today · \d+$/).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(600); await report(page, `at-phone-brief-390-${theme}`);
    });
    await shoot(`at-phone-item-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await ramRow(page).waitFor({ timeout: 60_000 });
      await openHomeRow(page, spec("at-images").title);
      await page.getByRole("button", { name: /^Clear image cache/ }).filter({ visible: true }).first().waitFor({ timeout: 30_000 }).catch(() => log(`at-phone-item-390-${theme}: no button`));
      await page.waitForTimeout(800); await report(page, `at-phone-item-390-${theme}`);
    });
  }
}
