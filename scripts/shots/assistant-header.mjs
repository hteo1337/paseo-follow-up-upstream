// --only assistant-header: Paseo's header over the Assistant's workspace (invariant 350, the-assistant-is-never-the-overseer).
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["assistant-header"],
  review: true,
  traits: ["overseer-provider"],
  init: k => { kit = k; },
  run: ({ shoot, call, out }) => assistantHeaderShots({ shoot, call, out }),
};

/**
 * The Assistant's workspace opened full from Home (`--only assistant-header`): Paseo's header shows the workspace title
 * and, beside it, the project's name. Before 2.9 the project had no label, so Paseo showed its folder (`overseer-home`);
 * now the project is labelled "Assistant" and Paseo shows the title once. Desktop, light and dark. Writes
 * `assistant-header.json` with each shot's header words and their boxes (CSS px) for the red boxes. Fails on a header
 * that still says "overseer" only with `--expect-clean`, so the same scene renders the before on an older build; a header
 * that never shows fails always.
 */
async function assistantHeaderShots({ shoot, call, out }) {
  const { openHome, DESKTOP } = kit;
  const visible = l => l.filter({ visible: true }).first();
  await call("follow.overseer-start", {});
  // The worker labels the project on start; give the daemon's workspace update a moment to reach the app.
  await new Promise(r => setTimeout(r, 3000));
  const results = [];
  const vp = { ...DESKTOP };
  for (const theme of ["light", "dark"]) {
    await shoot(`ah-header-desktop-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp);
      await openHome(page);
      await visible(page.getByRole("button", { name: "Open full" })).click({ timeout: 60_000 });
      // Paseo's header over the Assistant's workspace: its title in the top bar. A missing header is a failure, never
      // a clean pass (a navigation that never lands would otherwise read as "no overseer").
      await page.waitForFunction(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          if (n.textContent?.trim() === "Assistant" && el?.offsetParent && el.getBoundingClientRect().top < 30) return true;
        }
        return false;
      }, null, { timeout: 60_000 });
      await page.waitForTimeout(2500);
      await page.mouse.move(vp.width - 5, vp.height - 5);
      const words = await page.evaluate(() => {
        const out = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = n.textContent?.trim() ?? "";
          if (!/assistant|overseer/i.test(t) || t.length > 40) continue;
          const el = n.parentElement; if (!el || !el.offsetParent) continue;
          const b = el.getBoundingClientRect();
          if (b.top > 90 || b.width === 0) continue;
          out.push({ text: t, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) });
        }
        return out;
      });
      results.push({ shot: `ah-header-desktop-${theme}`, header: words.some(w => w.text === "Assistant" && w.y < 30), words, overseer: words.some(w => /overseer/i.test(w.text)) });
    }, { noWide: true });
  }
  await fs.writeFile(join(out, "assistant-header.json"), JSON.stringify(results, null, 2));
  const missing = results.filter(r => !r.header);
  if (missing.length) throw new Error(`Paseo's header over the Assistant never showed: ${JSON.stringify(missing)}`);
  if (process.argv.includes("--expect-clean") && results.some(r => r.overseer)) throw new Error(`Paseo's header still says overseer: ${JSON.stringify(results)}`);
}
