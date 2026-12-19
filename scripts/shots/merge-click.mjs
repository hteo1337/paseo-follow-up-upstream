// --only merge-click: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["merge-click"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, billing }) => mergeClickShots({ shoot, billing }),
};

/**
 * merge-click (a-click-on-merge-merges): Search filters' "#151 is approved" row before the click, while it merges
 * (the fake gh takes 6 s) and after (the toast); Export filters' stack row, "Merge 3 PRs". The panel on desktop and
 * Home's detail pane on phone, light and dark. A merge leaves #151 open in the fake, and Follow-up offers it again 30 s
 * after the submit, so each theme waits that out before clicking again.
 */
async function mergeClickShots({ shoot, billing }) {
  const { DESKTOP, MERGE_CLICK_STATES, PHONE, WORKSPACES, openChat, openHome } = kit;
  const TALL = { width: DESKTOP.width, height: 1100 };
  const single = { title: "Search filters", prompt: WORKSPACES.find(w => w.key === "search").prompt, button: "Merge pull request #151", merged: /Merged #151/, gone: true };
  const stackRow = { title: MERGE_CLICK_STATES[0].title, prompt: MERGE_CLICK_STATES[0].prompt, button: "Merge 3 pull requests in order: #250, #251, then #252", merged: /Merged #250, #251, then #252/, header: "All 3 PRs merged" };
  const button = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const panel = async (page, r) => { await page.setViewportSize(TALL); await openChat(page, r.title, r.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await button(page, r.button).waitFor({ timeout: 60_000 }); };
  const phone = async (page, r) => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, r.title); await button(page, r.button).waitFor({ timeout: 60_000 }); };
  // Before the click: both rows, both themes, desktop panel and phone.
  for (const theme of ["light", "dark"]) for (const [r, key] of [[single, "single"], [stackRow, "stack"]]) {
    await shoot(`mc-${key}-panel-${theme}`, TALL, theme, page => panel(page, r));
    await shoot(`mc-${key}-home-phone-${theme}`, PHONE, theme, page => phone(page, r));
  }
  // Held: Billing's #143 is approved but sits on #142, whose checks fail, so it has no Merge row; the Pull requests card
  // and Home's detail pane say what holds it, both numbers linked.
  const held = async page => { const line = page.getByText("#143 approved · waits on #142 (checks failed)").filter({ visible: true }).first(); await line.waitFor({ timeout: 60_000 }); await line.scrollIntoViewIfNeeded(); };
  await shoot("mc-held-panel-light", TALL, "light", async page => { await page.setViewportSize(TALL); await openChat(page, billing.title, billing.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await held(page); });
  await shoot("mc-held-home-phone-dark", PHONE, "dark", async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, billing.title); await held(page); });
  // The click: "Merging…" while the fake gh runs, then the toast with the row gone. A submitted merge hides its row
  // (Follow-up waits for GitHub), so each click uses its own PR: #151 on a phone in light, the stack on the panel in dark.
  const click = (r, theme, open, size) => async page => {
    await open(page, r); await button(page, r.button).click();
    await page.getByText(/Merging…/).filter({ visible: true }).first().waitFor();
    await shoot.now(`mc-merging-${size}-${theme}`, page, theme);
    await page.getByText(r.merged).filter({ visible: true }).first().waitFor({ timeout: 90_000 });
    // The toast shows once the header and rows read the merge (a-merge-outcome-reads-the-same-everywhere): catch the
    // toast beside them before it closes, then the settled frame.
    if (r.header) await page.getByRole("progressbar", { name: r.header }).filter({ visible: true }).first().waitFor({ timeout: 2_000 });
    // Home's Needs you drops the ask with the toast (the live store holds the merge's read): no "is approved" row left.
    if (r.gone) await page.getByText(/ is approved/).filter({ visible: true }).first().waitFor({ state: "hidden", timeout: 2_000 });
    await shoot.now(`mc-toast-${size}-${theme}`, page, theme);
  };
  await shoot("mc-done-home-phone-light", PHONE, "light", click(single, "light", phone, "home-phone"));
  // One-shot: the click merges the PR, so a w2000 copy re-running the drive finds no Merge button (noWide).
  await shoot("mc-done-panel-dark", TALL, "dark", click(stackRow, "dark", panel, "panel"), { noWide: true });
  const receipts = { title: MERGE_CLICK_STATES[1].title, prompt: MERGE_CLICK_STATES[1].prompt, button: "Merge pull request #255", merged: /Merged #255/, header: "PR merged" };
  await shoot("mc-done-panel-light", TALL, "light", click(receipts, "light", panel, "panel"), { noWide: true });
  const digest = { title: MERGE_CLICK_STATES[2].title, prompt: MERGE_CLICK_STATES[2].prompt, button: "Merge pull request #256", merged: /Merged #256/, gone: true };
  await shoot("mc-done-home-phone-dark", PHONE, "dark", click(digest, "dark", phone, "home-phone"));
}
