// --only question-links: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["question-links"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home }) => questionLinksShots({ shoot, call, seeded, home }),
};

/**
 * question-links (one-answer-flow-for-every-question, checks-say-what-they-are-doing): the chat's card for a needs_you
 * that points at three questions, with each question's note and links; a card a newer one replaced, opened with Show
 * original; and the panel's agent line and PR row for a fork PR whose required checks never ran. Desktop light and
 * dark, phone dark. Fails when the card drops a link or the line says the checks are running.
 */
async function questionLinksShots({ shoot, call, seeded, home }) {
  const { DESKTOP, PHONE, QL_PAGE, QL_STATES, msg, openChat, openHome, rpc, until } = kit;
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const spec = key => QL_STATES.find(s => s.key === key);
  // A newer card for Sidebar copy: its next turn asks again, so the first card reads "Replaced by a newer card".
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
  scripts[`agent:${ws("ql-replaced").agentId}`] = [msg("Both drafts are merged into one."), rpc("follow.needs-you", { kind: "action", ask: "Approve the merged empty-state copy on the design page" })];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  await kit.client.sendMessage(ws("ql-replaced").agentId, "Merge the two drafts into one.", { messageId: `shots-ql-replaced-2` });
  await until("ql-replaced second card", async () => (await call("follow.inbox-list", {})).rows.some(r => r.agentId === ws("ql-replaced").agentId && /merged empty-state/.test(r.brief?.ask ?? "")), { tries: 120, every: 500 });
  const TALL = { width: DESKTOP.width, height: 1100 };
  const frames = [["desktop-light", "light", TALL], ["desktop-dark", "dark", TALL], ["phone-dark", "dark", PHONE], ["phone-light", "light", PHONE]];
  const visible = (page, text) => page.getByText(text).filter({ visible: true });
  for (const [name, theme, frame] of frames) {
    await shoot(`ql-timeline-${name}`, frame, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, spec("ql-sidebar").title, spec("ql-sidebar").prompt);
      if (frame === PHONE) await page.setViewportSize(PHONE);
      await visible(page, "3. Should archived workspaces stay in the sidebar, folded at the bottom?").first().waitFor({ timeout: 60_000 });
      const links = await visible(page, QL_PAGE.label).count();
      if (links < 3) throw new Error(`the timeline card shows ${links} of 3 design page links`);
      if (!await visible(page, "Badge spec").count()) throw new Error("the timeline card drops Q2's own link");
      await visible(page, "3. Should archived workspaces stay in the sidebar, folded at the bottom?").first().scrollIntoViewIfNeeded();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("the card overflows");
    });
    // a-source-line-says-something: the agent's own card has no source line, so no ⓘ on phones and no footer on desktop.
    await shoot(`ql-noinfo-${name}`, frame, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, spec("ql-sidebar").title, spec("ql-sidebar").prompt);
      if (frame === PHONE) await page.setViewportSize(PHONE);
      await visible(page, QL_PAGE.label).first().waitFor({ timeout: 60_000 });
      const info = await page.getByRole("button", { name: /card details/i }).filter({ visible: true }).count();
      if (info) throw new Error(`the agent's card still draws ${info} ⓘ`);
      for (const old of ["Stated by the agent.", "PR, CI and review state from Follow-up."])
        if (await visible(page, old).count()) throw new Error(`the agent's card still says "${old}"`);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("the card overflows");
    });
    await shoot(`ql-original-${name}`, frame, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, spec("ql-replaced").title, spec("ql-replaced").prompt);
      if (frame === PHONE) await page.setViewportSize(PHONE);
      // The developer's next message reads as the reply, so the past card offers Show full question; Show original (a card
      // replaced while open) opens the same read-only body.
      const reveal = page.getByRole("button", { name: /^Show (original|full question)$/ }).filter({ visible: true }).first();
      await reveal.waitFor({ timeout: 60_000 }); await reveal.click(); await page.mouse.move(DESKTOP.width - 20, 300);
      await visible(page, "My review adds: the plain draft tested better with new users.").first().waitFor();
      if (!await visible(page, QL_PAGE.label).count()) throw new Error("the original card drops its link");
      await visible(page, "My review adds: the plain draft tested better with new users.").first().scrollIntoViewIfNeeded();
    });
    await shoot(`ql-ci-${name}`, frame, theme, async page => {
      // Phones: Home's detail pane, which draws the same agent line and PR rows as the panel.
      if (frame === PHONE) { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec("ql-fork").title); }
      else {
        await page.setViewportSize(TALL); await openChat(page, spec("ql-fork").title, spec("ql-fork").prompt);
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await page.getByRole("button", { name: /^Pull request 8811: / }).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      }
      await visible(page, "Checks not started").first().waitFor({ timeout: 60_000 });
      if (await visible(page, /Waiting on CI|Checks running|Checking/).count()) throw new Error("a never-run check reads as running");
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("the panel overflows");
    });
  }
}
