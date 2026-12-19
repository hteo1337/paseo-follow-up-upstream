// --only overview-v4: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";
import { tmpdir } from "node:os";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["overview-v4"],
  review: true,
  traits: ["fixture-owners"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => overviewV4Shots({ shoot, call, seeded }),
};

/**
 * `--only overview-v4` (fu-280, invariant 320): every V4_STATES workspace and the packed one, with the view off (the
 * old view) and on, at 1440, 1920, 2560 and 3440, in the side panel and on a phone. V4_KEYS picks workspaces, V4_VIEWS
 * the settings (default "off,on"), V4_THEMES the themes (default "light"), V4_SIZES the places (default all). Each
 * shot fails when the page scrolls sideways; on the new view, when the Overview isn't on screen.
 */
async function overviewV4Shots({ shoot: shootAny, call, seeded }) {
  const { PHONE, R_CARDS, R_STATES, V4_STATES, actPlanned, clockFile, log, openHome, setDaemonClock, writeCardFixtures } = kit;
  const V4_SPECS = {
    "v4-few": ["https://docs.acme.dev/finance/csv-export-spec", "CSV export spec"],
    "v4-big-ask": ["https://claude.ai/artifact/acme-help-search-spec", "Help search spec"],
    "v4-busy": ["https://docs.acme.dev/billing/split-spec", "Billing split spec"],
    "v4-huge": ["https://docs.acme.dev/platform/logger-spec", "Logger rollout spec"],
    "v4-research": ["https://claude.ai/artifact/acme-vector-search-spec", "Vector search spec"],
  };
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { noWide: true, init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const packed = seeded.workspaces.find(w => w.key === R_STATES[0].key);
  // The packed workspace as view-r seeds it: its spec, its asks and tasks recorded, then its cards at their ages.
  await writeCardFixtures(join(tmpdir(), "follow-up-shots-fixture", "app"));
  await call("follow.workspace-spec", { workspaceId: packed.workspaceId, action: "set", url: "https://docs.acme.dev/payments/checkout-retry-spec", title: "Checkout retry spec" });
  for (let i = 0; i < 60; i++) { const w = (await call("follow.get", { workspaceId: packed.workspaceId }))?.workspace; if ((w?.questions ?? []).filter(q => !q.answer).length >= 3 && (w?.obligations ?? []).length >= 4) break; await new Promise(r => setTimeout(r, 1000)); }
  const clock = JSON.parse(await fs.readFile(clockFile, "utf8")); const nowFake = Math.round(clock.fake + (Date.now() - clock.real) * clock.rate);
  for (const [id, title, hours, blocks] of [...R_CARDS()].sort((a, b) => b[2] - a[2])) { await setDaemonClock(nowFake - Math.round(hours * 3600_000)); await call("follow.show", { agentId: packed.agentId, id, title, blocks }); }
  await setDaemonClock(nowFake);
  for (const [key, [url, title]] of Object.entries(V4_SPECS)) { const ws = seeded.workspaces.find(w => w.key === key); if (ws) await call("follow.workspace-spec", { workspaceId: ws.workspaceId, action: "set", url, title }); }
  const states = [...V4_STATES, R_STATES[0]].filter(s => !process.env.V4_KEYS || process.env.V4_KEYS.split(",").includes(s.key.replace(/^v4-/, "").replace(/^r-packed$/, "packed")) || process.env.V4_KEYS.split(",").includes(s.key));
  const setView = on => actPlanned(call, packed.agentId, "set_display", { values: { enable_workspace_view_beta: on } });
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const sideways = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`); };
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  const openWs = async (page, title) => {
    const row = page.getByText(title, { exact: true }).first();
    for (let i = 0; i < 4 && !await row.isVisible().catch(() => false); i++) { const more = page.getByText("Show more", { exact: true }).filter({ visible: true }).first(); if (!await more.count()) break; await more.click(); await page.waitForTimeout(600); }
    await row.click({ timeout: 30000 }); await page.waitForTimeout(1500);
  };
  const SIZES = { 1440: { width: 1440, height: 900 }, 1920: { width: 1920, height: 1080 }, 2560: { width: 2560, height: 1440 }, 3440: { width: 3440, height: 1440 } };
  const tabAt = async (page, title, vp) => {
    await page.setViewportSize(vp); await openWs(page, title);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(3000);
  };
  const onBoard = async (page, name, setting) => { if (setting === "on" && !await page.locator('[data-testid="follow-up-overview"]').filter({ visible: true }).count()) log(`${name}: FAIL the Overview isn't on screen`); };
  const places = (process.env.V4_SIZES ?? "1440,1920,2560,3440,panel,phone").split(",");
  for (const setting of (process.env.V4_VIEWS ?? "off,on").split(",")) {
    await setView(setting === "on");
    for (const s of states) for (const theme of (process.env.V4_THEMES ?? "light").split(",")) for (const at of places) {
      const short = s.key.replace(/^v4-/, "").replace(/^r-packed$/, "packed");
      const name = `v4-${setting}-${short}-${at}-${theme}`;
      if (at === "panel") await shoot(name, SIZES[1440], theme, async page => {
        await page.setViewportSize(SIZES[1440]); await openWs(page, s.title);
        await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
        await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
        await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(3000); await rest(page); await onBoard(page, name, setting);
      });
      else if (at === "phone") await shoot(name, PHONE, theme, async page => {
        await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, s.title);
        await view(page, "home").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500); await sideways(page, name); await onBoard(page, name, setting);
      });
      else await shoot(name, SIZES[at], theme, async page => { await tabAt(page, s.title, SIZES[at]); await rest(page); await sideways(page, name); await onBoard(page, name, setting); });
    }
  }
  // Round 5: the busy workspace's fourth ask (its Send repairs step) in the card at 1440, 1920 and 2560, and a PR's own
  // page at 1440 and 2560.
  const busy = states.find(s => s.key === "v4-busy");
  if (busy && process.env.V4_EXTRA !== "0" && (process.env.V4_VIEWS ?? "off,on").split(",").includes("on")) {
    await setView(true);
    for (const theme of (process.env.V4_THEMES ?? "light").split(",")) for (const at of ["1440", "1920", "2560"]) {
      await shoot(`v4-on-busy-step4-${at}-${theme}`, SIZES[at], theme, async page => {
        await tabAt(page, busy.title, SIZES[at]);
        await page.getByRole("button", { name: /^Ask 4 of \d+: / }).filter({ visible: true }).first().click(); await page.waitForTimeout(1500); await rest(page); await sideways(page, "step4");
      });
      if (at !== "1920") await shoot(`v4-on-busy-pr-${at}-${theme}`, SIZES[at], theme, async page => {
        await tabAt(page, busy.title, SIZES[at]);
        await page.locator('[data-testid="follow-up-overview"]').getByRole("button", { name: /^#\d+ / }).filter({ visible: true }).first().click(); await page.waitForTimeout(2000); await rest(page); await sideways(page, "pr page");
      });
    }
  }
}
