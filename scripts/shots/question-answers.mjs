// --only question-answers: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["question-answers"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home, cli }) => questionAnswersShots({ shoot, call, seeded, home, cli }),
};

/**
 * question-answers (invariant 259, an-answer-is-never-hidden): the developer asks the billing agent two questions in
 * its chat (note_question, as chat-questions does), both answered while no chat is on screen, so both are unread. With
 * the new workspace view on (set_display, as an agent would): the chat card (the answer's first line; tapped, the whole
 * long answer in place), the view's tab, side panel and phone with the unread answers in Needs you, the reader on an
 * answer (which reads it, so it folds behind the Your questions row), and that row opened. Light and dark; fails on
 * sideways scroll. Every string is invented.
 */
async function questionAnswersShots({ shoot: shootAny, call, seeded, home, cli }) {
  const { DESKTOP, PHONE, WORKSPACES, actPlanned, log, openChat, openHome, rpc, tool, until } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const billing = seeded.workspaces.find(w => w.key === "billing");
  const spec = WORKSPACES.find(w => w.key === "billing");
  const QS = [
    { ask: "Should failed charges retry on a fixed schedule or back off?", id: "ctx-3a9e1c07", gate: "qa1",
      answer: "Back off. A fixed schedule hits the card network in bursts after an outage, and the gateway starts refusing us.\n\nStart at 2 minutes and double up to 4 hours, with jitter, so a thousand failed charges don't come back in the same second.\n\nAfter the fifth try, stop and send the dunning email; more tries only raise the decline rate the issuer sees." },
    { ask: "Does the dunning email go out before or after the last retry?", id: "ctx-7b2d4f18", gate: "qa2",
      answer: "After it. The email says the charge failed for good, so it waits for the fifth retry to fail." },
  ];
  const scriptsFile = join(home, "fixture-scripts.json");
  const scripts = JSON.parse(await fs.readFile(scriptsFile, "utf8").catch(() => "{}"));
  for (const q of QS) scripts[q.ask] = [
    rpc("follow.note-question", { question: q.ask }),
    tool("mcp__paseo__follow_note_question", { type: "unknown", input: { question: q.ask }, output: { content: [{ type: "text", text: JSON.stringify({ requestId: "{{rpc.requestId}}", already: false }) }] } }),
    { gate: q.gate },
    { item: { type: "assistant_message", text: q.answer } },
  ];
  await fs.writeFile(scriptsFile, JSON.stringify(scripts));
  const rows = async () => (await call("follow.context-list", { workspaceId: billing.workspaceId })).requests.filter(r => r.via === "chat");
  const askFile = join(home, "qa-ask.txt");
  for (const q of QS) {
    await fs.writeFile(askFile, q.ask);
    await cli("send", billing.agentId, "--prompt-file", askFile, "--no-wait");
    await until(`${q.gate} at its gate`, () => fs.access(join(home, `fixture-gated-${q.gate}`)).then(() => true, () => false));
    await fs.writeFile(join(home, `fixture-gate-${q.gate}`), "");
    await until(`${q.gate} answered`, async () => { const r = (await rows()).find(x => x.ask === q.ask); return r?.state === "chat" && !!r.answer; });
  }
  await actPlanned(call, billing.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  const TAB = { width: 1440, height: 900 };
  const visible = l => l.filter({ visible: true }).first();
  const view = (page, place) => visible(page.locator(`[data-testid="follow-up-view-${place}"]`));
  const index = page => visible(page.locator('[data-testid="follow-up-index"]'));
  const sideways = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`); };
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  const openWs = async page => { await page.getByText(spec.title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
  const openTab = async page => { await page.setViewportSize(TAB); await openWs(page); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500); };
  const openPanel = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const openPhone = async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await view(page, "home").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); };
  // The question's words on its chat card (main's card, the before shots, is no button: the words find it either way).
  const cardOf = (page, q) => visible(page.getByText(q.ask, { exact: true }));
  const chat = async (page, vp, q) => {
    await openChat(page, spec.title, spec.prompt); if (vp === PHONE) await page.setViewportSize(PHONE);
    const card = cardOf(page, q); await card.waitFor({ timeout: 60_000 }); await card.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(400);
    return card;
  };
  const unread = async () => (await rows()).filter(r => !r.readAt).length;
  for (const theme of ["light", "dark"]) {
    await shoot(`qa-chat-desktop-${theme}`, DESKTOP, theme, async page => { await chat(page, DESKTOP, QS[0]); await sideways(page, "qa-chat-desktop"); });
    await shoot(`qa-chat-phone-${theme}`, PHONE, theme, async page => { await chat(page, PHONE, QS[0]); await sideways(page, "qa-chat-phone"); });
    await shoot(`qa-tab-${theme}`, TAB, theme, async page => { await openTab(page); await rest(page); await sideways(page, "qa-tab"); });
    await shoot(`qa-panel-${theme}`, TAB, theme, async page => { await openPanel(page); await rest(page); await sideways(page, "qa-panel"); });
    await shoot(`qa-phone-${theme}`, PHONE, theme, async page => { await openPhone(page); await sideways(page, "qa-phone"); });
  }
  log(`question-answers: unread before opening ${await unread()}`);
  // Opened in the reader: read, so its row folds into Your questions. Asking the second question in the same chat read
  // the first (the developer wrote there again), so only the second is unread; one theme can open it.
  for (const [theme, q] of [["light", QS[1]]]) {
    await shoot(`qa-reader-tab-${theme}`, TAB, theme, async page => {
      await openTab(page);
      const row = index(page).getByRole("button", { name: new RegExp(`^Answer to your question: ${q.ask.slice(0, 20)}`) }).first();
      if (await row.count()) { await row.click(); await page.waitForTimeout(2000); }
      await rest(page); await sideways(page, "qa-reader-tab");
    });
  }
  log(`question-answers: unread after the reader ${await unread()}`);
  for (const theme of ["light", "dark"]) {
    await shoot(`qa-settled-tab-${theme}`, TAB, theme, async page => { await openTab(page); await rest(page); });
    await shoot(`qa-questions-tab-${theme}`, TAB, theme, async page => {
      await openTab(page); const row = index(page).getByRole("button", { name: /^Your questions, / }).first();
      if (await row.count()) { await row.click(); await page.waitForTimeout(2000); } await rest(page);
    });
    await shoot(`qa-questions-phone-${theme}`, PHONE, theme, async page => {
      await openPhone(page); const row = index(page).getByRole("button", { name: /^Your questions, / }).first();
      if (await row.count()) { await row.click(); await page.waitForTimeout(2000); } await sideways(page, "qa-questions-phone");
    });
    // The chat card tapped: the whole long answer in place, under the tap target.
    for (const [name, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) await shoot(`qa-chat-open-${name}-${theme}`, vp, theme, async page => {
      const card = await chat(page, vp, QS[0]);
      // The card's own button (the developer's bubble has the same words); main's card has none, so nothing opens there.
      const esc = QS[0].ask.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const button = page.getByRole("button", { name: new RegExp(`^${esc}`) }).filter({ visible: true });
      if (await button.count()) { await button.first().click(); await page.waitForTimeout(600); }
      await card.evaluate(el => el.scrollIntoView({ block: "start" })); await page.mouse.move(5, 5);
      await page.waitForTimeout(300); await sideways(page, `qa-chat-open-${name}`);
    });
  }
}
