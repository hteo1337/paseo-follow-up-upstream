// --only question-layout: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["question-layout"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => questionLayoutShots({ shoot, call, seeded }),
};

/** The six titles, in asking order (Q1..Q6): the shots find a row and its reader by title. */
const QL_TITLES = ["Merge #612 now?", "Which region first?", "Rename the data dir now?", "Where should the eviction timer run?", "How should the cache store expiry?", "Which rollout for the worker?"];

/**
 * The new workspace view (`--only view-r`, a beta, invariants 220-223) on view-v3's packed
 * workspace, light and dark: the tab at 1440x900, the side panel at 1440 and the phone at 390x844, each the whole Paseo
 * window. The setting goes on through set_display, as an agent's would. Shots: the default index and reader, every
 * section but Needs you folded, the agents tree (folded, open, a subagent read), a stack and All pull requests, cards
 * full width, the goal's overview, the keys (Enter moves into the reader, b picks B), a failing optional check before
 * and after Add to repairs, and the setting off (today's view and Settings → Display). Fails on sideways scroll.
 */
/**
 * Question layout (`--only question-layout`, invariant 254): each of QL_LAYOUT_STATES' six questions open in the new
 * view's reader, as the tab at 1440 (light and dark) and 1100, as the side panel, and on a 390 phone. Fails only on
 * sideways scroll, so the same set records main's UI as "before". Logs which layout each shot drew.
 */
