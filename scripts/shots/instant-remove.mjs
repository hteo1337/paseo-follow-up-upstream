// --only instant-remove: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";
import { HIDDEN_MEASURER } from "../harness-browser.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["instant-remove"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, out, home }) => instantRemoveShots({ shoot, call, seeded, out, home }),
};

/**
 * dismiss (dismissing-anything-in-needs-you-sends-the-agent-nothing): the small x on every Needs-you item. In the panel:
 * an agent's Action brief at rest (no x) and hovered (the x beside its age), the question card's x (no Dismiss link in
 * its quiet row), and a merge row's x; after Dismiss, the toast with Undo; Catch up's card with its x always shown; Home's
 * detail pane on a phone, x always there. Armed (the first click: the red Dismiss pill in place) on a merge row, a brief,
 * Catch up's card (⇧D) and a phone; after the second click, the toast with Undo. Light and dark. Every dismissal is undone through follow.dismiss before the
 * next shot, and the run fails if any dismissal queued a message.
 */
/**
 * instant-remove (every-remove-is-instant): click -> gone for every remove in the UI, per surface. A shown card's
 * ⋯ → Remove (side panel, the workspace view's tab, Home's detail pane) and the Needs-you x (a question, a PR's
 * receipt, an agent's ask). Each measures from the final click (the confirm) until the item's node leaves the page
 * or stops showing, in page time (rAF), then presses the toast's Undo and measures until it shows again ("… undo").
 * Home's "Nobody's on it" row (a raised issue, briefSinceQueue's ACME-142) too. Writes instant-remove.json; logs
 * SLOW over 250 ms.
 */
