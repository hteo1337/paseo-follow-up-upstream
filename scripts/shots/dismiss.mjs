// --only dismiss: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openCatchUp } from "../ui-home.mjs";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["dismiss"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => dismissShots({ shoot, call }),
};

async function dismissShots({ shoot, call }) {
  const { DESKTOP, PHONE, openChat, openHome, pick } = kit;
  const TALL = { width: DESKTOP.width, height: 1000 };
  const brief = pick("ny-other"), lone = pick("ny-lone"), merge = pick("mc-receipts");
  const visible = l => l.filter({ visible: true }).first();
  const list = async () => (await call("follow.list", {})).workspaces;
  const wsOf = async title => (await list()).find(w => w.title === title);
  const queued = async () => { let n = 0; for (const t of [brief.title, lone.title, merge.title]) n += (await call("follow.queue-list", { workspaceId: (await wsOf(t)).id })).items.length; return n; };
  const before = await queued();
  // Put back whatever a shot dismissed, so the next shot starts from the same Needs you.
  const restore = async () => {
    const q = (await wsOf(lone.title)).questions.find(q => q.id === "Q1");
    if (q.closed) await call("follow.dismiss", { workspaceId: (await wsOf(lone.title)).id, key: "question:Q1", undo: true });
    const m = await wsOf(merge.title);
    for (const d of m.dismissed ?? []) await call("follow.dismiss", { workspaceId: m.id, key: d.key, undo: true });
    const b = await wsOf(brief.title);
    await call("follow.dismiss", { agentId: b.mainAgentId, undo: true }).catch(() => undefined);
  };
  const panel = async (page, w, text) => { await page.setViewportSize(TALL); await openChat(page, w.title, w.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await visible(page.getByText(text)).waitFor(); };
  const x = (page, name) => visible(page.getByRole("button", { name }));
  const away = async page => { await page.mouse.move(2, 2); await page.waitForTimeout(400); };
  const BRIEF_X = /^Remove the agent's ask/, Q_X = /^Remove Q1/, MERGE_X = /^Remove #255/;
  for (const theme of ["light", "dark"]) {
    await shoot(`dx-brief-rest-${theme}`, TALL, theme, async page => { await panel(page, brief, "Approve the staging export bucket"); await away(page); });
    await shoot(`dx-brief-hover-${theme}`, TALL, theme, async page => { await panel(page, brief, "Approve the staging export bucket");
      // The panel's copy (the chat has the same card): point at its header, left of its x, so the x shows unhovered. The
      // x draws once the live check says the ask is still open, so wait for it.
      const box = await (await page.waitForFunction(min => { for (const e of document.querySelectorAll('[aria-label^="Remove the agent\'s ask"]')) { const r = e.getBoundingClientRect(); if (r.x > min) return { x: r.x, y: r.y, height: r.height }; } return null; }, TALL.width - 320)).jsonValue();
      await page.mouse.move(box.x - 150, box.y + box.height / 2); page.keepPointer = true; await page.waitForTimeout(400); });
    await shoot(`dx-question-${theme}`, TALL, theme, async page => { await panel(page, lone, "Missing keys"); await visible(page.getByText(/When a key is missing in both/)).hover(); await (await x(page, Q_X)).waitFor(); page.keepPointer = true; await page.waitForTimeout(300); });
    await shoot(`dx-merge-${theme}`, TALL, theme, async page => { await panel(page, merge, "#255 is approved"); await visible(page.getByText("#255 is approved")).hover(); await (await x(page, MERGE_X)).waitFor(); page.keepPointer = true; await page.waitForTimeout(300); });
    // Two clicks in place (dismiss-takes-two-clicks-in-place): the first arms the x into the red pill, the second
    // dismisses. The run fails if one click dismissed anything.
    const arm = async (page, name) => { await (await x(page, name)).click(); await visible(page.getByRole("button", { name: /^Keep / })).waitFor(); page.keepPointer = true; page.keepFocus = true; await page.waitForTimeout(300); };
    await shoot(`dx-merge-armed-${theme}`, TALL, theme, async page => { await panel(page, merge, "#255 is approved"); await visible(page.getByText("#255 is approved")).hover(); await arm(page, MERGE_X); });
    await shoot(`dx-brief-armed-${theme}`, TALL, theme, async page => { await panel(page, brief, "Approve the staging export bucket"); await visible(page.getByText("Approve the staging export bucket")).hover(); await arm(page, BRIEF_X); });
    await shoot(`dx-undo-${theme}`, TALL, theme, async page => {
      await panel(page, brief, "Approve the staging export bucket"); await visible(page.getByText("Approve the staging export bucket")).hover();
      await arm(page, BRIEF_X);
      if (await page.getByText(/^Removed the agent's ask\./).count()) throw new Error("dismiss: one click dismissed");
      await (await x(page, BRIEF_X)).click(); await visible(page.getByText(/^Removed the agent's ask\. The agent wasn't messaged\.$/)).waitFor(); await page.waitForTimeout(300);
    });
    await restore();
    await shoot(`dx-catch-up-${theme}`, DESKTOP, theme, async page => {
      await openHome(page);
      await openCatchUp(page);
      for (let i = 0; !(await page.locator("[data-catch-up-card]").getByText("#255 is approved").filter({ visible: true }).first().isVisible()); i++) {
        if (i > 40) throw new Error("dismiss: no Catch up card for #255");
        await page.getByRole("button", { name: /^Skip this (?!workspace)/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(250);
      }
      await away(page);
    });
    await shoot(`dx-catch-up-armed-${theme}`, DESKTOP, theme, async page => {
      await openHome(page);
      await openCatchUp(page);
      for (let i = 0; !(await page.locator("[data-catch-up-card]").getByText("#255 is approved").filter({ visible: true }).first().isVisible()); i++) {
        if (i > 40) throw new Error("dismiss: no Catch up card for #255");
        await page.getByRole("button", { name: /^Skip this (?!workspace)/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(250);
      }
      // ⇧D presses the card's x: once arms it.
      await page.keyboard.press("Shift+D"); await visible(page.getByRole("button", { name: /^Keep / })).waitFor(); page.keepFocus = true; await page.waitForTimeout(300);
    });
    await shoot(`dx-phone-armed-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, brief.title); await (await x(page, BRIEF_X)).scrollIntoViewIfNeeded(); await arm(page, BRIEF_X); });
    await shoot(`dx-phone-undo-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, brief.title); await (await x(page, BRIEF_X)).scrollIntoViewIfNeeded(); await arm(page, BRIEF_X);
      await (await x(page, BRIEF_X)).click(); await visible(page.getByText(/^Removed the agent's ask\. The agent wasn't messaged\.$/)).waitFor(); await page.waitForTimeout(300); });
    await restore();
    await shoot(`dx-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, brief.title); await (await x(page, BRIEF_X)).scrollIntoViewIfNeeded(); await page.waitForTimeout(500); });
    await restore();
  }
  if (await queued() !== before) throw new Error("dismiss: a dismissal queued a message for an agent");
}
