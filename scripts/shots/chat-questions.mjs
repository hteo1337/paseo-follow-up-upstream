// --only chat-questions: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["chat-questions"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home, cli }) => chatQuestionsShots({ shoot, call, seeded, home, cli }),
};

/**
 * chat-questions (docs/needs-you.md#your-questions, "Asked in chat"): the developer asks the billing agent something in
 * its chat; the fixture agent calls note_question first (the RPC as that agent, and the tool call in its timeline),
 * holds its turn at a gate (Asking), then answers and ends the turn (turn-end capture: "Answered · in chat"). The chat's
 * "Added to Your questions" row and the Your questions card, desktop and 390×844, light and dark, each state.
 */
async function chatQuestionsShots({ shoot, call, seeded, home, cli }) {
  const { DESKTOP, PHONE, WORKSPACES, log, openChat, paseoAtLeast, paseoVersion, rpc, tool, until } = kit;
  const billing = seeded.workspaces.find(w => w.key === "billing");
  const spec = WORKSPACES.find(w => w.key === "billing");
  const TALL = { width: DESKTOP.width, height: 1100 };
  const ASK = "How do you think we should handle hotfixes for billing? How do the other example repos do it? What do you think?";
  const NOTED = "How do you think we should handle hotfixes for billing? How do the other example repos do it?";
  const ANSWER = "The other two repos cut a `hotfix/*` branch from the deployed tag, merge it to main after the deploy, and skip the release train. I'd do the same here, with one change: require the on-call reviewer, since billing touches money.\n\nThe tag matters: main may already hold work that isn't ready, and a hotfix cut from main would ship it.\n\nSo: branch from the tag, one reviewer, deploy, then merge back.";
  // The second question is answered while its chat is on screen, so it counts as read at once (client/chat-seen.tsx).
  const ASK2 = "Why does billing retry for 60 seconds?";
  const ANSWER2 = "Because the payment gateway retries for 60 s itself; a shorter wait would double-charge.";
  const scriptsFile = join(home, "fixture-scripts.json");
  const scripts = JSON.parse(await fs.readFile(scriptsFile, "utf8").catch(() => "{}"));
  scripts[ASK] = [
    rpc("follow.note-question", { question: NOTED }),
    tool("mcp__paseo__follow_note_question", { type: "unknown", input: { question: NOTED }, output: { content: [{ type: "text", text: JSON.stringify({ requestId: "ctx-0c4f1a2e", already: false }) }] } }),
    tool("Read", { type: "read", filePath: "docs/release.md" }),
    { gate: "cq" },
    { item: { type: "assistant_message", text: ANSWER } },
  ];
  scripts[ASK2] = [
    rpc("follow.note-question", { question: ASK2 }),
    tool("mcp__paseo__follow_note_question", { type: "unknown", input: { question: ASK2 }, output: { content: [{ type: "text", text: JSON.stringify({ requestId: "ctx-5e7d2b19", already: false }) }] } }),
    { gate: "cq2" },
    { item: { type: "assistant_message", text: ANSWER2 } },
  ];
  await fs.writeFile(scriptsFile, JSON.stringify(scripts));
  const askFile = join(home, "cq-ask.txt");
  await fs.writeFile(askFile, ASK);
  await cli("send", billing.agentId, "--prompt-file", askFile, "--no-wait");
  await until("chat question at its gate", () => fs.access(join(home, "fixture-gated-cq")).then(() => true, () => false));
  const rows = async () => (await call("follow.context-list", { workspaceId: billing.workspaceId })).requests.filter(r => r.via === "chat");
  const row = async () => (await rows()).find(r => r.ask === NOTED);
  await until("chat question recorded", async () => (await row())?.state === "asking");
  const visible = l => l.filter({ visible: true }).first();
  const card = page => visible(page.locator("[data-your-questions]"));
  const noOverflow = async (page, name) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 1) throw new Error(`${name} scrolls sideways (${o}px)`); };
  // A finished turn folds its steps ("Read 1 file") like every step, so the answered shot opens the fold.
  const chat = async (page, vp, folded = false) => { await openChat(page, spec.title, spec.prompt); if (vp === PHONE) await page.setViewportSize(PHONE); if (folded) await visible(page.getByText(/^Read 1 file$/)).click(); const line = visible(page.getByText("Added to Your questions", { exact: true })); await line.waitFor({ timeout: 60_000 }); await line.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(400); };
  const panel = async (page, vp, text) => {
    if (vp !== PHONE) await page.setViewportSize(TALL);
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    if (vp === PHONE) await page.setViewportSize(PHONE);
    const line = visible(card(page).getByText(text));
    await line.waitFor({ timeout: 60_000 });
    await line.evaluate(el => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(400);
  };
  const states = [["asking", /^Asking · in chat · /], ["answered", /^Answered · in chat · /]];
  for (const [state, line] of states) {
    if (state === "answered") {
      await fs.writeFile(join(home, "fixture-gate-cq"), "");
      await until("chat question answered", async () => (await row())?.state === "chat" && !!(await row())?.answer);
    }
    for (const theme of ["light", "dark"]) {
      const each = async (name, vp, drive) => shoot(`cq-${state}-${name}-${theme}`, vp, theme, async page => { await drive(page); await noOverflow(page, name); });
      await each("chat-desktop", DESKTOP, page => chat(page, DESKTOP, state === "answered"));
      await each("chat-phone", PHONE, page => chat(page, PHONE, state === "answered"));
      await each("panel-desktop", TALL, page => panel(page, TALL, line));
      await each("panel-phone", PHONE, page => panel(page, PHONE, line));
      // The kept answer clamps to 3 lines; Read all opens the rest in place.
      if (state === "answered") for (const [name, vp] of [["readall-desktop", TALL], ["readall-phone", PHONE]]) await each(name, vp, async page => {
        await panel(page, vp, line);
        const more = visible(card(page).getByRole("button", { name: "Read all of the answer" }));
        await more.waitFor({ timeout: 10_000 });
        await more.click();
        await visible(card(page).getByRole("button", { name: "Show less of the answer" })).waitFor({ timeout: 10_000 });
        await page.waitForTimeout(300);
      });
    }
  }
  // The first answer landed with no chat on screen: it stays unread (D3) until the developer writes in that chat again.
  if ((await row())?.readAt) throw new Error("chat-questions: the first answer, which landed with no chat on screen, was read");
  // Seen: the chat stays on screen while the second question's answer lands, so it is read at once. Paseo 0.15 has no
  // composers, so its client can't tell which chat is on screen and skips this (HARNESS_PASEO=0.16 runs it).
  if (!paseoAtLeast(paseoVersion, 0, 16)) { log(`chat-questions: seen check skipped on Paseo ${paseoVersion} (no composers)`); return; }
  await shoot("cq-seen-chat-desktop-light", DESKTOP, "light", async page => {
    await openChat(page, spec.title, spec.prompt);
    await fs.writeFile(askFile, ASK2);
    await cli("send", billing.agentId, "--prompt-file", askFile, "--no-wait");
    await until("second chat question asking", async () => (await rows()).find(r => r.ask === ASK2)?.state === "asking");
    await page.waitForTimeout(1500);
    await fs.writeFile(join(home, "fixture-gate-cq2"), "");
    await until("second chat answer read while its chat is on screen", async () => !!(await rows()).find(r => r.ask === ASK2)?.readAt);
    await visible(page.getByText(ANSWER2, { exact: true })).waitFor({ timeout: 30_000 });
  });
  const settled = await row();
  if (settled.answer?.startsWith("The other two repos") !== true) throw new Error(`chat-questions: capture kept ${JSON.stringify(settled.answer?.slice(0, 80))}`);
}
