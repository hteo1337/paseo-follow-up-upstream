// --only split-scroll: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openCatchUp } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["split-scroll"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => splitScrollShots({ shoot, call, seeded }),
};

const SPLIT_CARD = { id: "density", title: "Row density, compact and roomy", blocks: [
  { type: "text", md: "The acme dashboard at both densities with made-up data. **Compact fits 14 rows on a laptop; roomy fits 9.**" },
  { type: "table", columns: ["", "Compact", "Roomy"], rows: [["Rows on a 13\" laptop", "14", "9"], ["Row height", "32 px", "48 px"], ["Tap target on a phone", "40 px", "48 px"]] }] };

const SPLIT_QUESTION = "Which row density should the acme dashboard ship with? Both are drawn in the card above. "
  + "Compact fits more rows on a laptop, which the support team asked for, but its tap targets are under the 44 px our phone guide asks for. "
  + "Roomy reads better on a phone and matches the settings screens, and it costs five rows on a laptop. "
  + "A switch keeps both and adds a setting the team has to keep working. The design review is on Thursday, so I'd like the call before then.";

const SPLIT_OPTIONS = [
  { letter: "A", label: "Ship the compact rows", consequence: "Fourteen rows on a laptop; the phone's tap targets stay at 40 px until a follow-up." },
  { letter: "B", label: "Ship the roomy rows", consequence: "Nine rows on a laptop; every tap target meets the phone guide on day one." },
  { letter: "C", label: "Ship both behind a switch", consequence: "Both densities with a setting under Display; about two more days of work and tests." },
];

/**
 * split-scroll (invariant 307): Catch up on a phone (390x844 and a short 390x640), light and dark: the question's card
 * link opens the card with the question docked under it; then the dock scrolled to its bottom. The check: the last
 * option and Send can be brought fully on screen by scrolling the question's own half. `--split-scroll-before` names
 * the shots `before-split-*` and records without failing (main's code). Writes split-scroll.json.
 */
async function splitScrollShots({ shoot, call, seeded }) {
  const { PHONE, argv, log, openHome, out } = kit;
  const before = argv.includes("--split-scroll-before");
  const name = n => `${before ? "before-" : ""}split-${n}`;
  const ws = seeded.workspaces.find(w => w.key === "split-density") ?? (() => { throw new Error("split-scroll: the seed has no split-density workspace"); })();
  await call("follow.show", { agentId: ws.agentId, ...SPLIT_CARD });
  await call("follow.ask-question", { agentId: ws.agentId, title: "Dashboard row density", question: SPLIT_QUESTION, options: SPLIT_OPTIONS, recommend: "B", links: [{ card: SPLIT_CARD.id }] });
  const results = [];
  const openSplit = async (page, size) => {
    await openHome(page); await page.setViewportSize(size);
    await openCatchUp(page);
    const link = () => page.getByRole("link", { name: new RegExp(`^${SPLIT_CARD.title}`) }).filter({ visible: true }).first();
    for (let i = 0; !(await link().isVisible()); i++) {
      if (i > 20) throw new Error("split-scroll: no card link in Catch up");
      await page.getByRole("button", { name: /^Skip this (?!workspace)/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(250);
    }
    await link().click();
    await page.locator(`[data-shown-card="${SPLIT_CARD.id}"]`).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1000);
  };
  // Scroll Send's own scroller to its end, then measure the last option and Send against the window.
  const reach = page => page.evaluate(({ last }) => {
    const send = [...document.querySelectorAll('[aria-label^="Send your "]')].find(e => e.getClientRects().length);
    const option = [...document.querySelectorAll("[aria-label]")].find(e => e.getAttribute("aria-label")?.startsWith(`C. ${last}`) && e.getClientRects().length);
    if (!send || !option) return { error: `missing ${send ? "" : "Send "}${option ? "" : "option C"}` };
    let sc = send.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    if (sc) sc.scrollTop = sc.scrollHeight;
    const vh = innerHeight;
    const inView = el => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = Math.min(r.bottom - 2, vh - 1); const hit = document.elementFromPoint(x, y); return r.top >= 0 && r.bottom <= vh + 0.5 && !!hit && (el === hit || el.contains(hit)); };
    const card = document.querySelector('[data-shown-card]')?.getBoundingClientRect();
    return { scroller: sc ? (sc.dataset.dockScroll ? "dock" : "content") : null, send: inView(send), option: inView(option), sendBottom: Math.round(send.getBoundingClientRect().bottom), vh, cardTop: card ? Math.round(card.top) : null };
  }, { last: SPLIT_OPTIONS[2].label });
  for (const size of [PHONE, { width: 390, height: 640 }]) for (const theme of ["light", "dark"]) {
    const tag = `${size.height}-${theme}`;
    await shoot(name(`open-${tag}`), size, theme, async page => { await openSplit(page, size); });
    await shoot(name(`scrolled-${tag}`), size, theme, async page => {
      await openSplit(page, size);
      const r = await reach(page); await page.waitForTimeout(400);
      const ok = !r.error && r.send && r.option && r.scroller === "dock";
      results.push({ shot: name(`scrolled-${tag}`), ok, ...r });
      log(`split-scroll ${tag}: ${ok ? "ok" : `FAILED ${JSON.stringify(r)}`}`);
      if (!ok && !before) throw new Error(`split-scroll ${tag}: the question's last option and Send can't be scrolled into view (${JSON.stringify(r)})`);
    });
  }
  await fs.writeFile(join(out, `${before ? "before-" : ""}split-scroll.json`), JSON.stringify(results, null, 2));
}
