// --only view-r-panel: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["view-r-panel"],
  review: true,
  traits: ["fixture-owners"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, out }) => viewRPanelShots({ shoot, call, seeded, out }),
};

/**
 * view-r-panel (invariant 225, the-panel-is-needs-you-and-a-dock): the new view's side panel (1440x1125 beside a chat,
 * and 1440x800), the phone (390) and the tab (1440) on the big, small, working and quiet workspaces (RP_STATES), light
 * and dark. Writes panel-fit.json: whether anything scrolls at rest, the blank space under Needs you, the dock's box.
 */
async function viewRPanelShots({ shoot: shootAny, call, seeded, out }) {
  const { PHONE, actPlanned, arg, argv, log, openHome } = kit;
  // Paseo 0.19 asks "Allow plugin in this app?" in a fresh browser; the developer has allowed Follow-up already.
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const big = ws("rp-big"), small = ws("rp-small"), working = ws("rp-working"), quiet = ws("rp-quiet");
  await call("follow.workspace-spec", { workspaceId: big.workspaceId, action: "set", url: "https://docs.acme.dev/payments/gateway-v2-spec", title: "Gateway v2 cutover spec" });
  for (let i = 0; i < 60; i++) { const w = (await call("follow.get", { workspaceId: big.workspaceId }))?.workspace; if ((w?.questions ?? []).filter(q => !q.answer).length >= 14 && (w?.obligations ?? []).length >= 35) break; await new Promise(r => setTimeout(r, 1000)); }
  for (const [id, title, blocks] of [
    ["cutover-timeline", "Cutover timeline · by region", [{ type: "list", items: [{ state: "done", text: "Staff accounts" }, { state: "running", text: "EU, 10% of orders", detail: "1,240 payments so far" }, { state: "todo", text: "US" }, { state: "todo", text: "Everyone else" }] }]],
    ["authorize-latency", "Authorize latency, last 24 h", [{ type: "chart", kind: "bars", labels: ["00", "06", "12", "18"], series: [{ name: "p95 ms", values: [180, 165, 212, 190] }] }]],
    ["decline-map", "Decline codes, old to new", [{ type: "table", columns: ["Old", "New", "Plain words"], rows: [["05", "do_not_honor", "Your bank declined it"], ["51", "insufficient_funds", "Not enough money"], ["54", "expired_card", "The card has expired"]] }]],
  ]) await call("follow.show", { agentId: big.agentId, id, title, blocks });
  await actPlanned(call, big.agentId, "set_display", { values: { enable_workspace_view_beta: true, enable_cards: true } });
  if (arg("--phone-widths")) {
    // The phone's dock words at their longest (beta.28 on a phone: "PRs 13 · 1 to fix", "Tasks 46 · 1 waiting on you"):
    // a PR fix nobody holds (its repairs kept by the developer, so no batch carries them) and a task blocked on an ask.
    await call("follow.obligation", { agentId: big.agentId, title: "Pick the refund cutoff for old orders", status: "blocked", ask: "Should orders paid on the old gateway refund through it until it closes, or move to the new one now?", enable_follow_up: false });
    for (let i = 0; i < 60; i++) {
      const w = (await call("follow.get", { workspaceId: big.workspaceId }))?.workspace;
      const keys = [...new Set((w?.batches ?? []).filter(b => ["pending", "sending", "sent", "uncertain"].includes(b.state)).flatMap(b => b.tasks).filter(t => w.prs.some(p => p.key === t.target)).map(t => t.key))];
      if (!keys.length && i > 2) break;
      for (const key of keys) await call("follow.control", { workspaceId: big.workspaceId, taskAuto: { key, auto: false } });
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  const PANEL = { width: 1440, height: 1125 }, SHORT = { width: 1440, height: 800 };
  const fit = {};
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  const sideways = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`); };
  const openWs = async (page, title) => { await page.getByText(title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
  const openPanel = async (page, title, vp = PANEL) => {
    await page.setViewportSize(vp); await openWs(page, title);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const openTab = async (page, title) => {
    await page.setViewportSize(PANEL); await openWs(page, title);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const openPhone = async (page, title, vp = PHONE) => {
    await openHome(page); await page.setViewportSize(vp); await openHomeRow(page, title);
    await view(page, "home").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
  };
  // At rest: no scroller inside the view has more than it shows, the dock sits inside the window, and how much of
  // Needs you's box is blank under its last drawn row.
  const measure = async (page, place, name) => {
    fit[name] = await view(page, place).evaluate(root => {
      const scrolls = [...root.querySelectorAll("*"), root].filter(el => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1).map(el => el.scrollHeight - el.clientHeight);
      const dock = root.querySelector('[data-testid="follow-up-dock"]')?.getBoundingClientRect();
      const box = root.querySelector('[data-testid="follow-up-needs-fill"]'); let blank = null;
      if (box) {
        const b = box.getBoundingClientRect(); let bottom = b.top;
        for (const el of box.querySelectorAll("*")) {
          const r = el.getBoundingClientRect(); if (!r.height) continue;
          let hid = false; for (let e = el; e && e !== box; e = e.parentElement) if (getComputedStyle(e).opacity === "0") { hid = true; break; }
          if (hid || (!el.textContent?.trim() && el.tagName !== "svg")) continue;
          bottom = Math.max(bottom, Math.min(r.bottom, b.bottom));
        }
        blank = { box: Math.round(b.height), blank: Math.round(b.bottom - bottom) };
      }
      // A dock tile's words that don't fit it: clamped text (wider inside than out) or text past its tile's edge.
      const cut = [...(root.querySelector('[data-testid="follow-up-dock"]')?.querySelectorAll('[role="button"]') ?? [])].flatMap(tile => {
        const t = tile.getBoundingClientRect();
        return [...tile.querySelectorAll("div[dir], span")].filter(el => el.textContent?.trim() && (el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > t.right + 0.5 || el.getBoundingClientRect().left < t.left - 0.5)).map(el => el.textContent.trim());
      });
      return { scrolls, dock: dock ? { top: Math.round(dock.top), bottom: Math.round(dock.bottom) } : null, needs: blank, cut: [...new Set(cut)],
        tiles: [...(root.querySelector('[data-testid="follow-up-dock"]')?.querySelectorAll('[role="button"]') ?? [])].map(t => `${t.innerText.replace(/\s+/g, " ").trim()} ${Math.round(t.getBoundingClientRect().width)}x${Math.round(t.getBoundingClientRect().height)}`) };
    });
    if (fit[name].scrolls.length) throw new Error(`${name}: scrolls at rest (${fit[name].scrolls.join(", ")} px)`);
    // Invariant 225: every tile shows its name, count and status whole, on a phone and in the side panel.
    if (fit[name].cut.length && !argv.includes("--before")) throw new Error(`${name}: dock words cut: ${fit[name].cut.join(" | ")}`);
  };
  for (const theme of ["light", "dark"]) {
    for (const [state, w] of [["big-rest", big], ["small-rest", small], ["empty-working", working], ["empty-quiet", quiet]]) await shoot(`rp-panel-${state}-${theme}`, PANEL, theme, async page => {
      await openPanel(page, w.title); await rest(page); await sideways(page, state);
      if (state.startsWith("empty")) await index(page).getByTestId("follow-up-nothing-needs-you").waitFor({ timeout: 20_000 });
      // Working: the running agents' rows (each with Open chat) are drawn before the shot.
      if (state === "empty-working") { await index(page).getByRole("button", { name: /^Open chat: / }).nth(1).waitFor({ timeout: 120_000 }); await page.waitForTimeout(500); }
      if (state === "empty-quiet") await index(page).getByText(/last activity/).waitFor({ timeout: 20_000 });
      await measure(page, "panel", `panel ${state} ${theme}`);
    });
    // The side panel widened by Paseo's own resize handle (dragged 240 px left): a row that fits stays on one line.
    await shoot(`rp-panel-wide-big-rest-${theme}`, PANEL, theme, async page => {
      await openPanel(page, big.title);
      const panel = await view(page, "panel").boundingBox();
      const handle = await page.evaluate(left => {
        const hits = [...document.querySelectorAll("*")].map(el => ({ el, r: el.getBoundingClientRect(), cur: getComputedStyle(el).cursor }))
          .filter(x => /(col|ew)-resize/.test(x.cur) && x.r.width > 0 && x.r.height > 200 && Math.abs(x.r.left + x.r.width / 2 - left) < 40);
        hits.sort((a, b) => Math.abs(a.r.left + a.r.width / 2 - left) - Math.abs(b.r.left + b.r.width / 2 - left));
        return hits[0] ? { x: hits[0].r.left + hits[0].r.width / 2, y: hits[0].r.top + hits[0].r.height / 2 } : null;
      }, panel.x);
      if (!handle) throw new Error("wide panel: no resize handle beside the side panel");
      await page.mouse.move(handle.x, handle.y); await page.mouse.down(); await page.mouse.move(handle.x - 120, handle.y, { steps: 6 }); await page.mouse.move(handle.x - 240, handle.y, { steps: 6 }); await page.mouse.up();
      await page.waitForTimeout(1500); await rest(page);
      const wide = (await view(page, "panel").boundingBox()).width;
      log(`rp-panel-wide: the panel is ${Math.round(wide)} px (was ${Math.round(panel.width)})`);
      if (wide < panel.width + 100) throw new Error(`wide panel: the panel did not widen (${Math.round(panel.width)} -> ${Math.round(wide)})`);
      await measure(page, "panel", `panel wide-big-rest ${theme}`);
    });
    await shoot(`rp-panel-short-rest-${theme}`, SHORT, theme, async page => {
      await openPanel(page, big.title, SHORT); await rest(page); await measure(page, "panel", `panel short-rest ${theme}`);
      if (!fit[`panel short-rest ${theme}`].dock || fit[`panel short-rest ${theme}`].dock.bottom > SHORT.height) throw new Error("short: the dock is off screen");
    });
    // One click on the PRs tile: the list in Needs you's place, its Back bar naming Needs you's count.
    await shoot(`rp-panel-big-prs-${theme}`, PANEL, theme, async page => {
      await openPanel(page, big.title); await index(page).getByRole("button", { name: /^PRs · / }).first().click();
      // One Back (invariant 270): its name is "Back" now, once "Back to Needs you, N".
      await index(page).getByRole("button", { name: /^Back( to Needs you, \d+)?$/ }).first().waitFor(); await page.waitForTimeout(800); await rest(page);
    });
    // The Agents tile: each agent row with its own Open chat.
    await shoot(`rp-panel-big-agents-${theme}`, PANEL, theme, async page => {
      await openPanel(page, big.title); await index(page).getByRole("button", { name: /^Agents · / }).first().click();
      await index(page).getByRole("button", { name: /^Open chat: / }).first().waitFor({ timeout: 20_000 }); await page.waitForTimeout(800); await rest(page);
    });
    // `--phone-widths 360,390,412`: the phone shots at each width, named rp-phone-<state>-<width>-<theme>.
    const widths = arg("--phone-widths") ? arg("--phone-widths").split(",").map(Number) : [PHONE.width];
    for (const width of widths) for (const [state, w] of [["big-rest", big], ["empty-working", working]]) await shoot(`rp-phone-${state}${widths.length > 1 ? `-${width}` : ""}-${theme}`, { ...PHONE, width }, theme, async page => {
      await openPhone(page, w.title, { ...PHONE, width }); await sideways(page, `phone-${state}`);
      if (state === "empty-working") { await index(page).getByRole("button", { name: /^Open chat: / }).nth(1).waitFor({ timeout: 120_000 }); await page.waitForTimeout(500); }
      await measure(page, "home", `phone ${state} ${theme}`);
    });
    // The tab: every section capped at 5 rows ("N more" opens the list in the reader).
    await shoot(`rp-tab-big-${theme}`, PANEL, theme, async page => {
      await openTab(page, big.title); await rest(page); await sideways(page, "tab-big");
      await index(page).getByRole("button", { name: /(more|Show all \d+) in Needs you/ }).first().waitFor({ timeout: 20_000 });
    });
  }
  await fs.writeFile(join(out, "panel-fit.json"), JSON.stringify(fit, null, 2));
}
