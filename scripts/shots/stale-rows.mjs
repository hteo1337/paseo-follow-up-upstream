// --only stale-rows: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { homeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["stale-rows"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => staleRowsShots({ shoot, call, seeded }),
};

async function staleRowsShots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, PHONE, STALE_ROWS_STATES, actPlanned, failures, log, openHome, until } = kit;
  // `drop`: while set, server frames that carry a diff (`"since":`) never reach the page: the missed event of 2026-12-06.
  let drop = false;
  const proxy = ws => { const server = ws.connectToServer(); server.onMessage(m => { if (drop && typeof m === "string" && m.includes('"since":')) return; ws.send(m); }); ws.onMessage(m => server.send(m)); };
  const shoot = (name, vp, theme, drive, extra = {}) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } }, ...extra });
  const orders = seeded.workspaces.find(w => w.key === "sr-orders");
  const title = STALE_ROWS_STATES[0].title;
  const item = (id, words, due) => ({ key: `msg:${id}`, agentId: orders.agentId, title: "Deferred message not sent", detail: `“${words}” · due ${due} · The target session is gone.`, severity: "warning",
    action: { label: "Dismiss", plugin: "paseo-defer", rpc: "defer.delete", input: { id } } });
  const first = item("fx-1", "Rerun the flaky checkout tests and post…", "14:05"), second = item("fx-2", "Check the staging deploy before standup", "16:30");
  const send = async items => log(`stale-rows: set ${items.length} ${JSON.stringify(await call("follow.attention-set", { source: "paseo-defer", ttlMs: 3_600_000, items }))}`);
  const held = async n => until(`${n} paseo-defer rows on acme-order-sync`, async () => ((await call("follow.alerts", {})).workspaces.find(w => w.workspaceId === orders.workspaceId)?.alerts ?? []).filter(a => a.source === "paseo-defer").length === n, { tries: 60, every: 500 });
  await actPlanned(call, orders.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  const visible = l => l.filter({ visible: true }).first();
  const open = async (page, vp) => {
    await openHome(page); if (vp === PHONE) await page.setViewportSize(PHONE); else await page.setViewportSize(vp);
    const row = await homeRow(page, title); await row.waitFor(); await row.getByText(title, { exact: true }).first().click(); await page.waitForTimeout(1500);
    await visible(page.locator('[data-testid="follow-up-index"]')).waitFor({ timeout: 60_000 });
  };
  const rows = page => page.getByText(/Deferred message not sent/).filter({ visible: true });
  const words = page => page.getByText(/Rerun the flaky|Check the staging deploy/).filter({ visible: true });
  const report = async (page, name) => {
    log(`${name}: ${await rows(page).count()} row titles, ${await words(page).count()} quoted lines`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) failures.push(`stale-rows: ${name} scrolls sideways`);
  };
  const size = { ...DESKTOP, height: 1000 };
  for (const theme of ["light", "dark"]) {
    for (const [vp, tag] of [[size, "1440"], [PHONE, "390"]]) {
      // 1. Two rows that say which message each was and when it was due.
      await send([first, second]); await held(2);
      await shoot(`sr-two-rows-${tag}-${theme}`, vp, theme, async page => {
        await open(page, vp); await visible(page.getByText(/Rerun the flaky/)).waitFor({ timeout: 30_000 }).catch(() => log(`sr-two-rows-${tag}-${theme}: no quoted line`));
        await page.waitForTimeout(800); await report(page, `sr-two-rows-${tag}-${theme}`);
      });
      // 2. Defer clears the first (its Dismiss ran defer.delete): the open view drops that row with no reload or click.
      await shoot(`sr-dismissed-one-${tag}-${theme}`, vp, theme, async page => {
        await open(page, vp); await visible(page.getByText(/Rerun the flaky/)).waitFor({ timeout: 30_000 });
        await send([second]);
        await until("the first row leaves the open view", async () => await page.getByText(/Rerun the flaky/).filter({ visible: true }).count() === 0, { tries: 40, every: 500 }).catch(() => failures.push(`stale-rows: sr-dismissed-one-${tag}-${theme} kept the cleared row`));
        await page.waitForTimeout(600); await report(page, `sr-dismissed-one-${tag}-${theme}`);
      });
      // 3. The row was already gone and the page missed the event: Dismiss says so and the list catches up.
      await send([second]); await held(1);
      await shoot(`sr-already-gone-${tag}-${theme}`, vp, theme, async page => {
        await open(page, vp); await visible(page.getByText(/Check the staging deploy/)).waitFor({ timeout: 30_000 });
        drop = true; await send([]); await held(0); await page.waitForTimeout(2500); drop = false;
        const still = await page.getByText(/Check the staging deploy/).filter({ visible: true }).count();
        log(`sr-already-gone-${tag}-${theme}: the stale row is ${still ? "still drawn (the missed event)" : "gone already"}`);
        const press = page.getByText(/Check the staging deploy/).filter({ visible: true }).first();
        if (still) { await press.click().catch(() => undefined); await page.waitForTimeout(800); }
        await visible(page.getByRole("button", { name: /^Dismiss/ })).click({ timeout: 15_000 }).catch(() => log(`sr-already-gone-${tag}-${theme}: no Dismiss button`));
        await visible(page.getByText(/already gone from Needs you/)).waitFor({ timeout: 15_000 }).catch(() => failures.push(`stale-rows: sr-already-gone-${tag}-${theme} said nothing`));
        await until("the gone row leaves", async () => await page.getByText(/Check the staging deploy/).filter({ visible: true }).count() === 0, { tries: 20, every: 500 }).catch(() => failures.push(`stale-rows: sr-already-gone-${tag}-${theme} kept the gone row`));
        page.keepPointer = true; await report(page, `sr-already-gone-${tag}-${theme}`);
      }, { ws: proxy });
    }
  }
}
