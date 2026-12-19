// --only tasks-waiting: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["tasks-waiting"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => tasksWaitingShots({ shoot, call, seeded }),
};

/**
 * tasks-waiting (one-needs-you-count, 2026-12-05): the new view's Tasks header and dock tile against Needs you, on
 * Usage alerts (NEEDS_YOU_STATES ny-tasks: one task blocked on the developer's answer, Q1, one blocked on a PR review).
 * Tab and side panel, light and dark, before and after Q1 is answered. Only a task whose ask Needs you lists counts as
 * waiting on you: 1 before, none after (main said 2, then 2 over an empty Needs you). Logs each header's label.
 */
async function tasksWaitingShots({ shoot: shootAny, call, seeded }) {
  const { NEEDS_YOU_STATES, actPlanned, log, openHome } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = seeded.workspaces.find(w => w.key === "ny-tasks");
  const title = NEEDS_YOU_STATES.find(s => s.key === "ny-tasks").title;
  for (let i = 0; i < 60; i++) { const w = (await call("follow.get", { workspaceId: ws.workspaceId }))?.workspace; if ((w?.questions ?? []).some(q => q.taskId && !q.answer && !q.closed)) break; await new Promise(r => setTimeout(r, 1000)); }
  await actPlanned(call, ws.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  const TAB = { width: 1440, height: 900 };
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  const openWs = async page => { await page.getByText(title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
  const openTab = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const openPanel = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const say = async (page, name) => {
    const heads = await page.locator('[aria-expanded]').filter({ visible: true }).evaluateAll(els => els.map(e => e.getAttribute("aria-label") ?? "").filter(l => /^(Needs you|Tasks)\b/.test(l)));
    const tile = await page.getByText(/waiting on you/).filter({ visible: true }).allInnerTexts().catch(() => []);
    log(`tasks-waiting ${name}: ${JSON.stringify({ heads, waitingWords: tile })}`);
  };
  const tasksInView = page => index(page).getByRole("button", { name: /^Tasks(,|$)/ }).first().evaluate(el => el.scrollIntoView({ block: "center" }));
  const shots = async when => {
    for (const theme of ["light", "dark"]) {
      await shoot(`tw-${when}-tab-${theme}`, TAB, theme, async page => { await openTab(page); await tasksInView(page); await rest(page); await say(page, `${when}-tab-${theme}`); });
      await shoot(`tw-${when}-panel-${theme}`, TAB, theme, async page => { await openPanel(page); await rest(page); await say(page, `${when}-panel-${theme}`); });
    }
  };
  await shots("before");
  const w = (await call("follow.get", { workspaceId: ws.workspaceId }))?.workspace;
  const q = (w?.questions ?? []).find(q => q.taskId && !q.answer && !q.closed);
  if (!q) throw new Error("tasks-waiting: no open question for the blocked task");
  await call("follow.answer-question", { workspaceId: ws.workspaceId, questionId: q.id, choice: "Every admin, so alerts don't depend on one person.", action: "send" });
  await new Promise(r => setTimeout(r, 2000));
  await shots("after");
  // One selector for an unread answer (unreadAnswers): Receipt emails has only an answer to the developer's own question
  // waiting. Follow-up's sidebar view (its Answer row) beside the workspace view's Needs you, unread, then read in the view.
  const rx = seeded.workspaces.find(w => w.key === "ny-answered");
  const rxTitle = NEEDS_YOU_STATES.find(s => s.key === "ny-answered").title;
  const askAndAnswer = async () => {
    const asked = (await call("follow.context-ask", { workspaceId: rx.workspaceId, ask: "Which address do receipts come from in staging?", via: "field" })).request;
    await call("follow.context-reply", { agentId: asked.askedOf, requestId: asked.id, text: "Staging sends from receipts@staging.example.com, so nothing reaches real customers." });
  };
  await askAndAnswer();
  const sidebarView = async page => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
  };
  const openRx = async page => {
    await page.setViewportSize(TAB); await sidebarView(page); await openHome(page);
    const sb = page.getByTestId("plugin-sidebar-view");
    await sb.getByText(rxTitle, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const tell = async (page, name) => {
    const sb = page.getByTestId("plugin-sidebar-view");
    const sidebar = await sb.getByText(rxTitle, { exact: true }).first().evaluate(el => (el.closest('[role="button"]') ?? el.parentElement)?.textContent ?? "").catch(() => "(no row)");
    const needs = await index(page).getByRole("button", { name: /^Needs you(,|$)/ }).first().getAttribute("aria-label").catch(() => null);
    const empty = await index(page).getByText("Nothing needs you right now").count();
    log(`tasks-waiting ${name}: ${JSON.stringify({ sidebar, needs, nothingNeedsYou: empty > 0 })}`);
  };
  for (const theme of ["light", "dark"]) await shoot(`tw-answer-unread-${theme}`, TAB, theme, async page => { await openRx(page); await rest(page); await tell(page, `answer-unread-${theme}`); });
  // Read it where the view lists it: open the row, then Done (a field question's answer is read on Done; only a chat
  // question's is read by being seen). Main has no such row: logged, nothing to open. Dark finds it already read.
  const row = page => index(page).getByRole("button", { name: /^Answer to your question/ }).first();
  for (const theme of ["light", "dark"]) await shoot(`tw-answer-read-${theme}`, TAB, theme, async page => {
    // Each theme reads its own answer: once read, the Needs you sidebar no longer lists the workspace to open.
    if (theme === "dark") await askAndAnswer();
    await openRx(page);
    if (await row(page).count()) {
      await row(page).click(); await page.waitForTimeout(1500);
      await view(page, "tab").getByRole("button", { name: "Done", exact: true }).first().click(); await page.waitForTimeout(2500);
    } else log(`tasks-waiting answer-read-${theme}: the view lists no answer row to open`);
    await rest(page); await tell(page, `answer-read-${theme}`);
  });
}
