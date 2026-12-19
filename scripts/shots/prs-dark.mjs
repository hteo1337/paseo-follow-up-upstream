// --only prs-dark: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-dark"],
  review: true,
  traits: ["pr-stats", "prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsDarkShots({ shoot, call }),
};

/**
 * prs-dark (invariant 487): the PR list in dark at 1440 and 2560 and on a phone, one PR open beside it, the list in
 * light (unchanged), and Home in dark, for the row dividers on Paseo 0.21's translucent border (HARNESS_PASEO=0.16).
 */
async function prsDarkShots({ shoot, call }) {
  const { PHONE, PRS_UNREAD, openHome } = kit;
  const url = (params = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`param.${k}`, v])), "param.n": String(Date.now()) })}`;
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) if (!PRS_UNREAD.includes(p.number)) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const list = async (page, vp, params = {}) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url(params));
    await page.getByText("Retry failed webhook deliveries with backoff").filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1200);
  };
  const border = async page => page.evaluate(() => [...document.querySelectorAll("div")].map(d => getComputedStyle(d).borderTopColor).filter(c => c && c !== "rgba(0, 0, 0, 0)" && c !== "rgb(0, 0, 0)").reduce((m, c) => (m[c] = (m[c] ?? 0) + 1, m), {}));
  const results = [];
  const W1440 = { width: 1440, height: 900 }, W2560 = { width: 2560, height: 1440 };
  for (const [name, vp, theme, params] of [["list-1440-dark", W1440, "dark"], ["list-2560-dark", W2560, "dark"], ["list-phone-dark", PHONE, "dark"], ["open-1440-dark", W1440, "dark", { item: "example/app#2201" }], ["list-1440-light", W1440, "light"], ["open-1440-light", W1440, "light", { item: "example/app#2201" }]]) {
    await shoot(`prs-dark-${name}`, vp, theme, async page => {
      if (vp === PHONE && params) return;
      await list(page, vp, params);
      if (params?.item) await page.waitForTimeout(1500);
      results.push({ shot: name, borders: await border(page) });
    });
  }
  await shoot("prs-dark-home-1440-dark", W1440, "dark", async page => { await page.setViewportSize(W1440); await openHome(page); await page.waitForTimeout(1500); });
  await shoot("prs-dark-home-1440-light", W1440, "light", async page => { await page.setViewportSize(W1440); await openHome(page); await page.waitForTimeout(1500); });
  console.log("prs-dark", JSON.stringify(results));
}
