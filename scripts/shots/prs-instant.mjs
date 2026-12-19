// --only prs-instant: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-instant"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, cli, out }) => prsInstantShots({ shoot, call, cli, out }),
};

async function prsInstantShots({ shoot, call, cli, out }) {
  const { DESKTOP, openHome } = kit;
  const results = [];
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ "param.n": String(Date.now()) })}`;
  const first = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of first.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  await call("follow.pr-inbox", { wait: true });
  kit.PRS_SLOW_MS = 20_000;
  await new Promise(r => setTimeout(r, 1500));
  await cli("plugin", "reload", "follow-up");
  for (let i = 0; i < 60; i++) { try { await call("follow.pr-sections", {}); break; } catch { await new Promise(r => setTimeout(r, 500)); } }
  const title = first.prs?.[0]?.title ?? "";
  await shoot("prs-instant-desktop-light", DESKTOP, "light", async page => {
    await page.setViewportSize(DESKTOP);
    await openHome(page);
    const t0 = Date.now();
    await page.goto(url());
    await page.getByText(/^(Updated .* ago|Not read yet)/).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    const shown = await page.getByText(title, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 4000 }).then(() => Date.now() - t0, () => null);
    await page.waitForTimeout(1200);
    const text = await page.evaluate(() => document.body.innerText);
    results.push({ shot: "prs-instant-desktop-light", rowsMs: shown, rowsShown: shown !== null, notReadYet: /Not read yet/.test(text), updated: (/Updated [^\n·]* ago/.exec(text) ?? [null])[0] });
  });
  kit.PRS_SLOW_MS = 0;
  await fs.writeFile(join(out, "prs-instant.json"), JSON.stringify(results, null, 2));
}
