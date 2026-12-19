// --only prs-markdown: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-markdown"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsMarkdownShots({ shoot, call }),
};

/**
 * prs-markdown (invariant 374, pr-bodies-read-githubs-markdown): #2205's pane, whose description holds a table, a task
 * list and a <details>, at 1440, 2560 and 390, light and dark, with the fold closed and then opened. Checks no raw marks
 * (pipes, delimiter rows, [x], tags), the read-only boxes, the fold's words only once opened, and no sideways scroll;
 * writes prs-markdown.json.
 */
async function prsMarkdownShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const title = "Cache the plan lookup per request";
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const open = async (page, vp, phone) => {
    await page.setViewportSize(vp); await openHome(page);
    if (phone) await page.goto(url({ item: "example/app#2205" }));
    else {
      await page.goto(url());
      await visible(page.getByRole("button", { name: new RegExp(title) })).click();
    }
    await visible(page.getByText("Query log, before and after")).waitFor({ timeout: 60_000 });
    // The description's image loads after the text (follow.pr-image): wait until it draws in place of its link.
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="follow-up-pr-pane"] img')].some(i => i.src.startsWith("data:image/") && i.getBoundingClientRect().width > 0), null, { timeout: 10_000 }).catch(() => undefined);
    await page.waitForTimeout(900);
  };
  const state = page => page.evaluate(() => {
    const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0) ?? document.body;
    return { text: pane.innerText, boxes: [...pane.querySelectorAll('[role="checkbox"][aria-disabled="true"]')].map(b => b.getAttribute("aria-checked")),
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      stacked: [...pane.querySelectorAll('[aria-label^="Row "]')].filter(el => el.getBoundingClientRect().width > 0).length };
  });
  const raw = t => /\|\s*:?-{3}|\[[ x]\]|<\/?(details|summary)\b|<!--/.test(t);
  const BIG = { width: 2560, height: 1440 }; const MID = { width: 1440, height: 900 };
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of [["1440", MID], ["2560", BIG], ["phone", PHONE]]) {
      const phone = size === "phone";
      const table = page => page.getByLabel(/^Table, 4 columns/).filter({ visible: true }).first();
      await shoot(`prs-markdown-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp, phone);
        await table(page).evaluate(el => el.scrollIntoView({ block: "start" }));
        await page.waitForTimeout(400);
        const s = await state(page);
        results.push({ shot: `prs-markdown-${size}-${theme}`, ...s, text: undefined, ok: !raw(s.text) && s.boxes.join() === "true,true,false" && !s.text.includes("14 plan queries")
          && s.text.includes("182 ms") && !s.overflow && (phone ? s.stacked >= 3 : s.stacked === 0) });
      });
      await shoot(`prs-markdown-open-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp, phone);
        const fold = visible(page.getByRole("button", { name: "Query log, before and after" }));
        await fold.click(); await page.waitForTimeout(500);
        await fold.evaluate(el => el.scrollIntoView({ block: "center" }));
        await page.waitForTimeout(300);
        const s = await state(page);
        results.push({ shot: `prs-markdown-open-${size}-${theme}`, ...s, text: undefined, ok: !raw(s.text) && s.text.includes("14 plan queries") && s.text.includes("drop the same way") && !s.overflow });
      });
    }
  }
  await fs.writeFile(join(out, "prs-markdown.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-markdown: ${JSON.stringify(bad)}`);
}
