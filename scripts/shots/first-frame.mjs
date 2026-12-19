// --only first-frame: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["first-frame"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, billing, out }) => firstFrameShots({ shoot, billing, out }),
};

/**
 * pr-link (a-row-that-names-a-pr-opens-it-in-one-click): Search filters' "#151 is approved" merge row and Audit log export's
 * reviewers row, each with its Open #N link; the panel on desktop, Home's detail pane on desktop and phone.
 */
/**
 * split (side-panes-are-resizable): Home's divider idle, on hover, mid-drag, keyboard-focused, at the pane's minimum and
 * at its maximum (dark; light for idle, drag and focus), and the drag check: a real mouse drag (down, moves, up) on
 * the handle must widen the pane by what it moved, the share must survive a reload and a fresh browser, the arrow keys
 * must move it, and an agent's set_display must reach Home. Writes split.json to --out; any failed check fails the run.
 */
/**
 * row-chips-never-cover-the-time: at a 1024 window, every Home row's visible chips (badges, PR chip) and its time
 * column, measured as CDP box models at list widths 320, 360 and 400, never overlap; the time stays inside its row.
 * The list is narrowed by widening the right pane's element. A chip the rail clipped away has no visible box.
 * Writes rowchips.json.
 */
/**
 * pr-scale (pr-scale-lists-batch-not-throw): Ledger rewrite's 120-PR stack and three example/web stacks. The panel's
 * Pull requests card at its top, scrolled to the middle of the stack and at its end; Home with the workspace selected
 * (desktop and 390x844); the PR sheet of the top failing PR (#1116; #1120 is folded), desktop and phone (opened from the panel, then narrowed); the
 * first "+N in review" fold closed and expanded; the stack bar cropped close; the panel's larger view on a phone; the
 * chat's brief card beside the panel and on a phone (never "No ask stated"); and Billing retries (3 PRs) on the same
 * surfaces, with no fold. Light and dark. Each shot fails on a schema error's text ("Too big", "expected array") or, on
 * a phone, a page that scrolls sideways.
 */
/**
 * The workspace view's first frame (invariant 180, the-view-draws-before-its-read): `follow.get`'s reply is held on the
 * page's socket, so the frame the view draws before the read is on screen, then the same view filled. `ffw-<surface>-
 * <size>-<theme>-reading` holds the reply for the whole shot; `-filled` lets it through. Each surface also times how
 * long its PR row takes to show while the reply is held (first-frame.json; null: not before the read, the old view).
 */
async function firstFrameShots({ shoot, billing, out }) {
  const { DESKTOP, PHONE, log, openChat, openHome } = kit;
  const HELD_MS = 3000;
  const hold = ms => ws => {
    const server = ws.connectToServer(); const held = new Set();
    ws.onMessage(m => { if (typeof m === "string" && m.includes('"follow.get"')) { const id = /"requestId":"([^"]+)"/.exec(m)?.[1]; if (id) held.add(id); } server.send(m); });
    server.onMessage(m => { const id = typeof m === "string" ? [...held].find(h => m.includes(h)) : undefined; if (id) setTimeout(() => ws.send(m), ms); else ws.send(m); });
  };
  const timings = [];
  const prRow = page => page.getByRole("button", { name: /^Pull request 142: / }).filter({ visible: true }).first();
  const surfaces = {
    panel: async (page, vp) => {
      await openChat(page, "Billing retries", billing.prompt);
      const t0 = Date.now();
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      return t0;
    },
    home: async (page, vp) => {
      await openHome(page);
      if (vp === PHONE) await page.setViewportSize(PHONE);
      const row = await homeRow(page, "Billing retries");
      const t0 = Date.now(); await row.getByText("Billing retries", { exact: true }).first().click(); return t0;
    },
  };
  for (const theme of ["light", "dark"]) for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) for (const [surface, open] of Object.entries(surfaces)) {
    await shoot(`ffw-${surface}-${size}-${theme}-reading`, vp, theme, async page => {
      const t0 = await open(page, vp);
      if (surface === "panel" && vp === PHONE) await page.setViewportSize(vp);
      let ms = null; try { await prRow(page).waitFor({ timeout: HELD_MS + 2000 }); ms = Date.now() - t0; } catch { /* not before the read */ }
      timings.push({ surface, size, theme, prRowMs: ms, heldMs: HELD_MS });
      await page.waitForTimeout(400);
    }, { scale: 2, ws: hold(10 * 60_000) });
    await shoot(`ffw-${surface}-${size}-${theme}-filled`, vp, theme, async page => {
      await open(page, vp);
      if (surface === "panel" && vp === PHONE) await page.setViewportSize(vp);
      await prRow(page).waitFor(); await page.waitForTimeout(800);
    }, { scale: 2 });
  }
  await fs.writeFile(join(out, "first-frame.json"), JSON.stringify(timings, null, 2));
  log(`first-frame: ${timings.map(t => `${t.surface}/${t.size}/${t.theme} ${t.prRowMs === null ? "no PR row before the read" : `${t.prRowMs} ms`}`).join("; ")}`);
}