async function questionLayoutShots({ shoot: shootAny, call, seeded }) {
  const { PHONE, QL_LAYOUT_STATES, actPlanned, argv, log, openChat, openHome } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const spec = QL_LAYOUT_STATES[0];
  const ws = seeded.workspaces.find(w => w.key === spec.key);
  for (let i = 0; i < 60; i++) { const w = (await call("follow.get", { workspaceId: ws.workspaceId }))?.workspace; if ((w?.questions ?? []).filter(q => !q.answer).length >= 6) break; await new Promise(r => setTimeout(r, 1000)); }
  const fit = argv.includes("--ql-fit");
  // --ql-fit: one shot that can't be had must not cost the rest of the run (they queue for an hour).
  const tryShoot = async (...a) => { try { await shoot(...a); } catch (e) { log(`question-layout: ${a[0]} skipped: ${e?.message?.split("\n")[0]}`); } };
  // Every option row's height (top to next top, so a gap between cards counts) in the first visible group with Q5's A.
  const rowHeights = async (page, n) => {
    const h = await page.evaluate(() => {
      // The question block's rows are radios ("A. …"); the chat's brief card answers on a tap ("Answer A: …").
      const radios = [...document.querySelectorAll('[role="radio"], [role="button"], button')].filter(r => r.offsetParent && /^([A-E]\. |Answer [A-E]: )/.test(r.getAttribute("aria-label") ?? ""));
      const first = radios.findIndex(r => /^(A\. |Answer A: )A column on entries/.test(r.getAttribute("aria-label") ?? ""));
      if (first < 0) return null;
      const rows = radios.slice(first, first + 5).map(r => r.getBoundingClientRect().top);
      return rows.slice(1).map((t, i) => Math.round(t - rows[i]));
    });
    log(`question-layout: ${n}: option pitch ${h ? `${h.join(", ")} px (mean ${Math.round(h.reduce((a, b) => a + b, 0) / h.length)})` : "not found"}`);
  };
  // The sheet (the old view's Questions tab opens a question in it) and the chat's card, before the new view is on.
  if (fit && !process.env.QL_ONLY) for (const theme of ["light", "dark"]) {
    await tryShoot(`ql-q5-sheet-${theme}`, { width: 1440, height: 900 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      // Activity's rows open the sheet; its Questions tab when it's there, else the Timeline's Q5 row.
      await page.getByText(/^Q5 · How should the cache store expiry\?/).filter({ visible: true }).first().waitFor({ timeout: 30_000 }).catch(() => undefined);
      const tab = page.getByRole("tab", { name: /^Questions/ }).filter({ visible: true }).first();
      if (await tab.count()) await tab.click({ timeout: 5000 }).catch(() => undefined);
      const row = page.getByRole("button", { name: /^Q5,/ }).filter({ visible: true }).first();
      if (await row.count()) await row.click(); else await page.getByText(/^Q5 · How should the cache store expiry\?/).filter({ visible: true }).last().click();
      await page.getByRole("radio", { name: /^A\. A column on entries/ }).last().waitFor({ timeout: 30_000 }); await page.waitForTimeout(800); await rowHeights(page, `q5-sheet-${theme}`);
    });
    await tryShoot(`ql-q5-chat-${theme}`, { width: 1440, height: 1100 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt);
      const a = page.getByRole("radio", { name: /^A\. A column on entries/ }).or(page.getByRole("button", { name: /A column on entries/ })).filter({ visible: true }).last();
      await a.waitFor({ timeout: 60_000 }); await a.scrollIntoViewIfNeeded(); await page.mouse.move(1400, 20); await page.waitForTimeout(800); await rowHeights(page, `q5-chat-${theme}`);
    });
  }
  await actPlanned(call, ws.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const reader = page => page.locator('[data-testid="follow-up-reader"]').filter({ visible: true }).first();
  const sideways = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`); };
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  const openWs = async page => { await page.getByText(spec.title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
  const openTab = async (page, size) => { await page.setViewportSize(size); await openWs(page); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); };
  const openPanel = async (page, size) => {
    await page.setViewportSize(size); await openWs(page);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
  };
  const openPhone = async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await view(page, "home").waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500); };
  // The row's title, never its middle: a row's one-click chips answer the question (needChips).
  const pick = async (page, n) => {
    // By its title, not "Qn · title": how the number is drawn beside a title may change (question-number-quiet).
    const title = new RegExp(QL_TITLES[n - 1].replace(/[.*+?^${}()|[\]\\#]/g, "\\$&"));
    // Needs you folds past four rows: open the fold when the row is under it.
    if (!await index(page).getByRole("button", { name: title }).first().isVisible().catch(() => false)) {
      const more = index(page).getByText(/^\d+ more$/).filter({ visible: true }).first();
      if (await more.count()) { await more.click(); await page.waitForTimeout(800); }
      // The fold opens Needs you's whole list in the reader: the row is picked from there.
      const listed = reader(page).getByText(title).filter({ visible: true }).first();
      if (await listed.count()) { await listed.click(); await page.waitForTimeout(1500); await reader(page).getByRole("radio", { name: /^A\. / }).first().waitFor({ timeout: 20_000 }); return; }
    }
    await index(page).getByRole("button", { name: title }).first().click({ position: { x: 60, y: 12 } }); await page.waitForTimeout(1500);
    await reader(page).getByText(title).first().waitFor({ timeout: 20_000 }); await reader(page).getByRole("radio", { name: /^A\. / }).first().waitFor({ timeout: 20_000 });
  };
  const which = async (page, name) => { const paper = await reader(page).locator('[data-testid="follow-up-question-newspaper"]').count(); log(`question-layout: ${name}: ${paper ? "newspaper" : "stacked or split"}`); };
  // --ql-fit: the fit review only (Q1, Q5, Q6 at 1440; Q5 in the side panel and on the phone; light and dark).
  // QL_ONLY=6: those cases alone, without the sheet and chat shots (a rerun of one case).
  const only1 = process.env.QL_ONLY ? process.env.QL_ONLY.split(",").map(Number) : null;
  const cases = only1 ?? (fit ? [1, 5, 6] : [1, 2, 3, 4, 5, 6]);
  for (const n of cases) {
    if (fit) {
      for (const theme of ["light", "dark"]) {
        await tryShoot(`ql-q${n}-tab-1440-${theme}`, { width: 1440, height: 900 }, theme, async page => { await openTab(page, { width: 1440, height: 900 }); await pick(page, n); await rest(page); await sideways(page, `q${n} tab 1440`); await which(page, `q${n}-tab-1440-${theme}`); if (n === 5) await rowHeights(page, `q5-tab-${theme}`); });
        if (n !== 5) continue;
        await tryShoot(`ql-q5-panel-${theme}`, { width: 1440, height: 900 }, theme, async page => { await openPanel(page, { width: 1440, height: 900 }); await pick(page, 5); await rest(page); await sideways(page, "q5 panel"); await rowHeights(page, `q5-panel-${theme}`); });
        await tryShoot(`ql-q5-phone-${theme}`, PHONE, theme, async page => { await openPhone(page); await pick(page, 5); await sideways(page, "q5 phone"); await rowHeights(page, `q5-phone-${theme}`); });
        // Scrolled to the answers: where they are once they follow the question (and where they were, pinned).
        await tryShoot(`ql-q5-phone-answers-${theme}`, PHONE, theme, async page => { await openPhone(page); await pick(page, 5); await page.getByRole("radiogroup", { name: /Options for Q5/ }).filter({ visible: true }).first().evaluate(el => el.scrollIntoView({ block: "start" })); await page.waitForTimeout(600); });
        // Scrolled to the end: Later and Reply under the answers (they pinned with them before).
        await tryShoot(`ql-q5-phone-end-${theme}`, PHONE, theme, async page => { await openPhone(page); await pick(page, 5); const later = page.getByRole("button", { name: /^Leave Q5 for later/ }).filter({ visible: true }).first(); await later.evaluate(el => el.scrollIntoView({ block: "end" })); await page.waitForTimeout(600); log(`question-layout: q5-phone-end-${theme}: Later ${await later.isVisible() ? "shows" : "missing"}`); });
      }
      continue;
    }
    for (const theme of ["light", "dark"]) await shoot(`ql-q${n}-tab-1440-${theme}`, { width: 1440, height: 900 }, theme, async page => { await openTab(page, { width: 1440, height: 900 }); await pick(page, n); await rest(page); await sideways(page, `q${n} tab 1440`); await which(page, `q${n}-tab-1440-${theme}`); });
    await shoot(`ql-q${n}-tab-1100-light`, { width: 1100, height: 800 }, "light", async page => { await openTab(page, { width: 1100, height: 800 }); await pick(page, n); await rest(page); await sideways(page, `q${n} tab 1100`); await which(page, `q${n}-tab-1100`); });
    await shoot(`ql-q${n}-panel-1440-light`, { width: 1440, height: 900 }, "light", async page => { await openPanel(page, { width: 1440, height: 900 }); await pick(page, n); await rest(page); await sideways(page, `q${n} panel`); await which(page, `q${n}-panel`); });
    await shoot(`ql-q${n}-phone-light`, PHONE, "light", async page => { await openPhone(page); await pick(page, n); await sideways(page, `q${n} phone`); });
  }
}
