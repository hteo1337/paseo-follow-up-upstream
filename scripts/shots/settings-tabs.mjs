// --only settings-tabs: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["settings-tabs"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, out }) => settingsTabsShots({ shoot, out }),
};

async function settingsTabsShots({ shoot, out }) {
  const { DESKTOP, PHONE, SETTINGS_SCREENS, SETTINGS_TITLES, failures, log, nativeSettingsTabs, openHome, openSettingsAt } = kit;
  const checks = [];
  const check = (name, okay, detail = {}) => { checks.push({ name, ok: !!okay, ...detail }); if (!okay) failures.push(`settings-tabs: ${name}`); log(`settings-tabs check ${okay ? "ok" : "FAILED"}: ${name} ${JSON.stringify(detail)}`); };
  const shape = page => page.evaluate(() => ({
    native: [...document.querySelectorAll('[data-testid^="plugin-settings-tab-"]')].filter(e => e.offsetParent).map(e => e.textContent.trim()),
    inner: [...document.querySelectorAll('[role="tablist"] [role="tab"]')].filter(e => e.offsetParent).map(e => e.textContent.trim()),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  const selected = page => page.evaluate(() => {
    const native = [...document.querySelectorAll('[data-testid^="plugin-settings-tab-"]')].find(e => e.offsetParent && (e.getAttribute("aria-selected") === "true" || e.getAttribute("aria-checked") === "true" || e.closest("[aria-selected=true]")));
    const inner = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].find(e => e.offsetParent);
    return (native ?? inner)?.textContent.trim() ?? null;
  });
  const order = Object.values(SETTINGS_TITLES);
  // 0.16+: from Paseo's plugin page's left edge ("Back to plugins"), so its tabs show whole; 0.15: Follow-up's pane.
  const settingsClip = async (page, vp) => {
    // Wait for the page: a missing anchor fails the shot rather than cropping at a guess.
    const back = nativeSettingsTabs ? await page.getByText("Back to plugins").filter({ visible: true }).first().boundingBox({ timeout: 15000 }) : null;
    if (nativeSettingsTabs && !back) throw new Error("settings-tabs: no \"Back to plugins\" to crop from");
    const x = back ? Math.max(0, Math.floor(back.x) - 32) : 400;
    return { x, y: 0, width: vp.width - x, height: vp.height };
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) for (const category of Object.keys(SETTINGS_SCREENS)) {
    await shoot(`st-${category}-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp);
      await openSettingsAt(page, category, vp);
      await page.waitForTimeout(800);
      const got = await shape(page);
      if (nativeSettingsTabs) {
        check(`${size} ${theme} ${category}: Paseo's tabs are the ${order.length} categories in order`, JSON.stringify(got.native) === JSON.stringify(order), got);
        check(`${size} ${theme} ${category}: Follow-up draws no tabs of its own`, got.inner.length === 0, got);
      } else if (vp.width >= 768) check(`${size} ${theme} ${category}: 0.15 keeps Follow-up's own tabs`, JSON.stringify(got.inner) === JSON.stringify(order), got);
      check(`${size} ${theme} ${category}: no horizontal page scroll`, !got.overflowX, got);
      // Only Follow-up's settings: the host settings sidebar beside it names the machine.
      return vp.width >= 768 ? await settingsClip(page, vp) : undefined;
    });
  }
  // Links into settings: the version mark on Home opens General, ⌘K reopens the last category (Reviewers here).
  await shoot("st-links-check", DESKTOP, "dark", async page => {
    await openSettingsAt(page, "reviewers", DESKTOP); await page.waitForTimeout(800);
    await openHome(page);
    await page.getByRole("button", { name: /^Follow-up version / }).filter({ visible: true }).first().click();
    await page.waitForTimeout(1500);
    check("the version mark opens General", /\/plugins\/follow-up\/projects$/.test(new URL(page.url()).pathname) && (!nativeSettingsTabs || await selected(page) === "General"), { url: new URL(page.url()).pathname, selected: await selected(page) });
    await openSettingsAt(page, "reviewers", DESKTOP); await page.waitForTimeout(800);
    await openHome(page);
    await page.keyboard.press("Control+k"); await page.waitForTimeout(400);
    await page.keyboard.type("Follow-up: settings"); await page.waitForTimeout(500); await page.keyboard.press("Enter"); await page.waitForTimeout(1500);
    const path = new URL(page.url()).pathname;
    check("⌘K Follow-up: settings reopens Reviewers", nativeSettingsTabs ? path.endsWith("/plugins/follow-up/reviewers") : await page.getByRole("tab", { name: /^Reviewers/, selected: true }).filter({ visible: true }).count() > 0, { url: path, selected: await selected(page) });
    return settingsClip(page, DESKTOP);
  });
  await fs.writeFile(join(out, "settings-tabs.json"), JSON.stringify(checks, null, 2));
  log(`settings-tabs: ${checks.filter(c => c.ok).length}/${checks.length} checks passed`);
}
