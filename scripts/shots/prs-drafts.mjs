// --only prs-drafts: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-drafts"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsDraftsShots({ shoot, call }),
};

/**
 * prs-polish (invariant 447): the pane's sections as tabs (at its top, then scrolled to Conversation with its tab picked,
 * and a tab hovered), the page's List | Stats and the files' List | Tree, at 1440, 2560, a 860 panel and a phone.
 */
/**
 * prs-drafts (invariant 485): the Pull requests list with two drafts that used to sit in Returned to you and Waiting for
 * author, a draft's page header, the PR chip on Home's Usage dashboard row (#212, a draft), and a PR link's hover
 * preview on a draft. The same shots on the code before the change are the "before" pictures.
 */
async function prsDraftsShots({ shoot, call }) {
  const { PHONE, PRS_FIXTURE, openHome } = kit;
  PRS_FIXTURE.drafts = true;
  const results = [];
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const visible = l => l.filter({ visible: true }).first();
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const facts = async (page, shot) => {
    const r = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > window.innerWidth + 1, err: /Couldn't read|Something went wrong|Plugin failed/.test(document.body.innerText),
      marks: [...document.querySelectorAll('[data-testid="follow-up-draft-mark"]')].filter(el => el.getBoundingClientRect().width > 0).length }));
    results.push({ shot, ...r, ok: !r.overflow && !r.err });
  };
  const list = async (page, vp) => { await page.setViewportSize(vp); await openHome(page); await page.goto(url()); await visible(page.getByText("Try a queue for usage writes")).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1200); };
  const SIZES = [["1440", { width: 1440, height: 900 }], ["phone", PHONE]];
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    if (size === "phone" && theme === "dark") continue;
    // Tall enough to show every section from Needs your review down to Drafts in one picture.
    const tall = { width: vp.width, height: size === "phone" ? 2600 : 1500 };
    await shoot(`prd-list-${size}-${theme}`, tall, theme, async page => { await list(page, tall); await facts(page, `prd-list-${size}-${theme}`); }, { noWide: true });
    await shoot(`prd-pane-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url({ item: "example/app#2226" }));
      await visible(page.getByText("Stream the audit export in chunks (spike)")).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
      await facts(page, `prd-pane-${size}-${theme}`);
    }, { noWide: true });
    await shoot(`prd-chip-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await visible(page.getByText("Usage dashboard", { exact: true })).waitFor({ timeout: 60_000 }); await page.evaluate(() => { const el = [...document.querySelectorAll("div,span")].find(e => e.childElementCount === 0 && e.textContent === "Usage dashboard" && e.getBoundingClientRect().left > window.innerWidth * 0.22); el?.scrollIntoView({ block: "center" }); }); await page.waitForTimeout(1200);
      await facts(page, `prd-chip-${size}-${theme}`);
    }, { noWide: true });
    if (size !== "phone") await shoot(`prd-hover-${size}-${theme}`, vp, theme, async page => {
      page.keepPointer = true; page.keepFocus = true;
      await page.setViewportSize(vp); await openHome(page); await openHomeRow(page, "Audit export streaming");
      const link = visible(page.locator('a[href="https://github.com/example/app/pull/2212"]'));
      await link.waitFor({ timeout: 60_000 });
      const preview = visible(page.locator('[data-follow-pr-preview]'));
      for (let i = 0; i < 4; i++) { await page.mouse.move(2, 2); await page.waitForTimeout(700); await link.scrollIntoViewIfNeeded(); await link.hover(); if (await preview.waitFor({ timeout: 4000 }).then(() => true, () => false)) break; }
      await page.waitForTimeout(1500);
      await facts(page, `prd-hover-${size}-${theme}`);
    }, { noWide: true });
  }
  // a-status-icon-says-what-it-is: each status icon's title, read from the DOM and drawn as the browser draws a tooltip
  // (headless Chromium draws no native tooltip), under three icons of three rows.
  const TIPS = [["Lazy-load the chart bundle", 0], ["Retry failed webhook deliveries with backoff", 1], ["Move the audit log writes off the request path", 2]];
  for (const theme of ["light", "dark"]) await shoot(`prd-tips-1440-${theme}`, { width: 1440, height: 900 }, theme, async page => {
    await list(page, { width: 1440, height: 900 });
    const drawn = await page.evaluate(tips => {
      const out = [];
      for (const [title, i] of tips) {
        const row = [...document.querySelectorAll('[role="button"][aria-label]')].find(el => el.getBoundingClientRect().width > 0 && el.getAttribute("aria-label").includes(title));
        const icon = row && [...row.querySelectorAll("[title]")].filter(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().width <= 24)[i];
        if (!icon) { out.push({ title, i, tip: null }); continue; }
        const r = icon.getBoundingClientRect(); const tip = icon.getAttribute("title");
        const box = document.createElement("div");
        box.textContent = tip;
        Object.assign(box.style, { position: "fixed", left: `${Math.min(r.left, window.innerWidth - 360)}px`, top: `${r.bottom + 6}px`, zIndex: "99999", font: "12px system-ui, sans-serif", padding: "3px 7px", background: "#fffff6", color: "#111", border: "1px solid #767676", boxShadow: "1px 2px 4px rgba(0,0,0,.25)", whiteSpace: "nowrap", pointerEvents: "none" });
        document.body.appendChild(box);
        out.push({ title, i, tip });
      }
      return out;
    }, TIPS);
    results.push({ shot: `prd-tips-1440-${theme}`, drawn, ok: drawn.every(d => !!d.tip) });
  }, { noWide: true });
  PRS_FIXTURE.drafts = false;
  console.log("prs-drafts", JSON.stringify(results));
}
