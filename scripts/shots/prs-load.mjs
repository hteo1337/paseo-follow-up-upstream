// --only prs-load: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";
import { rememberSearch } from "../split-search-stub.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-load"],
  review: true,
  traits: ["pr-stats", "reviewer-ravi"],
  init: k => { kit = k; },
  run: ({ shoot, call, cli, out, home }) => prsLoadShots({ shoot, call, cli, out, home }),
};

const prsLoadHold = () => { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; };

/** The page probe: every frame, when the open PR's title and description and three list rows first show, and CLS. */
const PRS_LOAD_PROBE = `(() => {
  const cfg = JSON.parse(sessionStorage.getItem("__plCfg") || "{}"); const click = Number(sessionStorage.getItem("__plClick") || 0); sessionStorage.removeItem("__plClick");
  const st = window.__pl = { armed: /param\\.item=/.test(location.href) || !!click, t0: click ? click - performance.timeOrigin : 0, reloaded: !!click, shell: null, title: null, desc: null, rows: null, cls: 0, shifts: [], skeleton: null, titleText: cfg.titleText, descText: cfg.descText };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) { if (e.hadRecentInput || !st.armed || st.shell === null) continue; st.cls += e.value; st.shifts.push({ at: Math.round(e.startTime - st.t0), value: +e.value.toFixed(4), from: (e.sources || []).map(s => (s.node && s.node.textContent || "").slice(0, 40)), rects: (e.sources || []).map(s => { const r = q => q ? [Math.round(q.x), Math.round(q.y), Math.round(q.width), Math.round(q.height)] : null; return [r(s.previousRect), r(s.currentRect), s.node && s.node.getAttribute ? (s.node.getAttribute("data-testid") || "") : ""]; }) }); } }).observe({ type: "layout-shift", buffered: true }); } catch {}
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const has = (scope, test) => { for (const root of scope) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const el = n.parentElement; if (el && test((el.textContent || "").trim()) && !el.closest("[data-follow-pr-preview]") && vis(el)) return true; } } return false; };
  const tick = () => {
    if (st.armed && st.titleText) {
      const now = performance.now() - st.t0;
      const phone = innerWidth < 600;
      const panes = [...document.querySelectorAll('[data-testid="follow-up-pr-pane"],[data-testid="follow-up-pr-linked"]')];
      const scope = phone ? [document.body] : panes;
      const seen = k => { st[k] = Math.round(now); try { window.__plMark && window.__plMark(k); } catch {} };
      if (st.shell === null && [...document.querySelectorAll('[role="heading"]')].some(h => /^(Pull requests|Pull request #)/.test((h.textContent || "").trim()) && vis(h))) seen("shell");
      if (st.title === null && has(scope, t => t === st.titleText)) seen("title");
      if (st.desc === null && has(scope, t => t.startsWith(st.descText))) seen("desc");
      if (st.rows === null && !phone) { const rows = [...document.querySelectorAll("[data-pr-key]")].filter(e => !panes.some(p => p.contains(e)) && !e.closest("[data-follow-pr-preview]") && vis(e)); if (rows.length >= 3) seen("rows"); }
      if (st.skeleton === null && document.querySelector('[aria-label^="Reading"]')) seen("skeleton");
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`;

const PRS_LOAD_PR = { number: 2210, title: "Retry failed webhook deliveries with backoff", desc: "Webhook deliveries that fail" };

