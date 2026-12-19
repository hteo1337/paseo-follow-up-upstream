// --only prs-steady: the Pull requests page's rows never move under the pointer (invariant 489). Its fake GitHub's
// search waits on this scene's gate (scripts/screenshots.mjs prsSteadyHandle, PRS_FIXTURE.steady).
import * as fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["prs-steady"],
  review: true,
  traits: ["pr-stats"],
  init: k => { kit = k; },
  run: ({ shoot, call }) => prsSteadyShots({ shoot, call }),
};

/**
 * prs-steady (invariant 489, `rows-never-move-under-the-pointer`): the Pull requests page draws the worker's last list,
 * the pointer parks on Ready to merge's first Merge, then the next search lands with the PRs re-sorted (#2207 approved
 * on top of Ready to merge, #2215 to the top of Needs your review). The fake's search waits on a gate the flow opens
 * once the pointer is parked, so every frame is timed from the read landing.
 * - hold (1440): a frame strip from load to 900 ms after the read lands; the row under the pointer stays #2205, the
 *   pill reads "2 updates" (two PRs changed: #2207 and #2215), the sections column's count holds with the card, and the
 *   pill covers none of the title, the tabs, the header's buttons or the column heads. `--prs-steady-before` (run on
 *   main) shoots every state the same way and records its checks without failing on them, to compare with.
 * - leave / pill (1440): the pointer leaving the list, or the pill's press, draws the new order.
 * - refused (1440 after leave, 390 touch): a press on the row that moved within 500 ms shows the hint (covering no
 *   title, tab or head) and sends no
 *   follow.pr-batch; the same press once the move is a second old (real time: the press windows run on performance.now) sends one. Batch frames are recorded and
 *   swallowed, so nothing merges.
 * - unconfirmed (1440, 390): a merge the forge never confirmed (an `uncertain` outcome put into the page's read):
 *   "Merge not confirmed: …" with Check, no Retry, drawn whole with its "check the PR" advice.
 * Every shot gets red boxes (screenshot-highlight) on a `-marked` copy. Writes prs-steady.json.
 */
