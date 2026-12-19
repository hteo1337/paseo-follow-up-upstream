// --only question-number: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["question-number"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home, cli }) => qnShots({ shoot, call, seeded, home, cli }),
};

/**
 * Needs-you rows (`--only needs-you-rows`, invariant 249 one-ask-reads-the-same-everywhere, PR #498), review only:
 * acme-coupon-expiry's Done check is answered, then asked again (the new check out with its agent); acme-invoice-pdf's
 * main agent gets a note from its Letterhead assets agent and works on; the six backlog workspaces turn Auto-send on
 * over conflicts they already had; Display's Project filter hides the ops project. Then Home at 1440 (folded and with the backlog line open), Home's detail pane on
 * acme-reminder-emails' Action brief, Follow-up's sidebar view, Home on a 390 phone, and the new workspace view as a
 * tab (acme-shipping-rules, acme-invoice-pdf) and as the side panel (acme-invoice-pdf), light and dark, each in the full
 * Paseo window. Logs every Needs-you count and row line it can read; fails only on sideways scroll, so the same set
 * records main's UI as "before".
 */
/**
 * Every surface that draws a question's title (invariant 274, a-question-number-stays-quiet), desktop and 390x844 phone,
 * light and dark: a Needs you row in the sidebar view and on Home, the question sheet, Catch up's question card, the
 * chat's question card and the new workspace view's question. Fictional data only (QN_STATES).
 */