async function prsLoadShots({ shoot, call, cli, out, home }) {
  const { PHONE, PH_STATES, PRS_KNOWN, PRS_LOAD_CASE, PRS_LOAD_HOLD, PRS_LOAD_LOG, openHome, prsSearchReply } = kit;
  const results = []; const vis = l => l.filter({ visible: true }).first();
  const imp = PH_STATES[0];
  // The probe's first sightings, on the harness's own clock (the page's performance.now runs under Playwright's fixed
  // clock and reads high): __plMark(k) records Date.now() here the first time k is seen after the measurement starts.
  let marks = {}; let markT0 = 0;
  const expose = page => page.exposeFunction("__plMark", k => { if (markT0 && marks[k] === undefined) marks[k] = Date.now(); });
  const startMarks = (t0 = Date.now()) => { marks = {}; markT0 = t0; };
  const W = { width: 1440, height: 900 };
  const prsAt = (key, extra = {}) => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ ...(key ? { "param.item": key } : {}), ...extra, "param.n": String(Date.now()) })}`;
  const listUrl = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?param.n=${Date.now()}`;
  const arm = (page, pr, deep) => page.evaluate(([p, d]) => { sessionStorage.setItem("__plCfg", JSON.stringify({ titleText: p.title, descText: p.desc })); Object.assign(window.__pl, { titleText: p.title, descText: p.desc }); if (d) window.__pl.armed = true; }, [pr, deep]);
  const settle = async (page, phone = false) => { await page.waitForFunction(ph => { const s = window.__pl; return s.title !== null && s.desc !== null && (ph || s.rows !== null); }, phone, { timeout: 60_000, polling: 100 }).catch(() => {}); await page.waitForTimeout(500); };
  const read = async (page, label, extra = {}) => {
    const s = await page.evaluate(() => window.__pl);
    const t0 = marks.click ?? markT0; const ms = k => marks[k] === undefined ? null : marks[k] - t0;
    Object.assign(s, { shell: ms("shell"), title: ms("title"), desc: ms("desc"), rows: ms("rows"), skeleton: ms("skeleton") }); markT0 = 0;
    const calls = PRS_LOAD_LOG.filter(c => c.at >= extra.since).map(c => `${c.kind}${c.number ? `#${c.number}` : ""}`);
    results.push({ case: PRS_LOAD_CASE, label, shellMs: s.shell, titleMs: s.title, descMs: s.desc, rowsMs: s.rows, skeletonMs: s.skeleton, cls: +s.cls.toFixed(4), shifts: s.shifts.slice(0, 12), calls, ...extra });
    console.log(`prs-load ${PRS_LOAD_CASE} ${label}: shell ${s.shell} title ${s.title} desc ${s.desc} rows ${s.rows} cls ${s.cls.toFixed(4)} calls ${calls.join(",")}`);
  };
  // The fake's memory of the search's PRs, so a PR's detail read before the list's carries its row as GitHub's would.
  rememberSearch(prsSearchReply({}), PRS_KNOWN);
  const deep = async (page, label, vp = W) => {
    await page.setViewportSize(vp); await expose(page); await page.addInitScript(PRS_LOAD_PROBE); await openHome(page);
    await arm(page, PRS_LOAD_PR, false); const since = Date.now(); startMarks(since);
    const nav = page.goto(prsAt(`example/app#${PRS_LOAD_PR.number}`)); releaseList(); await nav; await arm(page, PRS_LOAD_PR, true);
    await settle(page, vp.width < 600); await read(page, label, { since, width: vp.width });
  };
  const toLink = async page => { await page.setViewportSize(W); await expose(page); await page.addInitScript(PRS_LOAD_PROBE); await openHome(page); await openHomeRow(page, imp.title); };
  const qLink = page => vis(page.locator(`a[href="https://github.com/example/app/pull/${PRS_LOAD_PR.number}"]`));
  const press = async (page, label, hover) => {
    await qLink(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(400);
    if (hover) { await qLink(page).hover(); await vis(page.locator("[data-follow-pr-preview]")).waitFor({ timeout: 10_000 }); await vis(page.locator("[data-follow-pr-preview]").getByText(PRS_LOAD_PR.desc, { exact: false })).waitFor({ timeout: 30_000 }).catch(() => {}); }
    const since = Date.now();
    await arm(page, PRS_LOAD_PR, false); startMarks();
    await page.evaluate(() => { const s = window.__pl; Object.assign(s, { shell: null, title: null, desc: null, rows: null, skeleton: null, cls: 0, shifts: [] }); addEventListener("pointerdown", e => { try { window.__plMark && window.__plMark("click"); } catch {} s.t0 = e.timeStamp; s.armed = true; sessionStorage.setItem("__plClick", String(performance.timeOrigin + e.timeStamp)); setTimeout(() => sessionStorage.removeItem("__plClick"), 5000); }, { once: true, capture: true }); });
    await qLink(page).click();
    await settle(page); await read(page, label, { since, hovered: hover });
  };
  const back = async page => { const b = vis(page.getByRole("button", { name: /^Back/ })); if (await b.count()) await b.click(); else await page.goBack(); await qLink(page).waitFor({ timeout: 30_000 }); await page.waitForTimeout(800); };
  const restart = async () => { await cli("plugin", "reload", "follow-up"); for (let i = 0; i < 60; i++) { try { await call("follow.pr-sections", {}); break; } catch { await new Promise(r => setTimeout(r, 500)); } } await new Promise(r => setTimeout(r, 1500)); };
  // A worker that never read the list: its saved copy (invariant 398) removed, then a plugin reload; the list's first
  // read is held (under the worker's 25 s abort) until the caller releases it, so it starts as the page opens.
  const freshList = async () => {
    PRS_LOAD_HOLD.list = prsLoadHold();
    await fs.rm(join(home, "plugin-data", "follow-up", "pr-inbox-cache.json"), { force: true });
    await restart();
  };
  const releaseList = () => { if (PRS_LOAD_HOLD.list) { PRS_LOAD_HOLD.list.release(); PRS_LOAD_HOLD.list = null; } };
  // Where each shot's loading shapes and words are (CSS px), for the red boxes drawn on the copies (prs-load-boxes.json).
  const boxes = {};
  const mark = async (page, name, extra = []) => { boxes[name] = await page.evaluate(sels => {
    const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
    const found = [...document.querySelectorAll('[aria-label^="Reading"],[aria-label^="Loading"]')].filter(vis);
    for (const el of document.querySelectorAll("div,span")) if (el.childElementCount === 0 && /^(Reading|Loading|Requesting|Submitting|Approving|Merging|Turning|Auto-merg)[^\n]*…$/.test((el.textContent || "").trim()) && vis(el)) found.push(el);
    for (const sel of sels) for (const el of document.querySelectorAll(sel)) if (vis(el)) found.push(el);
    const outer = found.filter(el => !found.some(o => o !== el && o.contains(el)));
    return { vw: innerWidth, boxes: outer.slice(0, 6).map(el => { const r = el.getBoundingClientRect(); return [Math.max(0, r.x), Math.max(0, r.y), Math.min(r.width, innerWidth - r.x), Math.min(r.height, innerHeight - r.y)].map(Math.round); }) };
  }, extra).catch(() => null); };
  const one = (name, drive, vp = W, theme = "light", extra = []) => shoot(name, vp, theme, async page => { page.keepPointer = true; await drive(page); await mark(page, name, extra); }, { noWide: true, ...(vp.width < 600 ? { mobile: true } : {}) });

  if (PRS_LOAD_CASE === "deep") {
    await freshList();
    await one("prs-load-deep-cold", page => deep(page, "cold"));
    await one("prs-load-deep-warm", page => deep(page, "warm"));
    await one("prs-load-deep-warm-phone", page => deep(page, "warm, phone", PHONE), PHONE);
    await restart();
    await one("prs-load-deep-restart", page => deep(page, "restart"));
  }
  if (PRS_LOAD_CASE === "press" || PRS_LOAD_CASE === "hover") {
    const h = PRS_LOAD_CASE === "hover";
    await one(`prs-load-${PRS_LOAD_CASE}-cold`, async page => { await toLink(page); await press(page, "cold", h); await back(page); await press(page, "warm", h); });
    await restart();
    await one(`prs-load-${PRS_LOAD_CASE}-restart`, async page => { await toLink(page); await press(page, "restart", h); });
  }
  if (PRS_LOAD_CASE === "strip") {
    await freshList();
    // A cold deep link at 1440, a frame every 100 ms for 4 s (the frames go to prs-load-strip/).
    await one("prs-load-strip-end", async page => {
      await page.setViewportSize(W); await expose(page); await page.addInitScript(PRS_LOAD_PROBE); await openHome(page);
      const dir = join(out, "prs-load-strip"); await fs.mkdir(dir, { recursive: true });
      await arm(page, PRS_LOAD_PR, false); const t0 = Date.now(); startMarks(t0); const nav = page.goto(prsAt(`example/app#${PRS_LOAD_PR.number}`), { waitUntil: "commit" }); releaseList(); await nav;
      await arm(page, PRS_LOAD_PR, true).catch(() => {});
      for (let i = 0; Date.now() - t0 < 4200; i++) { const at = Date.now() - t0; await fs.writeFile(join(dir, `f${String(i).padStart(3, "0")}-${String(at).padStart(5, "0")}ms.png`), await page.screenshot({ animations: "allow" })); await page.waitForTimeout(60); }
      await settle(page); await read(page, "strip, cold");
    });
  }
  // A first-ever list read that fails (nothing saved, every list read a 502): the error with Retry, boxed.
  if (PRS_LOAD_CASE === "failread") {
    const cache = join(home, "plugin-data", "follow-up", "pr-inbox-cache.json");
    for (const [vp, theme, tag] of [[W, "light", "1440-light"], [PHONE, "dark", "phone-dark"]]) {
      const name = `prs-load-failread-${tag}`;
      await shoot(name, vp, theme, async page => {
        page.keepPointer = true; await page.setViewportSize(vp); await openHome(page);
        PRS_LOAD_HOLD.fail = true; await fs.rm(cache, { force: true }); await restart();
        await page.goto(listUrl()); const err = vis(page.getByText(/^Couldn.t read your/)); await err.waitFor({ timeout: 90_000 }); await page.waitForTimeout(800);
        const bb = [await err.boundingBox(), await vis(page.getByText(/^Retry$/)).boundingBox().catch(() => null)].filter(Boolean);
        boxes[name] = { vw: vp.width, boxes: bb.map(r => [r.x, r.y, r.width, r.height].map(Math.round)) };
      }, { noWide: true, ...(vp.width < 600 ? { mobile: true } : {}) });
      PRS_LOAD_HOLD.fail = false; await fs.rm(cache, { force: true }); await restart();
    }
  }
  if (PRS_LOAD_CASE === "shots") {
    const skel = page => vis(page.locator('[aria-label^="Reading"]'));
    // 1. The list held (its first read, nothing on disk; held from the start): the PR shows beside the list's skeleton.
    for (const theme of ["light", "dark"]) await one(`prs-load-list-loading-1440-${theme}`, async page => {
      await page.setViewportSize(W); await page.addInitScript(PRS_LOAD_PROBE); await openHome(page); await freshList();
      await page.goto(prsAt(`example/app#${PRS_LOAD_PR.number}`)); await arm(page, PRS_LOAD_PR, true);
      await page.waitForFunction(() => window.__pl.desc !== null, null, { timeout: 60_000 }); await skel(page).waitFor({ timeout: 10_000 }); await page.waitForTimeout(700);
    }, W, theme);
    await one("prs-load-list-loading-phone-light", async page => { await page.setViewportSize(PHONE); await openHome(page); await freshList(); await page.goto(listUrl()); await skel(page).waitFor({ timeout: 20_000 }); await page.waitForTimeout(700); }, PHONE);
    releaseList();
    await call("follow.pr-inbox", { fresh: true, wait: true });
    // 2. A PR's detail held (one nobody read yet): the list shows, the pane's head and description in skeleton.
    for (const n of [2201, 2215]) PRS_LOAD_HOLD.detail.set(n, prsLoadHold());
    await one("prs-load-pr-loading-1440-light", async page => {
      await page.setViewportSize(W); await openHome(page); await page.goto(prsAt("example/app#2201"));
      await vis(page.locator("[data-pr-key]")).waitFor({ timeout: 60_000 }); await skel(page).waitFor({ timeout: 10_000 }); await page.waitForTimeout(700);
    });
    await one("prs-load-pr-loading-phone-light", async page => { await page.setViewportSize(PHONE); await openHome(page); await page.goto(prsAt("example/app#2215")); await skel(page).waitFor({ timeout: 20_000 }); await page.waitForTimeout(700); }, PHONE);
    for (const h of PRS_LOAD_HOLD.detail.values()) h.release(); PRS_LOAD_HOLD.detail.clear();
    // 3. Loaded: the same opens once both reads are in.
    for (const [name, key, vp, theme] of [["prs-load-loaded-1440-light", "example/app#2201", W, "light"], ["prs-load-loaded-1440-dark", `example/app#${PRS_LOAD_PR.number}`, W, "dark"], ["prs-load-loaded-phone-light", "example/app#2215", PHONE, "light"], ["prs-load-loaded-phone-dark", `example/app#${PRS_LOAD_PR.number}`, PHONE, "dark"]]) {
      await one(name, async page => {
        await page.setViewportSize(vp); await openHome(page); await page.goto(prsAt(key));
        await vis(page.locator('[data-testid="follow-up-pr-detail"]')).waitFor({ timeout: 60_000 });
        await page.waitForFunction(() => !document.querySelector('[aria-label^="Reading"]'), null, { timeout: 30_000 }).catch(() => {}); await page.waitForTimeout(800);
      }, vp, theme, ['[data-testid="follow-up-pr-detail"]']);
    }
  }
  if (PRS_LOAD_CASE === "states") {
    // Each PR-page loading state invariant 486 changed, held on purpose (run on main and on the branch for before/after).
    const pane = async (page, key, vp = W) => { await page.setViewportSize(vp); await openHome(page); await page.goto(prsAt(key)); await vis(page.locator('[data-testid="follow-up-pr-detail"]')).waitFor({ timeout: 60_000 }); await page.waitForTimeout(800); };
    await call("follow.pr-inbox", { fresh: true, wait: true });
    // 1. The hover preview of a PR nobody read yet (#2299, not in the list), its read held: the title's place.
    PRS_LOAD_HOLD.detail.set(2299, prsLoadHold());
    for (const theme of ["light", "dark"]) await one(`prs-load-state-preview-${theme}`, async page => {
      page.keepFocus = true; await page.setViewportSize(W); await openHome(page); await openHomeRow(page, imp.title);
      const link = vis(page.locator('a[href="https://github.com/example/app/pull/2299"]')); await link.waitFor({ timeout: 60_000 }); await page.waitForTimeout(500);
      await link.hover(); await vis(page.locator("[data-follow-pr-preview]")).waitFor({ timeout: 10_000 }); await page.waitForTimeout(900);
    }, W, theme);
    PRS_LOAD_HOLD.detail.get(2299).release(); PRS_LOAD_HOLD.detail.clear();
    // 2. A file's patch, its read held: #2201's src/audit/writer.ts opened in the pane's Files.
    for (const theme of ["light", "dark"]) await one(`prs-load-state-patch-${theme}`, async page => {
      await pane(page, "example/app#2201");
      const row = vis(page.getByRole("button", { name: /^src\/audit\/writer\.ts, modified/ })); await row.waitFor({ timeout: 30_000 }); await row.evaluate(el => el.scrollIntoView({ block: "center" }));
      PRS_LOAD_HOLD.paths.push({ re: /^repos\/example\/app\/pulls\/2201\/files\?/, hold: prsLoadHold() });
      await row.click(); await page.waitForTimeout(900);
    }, W, theme);
    for (const p of PRS_LOAD_HOLD.paths.splice(0)) p.hold.release();
    // 3. The reviewer picker's suggestions, the collaborators' read held: web#330's (No reviewers yet) picker, its field focused.
    for (const theme of ["light", "dark"]) await one(`prs-load-state-picker-${theme}`, async page => {
      page.keepFocus = true; await pane(page, "example/web#330");
      PRS_LOAD_HOLD.paths.push({ re: /^repos\/example\/(app|web)\/(collaborators|teams)\?/, hold: prsLoadHold() });
      await vis(page.getByText(/^(Pick others…|Choose others…|Add reviewers…)$/)).click({ force: true }); await page.waitForTimeout(500);
      const field = vis(page.getByLabel("Pick reviewers for this PR").getByRole("textbox")); await field.click(); await page.waitForTimeout(900);
    }, W, theme);
    for (const p of PRS_LOAD_HOLD.paths.splice(0)) p.hold.release();
    // 4. PR stats: List | Stats → Stats with its read (follow.pr-stats, the worker's own store) held on the socket.
    const holdStats = ws => { const server = ws.connectToServer(); ws.onMessage(m => { const t = typeof m === "string" ? m : m.toString("utf8"); if (t.includes('"follow.pr-stats"')) return; server.send(m); }); server.onMessage(m => ws.send(m)); };
    for (const theme of ["light", "dark"]) await shoot(`prs-load-state-stats-${theme}`, W, theme, async page => {
      await page.setViewportSize(W); await openHome(page); await page.goto(listUrl()); await vis(page.locator("[data-pr-key]")).waitFor({ timeout: 60_000 });
      await vis(page.getByText("Stats", { exact: true })).click(); await page.waitForTimeout(1200);
      await mark(page, `prs-load-state-stats-${theme}`, ['[role="progressbar"]']);
    }, { noWide: true, ws: holdStats });
    // 5. A row's action in flight: Auto-merge on #2207 (the fake gh answers after 6 s), shot 1 s in.
    for (const theme of ["light", "dark"]) await one(`prs-load-state-action-${theme}`, async page => {
      await call("follow.pr-batch", { action: "auto_merge_off", keys: ["example/app#2207"] }).catch(() => undefined); await new Promise(r => setTimeout(r, 7000));
      await page.setViewportSize(W); await openHome(page); await page.goto(listUrl());
      const row = page.locator('[data-pr-key="example/app#2207"]').first(); await row.waitFor({ timeout: 60_000 }); await row.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(1500);
      // The page refuses a click right after the list moved under the pointer: hover, let it settle, then press.
      await row.hover({ position: { x: 40, y: 20 } }); await page.waitForTimeout(800); // a row's actions show on hover
      const btn = vis(row.getByRole("button", { name: /^Auto-merge/ })); await btn.hover(); await page.waitForTimeout(1500);
      // The move guard (invariant 489) ages a row's last move by Date.now(), which the harness freezes: step it past.
      { const t = await page.evaluate(() => Date.now()); await page.clock.setFixedTime(t + 5000); await page.waitForTimeout(300); }
      await btn.click(); await page.waitForTimeout(1000);
    }, W, theme, ['[data-pr-key="example/app#2207"]']);
    // 6. One skeleton breathing (motion allowed): the pane's description while #2215's read is held, a frame every 120 ms.
    PRS_LOAD_HOLD.detail.set(2215, prsLoadHold());
    await one("prs-load-state-breathing", async page => {
      await page.emulateMedia({ reducedMotion: "no-preference" }); await page.setViewportSize(W); await openHome(page); await page.goto(prsAt("example/app#2215"));
      const sk = vis(page.locator('[aria-label^="Reading"]')); await sk.waitFor({ timeout: 30_000 }); await page.waitForTimeout(600);
      const dir = join(out, "prs-load-breathing"); await fs.mkdir(dir, { recursive: true });
      const box = await vis(page.locator('[data-testid="follow-up-pr-linked"],[data-testid="follow-up-pr-pane"]')).boundingBox();
      // The harness fixes the page's clock and Animated times by Date.now(): step it 120 ms a frame so the skeleton breathes.
      const base = await page.evaluate(() => Date.now());
      for (let i = 0; i < 18; i++) { await page.clock.setFixedTime(base + i * 120); await page.waitForTimeout(150); await fs.writeFile(join(dir, `f${String(i).padStart(2, "0")}.png`), await page.screenshot({ animations: "allow", clip: box ? { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 420) } : undefined })); await page.waitForTimeout(120); }
    });
    PRS_LOAD_HOLD.detail.get(2215).release(); PRS_LOAD_HOLD.detail.clear();
  }
  await fs.writeFile(join(out, `prs-load-boxes-${PRS_LOAD_CASE}.json`), JSON.stringify(boxes, null, 2));
  results.push({ graphql: PRS_LOAD_LOG.map(c => ({ ...c, at: undefined })) });
  await fs.writeFile(join(out, `prs-load-${PRS_LOAD_CASE}.json`), JSON.stringify(results, null, 2));
}