async function instantRemoveShots({ shoot, call, seeded, out, home }) {
  const { CARD_STATES, DESKTOP, MERGE_CLICK_STATES, NEEDS_YOU_STATES, briefSinceQueue, log, openChat, openHome } = kit;
  const TALL = { width: DESKTOP.width, height: 1000 };
  const checkout = seeded.workspaces.find(w => w.key === "cards-checkout"); const spec = CARD_STATES[0];
  const CARDS = [["perf", "Checkout API latency"], ["queue", "Retry queue"], ["notes", "Release notes draft"]];
  for (const [id, title] of CARDS) await call("follow.show", { agentId: checkout.agentId, id, title, blocks: [{ type: "text", md: `What ${title.toLowerCase()} looks like today.` }] });
  const results = [];
  const visible = l => l.filter({ visible: true }).first();
  /**
   * The watch, in the page, from the next click: `dom` is when the DOM first reads `done` (a MutationObserver, so it is
   * the code's time, before any paint), `frame` the first animation frame after the click, `shown` the first frame
   * that reads `done` (what the developer sees), `long` main-thread tasks over 50 ms since the click. When `dom` is a few
   * ms and `shown` ≈ `frame`, the change was on the click and any wait is the browser's frame, not the code.
   */
  const arm = (page, handle, src, arg) => page.evaluate(([node, src, a, measurer]) => {
    const done = new Function("node", "a", `return (${src})(node, a)`).bind(null, node, a);
    const w = window.__w = { t0: null, dom: null, frame: null, shown: null, long: 0 };
    document.addEventListener("click", () => { w.t0 ??= performance.now(); }, { capture: true, once: true });
    try { window.__lt?.disconnect(); window.__lt = new PerformanceObserver(l => { for (const e of l.getEntries()) if (w.t0 != null && e.startTime + e.duration >= w.t0) w.long += e.duration; }); window.__lt.observe({ type: "longtask" }); } catch {}
    // The first frame after the click, as Chrome's Long Animation Frames see it (frames over 50 ms): where its time went.
    w.loaf = null;
    try { window.__lf?.disconnect(); window.__lf = new PerformanceObserver(l => { for (const e of l.getEntries()) if (w.t0 != null && e.startTime + e.duration >= w.t0 && !w.loaf) w.loaf = { start: Math.round(e.startTime - w.t0), duration: Math.round(e.duration), render: Math.round(e.renderStart ? e.startTime + e.duration - e.renderStart : 0), layout: Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0), blocking: Math.round(e.blockingDuration ?? 0), scripts: (e.scripts ?? []).slice(0, 3).map(x => `${x.invokerType}:${x.invoker} ${Math.round(x.duration)}`) }; }); window.__lf.observe({ type: "long-animation-frame" }); } catch {}
    window.__mo?.disconnect();
    // A measurer's style records come from the harness's own width read (harness-browser.mjs), never from the click.
    window.__mo = new MutationObserver(records => { if (records.every(r => r.target.matches?.(measurer))) return; if (w.t0 != null && w.dom == null && done()) { w.dom = performance.now() - w.t0; window.__mo.disconnect(); } });
    window.__mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const look = () => { if (w.t0 != null && w.frame == null) w.frame = performance.now() - w.t0; if (w.t0 != null && done()) { w.shown = performance.now() - w.t0; w.dom ??= w.shown; return; } requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, [handle, src, arg, HIDDEN_MEASURER]);
  const settleWatch = async page => { await page.waitForFunction(() => window.__w?.shown != null, null, { timeout: 15_000 }).catch(() => undefined); return page.evaluate(() => ({ ...window.__w })); };
  const goneSrc = (node => !node.isConnected || !node.checkVisibility()).toString();
  /** Arms the watch on `el` (a handle), clicks `click`, and returns the watch for the node gone or hidden. */
  const timeGone = async (page, el, click) => { await arm(page, el, goneSrc, null); await click(); return settleWatch(page); };
  /** Clicks the newest toast's Undo and returns the watch for `back(null, arg)` holding. */
  const timeBack = async (page, back, arg) => {
    const undo = page.getByRole("button", { name: /^Undo\b/ }).filter({ visible: true }).last();
    await undo.waitFor({ timeout: 15_000 });
    await arm(page, null, back.toString(), arg); await undo.click(); return settleWatch(page);
  };
  /** How many visible elements hold `words` with no child that does (the item's own text node, wherever it shows). */
  const holding = (_n, a) => [...document.querySelectorAll("body *")].filter(e => e.checkVisibility() && (e.textContent || "").includes(a.words) && ![...e.children].some(k => (k.textContent || "").includes(a.words))).length >= a.base;
  const round = v => v == null ? null : Math.round(v);
  const record = (surface, w) => { const r = { surface, dom: round(w?.dom), frame: round(w?.frame), shown: round(w?.shown), long: round(w?.long), loaf: w?.loaf ?? null }; results.push(r); log(`instant-remove ${surface}: dom ${r.dom ?? "-"} ms, first frame ${r.frame ?? "-"} ms, shown ${r.shown ?? "never (15 s)"} ms, long tasks ${r.long ?? 0} ms${r.loaf ? `, long frame ${JSON.stringify(r.loaf)}` : ""}`); };
  const wsId = async title => (await call("follow.list", {})).workspaces.find(w => w.title === title).id;
  const cardRemove = async (page, surface, id, title) => {
    const node = await visible(page.locator(`[data-shown-card="${id}"]`)).elementHandle({ timeout: 60_000 });
    await node.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(600);
    await visible(page.getByRole("button", { name: new RegExp(`^More actions for ${title}`) })).click();
    // main: Remove opens a confirm step and the danger button removes; since every-remove-is-instant the item itself does.
    const item = visible(page.getByText("Remove", { exact: true }));
    await item.waitFor();
    const ms = await timeGone(page, node, async () => {
      await item.click();
      const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Remove" });
      if (await confirm.isVisible().catch(() => false) || await confirm.waitFor({ timeout: 300 }).then(() => true, () => false)) {
        await page.evaluate(() => { window.__w.t0 = null; document.addEventListener("click", () => { window.__w.t0 ??= performance.now(); }, { capture: true, once: true }); });
        await confirm.click();
      }
    });
    record(surface, ms);
    await page.waitForTimeout(400);
    record(`${surface} undo`, await timeBack(page, (_n, a) => [...document.querySelectorAll(`[data-shown-card="${a.id}"]`)].some(e => e.checkVisibility()), { id }));
    await page.waitForTimeout(400);
    // The Undo didn't land (a run on code without it): put it back so the next shot starts the same.
    await call("follow.card-act", { workspaceId: await wsId(spec.title), id, action: "undo" }).catch(() => undefined);
  };
  const openPanel = async page => {
    await page.setViewportSize(TALL); await openChat(page, spec.title, spec.prompt);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
  };
  const openTab = async page => { await page.setViewportSize({ width: 1320, height: 1000 }); await openChat(page, spec.title, spec.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); };
  const openHomePane = async page => { await openHome(page); await page.setViewportSize(TALL); await openHomeRow(page, spec.title); };
  if (!process.env.IR_ONLY) await shoot("ir-card-panel", TALL, "light", async page => { await openPanel(page); await cardRemove(page, "card, side panel", "perf", "Checkout API latency"); });
  if (!process.env.IR_ONLY) await shoot("ir-card-tab", { width: 1320, height: 1000 }, "light", async page => { await openTab(page); await cardRemove(page, "card, workspace tab", "queue", "Retry queue"); });
  if (!process.env.IR_ONLY) await shoot("ir-card-home", TALL, "light", async page => { await openHomePane(page); await cardRemove(page, "card, Home detail pane", "notes", "Release notes draft"); });
  // The Needs-you x: two clicks in place; the item is the nearest box around the x that holds its text.
  const DX = [["dismiss x, question", "ny-lone", /^Remove Q1/, "When a key is missing in both"], ["dismiss x, PR receipt", "mc-receipts", /^Remove #255/, "#255 is approved"], ["dismiss x, agent's ask", "ny-other", /^Remove the agent's ask/, "Approve the staging export bucket"]];
  const all = [...NEEDS_YOU_STATES, ...MERGE_CLICK_STATES];
  const runs = Number(process.env.IR_REPEAT || 1);
  for (const [surface, key, name, words] of DX.filter(d => !process.env.IR_ONLY || process.env.IR_ONLY.split(",").includes(d[1])).flatMap(d => Array.from({ length: runs }, () => d))) {
    const w = all.find(x => x.key === key);
    await shoot(`ir-${key}`, TALL, "light", async page => {
      await page.setViewportSize(TALL); await openChat(page, w.title, w.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      const text = visible(page.getByText(words)); await text.waitFor({ timeout: 60_000 }); await text.hover();
      await visible(page.getByRole("button", { name })).click();
      await visible(page.getByRole("button", { name: /^Keep / })).waitFor();
      const armed = visible(page.getByRole("button", { name }));
      const item = await armed.evaluateHandle((btn, t) => { let n = btn.parentElement; while (n && !(n.textContent || "").includes(t)) n = n.parentElement; return n; }, words);
      const base = await page.evaluate(w => [...document.querySelectorAll("body *")].filter(e => e.checkVisibility() && (e.textContent || "").includes(w) && ![...e.children].some(k => (k.textContent || "").includes(w))).length, words);
      // IR_DEBUG: what the watched node says 60 ms after the click (the row, or what took its place).
      const probe = process.env.IR_DEBUG ? (async () => { await page.waitForTimeout(60); log(`instant-remove ${surface} at 60 ms:`, await item.evaluate(n => n && n.isConnected ? `${n.checkVisibility()} ${(n.textContent || "").slice(0, 200)}` : "gone").catch(e => e.message)); })() : null;
      record(surface, await timeGone(page, item, () => armed.click()));
      await probe;
      await page.waitForTimeout(400);
      record(`${surface} undo`, await timeBack(page, holding, { words, base }));
      await page.waitForTimeout(400);
    });
    const id = await wsId(w.title);
    const ws = (await call("follow.list", {})).workspaces.find(x => x.id === id);
    if (key === "ny-lone") await call("follow.dismiss", { workspaceId: id, key: "question:Q1", undo: true }).catch(() => undefined);
    else if (key === "ny-other") await call("follow.dismiss", { agentId: ws.mainAgentId, undo: true }).catch(() => undefined);
    else for (const d of ws.dismissed ?? []) await call("follow.dismiss", { workspaceId: id, key: d.key, undo: true }).catch(() => undefined);
  }
  // Home's "Nobody's on it" row: a raised issue with no workspace (the queue is briefSinceQueue's; ACME-142 is raised).
  if (!process.env.IR_ONLY || process.env.IR_ONLY.split(",").includes("nobody")) for (let i = 0; i < runs; i++) {
    await fs.writeFile(join(home, "plugin-data", "follow-up", "linear-queue.json"), JSON.stringify(briefSinceQueue()));
    await call("follow.priorities", {}).catch(() => undefined);
    await shoot("ir-nobody", TALL, "light", async page => {
      await openHome(page); await page.setViewportSize(TALL);
      const row = visible(page.getByLabel(/^Needs you: ACME-142, nobody's on it/)); await row.waitFor({ timeout: 30_000 }); await row.hover();
      const x = visible(page.getByRole("button", { name: /^Remove ACME-142/ }));
      await x.click(); await visible(page.getByRole("button", { name: /^Keep / })).waitFor();
      record("Nobody's on it row, Home", await timeGone(page, await row.elementHandle(), () => visible(page.getByRole("button", { name: /^Remove ACME-142/ })).click()));
      await page.waitForTimeout(400);
      record("Nobody's on it row, Home undo", await timeBack(page, () => [...document.querySelectorAll('[aria-label^="Needs you: ACME-142, nobody\'s on it"]')].some(e => e.checkVisibility())));
      await page.waitForTimeout(400);
    });
    await call("follow.dismiss", { issue: "ACME-142", undo: true }).catch(() => undefined);
  }
  await fs.writeFile(join(out, "instant-remove.json"), JSON.stringify(results, null, 2));
  const slow = results.filter(r => r.dom == null || r.dom > 100);
  if (slow.length) log(`instant-remove: SLOW (DOM over 100 ms) ${slow.map(r => `${r.surface} ${r.dom ?? "never"} ms`).join("; ")}`);
}
