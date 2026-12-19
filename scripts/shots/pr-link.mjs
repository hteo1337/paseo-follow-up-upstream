// --only pr-link: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pr-link"],
  review: true,
  traits: ["reviewer-ravi"],
  init: k => { kit = k; },
  run: ({ shoot, billing }) => prLinkShots({ shoot, billing }),
};

async function prLinkShots({ shoot, billing }) {
  const { DESKTOP, PHONE, REVIEW_MODE_STATES, WORKSPACES, openChat, openHome } = kit;
  const rows = [
    // Billing's #143 sits on #142, whose checks fail, so it has no Merge row (one Merge per ready stack): Search filters' #151.
    { key: "merge", title: "Search filters", prompt: WORKSPACES.find(w => w.key === "search").prompt, link: "Open pull request #151" },
    { key: "reviewers", title: REVIEW_MODE_STATES[0].title, prompt: REVIEW_MODE_STATES[0].prompt, link: "Open pull request #246" },
  ];

  const TALL = { width: DESKTOP.width, height: 1300 };
  for (const r of rows) for (const theme of ["light", "dark"]) {
    // The row may sit below the fold on a phone: bring it on screen. Paseo 0.21 opens Follow-up as a tab in place of
    // the chat, so the chat card's own link goes away, and the view draws once before the tab strip mounts and draws it
    // again lower down: the link is looked up inside the view, and again if it was replaced mid-scroll.
    const settle = async (page, scope = page) => {
      for (let i = 0; ; i++) {
        const link = scope.getByRole("link", { name: r.link }).filter({ visible: true }).first();
        await link.waitFor();
        try { await link.scrollIntoViewIfNeeded(); return; } catch (error) { if (i >= 3 || !/not attached/.test(error.message)) throw error; }
      }
    };
    await shoot(`pl-${r.key}-panel-${theme}`, TALL, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, r.title, r.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await settle(page, page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first());
    });
    await shoot(`pl-${r.key}-home-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, r.title); await settle(page); });
  }
}
