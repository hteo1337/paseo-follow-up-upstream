// --only prs-keys: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-keys"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsKeysShots({ shoot, call }),
};

/**
 * prs-keys (invariant 370, prs-keys-are-the-walk-plus-its-buttons): the Pull requests page driven from the keyboard at
 * 1440, 2560 and 390 (the phone has no keys: its range is the header's Select and taps), light and dark. Desktop: J
 * twice, then ⇧J twice (three rows selected, the cursor on the last), then S (the keys sheet, which must list M only if
 * the selection merges, and no Esc for a pane that isn't open), then Esc (the selection clears, the sheet's Esc line
 * goes), then G (the cursor on the next section's first row). Checks each step, and no sideways scroll; writes
 * prs-keys.json.
 */
async function prsKeysShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?param.n=${Date.now()}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url());
    await visible(page.getByText("Retry failed webhook deliveries with backoff")).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(600);
  };
  const state = page => page.evaluate(() => ({
    focused: document.activeElement?.getAttribute("data-pr-key") ?? null,
    focusedSection: document.activeElement?.getAttribute("data-pr-section") ?? null,
    order: [...document.querySelectorAll("[data-pr-key]")].map(el => el.getAttribute("data-pr-key")),
    selected: [...document.querySelectorAll('[role="checkbox"][aria-checked="true"]')].filter(el => el.getBoundingClientRect().width > 0).length,
    bar: document.querySelector('[aria-label="Selection"]')?.innerText ?? null,
    sheet: document.querySelector('[aria-label$="keys"][role="dialog"]')?.innerText ?? null,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  const BIG = { width: 2560, height: 1440 }; const MID = { width: 1440, height: 900 };
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of [["1440", MID], ["2560", BIG]]) {
      const name = `prs-keys-range-${size}-${theme}`;
      let after = null;
      await shoot(name, vp, theme, async page => {
        await open(page, vp);
        for (const k of ["j", "j", "Shift+J", "Shift+J"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
        await page.waitForTimeout(400);
        after = await state(page);
        const want = after.order.slice(1, 4);
        results.push({ shot: name, ...after, order: undefined, wantFocused: want[2], ok: after.focused === want[2] && after.selected === 3 && !after.overflow });
      });
      await shoot(`prs-keys-sheet-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        for (const k of ["j", "j", "Shift+J", "Shift+J", "s"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
        await page.waitForTimeout(500);
        const s = await state(page);
        const merges = /Merge \d/.test(s.bar ?? "");
        const sheetOk = !!s.sheet && /Esc/.test(s.sheet) && /Clear the selection/.test(s.sheet) && !/Close the pane/.test(s.sheet) && (/\bM\b/.test(s.sheet) === merges);
        results.push({ shot: `prs-keys-sheet-${size}-${theme}`, sheet: s.sheet, bar: s.bar, ok: sheetOk && !s.overflow });
      });
      await shoot(`prs-keys-esc-g-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        for (const k of ["j", "x", "Escape", "g"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
        await page.waitForTimeout(400);
        const s = await state(page);
        const first = s.order[0]; const firstSection = (await page.evaluate(k => document.querySelector(`[data-pr-key="${k}"]`)?.getAttribute("data-pr-section"), first));
        results.push({ shot: `prs-keys-esc-g-${size}-${theme}`, focused: s.focused, selected: s.selected, ok: s.selected === 0 && !!s.focused && s.focusedSection !== firstSection && !s.overflow });
      });
      await shoot(`prs-keys-pane-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        for (const k of ["j", "Enter", "j"]) { await page.keyboard.press(k); await page.waitForTimeout(250); }
        await visible(page.getByTestId("follow-up-pr-pane")).waitFor({ timeout: 30_000 });
        await page.waitForTimeout(800);
        const s = await state(page);
        // The pane follows the cursor: it shows the second row's title, and that row wears the cursor's mark.
        const paneTitle = await page.getByTestId("follow-up-pr-pane").first().innerText();
        const second = await page.evaluate(k => document.querySelector(`[data-pr-key="${k}"]`)?.innerText.split("\n").find(l => l.trim().length > 3) ?? "", s.order[1]);
        const marked = await page.evaluate(k => !!document.querySelector(`[data-pr-key="${k}"] [data-testid="follow-up-pr-cursor"]`), s.order[1]);
        results.push({ shot: `prs-keys-pane-${size}-${theme}`, focused: s.focused, second, marked, ok: s.focused === s.order[1] && !!second && paneTitle.includes(second) && marked && !s.overflow });
      });
    }
    await shoot(`prs-keys-range-phone-${theme}`, PHONE, theme, async page => {
      await open(page, PHONE);
      await visible(page.getByRole("button", { name: "Select", exact: true })).click();
      const boxes = page.getByRole("checkbox").filter({ visible: true });
      for (const i of [1, 2, 3]) await boxes.nth(i).click();
      await visible(page.getByLabel("Selection")).waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      const s = await state(page);
      results.push({ shot: `prs-keys-range-phone-${theme}`, selected: s.selected, ok: s.selected === 3 && !s.overflow });
    });
  }
  await fs.writeFile(join(out, "prs-keys.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-keys: ${JSON.stringify(bad)}`);
}
