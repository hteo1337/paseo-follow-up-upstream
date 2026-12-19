// --only restart: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";
import { tsImport } from "tsx/esm/api";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["restart"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, cli, out, billing }) => restartShots({ shoot, cli, out, billing }),
};

/**
 * A client restart (`--only restart`, invariant 213 a-client-restart-never-blanks-follow-up, Paseo 0.16+): Paseo stops
 * and starts Follow-up's client on a plugin reload and, on 0.19.0 to 0.20.2's web app, on a popstate navigation. Paseo
 * 0.20.3 keeps plugin clients through a popstate (getpaseo/paseo#11916, #12521), so there the popstate trial turns
 * around: the client must not stop (the last-known record, written only when a client stops, stays cleared) and no
 * surface may miss a single frame (invariant 213: no stop, no blank frame; the 0.20.3 trial measured 0). Every Follow-up
 * request and subscribe is held on the page's socket from just before the restart, so nothing the worker sends can
 * fill the new client: each surface on screen before (the chat's header button and pill; Home) must be back within
 * one frame of the new client drawing anything, from what the last client kept, and still there while the worker's
 * answers are held; the shot is that page. restart.json has each surface's blank
 * frames and time per trigger; any surface out longer than `MAX_MISSING` frames fails the run.
 */
async function restartShots({ shoot, cli, out, billing }) {
  const { PHONE, log, openChat, openHome, paseoAtLeast, paseoVersion } = kit;
  const MAX_MISSING = 1, WATCH_MS = 3000;
  // Paseo 0.19 asks before it runs a plugin's client code; the harness answers with the app's own "allow every plugin".
  const TRUST_PLUGINS = () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } };
  const popstate = paseoAtLeast(paseoVersion, 0, 19);
  // 0.19.0 to 0.20.2 restart the client on a popstate; 0.20.3 keeps it (getpaseo/paseo#11916, #12521).
  const popstateRestarts = popstate && !paseoAtLeast(paseoVersion, 0, 20, 3);
  const { LAST_KNOWN_PREFIX } = await tsImport("../../shared/last-known.ts", import.meta.url);
  let holding = false; const queued = [];
  const hold = ws => {
    const server = ws.connectToServer();
    ws.onMessage(m => { if (holding && typeof m === "string" && m.includes('"follow.')) queued.push(() => server.send(m)); else server.send(m); });
    server.onMessage(m => ws.send(m));
  };
  const release = () => { holding = false; for (const send of queued.splice(0)) { try { send(); } catch { /* its page closed */ } } };
  const SURFACES = () => {
    const vis = e => !!e && e.checkVisibility?.() && e.getClientRects().length > 0;
    const q = sel => [...document.querySelectorAll(sel)].filter(vis);
    return {
      header: q('[aria-label="Follow-up"]:not([data-testid])').length > 0,
      pill: q('[aria-label^="Follow-up ·"]').length > 0,
      home: q('[data-testid="follow-up-home-split"]').some(e => /Billing retries/.test(e.innerText || "")),
    };
  };
  const results = [];
  const triggers = {
    reload: async () => { await cli("plugin", "reload", "follow-up"); },
    ...(popstate ? { popstate: page => page.evaluate(() => { const p = `${location.pathname}?restart=${Date.now()}`; history.pushState(history.state, "", p); dispatchEvent(new PopStateEvent("popstate", { state: history.state })); }) } : {}),
  };
  const scenes = {
    chat: async page => { await openChat(page, "Billing retries", billing.prompt); await page.getByRole("button", { name: /^Follow-up · / }).first().waitFor(); },
    home: async page => { await openHome(page); await (await homeRow(page, "Billing retries")).waitFor(); },
  };
  const measure = async (page, scene, trigger) => {
    const expectRestart = trigger !== "popstate" || popstateRestarts;
    await page.waitForTimeout(1500);
    const before = await page.evaluate(`(${SURFACES})()`);
    // A client writes its last-known record when it stops (client/last-known.ts). Cleared here, a record after the
    // trigger means the client stopped. Only where no restart is expected: a restart would then have nothing to draw.
    if (!expectRestart) await page.evaluate(prefix => { for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k); }, LAST_KNOWN_PREFIX);
    // The surfaces' nodes before: a restart draws new ones (a run where nothing restarted proves nothing).
    await page.evaluate(() => { for (const e of document.querySelectorAll('[aria-label^="Follow-up"], [data-testid="follow-up-home-split"]')) e.__beforeRestart = true; });
    holding = true;
    await page.evaluate(src => {
      const f = eval(src); window.__restartFrames = []; const t0 = performance.now();
      const tick = () => { if (window.__restartStop) return; window.__restartFrames.push({ t: performance.now() - t0, ...f() }); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }, `(${SURFACES})`);
    await triggers[trigger](page);
    await page.waitForTimeout(WATCH_MS);
    const frames = await page.evaluate(() => { window.__restartStop = true; return window.__restartFrames; });
    const restarted = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Follow-up"], [data-testid="follow-up-home-split"]')].some(e => !e.__beforeRestart));
    const stopped = expectRestart ? null : await page.evaluate(prefix => Object.keys(localStorage).some(k => k.startsWith(prefix)), LAST_KNOWN_PREFIX);
    // Paseo's own part of a popstate restart (its root remounts, the bundle is evaluated again) draws no Follow-up at
    // all; from the frame the new client draws anything, every surface must be there within MAX_MISSING frames.
    const keys = Object.keys(before).filter(k => before[k]);
    const gone = frames.findIndex(f => keys.some(k => !f[k]));
    const back = gone < 0 ? -1 : frames.findIndex((f, i) => i > gone && keys.some(k => f[k]));
    const surfaces = {};
    for (const k of keys) {
      let missing = 0, blankMs = 0, from = null, late = 0;
      frames.forEach((f, i) => { if (!f[k]) { missing++; if (back >= 0 && i >= back) late++; from ??= f.t; } else if (from !== null) { blankMs += f.t - from; from = null; } });
      if (from !== null) blankMs += frames.at(-1).t - from;
      surfaces[k] = { missingFrames: missing, afterClientDraws: late, blankMs: Math.round(blankMs), atEnd: !!frames.at(-1)?.[k] };
    }
    const bad = expectRestart
      ? Object.entries(surfaces).filter(([, v]) => v.afterClientDraws > MAX_MISSING || !v.atEnd).map(([k, v]) => `${k} out ${v.afterClientDraws} frames after the client drew (${v.blankMs} ms in all)${v.atEnd ? "" : ", still out"}`)
      // No restart: the client stays, so a surface has no reason to leave the screen at all. Not even one frame:
      // MAX_MISSING is a restart's allowance, and the 0.20.3 trial measured 0 missing frames on every surface.
      : Object.entries(surfaces).filter(([, v]) => v.missingFrames > 0 || !v.atEnd).map(([k, v]) => `${k} out ${v.missingFrames} frames (${v.blankMs} ms) with no restart${v.atEnd ? "" : ", still out"}`);
    if (!Object.keys(surfaces).length) bad.push("no Follow-up surface on screen before the restart");
    if (expectRestart && !restarted) bad.push("nothing restarted");
    if (stopped) bad.push("Follow-up's client stopped on a popstate, which Paseo 0.20.3 no longer does");
    results.push({ scene, trigger, expectRestart, restarted, stopped, frames: frames.length, surfaces, ok: !bad.length });
    if (bad.length) throw new Error(`restart ${scene}/${trigger}: ${bad.join("; ")}`);
  };
  const SIZES = [["desktop", { width: 1280, height: 800 }], ["phone", PHONE]];
  for (const trigger of Object.keys(triggers)) for (const [scene, open] of Object.entries(scenes)) for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    // The check runs once per scene and trigger (desktop, light); every other frame is a render of the same moment.
    const check = theme === "light" && size === "desktop";
    await shoot(`restart-${scene}-${trigger}-${size}-${theme}`, vp, theme, async page => {
      await open(page);
      await page.setViewportSize(vp); await page.waitForTimeout(800);
      // Off the sidebar row it clicked: the remount would draw that row's hover card (host and path) in the shot.
      await page.mouse.move(Math.round(vp.width / 2), 8); await page.waitForTimeout(400);
      if (check) await measure(page, scene, trigger);
      else { holding = true; await triggers[trigger](page); await page.waitForTimeout(WATCH_MS); }
    }, { ws: hold, init: TRUST_PLUGINS, after: async () => release() });
    release();
  }
  await fs.writeFile(join(out, "restart.json"), JSON.stringify(results, null, 2));
  log(`restart: ${results.map(r => `${r.scene}/${r.trigger} ${Object.entries(r.surfaces).map(([k, v]) => `${k} ${v.missingFrames}f ${v.blankMs}ms`).join(", ")}`).join("; ")}${!popstate ? " (Paseo before 0.19: no popstate restart)" : popstateRestarts ? "" : " (Paseo 0.20.3+: popstate checked for no restart)"}`);
}
