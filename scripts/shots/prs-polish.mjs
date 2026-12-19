// --only prs-polish: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-polish"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsPolishShots({ shoot, call }),
};

async function prsPolishShots({ shoot, call }) {
  const { PHONE, openHome } = kit;
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const results = [];
  const SIZES = [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }], ["860", { width: 860, height: 900 }], ["phone", PHONE]];
  // Before invariant 447 the sections were links on a "Jump to" line; the same shots work on both.
  const tabs = page => page.locator('[role="tab"], [aria-label="Jump to"] [role="link"]').filter({ hasText: /^(Description|Conversation|Files)/ }).filter({ visible: true });
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url({ item: "example/app#2201" }));
    await tabs(page).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    await shoot(`prs-polish-top-${size}-${theme}`, vp, theme, async page => { await open(page, vp); });
    await shoot(`prs-polish-conversation-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp); await tabs(page).filter({ hasText: /^Conversation/ }).first().click(); await page.waitForTimeout(1800);
      const picked = await page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: /^(Description|Conversation|Files)/ }).filter({ visible: true }).allInnerTexts();
      results.push({ shot: `prs-polish-conversation-${size}-${theme}`, picked, ok: picked.length === 1 && /^Conversation/.test(picked[0]) });
    });
    await shoot(`prs-polish-stack-${size}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(vp); await openHome(page); await page.goto(url({ item: "example/app#2221" }));
      await page.locator('[aria-label="Stack"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
    });
    if (size !== "phone") await shoot(`prs-polish-hover-${size}-${theme}`, vp, theme, async page => {
      await open(page, vp); await tabs(page).filter({ hasText: /^Files/ }).first().hover(); await page.waitForTimeout(500);
    });
  }
  console.log("prs-polish", JSON.stringify(results));
}
