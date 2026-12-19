// --only prs-undo: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-undo"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsUndoShots({ shoot, call }),
};

async function prsUndoShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?param.n=${Date.now()}`;
  const visible = l => l.filter({ visible: true }).first();
  // Each shot starts from the page as seeded: auto-merge off on both rows. The shot before may still be turning it on
  // (its toast shows as the request goes out), so an off that lands first is overtaken: read the rows and repeat
  // until both say off.
  const settled = page => page.evaluate(() => [...document.querySelectorAll('[data-pr-key="example/app#2207"], [data-pr-key="example/web#334"]')].every(el => !/Auto-merge on|Turning on/.test(el.innerText)));
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page);
    for (let i = 0; ; i++) {
      await page.goto(url());
      await visible(page.getByText("Rename the billing contact field")).waitFor({ timeout: 60_000 });
      await page.waitForTimeout(600);
      if (await settled(page)) break;
      if (i === 8) throw new Error("prs-undo: auto-merge never settled off on #2207 and #334");
      await page.waitForTimeout(1500); await reset();
    }
  };
  const reset = async () => { for (const key of ["example/app#2207", "example/web#334"]) await call("follow.pr-batch", { action: "auto_merge_off", keys: [key] }).catch(() => undefined); };
  const toastText = page => page.evaluate(() => [...document.querySelectorAll("[data-testid^='follow-up-toast'], [role='alert'], [role='status']")].map(el => el.innerText).join("\n"));
  const waitToast = async (page, re) => { for (let i = 0; i < 60; i++) { const t = await toastText(page); if (re.test(t)) return t; await page.waitForTimeout(500); } return await toastText(page); };
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["390", PHONE]]) {
      const phone = size === "390";
      await shoot(`prs-undo-row-${size}-${theme}`, vp, theme, async page => {
        await reset(); await open(page, vp);
        const row = page.locator('[data-pr-key="example/app#2207"]').first();
        await row.scrollIntoViewIfNeeded();
        // A phone has no hover: Waiting on others' Auto-merge is in the row menu there (docs/prs.md, invariant 327).
        if (phone) {
          // A long press opens the row menu as a sheet (as prs-menu-phone does); its item is pressed once the sheet is in.
          const box = await row.boundingBox();
          await page.mouse.move(box.x + 120, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
          await page.waitForTimeout(700);
          await visible(page.getByRole("menuitem", { name: /^Auto-merge/ })).click();
        }
        else { await row.hover(); await visible(row.getByRole("button", { name: /^Auto-merge/ })).click(); }
        const text = await waitToast(page, /Auto-merge on for #2207/);
        const undo = await page.getByRole("button", { name: /^Undo/ }).filter({ visible: true }).count();
        results.push({ shot: `prs-undo-row-${size}-${theme}`, text, undo, ok: /Auto-merge on for #2207/.test(text) && undo >= 1 && !(await overflow(page)) });
      });
      await shoot(`prs-undo-batch-${size}-${theme}`, vp, theme, async page => {
        await reset(); await open(page, vp);
        if (phone) await visible(page.getByRole("button", { name: "Select", exact: true })).click();
        else await page.locator('[data-pr-key="example/app#2207"]').first().hover();
        for (const n of [2207, 334]) await visible(page.getByRole("checkbox", { name: `Select #${n}` })).click();
        await visible(page.getByLabel("Selection")).waitFor({ timeout: 30_000 });
        await visible(page.getByLabel("Selection").getByRole("button", { name: /^Auto-merge/ })).click();
        const text = await waitToast(page, /Auto-merge on for 2 PRs/);
        const undo = await page.getByRole("button", { name: /^Undo/ }).filter({ visible: true }).count();
        results.push({ shot: `prs-undo-batch-${size}-${theme}`, text, undo, ok: /Auto-merge on for 2 PRs/.test(text) && undo === 1 && !(await overflow(page)) });
      });
    }
  }
  await reset();
  await fs.writeFile(join(out, "prs-undo.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-undo: ${JSON.stringify(bad)}`);
}
