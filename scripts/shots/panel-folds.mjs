// --only panel-folds: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["panel-folds"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot }) => panelFoldShots({ shoot }),
};

/**
 * Every panel section folds (`--only panel-folds`, panel-sections-fold): one workspace's panel with every section
 * open (also from the top), every one folded, and a mix, desktop light and dark, and the phone (larger view) dark.
 * Every fold arrow has one size, color and place. Enter folds and opens
 * a header, and a fold survives a reload. Folds are set by the header buttons' own aria-expanded.
 */
async function panelFoldShots({ shoot }) {
  const { DESKTOP, NEEDS_YOU_STATES, PHONE, openChat } = kit;
  const spec = NEEDS_YOU_STATES.find(s => s.key === "ny-tasks");
  const TALL = { width: DESKTOP.width, height: 1400 };
  const TITLES = ["Needs you", "Your questions", "Messages to the agent", "Pull requests", "Agent's tasks", "Activity", "Spec, agent and recovery"];
  const header = (page, title) => page.getByRole("button", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\']/g, "\\$&")}(,|$)`) }).filter({ visible: true }).first();
  const setFolds = async (page, want) => {
    for (const title of TITLES) {
      const h = header(page, title);
      if (!await h.count()) continue;
      const open = want[title] ?? want.all;
      if ((await h.getAttribute("aria-expanded")) !== String(open)) await h.click();
      await page.waitForFunction(([name, v]) => [...document.querySelectorAll("[aria-expanded]")].some(el => (el.getAttribute("aria-label") ?? "").startsWith(name) && el.getAttribute("aria-expanded") === v), [title, String(open)]);
    }
  };
  // capture opens every page at DESKTOP: the tall desktop shots resize here (the phone ones resize after).
  const panel = async page => {
    await page.setViewportSize(TALL);
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await header(page, "Needs you").waitFor({ timeout: 60_000 });
  };
  const noSideways = name => async page => { if (await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error(`${name} scrolls sideways`); };
  // Every fold arrow alike and in one place (panel-sections-fold): the same size and color, at the button's end, the
  // same distance from its right edge, so it sits just before any controls the section has (Activity's tabs).
  const sameArrows = name => async page => {
    const arrows = await page.evaluate(() => [...document.querySelectorAll('[data-fold-chevron="end"]')].filter(el => el.getClientRects().length).map(el => {
      const r = el.getBoundingClientRect(), b = el.closest("[aria-expanded]").getBoundingClientRect();
      return { label: el.closest("[aria-expanded]").getAttribute("aria-label"), w: r.width, h: r.height, gap: Math.round(b.right - r.right), color: getComputedStyle(el.querySelector("svg") ?? el).color + (el.querySelector("svg")?.getAttribute("stroke") ?? "") };
    }));
    const cut = await page.evaluate(() => [...document.querySelectorAll("[aria-expanded] div")].filter(el => el.getClientRects().length && el.closest('[aria-expanded]').querySelector('[data-fold-chevron="end"]') && !el.children.length && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).fontWeight === "600").map(el => el.textContent));
    // A title cut to "Acti…" by its header's controls (a summary may ellipsize by design).
    if (cut.length) throw new Error(`${name}: a fold header's title is cut: ${cut.join(", ")}`);
    if (arrows.length < 5) throw new Error(`${name}: only ${arrows.length} fold arrows`);
    for (const a of arrows) if (Math.abs(a.w - 14) > 0.5 || Math.abs(a.h - 14) > 0.5 || a.gap !== arrows[0].gap || a.color !== arrows[0].color)
      throw new Error(`${name}: ${a.label}'s arrow differs (${JSON.stringify(a)} vs ${JSON.stringify(arrows[0])})`);
  };
  // The panel from its top: its scroll area back to 0.
  const toTop = async page => {
    await page.evaluate(() => { for (let el = document.querySelector('[data-fold-chevron="end"]'); el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = 0; });
    await page.waitForTimeout(300);
  };
  const MIX = { all: false, "Needs you": true, "Agent's tasks": true, "Pull requests": true };
  for (const theme of ["light", "dark"]) {
    await shoot(`pf-open-${theme}`, TALL, theme, async page => { await panel(page); await setFolds(page, { all: true }); await sameArrows("pf-open")(page); });
    // From the top, open: Needs you, Your questions and Pull requests.
    await shoot(`pf-open-top-${theme}`, TALL, theme, async page => {
      await panel(page); await setFolds(page, { all: true }); await toTop(page);
      for (const title of ["Needs you", "Your questions", "Pull requests"]) {
        const box = await header(page, title).boundingBox();
        if (!box || box.y < 0 || box.y + box.height > TALL.height) throw new Error(`pf-open-top: ${title} isn't in view (${JSON.stringify(box)})`);
      }
    });
    await shoot(`pf-folded-${theme}`, TALL, theme, async page => { await panel(page); await setFolds(page, { all: false }); });
    await shoot(`pf-mix-${theme}`, TALL, theme, async page => { await panel(page); await setFolds(page, MIX); await sameArrows("pf-mix")(page); });
  }
  await shoot("pf-phone-dark", PHONE, "dark", async page => {
    await panel(page);
    await page.setViewportSize(PHONE);
    await header(page, "Needs you").waitFor({ timeout: 60_000 });
    await setFolds(page, { all: true }); await sameArrows("pf-phone")(page);
    await setFolds(page, { all: false, "Needs you": true });
    await noSideways("pf-phone")(page);
  });
  await shoot("pf-phone-folded-dark", PHONE, "dark", async page => {
    await panel(page);
    await page.setViewportSize(PHONE);
    await header(page, "Needs you").waitFor({ timeout: 60_000 });
    await setFolds(page, { all: false });
    await noSideways("pf-phone-folded")(page);
  });
  // The keyboard: Enter folds Needs you and opens it again; a fold survives a reload.
  await shoot("pf-keys-light", TALL, "light", async page => {
    await panel(page); await setFolds(page, { all: true });
    const needs = header(page, "Needs you");
    const expanded = want => page.waitForFunction(v => [...document.querySelectorAll("[aria-expanded]")].some(el => (el.getAttribute("aria-label") ?? "").startsWith("Needs you") && el.getAttribute("aria-expanded") === v), want, { timeout: 5000 });
    const where = () => page.evaluate(() => { const a = document.activeElement; return `${a?.tagName} ${a?.getAttribute("aria-label")} expanded=${a?.getAttribute("aria-expanded")}`; });
    await needs.focus(); await page.keyboard.press("Enter");
    await expanded("false").catch(async e => { throw new Error(`Enter didn't fold Needs you (focus: ${await where()}): ${e.message}`); });
    await needs.focus(); await page.keyboard.press("Enter");
    await expanded("true").catch(async e => { throw new Error(`Enter didn't open Needs you again (focus: ${await where()}): ${e.message}`); });
    await setFolds(page, { all: true, "Pull requests": false });
    await page.reload();
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().waitFor({ timeout: 60_000 });
    if (!await header(page, "Needs you").count()) await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await header(page, "Pull requests").waitFor({ timeout: 60_000 });
    if ((await header(page, "Pull requests").getAttribute("aria-expanded")) !== "false") throw new Error("the Pull requests fold didn't survive a reload");
  });
}
