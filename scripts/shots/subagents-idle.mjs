// --only subagents-idle: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["subagents-idle"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => subagentsIdleShots({ shoot, call, seeded }),
};

/**
 * The Agents tab with the main agent idle and no inbox row (`--only subagents-idle`, invariant 316): the workspace view's
 * tab at 1440x900, light and dark, the Agents section open. Before 2.7.3 the "N subagents" row under "Main agent" was
 * gone while the main agent was idle; it must read "3 subagents" under it. Logs what the list says, and
 * fails when the row is missing, so the same set records main's UI as "before" with --si-before.
 */
async function subagentsIdleShots({ shoot: shootAny, call, seeded }) {
  const { SI_STATES, actPlanned, argv, clockFile, log, setDaemonClock, until } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const spec = SI_STATES[0];
  const ws = seeded.workspaces.find(w => w.key === spec.key);
  await actPlanned(call, ws.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  // A day on: the sign-off no longer keeps the main agent's inbox row (an idle, unflagged agent has none).
  const clock = JSON.parse(await fs.readFile(clockFile, "utf8"));
  await setDaemonClock(Math.round(clock.fake + (Date.now() - clock.real) * clock.rate) + 25 * 3600_000);
  await until("si-idle: the main agent's inbox row gone", async () => !(await call("follow.inbox-list", {})).rows.some(r => r.agentId === ws.agentId), { tries: 120, every: 500 });
  const list = await call("follow.inbox-list", {});
  log(`subagents-idle: main agent row ${list.rows.some(r => r.agentId === ws.agentId) ? "present" : "absent"}; counts ${JSON.stringify(list.subagents?.[ws.agentId] ?? null)}`);
  const TAB = { width: 1440, height: 900 };
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  for (const theme of ["light", "dark"]) {
    await shoot(`si-agents-idle-${theme}`, TAB, theme, async page => {
      await page.setViewportSize(TAB);
      await page.getByText(spec.title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      const head = index(page).getByRole("button", { name: /^Agents(,|$)/ }).first();
      await head.waitFor({ timeout: 30_000 });
      if (await head.getAttribute("aria-expanded") === "false") await head.click();
      // Wait on the UI, not a sleep: the agents are in once "Main agent" shows; then the subagent row, bounded. With
      // --si-before (main's code) the row is expected to be missing, so a timeout there records that instead of failing.
      await index(page).getByText("Main agent", { exact: true }).first().waitFor({ timeout: 30_000 });
      const subRow = index(page).getByRole("button", { name: /subagents? of Main agent$/ });
      await subRow.first().waitFor({ timeout: argv.includes("--si-before") ? 10_000 : 30_000 }).catch(() => {});
      await page.mouse.move(720, 8); await page.waitForTimeout(500);
      const subs = await subRow.count();
      log(`subagents-idle ${theme}: "N subagents" rows under Main agent: ${subs}`);
      if (!subs && !argv.includes("--si-before")) throw new Error("si-agents-idle: no \"N subagents\" row under the idle main agent");
    });
  }
}
