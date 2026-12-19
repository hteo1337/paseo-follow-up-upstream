// --only prs-parity: the Pull requests pane offers what the panels offer (invariant 927,
// pr-page-offers-what-the-panels-offer). The pane's head with the row's ⋯ menu open, and the reviewer picker opened by
// Pick others… starting with the suggested people. 1440, 2560 and a phone, light and dark. Runs on main too (the
// before shots: no ⋯ in the pane, an empty picker). Writes prs-parity.json with each changed element's box.
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-parity"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsParityShots({ shoot, call }),
};

async function prsParityShots({ shoot, call }) {
  const { PHONE, PRS_FIXTURE, openHome, out } = kit;
  const results = [];
  PRS_FIXTURE.reviewers = true;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const TITLE = "Validate webhook URLs on save";
  const KEY = "example/app#2224";
  const open = async (page, vp, phone) => {
    await page.setViewportSize(vp); await openHome(page);
    await page.goto(url(phone ? { item: KEY } : {}));
    await visible(page.getByText(TITLE)).waitFor({ timeout: 60_000 });
    if (!phone) { await visible(page.getByRole("button", { name: new RegExp(TITLE) })).click(); }
    await page.waitForTimeout(1200);
  };
  const box = async l => (await l.count()) ? await l.first().boundingBox() : null;
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["390", PHONE]]) {
    const phone = size === "390";
    await shoot(`prs-parity-menu-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, phone);
      const scope = phone ? page : page.getByTestId("follow-up-pr-pane").first();
      const dots = scope.getByRole("button", { name: "More for #2224" }).filter({ visible: true });
      const dotsBox = await box(dots);
      if (dotsBox) { await dots.first().click(); await page.waitForTimeout(600); }
      const menu = page.locator('[role="menu"]').filter({ visible: true });
      results.push({ shot: `prs-parity-menu-${size}-${theme}`, dots: dotsBox, menu: await box(menu), text: (await menu.count()) ? await menu.first().innerText() : null, overflow: await overflow(page) });
    });
    await shoot(`prs-parity-picker-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp, phone);
      const others = page.getByRole("button", { name: /Pick others/ }).filter({ visible: true });
      if (await others.count()) { await others.first().click(); await page.waitForTimeout(800); }
      else {
        // A phone's dock leaves Pick others… to the ⋯ menu, where it is Pick reviewers….
        await visible(page.getByRole("button", { name: "More for #2224" })).click(); await page.waitForTimeout(1500);
        // The sheet slides in: press the item once it has settled, then wait for the sheet to go.
        const item = visible(page.getByRole("menuitem", { name: /Pick reviewers…/ }));
        await item.click();
        await page.locator('[role="menu"]').filter({ visible: true }).first().waitFor({ state: "detached", timeout: 5_000 }).catch(() => item.evaluate(el => el.click()).catch(() => undefined));
        await page.waitForTimeout(1200);
      }
      const picker = page.getByLabel("Pick reviewers for this PR", { exact: true }).filter({ visible: true });
      if (await picker.count()) await picker.first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const checked = await page.getByRole("checkbox", { checked: true }).filter({ visible: true }).count();
      const dockText = phone ? await page.evaluate(() => [...document.querySelectorAll('[role="button"]')].filter(b => b.getBoundingClientRect().top > window.innerHeight - 120).map(b => b.innerText.trim())) : null;
      const remember = page.getByRole("switch", { name: /^Remember/ }).filter({ visible: true });
      results.push({ shot: `prs-parity-picker-${size}-${theme}`, dock: dockText, picker: await box(picker), remember: await box(remember), rememberText: (await remember.count()) ? await remember.first().getAttribute("aria-label") ?? await remember.first().innerText() : null, checked, text: (await picker.count()) ? await picker.first().innerText() : null, overflow: await overflow(page) });
    });
  }
  PRS_FIXTURE.reviewers = false;
  await call("follow.pr-inbox", { fresh: true });
  await fs.writeFile(join(out, "prs-parity.json"), JSON.stringify(results, null, 2));
}
