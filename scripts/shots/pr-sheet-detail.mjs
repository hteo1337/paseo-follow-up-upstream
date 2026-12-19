// --only pr-sheet-detail: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["pr-sheet-detail"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, billing }) => prSheetDetailShots({ shoot, billing }),
};

/**
 * pr-sheet-detail (invariant 377, one-pr-detail): the workspace view's PR sheet for #142 at 1440, 2560 and 390, light
 * and dark, with its description, conversation and files (the Pull requests page's detail) under the workspace's facts
 * and merge controls. Checks no sideways scroll and, unless --pr-sheet-before, the description shown; writes
 * pr-sheet-detail.json. On main's code (--pr-sheet-before) it shoots the same sheet as it was.
 */
async function prSheetDetailShots({ shoot, billing }) {
  const { PHONE, argv, fail, openChat, out } = kit;
  const before = argv.includes("--pr-sheet-before");
  const results = [];
  const BIG = { width: 2560, height: 1440 }; const MID = { width: 1440, height: 900 };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["1440", MID], ["2560", BIG], ["phone", PHONE]]) {
    const name = `pr-sheet-detail-${size}-${theme}`;
    await shoot(name, vp, theme, async page => {
      await page.setViewportSize(MID);
      await openChat(page, "Billing retries", billing.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.getByRole("button", { name: /^Pull request #?142: / }).first().waitFor();
      if (vp !== MID) { await page.setViewportSize(vp); await page.waitForTimeout(500); }
      await page.getByRole("button", { name: /^Pull request #?142: / }).filter({ visible: true }).first().click();
      await page.getByText("Pull request #142").filter({ visible: true }).first().waitFor();
      if (!before) await page.getByText(/Soft declines/).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(900);
      const s = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > window.innerWidth + 1, text: document.body.innerText,
        sheet: [...document.querySelectorAll('[role="dialog"]')].map(d => d.innerText).find(t => t.includes("Soft declines")) ?? document.body.innerText }));
      // One place per fact: Linked and Assignees from the detail, no second Checks or Reviewers block.
      const linked = s.sheet.includes("Retries hammer a card") && s.sheet.includes("Rin Park");
      const repeated = /^(CHECKS|REVIEWERS)$/im.test(s.sheet) || /\bView all\b/.test(s.sheet);
      results.push({ shot: name, overflow: s.overflow, description: s.text.includes("Soft declines"), conversation: s.text.includes("Should a card_declined retry"), files: s.text.includes("dunning.ts"), linked, repeated,
        ok: !s.overflow && (before || (s.text.includes("Soft declines") && s.text.includes("dunning.ts") && linked && !repeated)) });
    });
  }
  await fs.writeFile(join(out, "pr-sheet-detail.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`pr-sheet-detail: ${JSON.stringify(bad)}`);
}
