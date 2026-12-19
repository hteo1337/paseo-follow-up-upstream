// --only prs-files-tree: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-files-tree"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, billing }) => prsFilesTreeShots({ shoot, billing }),
};

/**
 * prs-files-tree (invariant 434, pr-files-tree-and-highlight): #2201's 14 files on the Pull requests page as a tree and
 * as a filtered list, src/audit/writer.ts open with its colours and changed words, at 390, 1440, 1920 and 2560, light
 * and dark; and #142's files as a tree in the workspace PR sheet opened from the side panel (1440). Times each file's
 * first open (the click to the patch drawn) and checks no sideways scroll, the tree's folder rows and coloured runs;
 * writes prs-files-tree.json. The switch is optional, so the same flow times main's code.
 */
async function prsFilesTreeShots({ shoot, billing }) {
  const { PHONE, fail, openChat, openHome, out } = kit;
  const results = [];
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const SIZES = [["phone", PHONE], ["1440", { width: 1440, height: 900 }], ["1920", { width: 1920, height: 1080 }], ["2560", { width: 2560, height: 1440 }]];
  const pick = async (page, view) => { const r = visible(page.getByRole("radio", { name: view === "tree" ? "Tree" : "List", exact: true })); if (await r.count()) { await r.click(); await page.waitForTimeout(300); } };
  const timedOpen = async (page, name) => {
    const row = visible(page.getByRole("button", { name }));
    await row.evaluate(el => el.scrollIntoView({ block: "center" }));
    const t0 = Date.now();
    await row.click();
    await visible(page.getByTestId("follow-up-pr-patch")).waitFor({ timeout: 60_000 });
    return Date.now() - t0;
  };
  const facts = page => page.evaluate(() => {
    const patch = [...document.querySelectorAll('[data-testid="follow-up-pr-patch"]')].find(e => e.getBoundingClientRect().width > 0);
    const colours = patch ? new Set([...patch.querySelectorAll("span, div")].map(e => getComputedStyle(e).color)).size : 0;
    return { overflow: document.documentElement.scrollWidth > window.innerWidth + 1, folders: [...document.querySelectorAll('[aria-label^="Folder "]')].filter(e => e.getBoundingClientRect().width > 0).length, colours };
  });
  const filesTop = async page => {
    const files = visible(page.getByTestId("follow-up-pr-files"));
    await files.evaluate(el => el.scrollIntoView({ block: "start" }));
    // The held anchor line covers the top; the jump lands the heading under it.
    const jump = visible(page.getByRole("link", { name: /^Files, / }));
    if (await jump.count()) await jump.click();
    await page.waitForTimeout(500);
  };
  const openPr = async (page, vp) => {
    await page.setViewportSize(vp);
    await openHome(page);
    if (vp === PHONE) { await page.goto(url({ item: "example/app#2201" })); }
    else {
      await page.goto(url());
      await visible(page.getByText("Move the audit log writes off the request path")).waitFor({ timeout: 60_000 });
      await visible(page.getByRole("button", { name: /Move the audit log writes off the request path/ })).click();
    }
    await visible(page.getByTestId("follow-up-pr-files")).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(500);
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    const tree = `prs-files-tree-${size}-${theme}`;
    await shoot(tree, vp, theme, async page => {
      await openPr(page, vp);
      await pick(page, "tree");
      await filesTop(page);
      // A phone shows the switch, the filter and the tree; its list shot opens a file.
      const openMs = vp === PHONE ? null : await timedOpen(page, /^src\/audit\/writer\.ts, modified/);
      await filesTop(page);
      await page.waitForTimeout(400);
      results.push({ shot: tree, openMs, ...await facts(page) });
    }, { noWide: true });
    const list = `prs-files-list-${size}-${theme}`;
    await shoot(list, vp, theme, async page => {
      await openPr(page, vp);
      await pick(page, "list");
      const filter = visible(page.getByRole("textbox", { name: /Filter files|Filter/ }));
      if (await filter.count()) { await filter.fill("src/audit"); await page.waitForTimeout(300); }
      await filesTop(page);
      const openMs = await timedOpen(page, /^src\/audit\/flush\.ts, modified/);
      await filesTop(page);
      await page.waitForTimeout(400);
      results.push({ shot: list, openMs, ...await facts(page) });
    }, { noWide: true });
  }
  for (const theme of ["light", "dark"]) {
    const name = `prs-files-panel-${theme}`;
    const MID = { width: 1440, height: 900 };
    await shoot(name, MID, theme, async page => {
      await page.setViewportSize(MID);
      await openChat(page, "Billing retries", billing.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.getByRole("button", { name: /^Pull request #?142: / }).filter({ visible: true }).first().click();
      const files = visible(page.getByTestId("follow-up-pr-files"));
      await files.waitFor({ timeout: 60_000 });
      await pick(page, "tree");
      const openMs = await timedOpen(page, /^src\/billing\/retry\.ts, modified/);
      await files.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(600);
      results.push({ shot: name, openMs, ...await facts(page) });
    }, { noWide: true });
  }
  await fs.writeFile(join(out, "prs-files-tree.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => r.overflow);
  if (bad.length) fail(`prs-files-tree: ${JSON.stringify(bad)}`);
}
