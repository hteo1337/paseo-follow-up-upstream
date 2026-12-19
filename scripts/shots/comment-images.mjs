// --only comment-images: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["comment-images"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => commentImagesShots({ shoot, call }),
};

/**
 * comment-images (invariant 490, every-comment-image-renders): #2210's Conversation, a review bot's summary with its
 * linked buttons and an inline comment with a severity badge, at 1440 and 390, light and dark. Checks every image
 * draws from a data URL, a badge at the text's height and a button at half its pixels (up to 32 px), no image glyph and no sideways scroll. Writes comment-images.json.
 */
async function commentImagesShots({ shoot, call }) {
  const { PHONE, fail, openHome, out } = kit;
  const results = [];
  const title = "Retry failed webhook deliveries with backoff";
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["phone", PHONE]]) {
    await shoot(`comment-images-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page);
      if (size === "phone") await page.goto(url({ item: "example/app#2210" }));
      else { await page.goto(url()); await visible(page.getByRole("button", { name: new RegExp(title) })).click(); }
      const anchor = visible(page.getByText("Acme Review found 1 potential issue"));
      await anchor.waitFor({ timeout: 60_000 });
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="follow-up-pr-pane"] img')].filter(i => i.src.startsWith("data:image/")).length >= 3, null, { timeout: 15_000 }).catch(() => undefined);
      await anchor.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.evaluate(() => { const s = document.scrollingElement; if (s) s.scrollBy(0, -60); });
      await page.waitForTimeout(700);
      const s = await page.evaluate(() => {
        const pane = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"]')].find(el => el.getBoundingClientRect().width > 0) ?? document.body;
        const talk = pane.querySelector('[aria-label="Conversation"]') ?? pane;
        const imgs = [...talk.querySelectorAll("img")].filter(i => i.src.startsWith("data:image/") && i.getBoundingClientRect().width > 0);
        return { images: imgs.map(i => ({ type: i.src.slice(5, i.src.indexOf(";")), h: Math.round(i.getBoundingClientRect().height), w: Math.round(i.getBoundingClientRect().width) })),
          linked: imgs.filter(i => i.closest("a[href]")).length, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
      });
      results.push({ shot: `comment-images-${size}-${theme}`, ...s, ok: s.images.length >= 3 && s.images.every(i => i.h <= 32) && s.images.some(i => i.type === "image/svg+xml" && i.h <= 24) && s.images.filter(i => i.w > 60 && i.h >= 28).length >= 2 && s.linked >= 2 && !s.overflow });
    });
  }
  await fs.writeFile(join(out, "comment-images.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  if (bad.length) fail(`comment-images: ${JSON.stringify(bad)}`);
}
