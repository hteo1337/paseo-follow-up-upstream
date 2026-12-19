// --only scheduled-tasks: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["scheduled-tasks"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded, call, cli }) => scheduledShots({ shoot, seeded, call, cli }),
};

/**
 * Scheduled tasks (`--only scheduled-tasks`, a-scheduled-task-arrives-once-at-its-time): the Tasks card with a time
 * still to send, one sent and one not sent (and why), the live line naming the check-back time; Send on a schedule's
 * At a time (opened on the task's time, and a time it refuses); Home's Waiting row. Desktop and phone, light and dark.
 * The sent and not-sent marks are written into state.json while the plugin is off, as the worker records them.
 */
async function scheduledShots({ shoot, seeded, call, cli }) {
  const { DESKTOP, PHONE, SCHEDULED_STATES, home, openChat, openHome, until } = kit;
  const spec = SCHEDULED_STATES[0];
  const w = seeded.workspaces.find(x => x.key === spec.key);
  await cli("plugin", "disable", "follow-up");
  await new Promise(r => setTimeout(r, 4000));
  const stateFile = join(home, "plugin-data", "follow-up", "state.json");
  const saved = JSON.parse(await fs.readFile(stateFile, "utf8"));
  const stored = saved.workspaces.find(x => x.id === w.workspaceId);
  const now = Date.parse(stored.updatedAt);
  const iso = ms => new Date(ms).toISOString();
  for (const o of stored.obligations) {
    if (o.title.startsWith("Tell the docs team")) o.trigger = { event: "at", delayDays: 0, at: iso(now - 50 * 60_000), queuedAt: iso(now - 50 * 60_000), sentAt: iso(now - 49 * 60_000) };
    if (o.title.startsWith("Rerun the smoke test")) o.trigger = { event: "at", delayDays: 0, at: iso(now - 20 * 60_000), notSent: "the agent was archived" };
  }
  await fs.writeFile(stateFile, JSON.stringify(saved));
  await cli("plugin", "enable", "follow-up").catch(error => { if (!/DAEMON_REQUEST_TIMEOUT/.test(`${error?.stdout ?? ""}${error?.message ?? ""}`)) throw error; });
  await until("Follow-up back with the scheduled marks", async () => {
    try { const r = await call("follow.get", { workspaceId: w.workspaceId }); return r.workspace.obligations.some(o => o.trigger?.notSent); } catch { return false; }
  }, { tries: 600, every: 500 });
  const TALL = { width: DESKTOP.width, height: 1100 };
  const fold = page => page.getByRole("button", { name: /^Agent's tasks, / }).filter({ visible: true }).last();
  const expand = async page => {
    await fold(page).waitFor({ timeout: 60_000 });
    if ((await fold(page).getAttribute("aria-expanded")) !== "true") await fold(page).click();
    await page.getByText(/^Didn't go out · /).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
  };
  const panel = async page => { await page.setViewportSize(TALL); await openChat(page, spec.title, spec.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await expand(page); };
  const larger = async page => {
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await page.setViewportSize(PHONE); await expand(page);
  };
  const sheet = async page => {
    await page.getByRole("button", { name: /^Task: Recheck the CDN serves 1\.4\.0/ }).filter({ visible: true }).first().click();
    await page.getByText("Send on a schedule…").filter({ visible: true }).first().click();
    await page.getByRole("radio", { name: "At a time", exact: true }).filter({ visible: true }).first().waitFor();
    await page.getByText(/^Sends .*, your time$/).filter({ visible: true }).first().waitFor();
  };
  const refuse = async page => { await page.getByLabel("Send at, date and time").filter({ visible: true }).first().fill("next tuesday"); await page.getByText(/^Write a time like 14:30/).filter({ visible: true }).first().waitFor(); };
  const noSideways = name => async page => { if (await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error(`${name} scrolls sideways`); };
  for (const theme of ["light", "dark"]) {
    await shoot(`sc-panel-${theme}`, TALL, theme, async page => { await panel(page); await page.getByText(/checks back /).filter({ visible: true }).first().waitFor(); });
    await shoot(`sc-phone-${theme}`, PHONE, theme, async page => { await larger(page); await fold(page).evaluate(el => el.scrollIntoView({ block: "start" })); await noSideways("sc-phone")(page); });
    await shoot(`sc-sheet-${theme}`, TALL, theme, async page => { await panel(page); await sheet(page); });
    await shoot(`sc-sheet-refused-${theme}`, TALL, theme, async page => { await panel(page); await sheet(page); await refuse(page); });
    await shoot(`sc-sheet-phone-${theme}`, PHONE, theme, async page => { await larger(page); await sheet(page); await noSideways("sc-sheet-phone")(page); });
    await shoot(`sc-sheet-refused-phone-${theme}`, PHONE, theme, async page => { await larger(page); await sheet(page); await refuse(page); });
    await shoot(`sc-home-${theme}`, DESKTOP, theme, async page => { await openHome(page); await page.getByText(/Recheck the CDN serves 1\.4\.0 · checks back /).filter({ visible: true }).first().waitFor({ timeout: 60_000 }); });
    await shoot(`sc-home-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); const line = page.getByText(/checks back /).first(); await line.waitFor({ state: "attached", timeout: 60_000 }); await line.evaluate(el => el.scrollIntoView({ block: "center" })); await line.waitFor({ timeout: 10_000 }); await noSideways("sc-home-phone")(page); });
  }
}
