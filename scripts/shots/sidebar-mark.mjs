// --only sidebar-mark: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["sidebar-mark"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => sidebarMarkShots({ shoot, call, seeded }),
};

/**
 * sidebar-mark (invariant 429, follow-ups-rows-carry-its-mark): the sidebar's top rows with Follow-up's mark on Catch up,
 * Dispatch and Pull requests, at 1024, 1440, 2560 and a phone's drawer, plus Catch up open (its row lit), light and dark.
 * `--mark-tag <before|end>` names the frames (sm-<tag>-...): `before` runs on main's client with this script copied
 * in. Paseo's History, Search and Schedules rows are off first.
 */
async function sidebarMarkShots({ shoot: shootAny, call, seeded }) {
  const { PHONE, actPlanned, arg, failures, log, openHome } = kit;
  const tag = arg("--mark-tag", "end");
  const caller = seeded.workspaces[0].agentId;
  const init = { init: `try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch {}`, noWide: true };
  const shoot = (name, vp, theme, drive) => shootAny(`sm-${tag}-${name}-${theme}`, vp, theme, drive, init);
  await actPlanned(call, caller, "set_display", { values: { enable_catch_up_sidebar_row: true, showSidebar: true, enable_new_sidebar_row: true, enable_prs_sidebar_row: true } });
  await new Promise(r => setTimeout(r, 1500));
  const paseoRows = async page => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByTestId("sidebar-nav-section-header").waitFor({ timeout: 30_000 });
    for (const id of ["history", "search", "schedules"]) {
      const sw = page.getByTestId(`sidebar-nav-toggle-${id}`);
      if (await sw.count() && (await sw.getAttribute("aria-checked")) !== "false") { await sw.click(); await page.waitForTimeout(200); }
    }
  };
  const drawer = async (page, vp) => {
    await page.setViewportSize(vp); await page.waitForTimeout(400);
    const row = page.getByText(/^(New workspace|Workspaces)$/).filter({ visible: true });
    for (let i = 0; i < 3 && !await row.count(); i++) {
      const lead = await page.evaluate(() => [...document.querySelectorAll('[role="button"], button')].map(b => ({ b, r: b.getBoundingClientRect() })).filter(({ r }) => r.width && r.top < 100 && r.left < 120)
        .map(({ r }) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))[0] ?? null);
      if (!lead) break; await page.mouse.click(lead.x, lead.y); await page.waitForTimeout(1200);
    }
  };
  const report = async (page, name) => {
    const marks = await page.evaluate(() => document.querySelectorAll('[data-testid="follow-up-row-mark"]').length);
    const rows = await page.evaluate(() => [...document.querySelectorAll('[role="button"], a')].map(b => b.innerText?.trim()).filter(t => t && /^(Follow-up|Catch up|Dispatch|Pull requests|New workspace)\b/.test(t)).slice(0, 6));
    log(`sidebar-mark: ${tag} ${name}: marks ${marks}: ${rows.map(r => r.replace(/\s+/g, " ")).join(" | ")}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) failures.push(`sidebar-mark: ${name} scrolls sideways`);
  };
  // Catch up from Home's button: the same screen and view the row opens, so the row lights.
  const catchUp = async page => { await openHome(page); await page.waitForTimeout(1500); await page.getByText(/^Catch up on \d+ that needs? you$/).filter({ visible: true }).first().click(); await page.waitForTimeout(2500); };
  // Paseo 0.21's phone drawer folds plugin rows under "Plugins": open it.
  const plugins = async page => { const p = page.getByText("Plugins", { exact: true }).filter({ visible: true }); if (await p.count() && !await page.getByText("Pull requests", { exact: true }).filter({ visible: true }).count()) { await p.first().click({ timeout: 5000, force: true }).catch(() => {}); await page.waitForTimeout(1200); } };
  const SIZES = [["1024", { width: 1024, height: 800 }], ["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }]];
  // `--mark-tag notes`: the release notes' sidebar image (follow-up-notes-280-sidebar.png): Paseo's sidebar as a new
  // install draws it (Paseo's own rows left on), all four of Follow-up's rows, light, 2x, cropped to the sidebar's top.
  if (tag === "notes") {
    const vp = SIZES[1][1];
    await shootAny("sm-notes-sidebar-light", vp, "light", async page => {
      await page.setViewportSize(vp); await openHome(page); await page.waitForTimeout(2500); await report(page, "notes-light");
      return page.evaluate(() => {
        const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
        const find = t => [...document.querySelectorAll("div,span")].filter(e => own(e) === t && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().left < 400)[0];
        // The sidebar's width: the widest ancestor of the Pull requests row still narrower than half the window.
        let el = find("Pull requests"), width = 0;
        while (el && el.getBoundingClientRect().width < innerWidth / 2) { width = Math.max(width, el.getBoundingClientRect().right); el = el.parentElement; }
        const head = find("Workspaces").getBoundingClientRect();
        return { x: 0, y: 0, width: Math.ceil(width), height: Math.ceil(head.bottom + 200) };
      });
    }, { ...init, scale: 2 });
    return;
  }
  for (const theme of ["light", "dark"]) {
    for (const [w, vp] of SIZES) await shoot(w, vp, theme, async page => { await page.setViewportSize(vp); await paseoRows(page); await openHome(page); await page.waitForTimeout(1500); await report(page, `${w}-${theme}`); });
    await shoot("catchup-1440", SIZES[1][1], theme, async page => { await page.setViewportSize(SIZES[1][1]); await paseoRows(page); await catchUp(page); await report(page, `catchup-1440-${theme}`); });
    await shoot("phone", PHONE, theme, async page => { await paseoRows(page); await openHome(page); await page.waitForTimeout(1000); await drawer(page, PHONE); await page.waitForTimeout(800); await plugins(page); await report(page, `phone-${theme}`); });
  }
}
