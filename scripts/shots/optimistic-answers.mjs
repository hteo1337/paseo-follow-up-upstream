// --only optimistic-answers: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["optimistic-answers"],
  review: true,
  traits: ["needs-you-states", "pick-notes-states"],
  init: k => { kit = k; },
  run: ({ shoot }) => optimisticAnswerShots({ shoot }),
};

/**
 * optimistic-answers (answering-is-optimistic, invariant 138): the panel's question before Send (Something else, words
 * typed), right after Send while the server hasn't replied (the request held on the page's daemon socket: the question
 * is gone and every count dropped), and a send that fails (the request dropped, then the socket closed: the question is
 * back with its pick and words, Not sent and Retry, and the toast). Desktop light and dark, Home on a phone dark, and
 * the chat's brief card before and right after a lettered tap.
 */
async function optimisticAnswerShots({ shoot }) {
  const { DESKTOP, PHONE, openChat, openHome, pick } = kit;
  const OWN = "Show the key itself, and log it so we add the translation.";
  const TALL = { width: DESKTOP.width, height: 1000 };
  const lone = pick("ny-lone");
  // A decision card in the chat with no tracked question behind it (pick-notes' fixture): a tap answers the brief itself.
  const card = pick("pn-one");
  const visible = l => l.filter({ visible: true }).first();
  // An answer goes out as follow.answer-question (a question) or follow.brief-action (a chat card's own decision).
  const holds = text => { const s = typeof text === "string" ? text : Buffer.from(text).toString("latin1"); return s.includes("follow.answer-question") || s.includes("follow.brief-action"); };
  // The page's daemon socket: an answer's request is held (never reaches the daemon) or dropped and the socket closed.
  const proxy = mode => ws => {
    const server = ws.connectToServer();
    server.onMessage(m => ws.send(m));
    ws.onMessage(m => {
      if (!holds(m)) { server.send(m); return; }
      if (mode === "fail") setTimeout(() => { void ws.close({ code: 1011, reason: "harness: connection lost" }); }, 400);
    });
  };
  const panel = async page => { await page.setViewportSize(TALL); await openChat(page, lone.title, lone.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await visible(page.getByText("Missing keys")).waitFor(); };
  const homePhone = async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, lone.title); await visible(page.getByText("Missing keys")).waitFor(); };
  const own = async page => { await visible(page.getByRole("radio", { name: /^Something else/ })).click(); await visible(page.getByLabel("Your answer to Q1, required")).fill(OWN); };
  const send = async page => { await visible(page.getByRole("button", { name: "Send your Q1 answer to the agent" })).click(); };
  const gone = async page => { await page.waitForTimeout(300); if (await page.getByLabel("Your answer to Q1, required").filter({ visible: true }).count()) throw new Error("optimistic-answers: the question is still on screen after Send"); };
  const failed = async page => { await visible(page.getByText(/^Not sent ·/)).waitFor({ timeout: 90_000 }); await visible(page.getByText(/^Not sent ·/)).scrollIntoViewIfNeeded(); await page.waitForTimeout(600); if (await page.getByText("Q1 not sent", { exact: true }).filter({ visible: true }).count()) throw new Error("optimistic-answers: the failure toast covers a card that already says Not sent"); if (await page.getByLabel("Your answer to Q1, required").filter({ visible: true }).inputValue() !== OWN) throw new Error("optimistic-answers: the words didn't come back"); };
  for (const theme of ["light", "dark"]) {
    await shoot(`opt-before-panel-${theme}`, TALL, theme, async page => { await panel(page); await own(page); });
    await shoot(`opt-after-panel-${theme}`, TALL, theme, async page => { await panel(page); await own(page); await send(page); await gone(page); }, { ws: proxy("hold") });
    await shoot(`opt-failed-panel-${theme}`, TALL, theme, async page => { await panel(page); await own(page); await send(page); await failed(page); }, { ws: proxy("fail") });
  }
  await shoot("opt-before-home-phone-dark", PHONE, "dark", async page => { await homePhone(page); await own(page); });
  await shoot("opt-after-home-phone-dark", PHONE, "dark", async page => { await homePhone(page); await own(page); await send(page); await gone(page); }, { ws: proxy("hold") });
  await shoot("opt-failed-home-phone-dark", PHONE, "dark", async page => { await homePhone(page); await own(page); await send(page); await failed(page); }, { ws: proxy("fail") });
  // The chat's brief card: a lettered tap, and the card reads answered while the request is still held.
  for (const theme of ["light", "dark"]) {
    await shoot(`opt-chat-before-${theme}`, DESKTOP, theme, async page => { await openChat(page, card.title, card.prompt); await visible(page.getByRole("button", { name: /^Answer A: / })).waitFor(); });
    await shoot(`opt-chat-after-${theme}`, DESKTOP, theme, async page => {
      await openChat(page, card.title, card.prompt);
      await visible(page.getByRole("button", { name: /^Answer A: / })).click();
      await page.waitForTimeout(300);
      if (await page.getByRole("button", { name: /^Answer A: / }).filter({ visible: true }).count()) throw new Error("optimistic-answers: the chat card still offers A after the tap");
    }, { ws: proxy("hold") });
  }
}
