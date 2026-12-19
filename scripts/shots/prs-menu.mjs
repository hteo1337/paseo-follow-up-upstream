// --only prs-menu: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-menu"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsMenuShots({ shoot, call }),
};

async function prsMenuShots({ shoot, call }) {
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
  // The row to open the menu on: one of the developer's own with section others (No reviewers yet, Ready, Waiting).
  const pick = page => page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0);
    const pref = ["noreviewers", "ready", "waiting"];
    for (const sec of pref) { const r = rows.find(el => el.getAttribute("data-pr-section") === sec); if (r) return r.getAttribute("data-pr-key"); }
    return rows[0]?.getAttribute("data-pr-key") ?? null;
  });
  const menuText = page => page.evaluate(() => [...document.querySelectorAll('[role="menu"]')].map(m => m.innerText).join("\n"));
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const BIG = { width: 2560, height: 1440 }; const MID = { width: 1440, height: 900 };
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of [["1440", MID], ["2560", BIG]]) {
      await shoot(`prs-menu-row-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        const key = await pick(page);
        const row = page.locator(`[data-pr-key="${key}"]`).first();
        await row.hover(); await page.waitForTimeout(250);
        const dots = await page.getByRole("button", { name: /^More for / }).filter({ visible: true }).count();
        await row.click({ button: "right", position: { x: 260, y: 20 } });
        await page.waitForTimeout(500);
        const text = await menuText(page);
        results.push({ shot: `prs-menu-row-${size}-${theme}`, key, dots, text, ok: dots >= 1 && /Open on GitHub/.test(text) && /Copy link/.test(text) && !(await overflow(page)) });
      });
      await shoot(`prs-menu-pane-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        // The fixture's stack of three (#2221 sits in its middle), so the rail and its Copy stack show beside Send to an agent.
        const key = "example/app#2221";
        await page.locator(`[data-pr-key="${key}"]`).first().click({ position: { x: 260, y: 20 } });
        await visible(page.getByTestId("follow-up-pr-pane")).waitFor({ timeout: 30_000 });
        await page.waitForTimeout(1200);
        const pane = page.getByTestId("follow-up-pr-pane").first();
        const send = await pane.getByRole("button", { name: /Send to an agent|Open workspace/ }).count();
        const copy = await pane.getByRole("button", { name: "Copy stack" }).waitFor({ timeout: 10_000 }).then(() => pane.getByRole("button", { name: "Copy stack" }).count(), () => 0);
        results.push({ shot: `prs-menu-pane-${size}-${theme}`, key, send, copy, ok: send >= 1 && copy >= 1 && !(await overflow(page)) });
      });
    }
    await shoot(`prs-menu-phone-${theme}`, PHONE, theme, async page => {
      await open(page, PHONE);
      const key = await pick(page);
      const target = page.locator(`[data-pr-key="${key}"]`).first();
      await target.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
      const box = await target.boundingBox();
      await page.mouse.move(box.x + 120, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
      await page.waitForTimeout(700);
      const text = await menuText(page);
      results.push({ shot: `prs-menu-phone-${theme}`, key, text, ok: /Open on GitHub/.test(text) && /Copy link/.test(text) && !(await overflow(page)) });
    });
  }
  await fs.writeFile(join(out, "prs-menu.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-menu: ${JSON.stringify(bad)}`);
}
