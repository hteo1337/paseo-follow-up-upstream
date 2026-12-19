// --only gitlab: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["gitlab"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => gitlabShots({ shoot, call, seeded }),
};

/**
 * gitlab (gitlab-writes-go-through-glab): GitLab merge requests read through the fake glab, the whole Paseo window.
 * Home with the approved MR's workspace open (Needs you's Merge, the Pull requests card), the MR's sheet (Merge and
 * Open on GitLab), the stack with a failed job, and the new workspace view (Display enable_workspace_view_beta on);
 * desktop and 390x844, light and dark. Fails on sideways scroll, a Graphite or GitHub word on a GitLab MR's sheet, a sheet not titled "Merge request !41", a GitLab MR written "#41" anywhere on screen (forge-refs: "!41"), or a stack without "Merge requests" (the new view with its PRs tab open, its row "2 merge requests · 1 to fix" and "See all merge requests");
 * writes gitlab.json.
 */
async function gitlabShots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, GL_STATES, PHONE, actPlanned, fail, openHome, out } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const [ready, stack] = GL_STATES;
  const agent = seeded.workspaces.find(w => w.key === ready.key).agentId;
  const results = [];
  const visible = l => l.filter({ visible: true }).first();
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  // forge-refs: the GitLab MRs (!41, !57, !58) never read as "#41" in the visible page or its screen-reader names.
  const hashRef = page => page.evaluate(() => /#(?:41|57|58)\b/.test(document.body.innerText + [...document.querySelectorAll("[aria-label]")].map(e => e.getAttribute("aria-label")).join(" ")));
  const open = async (page, vp, title) => { await openHome(page); await page.setViewportSize(vp); await openHomeRow(page, title); };
  const setView = on => actPlanned(call, agent, "set_display", { values: { enable_workspace_view_beta: on } });
  for (const view of ["previous", "new"]) {
    await setView(view === "new");
    for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      const tag = `${view}-${size}-${theme}`;
      await shoot(`gl-ready-${tag}`, vp, theme, async page => {
        await open(page, vp, ready.title);
        await visible(page.getByText(/!41 is approved/)).waitFor({ timeout: 90_000 });
        results.push({ shot: `gl-ready-${tag}`, overflow: await overflow(page), hashRef: await hashRef(page) });
      });
      await shoot(`gl-stack-${tag}`, vp, theme, async page => {
        await open(page, vp, stack.title);
        // The previous view lists the MRs; the new view counts them on its PRs tab and names !57's repairs.
        await visible(view === "new" ? page.getByText(/Send 2 repairs · !57/) : page.getByRole("button", { name: /^(?:Pull|Merge) request !?57: / })).waitFor({ timeout: 90_000 });
        // The new view: its PRs tab open on the stack, headed with GitLab's noun; the previous view's card says it too.
        if (view === "new") await visible(page.getByRole("button", { name: /^PRs\b/ })).click();
        const seen = (re) => visible(page.getByText(re)).waitFor({ timeout: 30_000 }).then(() => true, () => false);
        const noun = await seen(/^Merge requests/) && (view !== "new" || await seen(/^2 merge requests · 1 to fix/) && await seen(/^See all merge requests$/));
        await page.waitForTimeout(1500);
        results.push({ shot: `gl-stack-${tag}`, overflow: await overflow(page), noun, hashRef: await hashRef(page) });
      });
      if (view === "previous") await shoot(`gl-sheet-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp, ready.title);
        await visible(page.getByRole("button", { name: /^(?:Pull|Merge) request !?41: / })).click({ timeout: 90_000 });
        await visible(page.getByText("Open on GitLab")).waitFor({ timeout: 60_000 });
        const titled = await visible(page.getByText("Merge request !41")).isVisible();
        const sheet = await page.locator('[role="dialog"]').filter({ visible: true }).last().innerText().catch(() => "");
        results.push({ shot: `gl-sheet-${size}-${theme}`, overflow: await overflow(page), wrongForge: /Graphite|GitHub/.test(sheet) || !titled, hashRef: /#(?:41|57|58)\b/.test(sheet) });
      });
    }
  }
  await setView(false);
  await fs.writeFile(join(out, "gitlab.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => r.overflow || r.wrongForge || r.noun === false || r.hashRef);
  if (bad.length) fail(`gitlab: ${JSON.stringify(bad)}`);
}
