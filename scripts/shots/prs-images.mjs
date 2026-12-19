// --only prs-images: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-images"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsImagesShots({ shoot, call }),
};

/**
 * prs-menu (invariant 371, prs-row-menu): the Pull requests page's row menu at 1440, 2560 and 390, light and dark.
 * Desktop: hover a row (its ⋯ shows), then right-click a mine row with section others (the menu opens with Open on
 * GitHub, Copy link and the section's items); the pane on a PR in no workspace (Send to an agent in its actions row,
 * Copy stack on a stack's rail). Phone: a long-press opens the menu as a sheet. Checks each, and no sideways scroll;
 * writes prs-menu.json.
 */
/**
 * prs-images (invariant 443, every-pr-image-shows): #2210's pane on a private repository at 1440, 2560, 860 (a narrow
 * pane) and 390, light and dark: the description's before/after screenshots under its appendix, then the Conversation
 * (a review's image and a thread comment's). Checks every image draws from a data URL inside its column, at its own
 * shape, and no sideways scroll; one shot opens an image in the viewer. Writes prs-images.json.
 */
async function prsImagesShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const title = "Retry failed webhook deliveries with backoff";
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const open = async (page, vp, phone) => {
    await page.setViewportSize(vp); await openHome(page);
    if (phone) await page.goto(url({ item: "example/app#2210" }));
    else { await page.goto(url()); await visible(page.getByRole("button", { name: new RegExp(title) })).click(); }
    await visible(page.getByText("Appendix: before and after")).waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="follow-up-pr-pane"] img')].filter(i => i.src.startsWith("data:image/") && i.getBoundingClientRect().width > 0).length >= 4, null, { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(900);
  };
  const state = page => page.evaluate(() => {
    const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0) ?? document.body;
    const imgs = [...pane.querySelectorAll("img")].filter(i => i.src.startsWith("data:image/") && i.getBoundingClientRect().width > 40);
    const frames = imgs.map(i => { const f = i.parentElement.getBoundingClientRect(); const col = i.closest('[aria-label="Conversation"]') ?? pane; return { w: Math.round(f.width), h: Math.round(f.height), aspect: +(i.naturalWidth / i.naturalHeight).toFixed(2), shown: +(f.width / f.height).toFixed(2), inside: f.right <= col.getBoundingClientRect().right + 1 }; });
    return { images: imgs.length, frames, chips: [...pane.querySelectorAll('[aria-label^="Open image"]')].length, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  const sizes = [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["860", { width: 860, height: 1000 }], ["phone", PHONE]];
  for (const theme of ["light", "dark"]) {
    for (const [size, vp] of sizes) {
      const phone = size === "phone";
      for (const part of ["description", "conversation"]) {
        await shoot(`prs-images-${part}-${size}-${theme}`, vp, theme, async page => {
          await open(page, vp, phone);
          const anchor = part === "description" ? page.getByText("Appendix: before and after") : page.getByText("The empty state is cut off at the bottom:");
          await visible(anchor).evaluate(el => el.scrollIntoView({ block: "start" }));
          await page.waitForTimeout(400);
          const s = await state(page);
          results.push({ shot: `prs-images-${part}-${size}-${theme}`, ...s, ok: s.images >= 4 && s.chips === 0 && !s.overflow && s.frames.every(f => f.inside && Math.abs(f.aspect - f.shown) < 0.05)
            // A wide screenshot uses the reading column, not a thumbnail's width.
            && (size === "1440" || size === "2560" ? s.frames[0].w >= 480 : s.frames[0].w >= 200) });
        });
      }
    }
    await shoot(`prs-images-viewer-1440-${theme}`, { width: 1440, height: 900 }, theme, async page => {
      await open(page, { width: 1440, height: 900 }, false);
      await visible(page.getByRole("button", { name: /View image: Delivery list after/ })).click();
      await page.waitForTimeout(700);
    });
  }
  await fs.writeFile(join(out, "prs-images.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`prs-images: ${JSON.stringify(bad)}`);
}
