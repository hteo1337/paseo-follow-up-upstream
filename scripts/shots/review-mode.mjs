// --only review-mode: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["review-mode"],
  review: true,
  traits: ["reviewer-ravi"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => reviewModeShots({ shoot, call }),
};

async function reviewModeShots({ shoot: shootAny, call }) {
  const { DESKTOP, PHONE, REVIEW_MODE_STATES, openChat, openHome, openSettingsAt, out } = kit;
  // Paseo 0.19 asks "Allow plugin in this app?" before a plugin's screen; the harness trusts it up front.
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  // The Needs-you reviewers row with its quiet link, then the undo bar after it; the Settings fold with the Review menu
  // open on a No review repository. Desktop and phone, light and dark. Each shot puts example/app back to Team review.
  const title = REVIEW_MODE_STATES[0].title;
  const team = () => call("follow.set-pr-workflow", { repo: "example/app", review: null });
  const link = page => page.getByRole("button", { name: "Let the agent merge in example/app" }).filter({ visible: true }).first();
  const row = async (page, vp) => { await openHome(page); if (vp) await page.setViewportSize(vp); await openHomeRow(page, title); await link(page).waitFor(); };
  // Settings: example/app's workflow picker, moved to Agent merges by the link ("Picked here").
  const fold = async (page, vp) => {
    await page.setViewportSize(vp);
    await openSettingsAt(page, "following", vp);
    const row = page.getByText(/^Picked here · ships with/).filter({ visible: true }).first();
    await row.waitFor();
    await row.evaluate(el => el.scrollIntoView({ block: "center" }));
    // Only Follow-up's own pane: the host settings sidebar beside it names the machine.
    return vp.width >= 768 ? { x: 400, y: 0, width: vp.width - 400, height: vp.height } : undefined;
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    await team();
    await shoot(`rm-row-${size}-${theme}`, vp, theme, page => row(page, vp));
    // The workspace panel (phone: the flag pill's sheet, the same Needs-you list): one reviewers ask, naming Ravi, count 1.
    await shoot(`rm-panel-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(DESKTOP); await openChat(page, title, REVIEW_MODE_STATES[0].prompt);
      if (size === "phone") { await page.setViewportSize(PHONE); await page.getByRole("button", { name: /^Follow-up · / }).last().click(); }
      else await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await link(page).waitFor();
    });
    // The undo bar lasts 10 s and settle() can take longer, so the drive captures it itself (rm-toast: the ask gone from
    // Needs you, the header and Home at once). Then it taps Undo, waits for the bar to leave and the ask to come back
    // (the inbox forgets the withdrawn reviewers key; the daemon re-asks on its next tick), and the shot is rm-undo.
    await shoot(`rm-undo-${size}-${theme}`, vp, theme, async page => {
      await row(page, vp); await link(page).click();
      const bar = page.getByText("example/app: no review. The agent merges its own PRs once checks pass.").filter({ visible: true }).first();
      await bar.waitFor();
      await link(page).waitFor({ state: "hidden", timeout: 5000 });
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
      await fs.writeFile(join(out, `follow-up-rm-toast-${size}-${theme}.png`), await page.screenshot({ animations: "disabled", caret: "hide" }));
      await page.getByRole("button", { name: /^Undo\b.*: example\/app: no review/ }).filter({ visible: true }).first().click();
      await bar.waitFor({ state: "hidden", timeout: 15000 });
      await link(page).waitFor({ timeout: 60000 });
      await page.getByText("Add reviewers to #246: Ravi").filter({ visible: true }).first().waitFor({ timeout: 60000 });
    });
    await team();
    await call("follow.set-pr-workflow", { repo: "example/app", review: "none" });
    await shoot(`rm-settings-${size}-${theme}`, { width: vp.width, height: size === "phone" ? 1100 : 1000 }, theme, page => fold(page, { width: vp.width, height: size === "phone" ? 1100 : 1000 }));
  }
  await team();
}
