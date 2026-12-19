// --only group-alike: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["group-alike"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded, call }) => groupAlikeShots({ shoot, seeded, call }),
};

/**
 * group-alike (alike-asks-are-one-row): seven "add alice and bob" asks and one conflict only a person can move. After:
 * one row "Add alice and bob as reviewers on 7 PRs", its expand, and the quiet "1 waiting on others" line; then one
 * click asks on all four PRs of a second workspace. Before (main): the same seed draws a row per PR. The panel on
 * desktop and Home's detail pane on a phone, light and dark.
 */
async function groupAlikeShots({ shoot, seeded, call }) {
  const { DESKTOP, GROUP_ALIKE_STATES, PHONE, openChat, openHome, until } = kit;
  const [view, clicked] = GROUP_ALIKE_STATES;
  const w = seeded.workspaces.find(x => x.key === view.key);
  const ws = async () => (await call("follow.list", {})).workspaces.find(x => x.id === w.workspaceId);
  // The conflict's repair goes out, and the agent says only a person can move it: a person item, waiting on others.
  let batch = null;
  await until("Report builder queued batch", async () => { await call("follow.refresh", {}); batch = (await ws())?.batches.find(b => b.state === "pending" && b.tasks.some(t => t.kind === "conflict")); return !!batch; }, { tries: 240, every: 500 });
  await call("follow.send", { workspaceId: w.workspaceId, batchId: batch.id });
  await until("Report builder sent", async () => ["sent", "sending"].includes((await ws())?.batches.find(b => b.id === batch.id)?.state), { tries: 120, every: 500 });
  await call("follow.acknowledge", { agentId: w.agentId, batchId: batch.id, outcome: "blocked", humanOnly: true, result: "Only the schema owner can pick which migration wins on #4306." });
  const TALL = { width: DESKTOP.width, height: 1100 };
  const open = { panel: async (page, s) => { await page.setViewportSize(TALL); await openChat(page, s.title, s.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); },
    phone: async (page, s) => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, s.title); } };
  const ready = async page => { await page.getByText(/alice and bob/).filter({ visible: true }).first().waitFor({ timeout: 90_000 }); await page.waitForTimeout(1500); };
  const press = async (page, name) => { const b = page.getByRole("button", { name }).filter({ visible: true }).first(); if (!await b.count()) return false; await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(600); return true; };
  for (const size of ["panel", "phone"]) for (const theme of ["light", "dark"]) {
    await shoot(`ga-${size}-${theme}`, size === "panel" ? TALL : PHONE, theme, async page => {
      await open[size](page, view);
      await ready(page);
      if (size === "phone" && await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error("group-alike scrolls sideways at 390");
      await shoot.now(`ga-row-${size}-${theme}`, page, theme);
      if (await press(page, /^Show the \d+ PRs$/)) await shoot.now(`ga-open-${size}-${theme}`, page, theme);
      await press(page, /^Hide the PRs$/);
      if (await press(page, /^\d+ waiting on others$/)) await shoot.now(`ga-waiting-${size}-${theme}`, page, theme);
    });
  }
  // One click asks alice and bob on all four PRs (main has no such button; its shot is the rows as they are).
  await shoot("ga-click-panel-light", TALL, "light", async page => {
    await open.panel(page, clicked);
    // The click is one-shot: the wide re-take finds the PRs already asked, with no "alice and bob" left to wait for.
    await ready(page).catch(() => {});
    const group = page.getByRole("button", { name: `Add alice and bob as reviewers on ${clicked.numbers.length} PRs`, exact: true }).filter({ visible: true }).first();
    if (!await group.count()) return;
    await group.click();
    // Mid-request (the fake gh answers in 3.5 s): the one button says it's asking, each PR its own request.
    await page.waitForTimeout(500);
    await shoot.now("ga-asking-panel-light", page, "light");
    for (const n of clicked.numbers) await page.getByRole("button", { name: `Requested alice and bob on pull request #${n}`, exact: true }).first().waitFor({ state: "attached", timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(1500);
  });
}
