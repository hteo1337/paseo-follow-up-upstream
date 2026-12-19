// --only agent-tree: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["agent-tree"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded }) => agentTreeShots({ shoot, seeded }),
};

/**
 * The agents pill (invariant 907): Paseo's own subagents pill ("before"), Follow-up's pill ("default") and the stand-in
 * in Paseo's slot ("picked"), closed and open, at 390, 960, 1440, 1920 and 2560, light and dark. Writes at-boxes.json:
 * each shot's pill, popover, tree and the ask's moves, with whether each move is whole on screen.
 */
async function agentTreeShots({ shoot: shootAny, seeded }) {
  const { AT_STATES, openChat, out } = kit;
  // A string, not a closure: Playwright serializes an init function's source.
  const init = mode => ({ content: `try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); ${mode === "picked" ? `localStorage.setItem("follow-up:agents-pill-preview", "1"); document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = '[data-testid="subagents-track-header"]{display:none!important}'; document.head.appendChild(st); });` : `localStorage.removeItem("follow-up:agents-pill-preview");`} } catch {}` });
  const spec = AT_STATES[0];
  const boxes = {};
  const WIDTHS = { 390: { width: 390, height: 844 }, 960: { width: 960, height: 900 }, 1440: { width: 1440, height: 900 }, 1920: { width: 1920, height: 1080 }, 2560: { width: 2560, height: 1440 } };
  const box = async loc => { const b = await loc.boundingBox().catch(() => null); return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const run = async (mode, w, theme, open) => {
    const name = `at-${mode}-${w}-${theme}${open ? "-open" : ""}`;
    try {
      await shootAny(name, WIDTHS[1440], theme, async page => {
        await openChat(page, spec.title, spec.prompt);
        if (w !== 1440) { await page.setViewportSize(WIDTHS[w]); await page.waitForTimeout(1200); }
        const pill = mode === "before"
          ? page.locator('[data-testid="subagents-track-header"]').filter({ visible: true }).last()
          : page.getByRole("button", { name: /Agents: / }).filter({ visible: true }).last();
        await pill.waitFor({ timeout: 60_000 });
        await page.waitForTimeout(2500);
        const shot = { pill: await box(pill), pillName: mode === "before" ? null : await pill.getAttribute("aria-label").catch(() => null) };
        if (open) {
          await pill.click();
          await page.waitForTimeout(2500);
          const pop = mode === "before" ? page.getByText("Archive finished subagents", { exact: true }).filter({ visible: true }).last() : page.getByText(/^Agents(?: · .*)?$/).filter({ visible: true }).last();
          if (await pop.isVisible().catch(() => false)) {
            shot.anchor = await box(pop);
            // The popover (or the phone's sheet): the nearest ancestor that draws a shadow or a top radius.
            shot.popover = await pop.evaluate(el => { let at = el; while (at && at !== document.body) { const cs = getComputedStyle(at); const r = at.getBoundingClientRect(); if (r.width > 280 && (cs.boxShadow !== "none" || parseFloat(cs.borderTopLeftRadius) >= 8 && cs.backgroundColor !== "rgba(0, 0, 0, 0)")) return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; at = at.parentElement; } return null; }).catch(() => null);
            const tree = page.getByTestId("follow-up-agent-tree").filter({ visible: true }).last();
            if (mode !== "before" && await tree.isVisible().catch(() => false)) { shot.tree = await box(tree); shot.treeText = (await tree.innerText().catch(() => "")).slice(0, 1500); }
            const deep = mode === "before" ? null : page.getByText("Backfill dry run", { exact: true }).filter({ visible: true }).last();
            if (deep && await deep.isVisible().catch(() => false)) shot.deep = await box(deep);
            // The ask's moves: each one's box and whether it is whole inside the viewport and every scrolling ancestor.
            if (mode !== "before") for (const id of ["follow-up-move-sign-off", "follow-up-move-sign-off-next", "follow-up-move-later"]) {
              const el = page.getByTestId(id).filter({ visible: true }).last();
              shot[id] = await el.evaluate(n => { const r = n.getBoundingClientRect(); let whole = r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; for (let at = n.parentElement; at && at !== document.body; at = at.parentElement) { const cs = getComputedStyle(at); if (/(auto|scroll|hidden)/.test(cs.overflowY)) { const c = at.getBoundingClientRect(); if (r.top < c.top - 1 || r.bottom > c.bottom + 1) whole = false; } } return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), whole }; }, null, { timeout: 3000 }).catch(() => null);
            }
          } else shot.error = "popover not visible";
        } else { await page.mouse.move(WIDTHS[w].width - 40, Math.round(WIDTHS[w].height / 3)); await page.waitForTimeout(600); }
        boxes[name] = shot;
      }, { noWide: true, init: init(mode) });
    } catch (e) { boxes[name] = { error: String(e?.message ?? e).slice(0, 400) }; console.log(`[agent-tree] ${name} failed: ${e?.message ?? e}`); }
    await fs.writeFile(join(out, "at-boxes.json"), JSON.stringify(boxes, null, 2));
  };
  // AT_ONLY=default,picked,before narrows the modes; AT_WIDTHS=1440,390 the widths; AT_OPEN_ONLY=1 the open shots.
  const modes = process.env.AT_ONLY ? process.env.AT_ONLY.split(",") : ["before", "default", "picked"];
  const widths = process.env.AT_WIDTHS ? process.env.AT_WIDTHS.split(",").map(Number) : [1440, 390, 960, 1920, 2560];
  for (const theme of ["light", "dark"]) for (const mode of modes) for (const w of widths) {
    if (mode === "before" && !process.env.AT_WIDTHS && ![1440, 390].includes(w)) continue;
    // AT_OPEN_ONLY=1 re-shoots only the open popovers.
    for (const open of process.env.AT_OPEN_ONLY ? [true] : [false, true]) await run(mode, w, theme, open);
  }
}