async function qnShots({ shoot: shootAny, call, seeded, home, cli }) {
  const { DESKTOP, PHONE, QN_LONG, QN_STATES, actPlanned, log, msg, openChat, openHome, until } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const spec = key => QN_STATES.find(w => w.key === key);
  const long = ws("qn-long");
  const longRe = new RegExp(QN_LONG.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const visible = l => l.filter({ visible: true }).first();
  const sideways = async (page, name) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 1) log(`${name}: scrolls sideways (${o}px)`); };
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  for (const key of ["qn-long", "qn-short"]) await until(`${key}'s questions`, async () => {
    const w = (await call("follow.get", { workspaceId: ws(key).workspaceId }))?.workspace;
    return (w?.questions ?? []).filter(q => !q.answer).length >= (key === "qn-long" ? 2 : 1);
  }, { tries: 120, every: 500 });
  // The chat's question cards: a later turn whose ask_question calls carry the questions Follow-up recorded.
  const qs = (await call("follow.get", { workspaceId: long.workspaceId })).workspace.questions;
  const QN_SHOW = "Put both questions here in the chat, please.";
  const scriptsFile = join(home, "fixture-scripts.json");
  const scripts = JSON.parse(await fs.readFile(scriptsFile, "utf8").catch(() => "{}"));
  scripts[QN_SHOW] = [...qs.map(q => ({ item: { type: "tool_call", callId: `qn-ask-${q.id}`, name: "mcp__paseo__follow_ask_question", status: "completed", error: null,
    detail: { type: "unknown", input: { title: q.title, question: q.question }, output: JSON.stringify({ workspaceId: long.workspaceId, question: { id: q.id, title: q.title }, instruction: "Keep building with A meanwhile." }) } } })),
    msg("Both questions are above; I keep building with A meanwhile.")];
  await fs.writeFile(scriptsFile, JSON.stringify(scripts));
  const showFile = join(home, "qn-show.txt");
  await fs.writeFile(showFile, QN_SHOW);
  await cli("send", long.agentId, "--prompt-file", showFile, "--no-wait");
  await new Promise(r => setTimeout(r, 4000));
  const sidebarView = async page => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
  };
  const catchUp = async (page, vp) => {
    await openHome(page); if (vp === PHONE) await page.setViewportSize(PHONE);
    await visible(page.getByRole("button", { name: /^Catch up/ })).click();
    await visible(page.getByRole("heading", { name: /^Catch up/ })).waitFor();
    for (let i = 0; !(await page.locator("[data-catch-up-card]").getByText(longRe).filter({ visible: true }).first().isVisible()); i++) {
      if (i > 30) throw new Error("question-number: no Catch up card shows the long question");
      await visible(page.getByRole("button", { name: /^Skip this (?!workspace)/ })).click();
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(1200);
  };
  // A row opens by its title text, never its middle: a phone row's middle can be an option chip, which answers.
  const openRow = async (page, key) => { const row = await homeRow(page, spec(key).title); await row.waitFor(); await row.getByText(spec(key).title, { exact: true }).first().click(); await page.waitForTimeout(1500); };
  // The question sheet: Home's Answer opens the card inline, so the sheet is the Follow-up tab's Activity → Questions row.
  const sheet = async (page, vp) => {
    await page.setViewportSize(DESKTOP);
    await openChat(page, spec("qn-long").title, spec("qn-long").prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    if (vp === PHONE) await page.setViewportSize(PHONE);
    // The Activity card re-renders as it loads, so the tab is found afresh on each try (click scrolls it into view).
    for (let i = 0; ; i++) {
      // A click before the card settles can land without switching the tab, so it counts only once the tab is selected.
      try {
        const tab = visible(page.getByRole("tab", { name: /^Questions/ })); await tab.click({ timeout: 15_000 }); await page.waitForTimeout(600);
        if (await tab.getAttribute("aria-selected") === "true") break; if (i >= 5) throw new Error("question-number sheet: the Questions tab never selected");
      } catch (e) { if (i >= 5) throw e; await page.waitForTimeout(1000); }
    }
    await page.waitForTimeout(800);
    await visible(page.getByRole("button", { name: new RegExp(`${longRe.source}.*Open$`) })).click({ timeout: 30_000 });
    // The sheet: a dialog on desktop, a bottom sheet on a phone (not role=dialog there), so a settle wait, not a role.
    await page.waitForTimeout(2500); await rest(page);
  };
  const chat = async (page, vp) => {
    await openChat(page, spec("qn-long").title, spec("qn-long").prompt); if (vp === PHONE) await page.setViewportSize(PHONE);
    const card = visible(page.getByText(longRe));
    // The card's header (its title) at the top of the view, and the mouse off the sidebar row's hover card.
    await card.waitFor({ timeout: 60_000 }); await card.evaluate(el => el.scrollIntoView({ block: "start" })); await page.mouse.move(Math.round(page.viewportSize().width * 0.7), 8); await page.waitForTimeout(800);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`qn-needs-you-sidebar-desktop-${theme}`, DESKTOP, theme, async page => {
      await sidebarView(page); await openHome(page);
      await visible(page.getByTestId("plugin-sidebar-view").getByText(spec("qn-long").title, { exact: true })).waitFor({ timeout: 60_000 }); await page.waitForTimeout(800); await rest(page);
    });
    await shoot(`qn-needs-you-home-desktop-${theme}`, DESKTOP, theme, async page => { await openHome(page); await (await homeRow(page, spec("qn-long").title)).waitFor(); await rest(page); await sideways(page, "needs-you-home-desktop"); });
    await shoot(`qn-needs-you-home-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await (await homeRow(page, spec("qn-long").title)).waitFor(); await page.waitForTimeout(800); await sideways(page, "needs-you-home-phone"); });
    // Home's detail: the workspace's Needs you list, where each question's title is drawn.
    for (const [tag, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) await shoot(`qn-needs-you-detail-${tag}-${theme}`, vp, theme, async page => {
      await openHome(page); if (vp === PHONE) await page.setViewportSize(PHONE); await openRow(page, "qn-long");
      await visible(page.getByText(longRe)).waitFor({ timeout: 30_000 }); await rest(page); await sideways(page, `needs-you-detail-${tag}`);
    });
    for (const [tag, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      await shoot(`qn-sheet-${tag}-${theme}`, vp, theme, async page => { await sheet(page, vp); await sideways(page, `sheet-${tag}`); });
      await shoot(`qn-catch-up-${tag}-${theme}`, vp, theme, async page => { await catchUp(page, vp); await sideways(page, `catch-up-${tag}`); });
      await shoot(`qn-chat-card-${tag}-${theme}`, vp, theme, async page => { await chat(page, vp); await sideways(page, `chat-card-${tag}`); });
    }
  }
  // The Follow-up tab's Activity card on its Timeline tab (the default): each question's "Asked" row draws its title.
  const activity = async (page, vp) => {
    await page.setViewportSize(DESKTOP);
    await openChat(page, spec("qn-long").title, spec("qn-long").prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    if (vp === PHONE) await page.setViewportSize(PHONE);
    const tab = visible(page.getByRole("tab", { name: /^Timeline/ }));
    await tab.waitFor({ timeout: 60_000 });
    if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
    await page.waitForTimeout(1000);
    await visible(page.getByRole("tab", { name: /^Timeline/ })).evaluate(el => el.scrollIntoView({ block: "start" }));
    await rest(page); await page.waitForTimeout(600);
  };
  await shoot("qn-activity-desktop-light", DESKTOP, "light", async page => { await activity(page, DESKTOP); await sideways(page, "activity-desktop"); });
  await shoot("qn-activity-phone-dark", PHONE, "dark", async page => { await activity(page, PHONE); await sideways(page, "activity-phone"); });
  // The new workspace view: the tab with Q1 in the reader beside the index, and the phone's index.
  await actPlanned(call, long.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  const index = page => visible(page.locator('[data-testid="follow-up-index"]'));
  const reader = page => visible(page.locator('[data-testid="follow-up-reader"]'));
  for (const theme of ["light", "dark"]) {
    await shoot(`qn-view-r-desktop-${theme}`, DESKTOP, theme, async page => {
      await page.setViewportSize(DESKTOP); await page.getByText(spec("qn-long").title, { exact: true }).first().click({ timeout: 30_000 }); await page.waitForTimeout(1500);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await visible(page.locator('[data-testid="follow-up-view-tab"]')).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
      await visible(index(page).getByText(longRe)).click(); await page.waitForTimeout(1200);
      await reader(page).getByRole("radio", { name: /^A\. / }).first().waitFor({ timeout: 20_000 }); await rest(page); await sideways(page, "view-r-desktop");
    });
    await shoot(`qn-view-r-phone-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await openRow(page, "qn-long");
      await visible(page.locator('[data-testid="follow-up-view-home"]')).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await sideways(page, "view-r-phone");
    });
    await shoot(`qn-view-r-phone-q1-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await openRow(page, "qn-long");
      await visible(page.locator('[data-testid="follow-up-view-home"]')).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
      await visible(index(page).getByText(longRe)).click(); await page.waitForTimeout(1200);
      await reader(page).getByRole("radio", { name: /^A\. / }).first().waitFor({ timeout: 20_000 }); await sideways(page, "view-r-phone-q1");
    });
  }
  await actPlanned(call, long.agentId, "set_display", { values: { enable_workspace_view_beta: false } });
}
