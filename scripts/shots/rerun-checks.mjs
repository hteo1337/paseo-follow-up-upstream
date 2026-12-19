// --only rerun-checks: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["rerun-checks"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot }) => rerunChecksShots({ shoot }),
};

/**
 * rerun-checks (invariant 834, rerun-failed-checks-is-one-action; Q2 of the PR actions audit): #2301 is tracked, its
 * required lint and optional docs-preview fail. The Pull requests pane (Checks: docs-preview with Add to repairs, Rerun
 * failed checks) at 1440, 2560 and 390; Home with the workspace open (its Needs-you card and PR list) and the workspace
 * PR sheet (the red line with Rerun failed checks, the optional one with Add to repairs) at 1440, 2560 and 390, light and
 * dark; then one click on the pane's Rerun (1440 light, last). Writes rerun-checks.json.
 */
async function rerunChecksShots({ shoot }) {
  const { PHONE, RC_STATES, fail, openChat, openHome, out } = kit;
  const results = [];
  const TITLE = "Add CSV exports to the invoices page";
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?param.n=${Date.now()}`;
  const visible = l => l.filter({ visible: true }).first();
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const row = page => page.locator('[data-pr-key="example/app#2301"]').first();
  const SIZES = [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["390", PHONE]];
  const openPane = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url());
    await visible(page.getByText(TITLE)).waitFor({ timeout: 60_000 });
    // The engine's read of #2301 lands the optional check on the row's next view.
    for (let i = 0; i < 20; i++) {
      await visible(row(page).getByText(TITLE)).click(); await page.waitForTimeout(1200);
      if (await page.getByText("docs-preview").filter({ visible: true }).count()) break;
      await page.waitForTimeout(2000); await page.goto(url()); await visible(page.getByText(TITLE)).waitFor({ timeout: 60_000 });
    }
    // Rerun failed checks sits beside the head's "2 checks failed" (invariant 834); the Checks fact opens to list each
    // failing optional check with Add to repairs.
    if (!(await page.getByRole("button", { name: /^Add docs-preview to the repairs/ }).filter({ visible: true }).count())) { await visible(page.getByRole("button", { name: /^Checks: / })).click().catch(() => {}); await page.waitForTimeout(500); }
    await page.waitForTimeout(600);
  };
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of SIZES) {
      await shoot(`rerun-checks-pane-${size}-${theme}`, vp, theme, async page => {
        await openPane(page, vp);
        const rerun = await page.getByRole("button", { name: "Rerun failed checks" }).filter({ visible: true }).count();
        const add = await page.getByRole("button", { name: /^Add docs-preview to the repairs/ }).filter({ visible: true }).count();
        results.push({ shot: `rerun-checks-pane-${size}-${theme}`, rerun, add, ok: rerun >= 1 && add >= 1 && !(await overflow(page)) });
      });
      await shoot(`rerun-checks-sheet-${size}-${theme}`, vp, theme, async page => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await openChat(page, "CSV exports for invoices", RC_STATES[0].prompt);
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        const pr = page.getByRole("button", { name: /^Pull request #?2301: / });
        await pr.first().waitFor({ timeout: 60_000 });
        if (vp.width !== 1440) { await page.setViewportSize(vp); await page.waitForTimeout(500); }
        // The workspace panel first: its Needs-you card's Rerun, when it carries one.
        const card = await page.getByRole("button", { name: /^Rerun failed checks on #2301/ }).filter({ visible: true }).count();
        await visible(pr).click();
        await visible(page.getByText(/Required checks failed: lint/)).waitFor({ timeout: 30_000 });
        await page.waitForTimeout(800);
        const sheet = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map(d => d.innerText).join("\n") || document.body.innerText);
        const rerun = await page.getByRole("button", { name: "Rerun failed checks on #2301" }).filter({ visible: true }).count();
        results.push({ shot: `rerun-checks-sheet-${size}-${theme}`, card, rerun, optional: /Optional check failed .*docs-preview/.test(sheet), ok: rerun >= 1 && /docs-preview/.test(sheet) && !(await overflow(page)) });
      });
    }
  }
  // Home's Needs-you send row (invariant 314): Send first, Rerun in the row's second-button slot, since #2301 is the
  // workspace's one PR with failing checks (onlyFailingPr). Records both boxes so the order is checked and boxed: on a
  // phone the send row keeps its buttons full width under the text, so Rerun wraps under Send.
  for (const [size, vp, theme] of [...SIZES.map(([s, v]) => [s, v, "light"]), ["390", PHONE, "dark"]]) {
    await shoot(`rerun-checks-home-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await openHomeRow(page, "CSV exports for invoices"); await page.waitForTimeout(2500);
      const rerunBtn = page.getByRole("button", { name: /^Rerun failed checks on #2301/ }).filter({ visible: true });
      const card = await rerunBtn.count();
      const rerunBox = card ? await rerunBtn.first().boundingBox() : null;
      const sendBtn = page.getByRole("button", { name: /^Send/ }).filter({ visible: true });
      let sendBox = null;
      for (const b of await sendBtn.all()) { const box = await b.boundingBox(); if (box && rerunBox && ((Math.abs(box.y - rerunBox.y) < 60 && box.x < rerunBox.x) || (box.y < rerunBox.y && rerunBox.y - box.y < 200))) sendBox = box; }
      // A wrapped Rerun (phones) lines up with Send: its ghost padding (14) hangs left of Send's edge.
      const wrapped = !!(sendBox && rerunBox && rerunBox.y > sendBox.y + 10);
      const aligned = !wrapped || Math.abs(rerunBox.x + 14 - sendBox.x) <= 3;
      results.push({ shot: `rerun-checks-home-${size}-${theme}`, card, sendBox, rerunBox, sendFirst: !!sendBox, wrapped, aligned, ok: card >= 1 && !!sendBox && aligned && !(await overflow(page)) });
    });
  }
  await shoot("rerun-checks-clicked-1440-light", { width: 1440, height: 900 }, "light", async page => {
    await openPane(page, { width: 1440, height: 900 });
    const button = visible(page.getByRole("button", { name: "Rerun failed checks" }));
    let text = "";
    if (await button.count()) {
      await button.click();
      for (let i = 0; i < 40; i++) { text = await page.evaluate(() => document.body.innerText); if (/Checks rerunning|Rerunning lint/.test(text)) break; await page.waitForTimeout(500); }
    }
    if (!text) text = await page.evaluate(() => document.body.innerText);
    const done = /Checks rerunning|Rerunning lint/.test(text) || (!(await button.count()) && /running/i.test(text));
    results.push({ shot: "rerun-checks-clicked-1440-light", done, ok: done && !(await overflow(page)) });
  });
  await fs.writeFile(join(out, "rerun-checks.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`rerun-checks: ${JSON.stringify(bad)}`);
}
