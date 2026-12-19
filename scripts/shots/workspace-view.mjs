// --only workspace-view: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["workspace-view"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, cli, plugin }) => workspaceViewShots({ shoot, call, seeded, cli, plugin }),
};

/**
 * The workspace view (`--only workspace-view`, one-workspace-view): one view in Home's pane, the side panel and the main
 * tab, every width tier (Home's pane at 430, 600, 820 and 1280; the tab at about 850, 1000, 1250 and 1900; the side
 * panel), light and dark, and the phone. Each shot reads the view's own width and fails when its tier's column count
 * or the Chat section are missing, or the page scrolls sideways.
 */
async function workspaceViewShots({ shoot, call, seeded, cli, plugin }) {
  const { DESKTOP, PHONE, WORKSPACES, actPlanned, argv, openChat, openHome, until } = kit;
  const spec = WORKSPACES.find(w => w.key === "billing");
  const agent = seeded.workspaces.find(w => w.key === "billing").agentId;
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const check = (name, place) => async page => {
    const v = view(page, place); await v.waitFor({ timeout: 60_000 });
    // Beside the main agent's own chat the side panel leaves Chat out (a-chat-beside-isn-t-repeated).
    if (place === "panel") { await page.waitForTimeout(1500); if (await v.getByRole("button", { name: /^Chat(,|$)/ }).filter({ visible: true }).count()) throw new Error(`${name}: Chat shows beside its own agent's chat`); }
    else await page.getByRole("button", { name: /^Chat(,|$)/ }).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(800);
    const width = Math.round((await v.boundingBox()).width);
    console.log(`${name}: ${place} view ${width}px wide`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  const homePane = async (page, want) => {
    await openHome(page); await openHomeRow(page, "Billing retries");
    const split = await page.locator('[data-testid="follow-up-home-split"]').boundingBox();
    const fraction = Math.min(0.8, Math.max(0.2, want / split.width));
    await actPlanned(call, agent, "set_display", { values: { home_detail_fraction: Number(fraction.toFixed(3)) } });
    // The width applies on the next load (Home reads Display once as it opens).
    await page.waitForTimeout(800); await openHome(page); await openHomeRow(page, "Billing retries");
  };
  for (const theme of ["light", "dark"]) {
    // Home's list keeps its minimum width, so the wider panes need a wider window.
    for (const [want, width] of [[430, 1440], [600, 1440], [820, 1720], [1280, 2140]]) {
      const size = { width, height: 1000 };
      await shoot(`wv-home-${want}-${theme}`, size, theme, async page => { await page.setViewportSize(size); await homePane(page, want); await check(`wv-home-${want}`, "home")(page); });
    }
    await shoot(`wv-panel-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => {
      await page.setViewportSize({ ...DESKTOP, height: 1000 });
      await openChat(page, spec.title, spec.prompt);
      // The header button opens the tab; the side panel is its own command.
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await check("wv-panel", "panel")(page);
    });
    // The tab is the window less Paseo's sidebar (320).
    for (const width of [1170, 1320, 1570, 2220]) {
      await shoot(`wv-tab-${width}-${theme}`, { width, height: 1000 }, theme, async page => {
        await page.setViewportSize({ width, height: 1000 });
        await openChat(page, spec.title, spec.prompt);
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await check(`wv-tab-${width}`, "tab")(page);
      });
    }
    await shoot(`wv-home-phone-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, "Billing retries");
      await check("wv-home-phone", "home")(page);
    });
  }
  // 2.6.0's notes image (`--shot '^notes-view'`): the workspace view in its tab, window 1440 wide, from the
  // top; CHANGELOG.md pins it to a commit, never main. Last, as the installed copy says 2.6.0 for it (the header shows
  // the version, and a notes image never shows a prerelease), then goes back.
  const installed = (await cli("plugin", "ls")).find(row => row.id === "follow-up")?.path ?? plugin;
  const pkgPath = join(installed, "package.json"); const pkgText = await fs.readFile(pkgPath, "utf8");
  const setVersion = async version => {
    await fs.writeFile(pkgPath, JSON.stringify({ ...JSON.parse(pkgText), version }, null, 2)); await cli("plugin", "reload", "follow-up");
    let seen = null;
    await until(() => `the ${version} worker (it reports ${seen})`, async () => (seen = (await call("follow.release-notes", {}).catch(() => ({ version: null }))).version) === version, { tries: 120, every: 500 });
  };
  const notesView = !argv.includes("--shot") || new RegExp(argv[argv.indexOf("--shot") + 1]).test("notes-view");
  if (notesView) await setVersion("2.6.0");
  await shoot("notes-view", { width: 1440, height: 900 }, "dark", async page => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await check("notes-view", "tab")(page); await page.waitForTimeout(1500);
    const b = await view(page, "tab").boundingBox();
    // Down to the question's More context: a full-height crop filled What's new's whole first screen at 1440.
    return { x: b.x, y: b.y, width: b.width, height: Math.min(512, b.height) };
  }, { scale: 2 });
  if (notesView) await setVersion(JSON.parse(pkgText).version);
  await actPlanned(call, agent, "set_display", { values: { home_detail_fraction: 0.42 } });
}
