// --only running-needs: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["running-needs"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home }) => runningNeedsShots({ shoot, call, seeded, home }),
};

async function runningNeedsShots({ shoot: shootAny, call, seeded, home }) {
  const { DESKTOP, PHONE, RUNNING_NEEDS_STATES, actPlanned, agentTitleFor, bash, clickWorkspaceTab, inboxTicks, log, openHome, sendAgentNote, think, until } = kit;
  // Paseo 0.19 asks "Allow plugin in this app?" in a fresh browser (invariant 214); the developer has allowed Follow-up.
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const busy = seeded.workspaces.find(w => w.key === "rn-busy");
  const spec = RUNNING_NEEDS_STATES.find(w => w.key === "rn-busy");
  // The second agent messages the main agent, which works again while its review ask stays open: another agent's
  // message (from that agent, as the host delivers it) never clears a flag, as the developer's own message would.
  const helper = busy.helpers[0];
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
  scripts[`agent:${busy.agentId}`] = [think("Wire the refund ledger entry while the reason list is reviewed."), bash("pnpm test refunds/ledger", "pass 12"), { hold: true }];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  await sendAgentNote(kit.client, busy.agentId, helper, "The refund email template is in; it reads the reason from the ledger entry, so that can go next.", "shots-rn-busy-helper-note");
  let seen = null;
  await until(() => `acme-refunds' ask on its running row (last: ${JSON.stringify(seen)})`, async () => {
    const r = (await call("follow.inbox-list", {})).rows.find(x => x.agentId === busy.agentId);
    seen = r ? { status: r.status, needs: r.needs?.reasons.map(x => x.reason) ?? null, brief: r.brief ? `${r.brief.kind}/${r.brief.source}/${r.brief.state}` : null } : null;
    return !!r?.needs && ["running", "initializing"].includes(r.status);
  }, { tries: 120, every: 500 });
  await inboxTicks(null, 1);
  const size = { ...DESKTOP, height: 1000 };
  // Off every row and sidebar entry: a hovered sidebar workspace draws its hover card (host and path).
  const park = async (page, vp) => { page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(500); };
  const report = async (page, name) => {
    const marks = await page.evaluate(() => [...document.querySelectorAll('[id^="follow-up-row-"], [data-testid="plugin-sidebar-view"] [role="button"]')]
      .filter(el => el.getClientRects().length).map(el => el.getAttribute("aria-label") ?? "").filter(l => /\d+ running/.test(l)).map(l => l.split(". ").slice(0, 1).concat(l.match(/\d+ running/)[0]).join(": ")));
    log(`${name}: ${marks.length ? marks.join(" | ") : "no running marks"}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  // The workspace opens on whichever agent tab Paseo picks; the main agent's tab holds its prompt.
  const openBusy = async page => {
    await page.getByText(spec.title, { exact: true }).first().click({ timeout: 30_000 });
    const prompt = page.getByText(spec.prompt).filter({ visible: true }).first();
    if (!await prompt.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
      await clickWorkspaceTab(page, agentTitleFor(spec));
      await prompt.waitFor({ timeout: 30_000 });
    }
  };
  const sidebarView = async (page, on) => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText(on ? "Follow-up: Needs you" : "Workspaces", { exact: true }).last().click();
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`rn-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await (await homeRow(page, spec.title)).waitFor(); await park(page, size); await report(page, `rn-home-1440-${theme}`);
    });
    await shoot(`rn-sidebar-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
      await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: new RegExp(`^${spec.title}`) }).first().waitFor({ timeout: 60_000 });
      await park(page, size); await report(page, `rn-sidebar-1440-${theme}`);
    });
    await shoot(`rn-panel-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openBusy(page);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1200); await park(page, size); await report(page, `rn-panel-1440-${theme}`);
    });
    await shoot(`rn-tab-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openBusy(page);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1200); await park(page, size); await report(page, `rn-tab-1440-${theme}`);
    });
    await shoot(`rn-phone-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE);
      await (await homeRow(page, spec.title)).waitFor(); await page.waitForTimeout(600); await report(page, `rn-phone-390-${theme}`);
    });
  }
  // The new workspace view (the beta, #489) for acme-refunds: its Needs-you section and the
  // Agents row's running count, as the side panel and as the tab. On through set_display, as an agent's would; off after.
  const setView = on => actPlanned(call, busy.agentId, "set_display", { values: { enable_workspace_view_beta: on } });
  await setView(true);
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const sections = async (page, name) => {
    const heads = await index(page).getByRole("button").evaluateAll(els => els.map(el => el.getAttribute("aria-label") ?? el.textContent ?? "").filter(t => /^(Needs you|Agents)\b/.test(t)).slice(0, 4));
    log(`${name}: ${heads.join(" | ") || "no Needs you / Agents headers"}`);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`rn-newview-panel-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openBusy(page);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await park(page, size);
      await sections(page, `rn-newview-panel-1440-${theme}`); await report(page, `rn-newview-panel-1440-${theme}`);
    });
    await shoot(`rn-newview-tab-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openBusy(page);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await park(page, size);
      await sections(page, `rn-newview-tab-1440-${theme}`); await report(page, `rn-newview-tab-1440-${theme}`);
    });
  }
  await setView(false);
  // The brief's headline counts running workspaces only once Needs you is empty: every Needs-you row goes to Later
  // (the row menu's Later: agent rows through inbox-act, a workspace-only row through its workspace's snooze) while
  // the held turns keep running, then Home's brief pane at 1440.
  const until_ = "2026-03-05T09:00:00.000Z";
  const flagged = (await call("follow.inbox-list", {})).rows.filter(r => r.needs && !r.snooze).map(r => r.agentId);
  if (flagged.length) await call("follow.inbox-act", { action: "snooze", agentIds: flagged, until: until_ });
  for (const key of ["rn-merge", "rn-idle", "rn-busy"]) {
    const w = seeded.workspaces.find(x => x.key === key);
    await call("follow.control", { workspaceId: w.workspaceId, snooze: { until: until_ } }).catch(error => log(`rn-brief: ${key} workspace snooze: ${error.message}`));
  }
  await until("every Needs-you agent row in Later", async () => !(await call("follow.inbox-list", {})).rows.some(r => r.needs && !r.snooze), { tries: 120, every: 500 });
  const statuses = (await call("follow.inbox-list", {})).rows.filter(r => ["running", "initializing"].includes(r.status)).map(r => `${r.workspaceTitle ?? r.title}${r.snooze ? " (Later)" : ""}`);
  log(`rn-brief: running agents: ${statuses.join(", ")}`);
  // The headline says "Nothing needs you. N running." only with no calendar read today (dailyBrief's meetings null);
  // the fake meeting source's empty list makes it the day line ("No meetings today"). Clear the morning read's saved
  // calendar, as a host with no calendar source has it.
  const rankerFile = join(home, "plugin-data", "follow-up", "ranker.json");
  const ranker = await fs.readFile(rankerFile, "utf8").then(JSON.parse, () => null);
  if (ranker) { await fs.writeFile(`${rankerFile}.tmp`, JSON.stringify({ ...ranker, calendar: null })); await fs.rename(`${rankerFile}.tmp`, rankerFile); }
  log(`rn-brief: ranker.json calendar was ${ranker ? JSON.stringify(ranker.calendar)?.slice(0, 120) : "absent"}; now null`);
  await inboxTicks(null, 1);
  for (const theme of ["light", "dark"]) {
    await shoot(`rn-brief-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      // The brief pane's heading, whatever it says: since the daily message model (47f666f0, shared/daily-message.ts)
      // it is written from the date and what changed ("Nothing new since yesterday"), never the fixed "Nothing needs
      // you" this waited for (2026-12-13: all four rn-brief shots timed out on a correct Home). Needs you reads 0 first.
      await page.getByText("Needs you", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForFunction(() => [...document.querySelectorAll('[role="heading"], h1, h2')].some(el => el.getClientRects().length && el.getBoundingClientRect().left > innerWidth / 2 && el.textContent.trim()), null, { timeout: 60_000 });
      const stillNeeds = (await call("follow.inbox-list", {})).rows.filter(r => r.needs && !r.snooze).map(r => r.agentId);
      if (stillNeeds.length) throw new Error(`rn-brief-1440-${theme}: Needs you should be empty, still has ${stillNeeds.join(", ")}`);
      await page.waitForTimeout(1200); await park(page, size);
      // The brief pane's headline (the right pane) and the Morning brief row's line, whatever they say.
      const said = await page.evaluate(() => [...document.querySelectorAll('[role="heading"], h1, h2')].filter(el => el.getClientRects().length && el.getBoundingClientRect().left > innerWidth / 2).map(el => el.textContent.trim()).slice(0, 2));
      const row = await page.getByText("Morning brief", { exact: true }).filter({ visible: true }).first().evaluate(el => el.parentElement?.parentElement?.textContent?.trim() ?? "").catch(() => "");
      log(`rn-brief-1440-${theme}: brief pane "${said.join(" / ")}"; brief row "${row}"`); await report(page, `rn-brief-1440-${theme}`);
    });
  }
}