async function prsSteadyShots({ shoot, call }) {
  const { BASE, VIEW, argv, fail, openHome, out } = kit;
  const before = argv.includes("--prs-steady-before");
  const results = [];
  const HIGHLIGHT = join(process.env.HOME, ".claude/skills/screenshot-highlight/highlight.mjs");
  const frames = join(out, "prs-steady-frames"); await fs.mkdir(frames, { recursive: true });
  const url = () => `${kit.ORIGIN.replace(/\/$/, "")}/h/${kit.SERVER_ID}/plugin/follow-up/surface/prs?${new URLSearchParams({ "param.n": String(Date.now()) })}`;
  const UNDER = "example/app#2205"; const JUMPER = "example/app#2207";
  const HINT = /The list just changed under the pointer/;
  // The worker's last list in the original order, then a search held at the gate that returns the re-sorted one.
  const reset = async () => {
    kit.PRS_FIXTURE.steady.gate?.open(); kit.PRS_FIXTURE.steady = { resort: false, gate: null };
    const v = await call("follow.pr-inbox", { fresh: true, wait: true });
    for (const p of v.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  };
  const arm = async () => {
    let open; const promise = new Promise(r => { open = r; });
    kit.PRS_FIXTURE.steady = { resort: true, gate: { promise, open } };
    await call("follow.pr-inbox", { fresh: true });
  };
  await reset();
  // follow.pr-batch frames from the page: recorded and never sent on (no PR merges). `inject`: an uncertain merge
  // outcome for #2205 put into every follow.pr-inbox reply.
  const route = (log, inject) => ws => {
    const server = ws.connectToServer();
    ws.onMessage(m => { if (typeof m === "string" && m.includes("follow.pr-batch")) { log.push({ at: Date.now(), frame: m.slice(0, 300) }); return; } server.send(m); });
    server.onMessage(m => {
      if (!inject || typeof m !== "string" || !m.includes('"outcomes"')) return ws.send(m);
      const walk = x => {
        if (typeof x === "string" && x.startsWith("{") && x.includes('"outcomes"')) { try { return JSON.stringify(walk(JSON.parse(x))); } catch { return x; } }
        if (Array.isArray(x)) return x.map(walk);
        if (x && typeof x === "object") {
          const o = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
          if (o.outcomes && typeof o.outcomes === "object" && Array.isArray(o.prs)) o.outcomes = { ...o.outcomes, [UNDER]: { action: "merge", state: "uncertain", result: "Graphite didn't answer in time. The merge may still go through: check the PR before trying again.", at: BASE + VIEW } };
          return o;
        }
        return x;
      };
      try { ws.send(JSON.stringify(walk(JSON.parse(m)))); } catch { ws.send(m); }
    });
  };
  const visible = l => l.filter({ visible: true }).first();
  const rowOf = (page, key) => visible(page.locator(`[data-pr-key="${key}"]`));
  const mergeOf = (page, key) => visible(rowOf(page, key).getByRole("button", { name: /^Merge\b(?!:)/ }));
  /** The page's drawn order (section|key) and the PR under (x, y). */
  const state = (page, at) => page.evaluate(({ x, y, on }) => {
    const order = [...document.querySelectorAll("[data-pr-key]")].filter(el => el.getBoundingClientRect().width > 0).map(el => `${el.getAttribute("data-pr-section")}|${el.getAttribute("data-pr-key")}`);
    const under = on ? document.elementFromPoint(x, y)?.closest("[data-pr-key]")?.getAttribute("data-pr-key") ?? null : null;
    const pill = [...document.querySelectorAll('[data-testid="follow-up-prs-updates"]')].find(el => el.getBoundingClientRect().width > 0);
    return { order: [...new Set(order)], under, pill: pill ? pill.innerText.trim() : null, hint: /The list just changed under the pointer/.test(document.body.innerText) };
  }, at ? { ...at, on: true } : { x: 0, y: 0, on: false });
  const rectOf = async (page, loc, pad = 4) => { const b = await loc.boundingBox().catch(() => null); if (!b) return null; const d = await page.evaluate(() => devicePixelRatio); return [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad].map(n => Math.max(0, Math.round(n * d))); };
  const textBox = (page, re) => rectOf(page, visible(page.getByText(re)));
  /**
   * What a floating element (the pill, the hint) covers among the page title, the List/Stats tabs, the page header's
   * buttons, the column heads and any row's content (its words, icons and buttons): their names, empty when it covers
   * none. Null: the element isn't drawn.
   */
  const covers = (page, testId) => page.evaluate(id => {
    const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].find(e => e.getBoundingClientRect().width > 0);
    if (!el) return null;
    const f = el.getBoundingClientRect();
    const hit = r => r.width > 0 && r.left < f.right && f.left < r.right && r.top < f.bottom && f.top < r.bottom;
    const named = [];
    const leaf = re => [...document.querySelectorAll("*")].filter(e => e.childElementCount === 0 && re.test((e.textContent ?? "").trim()) && !el.contains(e));
    for (const e of leaf(/^Pull requests$/)) if (hit(e.getBoundingClientRect())) named.push("title");
    for (const e of document.querySelectorAll('[role="tab"]')) if (!el.contains(e) && hit(e.getBoundingClientRect())) named.push(`tab ${e.textContent.trim()}`);
    for (const e of leaf(/^(TITLE|REVIEWERS|STATUS|CHANGES|UPDATED)$/i)) if (hit(e.getBoundingClientRect())) named.push(`head ${e.textContent.trim()}`);
    for (const e of document.querySelectorAll('[aria-label="Pull requests settings"], [aria-label^="Repository"], [aria-label^="Search"], [aria-label^="Refresh"]')) if (!el.contains(e) && hit(e.getBoundingClientRect())) named.push(e.getAttribute("aria-label"));
    // A row's content, where it is visible (inside its scroll area's window): a word, an icon or a button under it.
    // The part of `r` its scroll areas show (a row half scrolled out is clipped at the area's edge, not drawn past it).
    const clip = (e, r) => { let x = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; for (let p = e.parentElement; p; p = p.parentElement) { if (!/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowY)) continue; const b = p.getBoundingClientRect(); x = { left: Math.max(x.left, b.left), right: Math.min(x.right, b.right), top: Math.max(x.top, b.top), bottom: Math.min(x.bottom, b.bottom) }; x.width = x.right > x.left && x.bottom > x.top ? x.right - x.left : 0; } return x; };
    for (const row of document.querySelectorAll("[data-pr-key]")) for (const e of row.querySelectorAll("svg, [role=button], img, *")) {
      if (e.childElementCount !== 0 && e.tagName !== "svg" && e.getAttribute("role") !== "button") continue;
      if (e.childElementCount === 0 && !(e.textContent ?? "").trim() && e.tagName !== "svg" && e.tagName !== "IMG") continue;
      if (hit(clip(e, e.getBoundingClientRect()))) { named.push(`row content ${row.getAttribute("data-pr-key")}`); break; }
    }
    return [...new Set(named)];
  }, testId);
  const mark = async (file, boxes) => {
    if (!existsSync(file)) return null;
    // Boxes are clamped to the frame (the shot is the window; a row past it is cut at its edge).
    const head = await fs.readFile(file); const W = head.readUInt32BE(16), H = head.readUInt32BE(20);
    const bs = boxes.filter(Boolean).map(([x, y, w, h]) => { const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(W - 1, x + w), y1 = Math.min(H - 1, y + h); return x1 - x0 > 4 && y1 - y0 > 4 ? [x0, y0, x1 - x0, y1 - y0] : null; }).filter(Boolean);
    if (!bs.length) return null;
    const outFile = file.replace(/\.png$/, "-marked.png");
    await exec(process.execPath, [HIGHLIGHT, file, ...bs.flatMap(b => ["--box", b.join(",")]), "-o", outFile]);
    return outFile;
  };
  const shotFile = name => join(out, `follow-up-${name}.png`);
  const open = async (page, vp) => {
    await page.setViewportSize(vp); await openHome(page); await page.goto(url());
    await rowOf(page, UNDER).waitFor({ timeout: 60_000 }); await page.waitForTimeout(600);
  };
  /** Parks the pointer on #2205's Merge, opens the gate and waits for the read to land: the pill (after) or a new order. */
  const land = async (page, o = {}) => {
    const m = mergeOf(page, UNDER); await m.waitFor({ timeout: 30_000 });
    const b = await m.boundingBox(); const at = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    if (!o.touch) { await page.mouse.move(at.x, at.y - 60, { steps: 3 }); await page.mouse.move(at.x, at.y, { steps: 3 }); page.keepPointer = true; }
    await page.waitForTimeout(300);
    const s0 = await state(page, at); const boxes = { merge: await rectOf(page, m) };
    const strip = [];
    if (o.strip) { const f = join(frames, `${o.strip}-loaded.png`); await page.screenshot({ path: f, animations: "disabled", caret: "hide" }); strip.push({ file: f, label: "Loaded: pointer on #2205's Merge", under: s0.under, box: boxes.merge }); }
    const opened = Date.now(); kit.PRS_FIXTURE.steady.gate.open();
    let s = s0; let landed = null;
    for (const t0 = Date.now(); Date.now() - t0 < 8000; await page.waitForTimeout(25)) {
      s = await state(page, at);
      if (s.pill || s.order.join() !== s0.order.join()) { landed = Date.now(); break; }
    }
    if (o.strip) for (const ms of [0, 150, 400, 900]) {
      const wait = landed ? landed + ms - Date.now() : 0; if (wait > 0) await page.waitForTimeout(wait);
      const took = landed ? Date.now() - landed : null;
      const f = join(frames, `${o.strip}-${ms}.png`); await page.screenshot({ path: f, animations: "disabled", caret: "hide" });
      const st = await state(page, at);
      const pillBox = st.pill ? await rectOf(page, visible(page.getByTestId("follow-up-prs-updates"))) : null;
      strip.push({ file: f, label: `${took ?? "?"} ms after the new read landed`, under: st.under, pill: st.pill, box: boxes.merge, pillBox });
    }
    return { at, s0, s: await state(page, at), landed: landed ? landed - opened : null, strip, boxes };
  };
  const composeStrip = async (name, vp, theme, strip, caption) => {
    const marked = [];
    for (const f of strip) marked.push(await mark(f.file, [f.box, f.pillBox]) ?? f.file);
    const w = vp.width; const h = vp.height;
    const imgs = await Promise.all(marked.map(async f => `data:image/png;base64,${(await fs.readFile(f)).toString("base64")}`));
    const W = (w / 2) * strip.length + 16 * (strip.length + 1); const H = h / 2 + 96;
    await shoot(name, { width: W, height: H }, theme, async page => {
      await page.setViewportSize({ width: W, height: H });
      const bg = theme === "light" ? "#f2f2f0" : "#0b0b0c"; const ink = theme === "light" ? "#1d1d1f" : "#e8e8ea";
      await page.setContent(`<body style="margin:0;background:${bg};color:${ink};font:13px -apple-system,Helvetica,Arial,sans-serif">
        <div style="padding:12px 16px 0;font-weight:600">${caption}</div>
        <div style="display:flex;gap:16px;padding:10px 16px">${strip.map((f, i) => `<figure style="margin:0;width:${w / 2}px"><img src="${imgs[i]}" style="width:${w / 2}px;height:${h / 2}px;border:1px solid #8884;border-radius:6px;display:block"><figcaption style="margin-top:6px">${f.label}: under the pointer <b>${(f.under ?? "nothing").replace("example/app", "")}</b>${f.pill ? ` · pill “${f.pill}”` : ""}</figcaption></figure>`).join("")}</div></body>`);
      await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
    }, { noWide: true });
  };
  const DESK = { width: 1440, height: 900 }; const PHONE_W = { width: 390, height: 844 };
  for (const theme of ["light", "dark"]) {
    // 1. The hold (after) or the swap (before), as a frame strip, and the held page itself.
    let hold = null;
    await reset(); await arm();
    await shoot(`prs-steady-hold-1440-${theme}`, DESK, theme, async page => {
      await open(page, DESK);
      hold = await land(page, { strip: `${before ? "before" : "after"}-1440-${theme}` });
      hold.boxes.pill = hold.s.pill ? await rectOf(page, visible(page.getByTestId("follow-up-prs-updates"))) : null;
      hold.covers = await covers(page, "follow-up-prs-updates");
      // The sections column's Ready to merge count against the held card's (5 beside 4 was the bug).
      const nav = visible(page.getByRole("button", { name: /^Ready to merge, \d+$/ }));
      hold.navReady = Number(/\d+$/.exec(await nav.getAttribute("aria-label").catch(() => "") ?? "")?.[0] ?? NaN);
      hold.cardReady = hold.s.order.filter(k => k.startsWith("ready|")).length;
      hold.boxes.nav = await rectOf(page, nav, 2);
      hold.boxes.row = await rectOf(page, rowOf(page, hold.s.under ?? UNDER), 2);
    }, { noWide: true });
    const underAll = hold?.strip.slice(1).map(f => f.under) ?? [];
    results.push({ shot: `prs-steady-hold-1440-${theme}`, landedMs: hold?.landed, under: underAll, pill: hold?.s.pill ?? null, covers: hold?.covers ?? null, navReady: hold?.navReady, cardReady: hold?.cardReady, orderBefore: hold?.s0.order, orderAfter: hold?.s.order,
      ok: !!hold?.landed && underAll.length === 4 && underAll.every(k => k === UNDER) && /^\d+ updates?$/.test(hold.s.pill ?? "") && hold.s.order.join() === hold.s0.order.join() && Array.isArray(hold.covers) && !hold.covers.length && hold.s.pill === "2 updates" && hold.navReady === hold.cardReady });
    await mark(shotFile(`prs-steady-hold-1440-${theme}`), [hold?.boxes.pill, hold?.boxes.merge, hold?.boxes.nav]);
    if (hold?.strip.length) await composeStrip(`prs-steady-strip-${before ? "before" : "after"}-1440-${theme}`, DESK, theme, hold.strip,
      `${before ? "main" : "this branch"}: the read lands while the pointer is parked on #2205's Merge; the rows hold and a pill counts what changed`);
    // The pill against the rows (review of #836: laid over the list it read as a cell of the row beneath): at the end of
    // the full list (scrolled there with the pointer still in it) and on a list shorter than the window.
    for (const [kind, vp] of [["end", DESK], ["short", { width: 1440, height: 2400 }]]) {
      let r = null;
      await reset(); await arm();
      await shoot(`prs-steady-${kind}-1440-${theme}`, vp, theme, async page => {
        await open(page, vp); const l = await land(page);
        if (kind === "end") { for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(60); } await page.waitForTimeout(400); }
        const st = await state(page, null);
        r = { pill: st.pill, held: st.order.join() === l.s0.order.join() };
        if (kind === "end") { const end = {}; end.covers = await covers(page, "follow-up-prs-updates"); r.end = end; }
        else { const short = {}; short.covers = await covers(page, "follow-up-prs-updates"); r.short = short; }
        r.box = await rectOf(page, visible(page.getByTestId("follow-up-prs-updates")));
        r.last = await page.evaluate(() => { const rows = [...document.querySelectorAll("[data-pr-key]")].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.top < innerHeight && b.bottom > 0; }); const b = rows.at(-1)?.getBoundingClientRect(); return b ? [b.x, b.y, b.width, b.height].map(n => Math.round(n * devicePixelRatio)) : null; });
        page.keepPointer = true;
      }, { noWide: true });
      const covered = (r?.end ?? r?.short)?.covers;
      results.push({ shot: `prs-steady-${kind}-1440-${theme}`, pill: r?.pill ?? null, held: r?.held, covers: covered ?? null, ok: !!r && r.pill === "2 updates" && r.held && Array.isArray(covered) && !covered.length });
      await mark(shotFile(`prs-steady-${kind}-1440-${theme}`), [r?.box, r?.last]);
    }
    // 2a. The pointer leaving applies the new order; 3. a click right back on the row that moved is refused, 600 ms later it runs.
    const sent = [];
    await reset(); await arm();
    let leave = null;
    await shoot(`prs-steady-leave-1440-${theme}`, DESK, theme, async page => {
      await open(page, DESK); const l = await land(page);
      await page.mouse.move(DESK.width - 4, 4, { steps: 4 }); await page.waitForTimeout(500);
      const s = await state(page, null);
      leave = { order: s.order, pill: s.pill, top: s.order.filter(k => k.startsWith("ready|"))[0] ?? null, held: l.s.order };
      leave.box = await rectOf(page, rowOf(page, JUMPER), 2);
      page.keepPointer = true;
    }, { noWide: true });
    results.push({ shot: `prs-steady-leave-1440-${theme}`, ...leave, ok: !!leave && !leave.pill && leave.top === `ready|${JUMPER}` && leave.order.join() !== leave.held.join() });
    await mark(shotFile(`prs-steady-leave-1440-${theme}`), [leave?.box]);
    await reset(); await arm();
    let refused = null;
    await shoot(`prs-steady-refused-1440-${theme}`, DESK, theme, async page => {
      await open(page, DESK); await land(page);
      await page.mouse.move(DESK.width - 4, 4, { steps: 4 }); await page.waitForTimeout(400);
      // Back on the first row of Ready to merge, which just moved there: the press is refused.
      const m = mergeOf(page, JUMPER); const b = await m.boundingBox();
      const n0 = sent.length;
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(700);
      const s1 = await state(page, null); const n1 = sent.length;
      refused = { hint: s1.hint, batchesAfterFastPress: n1 - n0 };
      refused.hintBox = await textBox(page, HINT); refused.mergeBox = await rectOf(page, m); refused.covers = await covers(page, "follow-up-prs-moved-hint");
      page.keepPointer = true;
    }, { noWide: true, ws: route(sent, false) });
    results.push({ shot: `prs-steady-refused-1440-${theme}`, ...refused, ok: !!refused && refused.hint && refused.batchesAfterFastPress === 0 && Array.isArray(refused.covers) && !refused.covers.length });
    await mark(shotFile(`prs-steady-refused-1440-${theme}`), [refused?.hintBox, refused?.mergeBox]);
    // The same press once the move is a second old runs.
    await reset(); await arm();
    let late = null;
    await shoot(`prs-steady-late-1440-${theme}`, DESK, theme, async page => {
      await open(page, DESK); await land(page);
      // The press windows time with performance.now (invariant 883): the move ages in real time, never the page's clock.
      await page.mouse.move(DESK.width - 4, 4, { steps: 4 }); await page.waitForTimeout(1000);
      const m = mergeOf(page, JUMPER); const b = await m.boundingBox();
      const n0 = sent.length;
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(800);
      late = { hint: (await state(page, null)).hint, batches: sent.length - n0, frame: sent.at(-1)?.frame ?? null };
      late.rowBox = await rectOf(page, rowOf(page, JUMPER), 2);
      page.keepPointer = true;
    }, { noWide: true, ws: route(sent, false) });
    results.push({ shot: `prs-steady-late-1440-${theme}`, ...late, ok: !!late && !late.hint && late.batches >= 1 && /2207/.test(late.frame ?? "") });
    await mark(shotFile(`prs-steady-late-1440-${theme}`), [late?.rowBox]);
    // 2b. The pill's press applies the new order.
    await reset(); await arm();
    let pill = null;
    await shoot(`prs-steady-pill-1440-${theme}`, DESK, theme, async page => {
      await open(page, DESK); const l = await land(page);
      await visible(page.getByTestId("follow-up-prs-updates")).click(); await page.waitForTimeout(500);
      const s = await state(page, null);
      pill = { was: l.s.pill, pill: s.pill, top: s.order.filter(k => k.startsWith("ready|"))[0] ?? null, changed: s.order.join() !== l.s.order.join() };
      pill.box = await rectOf(page, rowOf(page, JUMPER), 2);
      page.keepPointer = true;
    }, { noWide: true });
    results.push({ shot: `prs-steady-pill-1440-${theme}`, ...pill, ok: !!pill && !!pill.was && !pill.pill && pill.top === `ready|${JUMPER}` && pill.changed });
    await mark(shotFile(`prs-steady-pill-1440-${theme}`), [pill?.box]);
    // 3 (touch). A phone has no hover: the rows move; a tap on the moved row within 500 ms is refused, a second later it runs.
    await reset(); await arm();
    let touch = null;
    await shoot(`prs-steady-refused-390-${theme}`, PHONE_W, theme, async page => {
      await open(page, PHONE_W); const l = await land(page, { touch: true });
      // On a phone #2205's place now holds another PR (no hover holds the list): tap the Merge now there.
      const m = mergeOf(page, JUMPER); await m.waitFor({ timeout: 10_000 });
      const n0 = sent.length; await m.tap(); await page.waitForTimeout(700);
      touch = { moved: l.s.order.join() !== l.s0.order.join(), hint: (await state(page, null)).hint, batchesAfterFastTap: sent.length - n0 };
      touch.hintBox = await textBox(page, HINT); touch.mergeBox = await rectOf(page, m); touch.covers = await covers(page, "follow-up-prs-moved-hint");
    }, { mobile: true, ws: route(sent, false) });
    results.push({ shot: `prs-steady-refused-390-${theme}`, ...touch, ok: !!touch && touch.moved && touch.hint && touch.batchesAfterFastTap === 0 && Array.isArray(touch.covers) && !touch.covers.length });
    await mark(shotFile(`prs-steady-refused-390-${theme}`), [touch?.hintBox, touch?.mergeBox]);
    // The same tap once the move is a second old runs.
    await reset(); await arm();
    let lateTouch = null;
    await shoot(`prs-steady-late-390-${theme}`, PHONE_W, theme, async page => {
      await open(page, PHONE_W); await land(page, { touch: true });
      const m = mergeOf(page, JUMPER); await m.waitFor({ timeout: 10_000 });
      await page.waitForTimeout(1000);
      const n0 = sent.length; await m.tap(); await page.waitForTimeout(800);
      lateTouch = { hint: (await state(page, null)).hint, batches: sent.length - n0, frame: sent.at(-1)?.frame ?? null };
      lateTouch.rowBox = await rectOf(page, rowOf(page, JUMPER), 2);
    }, { mobile: true, ws: route(sent, false) });
    results.push({ shot: `prs-steady-late-390-${theme}`, ...lateTouch, ok: !!lateTouch && !lateTouch.hint && lateTouch.batches >= 1 && /2207/.test(lateTouch.frame ?? "") });
    await mark(shotFile(`prs-steady-late-390-${theme}`), [lateTouch?.rowBox]);
    // 4. An unconfirmed merge: "Merge not confirmed: …" with Check, never Retry.
    await reset();
    for (const [size, vp] of [["1440", DESK], ["390", PHONE_W]]) {
      let u = null;
      await shoot(`prs-steady-unconfirmed-${size}-${theme}`, vp, theme, async page => {
        await open(page, vp);
        const row = rowOf(page, UNDER);
        await visible(row.getByText(/Merge not confirmed:/)).waitFor({ timeout: 20_000 }).catch(() => {});
        await row.evaluate(el => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(300);
        const t = await row.innerText();
        u = { line: (/Merge not confirmed:[^\n]*/.exec(t) ?? [null])[0], check: await row.getByRole("button", { name: /^Check$/ }).filter({ visible: true }).count(), retry: await row.getByRole("button", { name: /^Retry$/ }).filter({ visible: true }).count() };
        u.box = await rectOf(page, row, 2);
        // The whole line, its advice included: never clamped or cut.
        u.whole = await row.evaluate(el => { const t = [...el.querySelectorAll("*")].find(e => e.childElementCount === 0 && /not confirmed:/.test(e.textContent ?? "")); return t ? { cut: t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1, advice: /check the PR before trying again/i.test(t.textContent ?? "") } : null; });
      }, { noWide: true, ws: route([], true), ...(size === "390" ? { mobile: true } : {}) });
      results.push({ shot: `prs-steady-unconfirmed-${size}-${theme}`, ...u, ok: !!u?.line && u.check >= 1 && u.retry === 0 && !!u.whole && !u.whole.cut && u.whole.advice });
      await mark(shotFile(`prs-steady-unconfirmed-${size}-${theme}`), [u?.box]);
    }
  }
  kit.PRS_FIXTURE.steady.gate?.open(); kit.PRS_FIXTURE.steady = { resort: false, gate: null };
  await fs.writeFile(join(out, before ? "prs-steady-before.json" : "prs-steady.json"), JSON.stringify(results, null, 2));
  const bad = results.filter(r => !r.ok);
  // `--prs-steady-before` shoots main to compare with: it records its checks and never fails on them.
  if (bad.length && !before) fail(`prs-steady: ${JSON.stringify(bad)}`);
}
