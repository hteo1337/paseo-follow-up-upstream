// --only cards: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";
import { tmpdir } from "node:os";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["cards"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => cardsShots({ shoot, call, seeded }),
};

/**
 * What an agent shows (`--only cards`, docs/cards.md): every card at every width the workspace view supports (phones
 * 360 and 390, the side panel at 400, the tab at about 1000, 1440 and 1900, Home's pane), light and dark; folded; the
 * ⋯ menu and Remove; Open large; a phone opening the pointed card from its question with the answers docked; the phone
 * before/after viewer. Each shot runs the guard: no page or card overflows sideways, nothing inside a card runs past
 * its edge (a table's own scroller aside), every folded card fits its height budget. Writes cards.json.
 */
async function cardsShots({ shoot, call, seeded }) {
  const { CARD_STATES, DESKTOP, PHONE, actPlanned, argv, cardSpecs, clockFile, fail, log, openChat, openHome, out, setDaemonClock, writeCardFixtures } = kit;
  // `--only cards` seeds every CARD_STATES workspace (others take only the first): name a missing one, never a TypeError.
  const seededCard = key => seeded.workspaces.find(w => w.key === key) ?? (() => { throw new Error(`cards: the seed has no ${key} workspace`); })();
  const checkout = seededCard("cards-checkout");
  const live = seededCard("cards-live");
  const spec = CARD_STATES[0];
  await writeCardFixtures(join(tmpdir(), "follow-up-shots-fixture", "app"));
  // The old card first, nine days back (it starts folded with its date); then every other card now.
  const clock = JSON.parse(await fs.readFile(clockFile, "utf8")); const nowFake = Math.round(clock.fake + (Date.now() - clock.real) * clock.rate);
  await setDaemonClock(nowFake - 9 * 24 * 3600_000);
  await call("follow.show", { agentId: checkout.agentId, id: "notes", title: "Release notes draft", blocks: [{ type: "text", md: "The notes for the checkout release, as of last week." }, { type: "list", items: [{ state: "done", text: "Draft" }, { state: "done", text: "Review" }] }] });
  await setDaemonClock(nowFake);
  for (const c of cardSpecs()) { const r = await call("follow.show", { agentId: checkout.agentId, ...c }); log(`cards: showed ${c.id} (${r.blocks} blocks, ${r.bytes} bytes${r.notes.length ? `; ${r.notes.join("; ")}` : ""})`); }
  await call("follow.ask-question", { agentId: checkout.agentId, title: "Ship the dark slides", question: "Ship the dark slides?", options: [{ letter: "A", label: "Ship it" }, { letter: "B", label: "Changes first" }], recommend: "A", links: [{ card: "renders" }] });
  // The live matrix: its agent is in a turn, and it changed a row (the blue edge).
  const matrix = cardSpecs().find(c => c.id === "matrix");
  await call("follow.show", { agentId: live.agentId, id: "matrix", title: matrix.title, blocks: matrix.blocks });
  await call("follow.show", { agentId: live.agentId, id: "matrix", blocks: [{ ...matrix.blocks[0], id: matrix.blocks[0].id ?? "b1" }] }).catch(() => undefined);
  const results = [];
  // The guard judges settled layout only (`cards-guard-measures-settled-layout`): every visible card has run its own
  // layout pass (data-laid-out) and two reads 300 ms apart agree. 2026-12-05 (Paseo 0.19.1): a fixed 600 ms caught
  // tab-1440-dark mid-layout, the queue card "laid out for 0px", while its light twin passed with settled sizes.
  const settledCards = page => page.evaluate(() => [...document.querySelectorAll("[data-shown-card]")].filter(c => c.getClientRects().length && c.checkVisibility())
    .map(c => `${c.dataset.shownCard}:${c.dataset.folded === "1" ? "f" : Number(c.dataset.laidOut) || 0}:${Math.round(c.getBoundingClientRect().width)}x${Math.round(c.getBoundingClientRect().height)}`).join("|"));
  const guard = name => async page => {
    await page.waitForTimeout(600);
    let last = null;
    for (let i = 0; i < 40; i++) {
      const now = await settledCards(page);
      if (now === last && !now.split("|").some(c => c.split(":")[1] === "0")) break;
      last = now; await page.waitForTimeout(300);
    }
    const g = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const cards = [];
      for (const card of document.querySelectorAll("[data-shown-card]")) {
        if (!card.getClientRects().length || !card.checkVisibility()) continue;
        const r = card.getBoundingClientRect();
        const view = card.closest('[data-testid^="follow-up-view-"]') ?? document.body; const vr = view.getBoundingClientRect();
        let worst = 0, who = null;
        for (const el of card.querySelectorAll("*")) {
          if (!el.getClientRects().length) continue;
          let p = el.parentElement, clipped = false;
          while (p && p !== card) { const s = getComputedStyle(p); if (["auto", "scroll", "hidden", "clip"].includes(s.overflowX)) { clipped = true; break; } p = p.parentElement; }
          if (clipped) continue;
          const over = el.getBoundingClientRect().right - r.right;
          if (over > worst) { worst = over; who = `${el.tagName} ${(el.textContent || "").slice(0, 40)}`; }
        }
        // Where the worst one sits: each ancestor up to the card with its width and overflow, so a failure says which box let it out.
        let chain = "";
        if (worst > 1) { const el = [...card.querySelectorAll("*")].find(e => `${e.tagName} ${(e.textContent || "").slice(0, 40)}` === who && Math.abs(e.getBoundingClientRect().right - r.right - worst) < 0.5); for (let p = el?.parentElement, n = 0; p && p !== card && n < 8; p = p.parentElement, n++) { const s = getComputedStyle(p); chain += ` < ${p.tagName}[w${Math.round(p.getBoundingClientRect().width)} ox:${s.overflowX} ${s.display}${s.flexDirection === "row" ? " row" : ""}]`; } }
        // A table marked as scrolling sideways must hold a real scroller whose content is wider than it (else its last columns are cut, unreachable).
        const stuck = [...card.querySelectorAll('[aria-label$="scrolls sideways"]')].filter(t => ![...t.querySelectorAll("*")].some(e => ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1)).length;
        cards.push({ id: card.dataset.shownCard, folded: card.dataset.folded === "1", budget: Number(card.dataset.budget), width: Math.round(r.width), laidOut: Number(card.dataset.laidOut), height: Math.round(r.height), past: Math.round(r.right - Math.min(vr.right, vw)), overflow: Math.round(worst), who: who && `${who}${chain}`, stuck });
      }
      return { page: document.documentElement.scrollWidth - vw, cards };
    });
    const bad = [];
    if (g.page > 0) bad.push(`the page scrolls sideways by ${g.page}px`);
    for (const c of g.cards) {
      if (c.past > 1) bad.push(`${c.id} runs ${c.past}px past the view`);
      if (c.overflow > 1) bad.push(`${c.id}: ${c.who} runs ${c.overflow}px past the card`);
      if (c.stuck) bad.push(`${c.id}: ${c.stuck} wide table(s) can't scroll sideways (card ${c.width}px, laid out for ${c.laidOut}px)`);
      if (c.folded && c.height > c.budget) bad.push(`${c.id} is ${c.height}px tall folded (budget ${c.budget})`);
    }
    results.push({ shot: name, cards: g.cards.length, ok: !bad.length, bad, sizes: g.cards.map(c => `${c.id}:${c.width}x${c.height}${c.folded ? " folded" : ""}`) });
    log(`cards ${name}: ${g.cards.length} cards ${bad.length ? `FAILED ${bad.join("; ")}` : "ok"}`);
    if (!g.cards.length) throw new Error(`${name}: no card on screen`);
  };
  const card = (page, id) => page.locator(`[data-shown-card="${id}"]`).filter({ visible: true }).first();
  // A card is framed when its title row is in the top half of the view, or the page is scrolled as far as it goes and
  // the title row is on screen (a card near the end can't reach the top).
  const framed = (page, id) => card(page, id).evaluate(el => {
    let sc = el.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    const top = el.getBoundingClientRect().top;
    const atEnd = !sc || sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
    return (top >= -1 && top < innerHeight / 2) || (atEnd && top >= -1 && top < innerHeight - 120);
  });
  // The view's columns re-place cards as their heights are measured (media, the Chat card's turn), so wait until every
  // card has stood still for a second (four looks 250 ms apart, at most 15 s) before framing one.
  const settled = async page => {
    let last = ""; let still = 0;
    for (let i = 0; i < 60 && still < 4; i++) {
      const now = await page.evaluate(() => [...document.querySelectorAll("[data-shown-card]")].map(e => { const r = e.getBoundingClientRect(); return `${e.dataset.shownCard}:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.height)}`; }).join("|"));
      still = now === last ? still + 1 : 0; last = now;
      await page.waitForTimeout(250);
    }
  };
  // Scrolls the card to the top and checks it stays framed across two looks (a card that settles late, the Chat
  // card's turn loading, can pull the view after one scrollIntoView and the shot would frame the wrong cards).
  const toCard = async (page, id) => {
    await card(page, id).waitFor({ timeout: 60_000 });
    await settled(page);
    for (let i = 0; i < 8; i++) {
      await card(page, id).evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(500);
      if (await framed(page, id)) { await page.waitForTimeout(400); if (await framed(page, id)) return; }
    }
    fail(`cards: ${id} won't stay framed at the top of the view`);
  };
  /** The guard's last look before the shot: the card the shot names is still framed. */
  const stillFramed = async (page, id, shot) => { if (!(await framed(page, id))) fail(`cards guard: ${shot}: the named card ${id} isn't framed`); };
  const foldAll = async (page, want) => {
    for (const b of await page.locator("[data-shown-card] [aria-expanded]").all()) if (await b.isVisible() && (await b.getAttribute("aria-expanded")) !== String(want)) { await b.click(); await page.waitForTimeout(80); }
  };
  const tab = async (page, width) => {
    await page.setViewportSize({ width, height: 1000 });
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await card(page, "renders").waitFor({ timeout: 60_000 });
  };
  const sidePanel = async page => {
    await page.setViewportSize({ ...DESKTOP, height: 1000 });
    await openChat(page, spec.title, spec.prompt);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await card(page, "renders").waitFor({ timeout: 60_000 });
  };
  const phoneHome = async (page, size) => {
    await openHome(page); await page.setViewportSize(size); await openHomeRow(page, spec.title);
    await card(page, "renders").waitFor({ timeout: 60_000 });
  };
  // 2.6.0's notes image (`--shot '^notes-cards'`): the workspace view's tab at about 1000 wide, the benchmark card (bars
  // and a table) cropped to the card; CHANGELOG.md pins it to a commit, never main.
  await shoot("notes-cards", { width: 1320, height: 900 }, "dark", async page => {
    await tab(page, 1320); await page.setViewportSize({ width: 1320, height: 900 });
    await toCard(page, "perf"); await guard("notes-cards")(page);
    // The card alone, with a little of the view around it (the column beside it holds the stress-test card).
    const b = await card(page, "perf").boundingBox();
    return { x: b.x - 12, y: Math.max(0, b.y - 12), width: b.width + 24, height: Math.min(900 - Math.max(0, b.y - 12), b.height + 24) };
  }, { scale: 2 });
  // `--only cards --shot card-scrollbar` (invariant 834, a-scrollbar-never-flips-a-layout): scrollbars that take space
  // (a styled 15 px bar, as on Windows or macOS with a mouse), the new view's reader with a card of 8 images, at window
  // heights stepped through the range where the card's grid sits at the reader's edge. At each height it counts how
  // often the card's laid-out width changes in 700 ms with nothing touched; any height past 2 fails. Writes
  // card-scrollbar.json, the worst height's card and 8 frames of it 60 ms apart (card-scrollbar-frame-N).
  if (!argv.includes("--shot") || new RegExp(argv[argv.indexOf("--shot") + 1]).test("card-scrollbar")) {
    const GRID8 = { id: "grid8", title: "Settings page, before and after", blocks: [
      { type: "text", md: "Eight screenshots of the new settings page. The last two are the narrow window." },
      { type: "media", layout: "grid", items: Array.from({ length: 8 }, (_, i) => ({ src: `ui/after-${i + 1}.png`, label: `Screen ${i + 1}` })) }] };
    await call("follow.show", { agentId: checkout.agentId, ...GRID8 });
    await actPlanned(call, checkout.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
    const BAR_CSS = "::-webkit-scrollbar{width:15px;height:15px;background:rgba(128,128,128,.12)} ::-webkit-scrollbar-thumb{background:rgba(128,128,128,.55);border-radius:7px}";
    const bypass = { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } };
    const WIDTH = Number(process.env.CARD_SCROLLBAR_WIDTH ?? 1320);
    const sweep = []; let worst = null;
    try {
      await shoot("card-scrollbar", { width: WIDTH, height: 900 }, "dark", async page => {
        await openChat(page, spec.title, spec.prompt);
        await page.addStyleTag({ content: BAR_CSS });
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        const index = page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
        await index.waitFor({ timeout: 60_000 });
        // CARD_SCROLLBAR_VIEW=overview: the card on the overview board (its columns) instead of the reader.
        if (process.env.CARD_SCROLLBAR_VIEW !== "overview") await index.getByRole("button", { name: /Settings page, before and after/ }).filter({ visible: true }).first().click({ timeout: 30_000 });
        await card(page, "grid8").waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
        const flips = () => page.evaluate(() => new Promise(done => {
          const el = [...document.querySelectorAll('[data-shown-card="grid8"]')].find(e => e.checkVisibility());
          if (!el) return done(-1);
          let n = 0; const mo = new MutationObserver(() => n++); mo.observe(el, { attributes: true, attributeFilter: ["data-laid-out"] });
          setTimeout(() => { mo.disconnect(); done(n); }, 700);
        }));
        const from = Number(process.env.CARD_SCROLLBAR_FROM ?? 480), to = Number(process.env.CARD_SCROLLBAR_TO ?? 1300), step = Number(process.env.CARD_SCROLLBAR_STEP ?? 3);
        for (let h = from; h <= to; h += step) {
          await page.setViewportSize({ width: WIDTH, height: h }); await page.waitForTimeout(150);
          const n = await flips();
          // Where the card's scroll view stands: its bar's room, whether it overflows, the card's laid-out width.
          const at = await page.evaluate(() => {
            const el = [...document.querySelectorAll('[data-shown-card="grid8"]')].find(e => e.checkVisibility());
            let sc = el?.parentElement; while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
            return sc ? { gutter: sc.offsetWidth - sc.clientWidth, overflows: sc.scrollHeight > sc.clientHeight, laidOut: Number(el.dataset.laidOut), card: Math.round(el.getBoundingClientRect().width) } : null;
          });
          sweep.push({ height: h, flips: n, ...at });
          if (n > (worst?.flips ?? 0)) worst = { height: h, flips: n };
        }
        const at = Number(process.env.CARD_SCROLLBAR_AT ?? worst?.height ?? 900);
        await page.setViewportSize({ width: WIDTH, height: at }); await page.waitForTimeout(400);
        const box = await card(page, "grid8").boundingBox();
        const clip = { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(WIDTH - Math.max(0, box.x - 8), box.width + 40), height: Math.min(at - Math.max(0, box.y - 8), box.height + 16) };
        for (let i = 0; i < 8; i++) { await fs.writeFile(join(out, `card-scrollbar-frame-${i + 1}.png`), await page.screenshot({ clip })); await page.waitForTimeout(60); }
        await page.setViewportSize({ width: WIDTH, height: at });
        return { x: 0, y: 0, width: WIDTH, height: at };
      }, bypass);
    } finally {
      await actPlanned(call, checkout.agentId, "set_display", { values: { enable_workspace_view_beta: false } });
      await call("follow.card-act", { workspaceId: (await call("follow.list", {})).workspaces.find(w => w.title === spec.title).id, id: "grid8", action: "remove" }).catch(() => undefined);
    }
    const bad = sweep.filter(s => s.flips > 2);
    await fs.writeFile(join(out, "card-scrollbar.json"), JSON.stringify({ width: WIDTH, worst, flickering: bad, sweep }, null, 2));
    log(`card-scrollbar: ${sweep.length} heights, worst ${JSON.stringify(worst)}, ${bad.length} flickering`);
    if (bad.length && !process.env.CARD_SCROLLBAR_REPORT_ONLY) fail(`card-scrollbar: the card's width flips at ${bad.length} window heights (worst ${worst.flips} times in 700 ms at ${worst.height}px)`);
  }
  const IDS = ["renders", "queue", "perf", "matrix", "migrate", "findings", "report", "limits", "notes"];
  const viewerResults = []; let reopenViewer = async () => {};
  /** The open viewer: topmost at its four corners and centre, covering the window, its Previous/Next at the bottom. */
  const viewerHit = page => page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].filter(d => d.checkVisibility());
    const dialog = dialogs.at(-1); const W = innerWidth, H = innerHeight; const bad = [];
    if (!dialog) return { ok: false, bad: ["no viewer on screen"] };
    const r = dialog.getBoundingClientRect();
    if (r.left > 1 || r.top > 1 || r.right < W - 1 || r.bottom < H - 1) bad.push(`covers ${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)} of ${W}x${H}`);
    for (const [x, y, at] of [[3, 3, "top left"], [W - 3, 3, "top right"], [3, H - 3, "bottom left"], [W - 3, H - 3, "bottom right"], [W / 2, H / 2, "centre"]]) {
      const el = document.elementFromPoint(x, y);
      if (!el || !dialog.contains(el)) bad.push(`${at}: ${el ? `${el.tagName} "${(el.textContent || "").slice(0, 30)}"` : "nothing"} is on top`);
    }
    const nav = [...dialog.querySelectorAll('[aria-label="Previous"],[aria-label="Next"]')].map(b => b.getBoundingClientRect());
    for (const b of nav) if (b.bottom < H - 120 || b.top > H) bad.push(`Previous/Next at ${Math.round(b.top)} of ${H}`);
    const img = [...dialog.querySelectorAll("img")].map(i => i.getBoundingClientRect()).find(i => i.width > 40);
    if (img && (img.left < -1 || img.right > W + 1 || img.top < -1 || img.bottom > H + 1)) bad.push(`image cropped: ${Math.round(img.left)},${Math.round(img.top)} to ${Math.round(img.right)},${Math.round(img.bottom)}`);
    return { ok: !bad.length, bad, rect: [r.left, r.top, r.width, r.height].map(Math.round), nav: nav.length };
  });
  /** After the frame: the arrows step a gallery, Esc closes, and the X closes once it's open again. */
  const viewerKeys = async (page, kind, reopen) => {
    const bad = []; const title = () => page.locator('[role="dialog"][aria-modal="true"]').last().innerText().catch(() => "");
    const open = () => page.locator('[role="dialog"][aria-modal="true"]').filter({ visible: true }).count();
    if (kind !== "single") { const before = await title(); await page.keyboard.press("ArrowRight"); await page.waitForTimeout(300); if ((await title()) === before) bad.push("ArrowRight didn't step"); await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(300); if ((await title()) !== before) bad.push("ArrowLeft didn't step back"); }
    await page.keyboard.press("Escape"); await page.waitForTimeout(400);
    if (await open()) bad.push("Esc didn't close it");
    else { await reopen(); await page.getByRole("button", { name: "Close" }).last().click(); await page.waitForTimeout(400); if (await open()) bad.push("Close didn't close it"); }
    // A click outside the image (the dimmed backdrop, the window's bottom left corner) closes it too.
    if (!(await open())) { await reopen(); const vp = page.viewportSize(); await page.mouse.click(6, vp.height - 6); await page.waitForTimeout(400); if (await open()) bad.push("a click outside didn't close it"); }
    return { keys: bad.length ? bad : "ok" };
  };
  for (const theme of ["light", "dark"]) {
    // The tab: window less Paseo's sidebar (320): about 1000, 1440 and 1900 wide (two, two and three columns).
    for (const width of [1320, 1760, 2220]) {
      await shoot(`cards-tab-${width - 320}-${theme}`, { width, height: 1000 }, theme, async page => { await tab(page, width); await guard(`tab-${width - 320}-${theme}`)(page); });
      await shoot(`cards-tab-${width - 320}-folded-${theme}`, { width, height: 1000 }, theme, async page => { await tab(page, width); await foldAll(page, false); await toCard(page, "renders"); await guard(`tab-${width - 320}-folded-${theme}`)(page); }, { after: page => foldAll(page, true) });
    }
    for (const id of ["limits", "report", "findings"]) await shoot(`cards-tab-1000-${id}-${theme}`, { width: 1320, height: 1000 }, theme, async page => { await tab(page, 1320); await toCard(page, id); await guard(`tab-1000-${id}-${theme}`)(page); await stillFramed(page, id, `tab-1000-${id}-${theme}`); });
    await shoot(`cards-panel-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await sidePanel(page); await guard(`panel-${theme}`)(page); });
    for (const id of IDS) await shoot(`cards-panel-${id}-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await sidePanel(page); await toCard(page, id); await guard(`panel-${id}-${theme}`)(page); await stillFramed(page, id, `panel-${id}-${theme}`); });
    await shoot(`cards-panel-folded-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await sidePanel(page); await foldAll(page, false); await toCard(page, "renders"); await guard(`panel-folded-${theme}`)(page); }, { after: page => foldAll(page, true) });
    await shoot(`cards-home-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await openHome(page); await openHomeRow(page, spec.title); await card(page, "renders").waitFor({ timeout: 60_000 }); await guard(`home-${theme}`)(page); });
    for (const phone of [{ width: 360, height: 780 }, PHONE]) for (const id of IDS) {
      await shoot(`cards-phone-${phone.width}-${id}-${theme}`, phone, theme, async page => { await phoneHome(page, phone); await toCard(page, id); await guard(`phone-${phone.width}-${id}-${theme}`)(page); await stillFramed(page, id, `phone-${phone.width}-${id}-${theme}`); });
    }
    await shoot(`cards-phone-360-folded-${theme}`, { width: 360, height: 780 }, theme, async page => { await phoneHome(page, { width: 360, height: 780 }); await foldAll(page, false); await toCard(page, "renders"); await guard(`phone-360-folded-${theme}`)(page); }, { after: page => foldAll(page, true) });
    // The live matrix (green "live"), on the workspace whose agent is in a turn.
    await shoot(`cards-live-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => {
      await page.setViewportSize({ ...DESKTOP, height: 1000 });
      await openChat(page, CARD_STATES[1].title, CARD_STATES[1].prompt);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await toCard(page, "matrix"); await guard(`live-${theme}`)(page);
    });
    // The ? beside ⋯ (card-hint): at rest, then its words shown, in the tab at 1440x900, the side panel and a phone
    // (tapped: no hover). `--only cards --shot card-hint` shoots just these.
    const hintQ = page => page.getByRole("button", { name: /^About README slides/ }).filter({ visible: true }).first();
    const hintWords = page => page.getByText(/made this to show you its work/).filter({ visible: true }).first();
    const hintShots = [["tab", DESKTOP, async page => { await tab(page, DESKTOP.width); await page.setViewportSize(DESKTOP); }], ["panel", DESKTOP, async page => { await sidePanel(page); await page.setViewportSize(DESKTOP); }], ["phone", PHONE, page => phoneHome(page, PHONE)]];
    for (const [where, size, open] of hintShots) {
      // The phone shots run with touch (no hover there: a tap pins the words); the hover shot keeps the pointer on the ?.
      const touch = where === "phone" ? { mobile: true } : {};
      await shoot(`card-hint-${where}-rest-${theme}`, size, theme, async page => { await open(page); await toCard(page, "renders"); await hintQ(page).waitFor(); }, touch);
      await shoot(`card-hint-${where}-shown-${theme}`, size, theme, async page => {
        await open(page); await toCard(page, "renders");
        if (where === "phone") await hintQ(page).tap(); else { await hintQ(page).hover(); page.keepPointer = true; page.keepFocus = true; }
        await hintWords(page).waitFor(); await page.waitForTimeout(300);
      }, touch);
    }
    // The ⋯ menu, then Remove: gone on the click, with Undo in the toast (every-remove-is-instant); put back after.
    await shoot(`cards-menu-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await sidePanel(page); await toCard(page, "perf"); await page.getByRole("button", { name: /^More actions for Checkout API latency/ }).first().click(); await page.getByText("Open large").first().waitFor(); });
    await shoot(`cards-removed-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await sidePanel(page); await toCard(page, "perf"); await page.getByRole("button", { name: /^More actions for Checkout API latency/ }).first().click(); await page.getByText("Remove", { exact: true }).first().click(); await page.getByText(/^Removed Checkout API latency/).first().waitFor(); },
      { after: async () => { await call("follow.card-act", { workspaceId: (await call("follow.list", {})).workspaces.find(w => w.title === spec.title).id, id: "perf", action: "undo" }); } });
    // Open large: the card's own screen, with the question docked under it.
    await shoot(`cards-large-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await sidePanel(page); await page.getByRole("button", { name: /^More actions for README slides/ }).first().click(); await page.getByText("Open large").first().click(); await page.locator('[data-shown-card="renders"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(800); await guard(`large-${theme}`)(page); });
    // A phone: the question's card row opens the card full screen, its answers docked.
    await shoot(`cards-phone-question-${theme}`, PHONE, theme, async page => { await phoneHome(page, PHONE); await page.getByRole("link", { name: /^README slides, dark look/ }).filter({ visible: true }).first().click(); await page.locator('[data-shown-card="renders"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(800); await guard(`phone-question-${theme}`)(page); });
    // The phone viewer: a pair, then held to see the before.
    await shoot(`cards-phone-viewer-${theme}`, { width: 360, height: 780 }, theme, async page => { await phoneHome(page, { width: 360, height: 780 }); await toCard(page, "renders"); await page.getByRole("button", { name: /^2 · Answer in seconds, after/ }).filter({ visible: true }).first().click(); await page.getByText("Press and hold the image").first().waitFor(); await page.waitForTimeout(800); });
    await shoot(`cards-phone-viewer-before-${theme}`, { width: 360, height: 780 }, theme, async page => { await phoneHome(page, { width: 360, height: 780 }); await toCard(page, "renders"); await page.getByRole("button", { name: /^2 · Answer in seconds, after/ }).filter({ visible: true }).first().click(); await page.getByRole("radio", { name: "Before" }).last().click(); await page.waitForTimeout(800); });
    // The viewer covers the window (a-full-window-layer-covers-the-window), wherever the card sits: the tab's left and
    // right columns at 1440x900 and 1280x800, the side panel, Home's pane and a phone; a single image (a files row), a
    // before/after pair and a gallery. `--only cards --shot card-viewer` shoots just these; writes card-viewer.json.
    const VIEWED = { single: ["report", /^Dashboard at peak$/], pair: ["renders", /^2 · Answer in seconds, after/], gallery: ["limits", /^A wide banner$/] };
    const viewerPlaces = [
      ...[DESKTOP, { width: 1280, height: 800 }].map(size => [`tab-${size.width}`, size, async page => { await tab(page, size.width); await page.setViewportSize(size); }]),
      ["panel", DESKTOP, sidePanel],
      ["home", DESKTOP, async page => { await openHome(page); await openHomeRow(page, spec.title); await card(page, "renders").waitFor({ timeout: 60_000 }); }],
      ["phone", PHONE, page => phoneHome(page, PHONE)],
    ];
    for (const [where, size, open] of viewerPlaces) for (const [kind, [id, name]] of Object.entries(VIEWED)) {
      if (where === "phone" && kind === "pair") continue; // cards-phone-viewer-* above
      const shot = `card-viewer-${where}-${kind}-${theme}`;
      await shoot(shot, size, theme, async page => {
        await open(page); await toCard(page, id);
        const opener = card(page, id).getByRole("button", { name }).filter({ visible: true }).first();
        reopenViewer = async () => { await opener.click(); await page.getByRole("button", { name: "Close" }).last().waitFor(); await page.waitForTimeout(300); };
        await opener.scrollIntoViewIfNeeded();
        const column = await card(page, id).evaluate(el => { const r = el.getBoundingClientRect(); const v = (el.closest('[data-testid^="follow-up-view-"]') ?? document.body).getBoundingClientRect(); return r.left + r.width / 2 < v.left + v.width / 2 ? "left" : "right"; });
        await opener.click();
        await page.getByRole("button", { name: "Close" }).last().waitFor();
        await page.waitForTimeout(600);
        viewerResults.push({ shot, column, ...(await viewerHit(page)) });
      }, { after: async page => { const r = viewerResults.at(-1); if (r?.shot === shot) Object.assign(r, await viewerKeys(page, kind, reopenViewer)); } });
    }
  }
  await fs.writeFile(join(out, "cards.json"), JSON.stringify(results, null, 2));
  if (viewerResults.length) {
    await fs.writeFile(join(out, "card-viewer.json"), JSON.stringify(viewerResults, null, 2));
    const vf = viewerResults.filter(r => r.bad?.length || (r.keys && r.keys !== "ok"));
    log(`card viewer: ${viewerResults.length - vf.length}/${viewerResults.length} ok`);
    if (vf.length) throw new Error(`card viewer: ${vf.map(f => `${f.shot}: ${[...(f.bad ?? []), ...(f.keys === "ok" ? [] : f.keys ?? [])].join("; ")}`).join(" | ")}`);
  }
  const failed = results.filter(r => !r.ok);
  log(`cards: ${results.length - failed.length}/${results.length} guard checks passed`);
  if (failed.length) throw new Error(`cards guard: ${failed.map(f => `${f.shot}: ${f.bad.join("; ")}`).join(" | ")}`);
}
