// --only source-hover: what each icon in the Assistant's row of sources says on hover and on a phone's long-press
// (an-icon-says-what-it-is). Every server name is invented.
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["source-hover"],
  paseo: 16,
  review: true,
  traits: ["overseer-provider", "seed-audit-billing-email"],
  init: k => { kit = k; },
  run: ({ shoot, call, home }) => sourceHoverShots({ shoot, call, home }),
};

/** Servers no product or recipe matches: before, each wore the same database icon and said nothing on hover. */
export const EXTRA = ["kestrel", "orbit-store", "tidepool", "acme-wiki"];

/**
 * The browser draws a `title` as its own tooltip, outside the page, so a screenshot never shows it. The shot reads the
 * hovered control's DOM title back and draws it beside the control, marked as the harness's drawing; a control with
 * no title fails the shot.
 */
async function drawTitle(page, locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  const title = await locator.evaluate(n => n.closest("[title]")?.getAttribute("title") ?? null);
  if (!title) throw new Error("source-hover: the hovered icon has no title");
  await page.evaluate(({ title, x, y }) => {
    const tip = document.createElement("div");
    tip.setAttribute("data-harness", "drawn-title");
    tip.textContent = title;
    Object.assign(tip.style, { position: "fixed", left: `${Math.max(8, Math.min(x, innerWidth - 300))}px`, top: `${y}px`, maxWidth: "290px", padding: "4px 8px", font: "12px system-ui, sans-serif",
      color: "#1f1f1f", background: "#f7f7f7", border: "1px solid #a0a0a0", borderRadius: "3px", boxShadow: "0 2px 6px rgba(0,0,0,0.25)", zIndex: 99999, pointerEvents: "none" });
    document.body.appendChild(tip);
  }, { title, x: box.x + box.width / 2 + 6, y: box.y + box.height + 8 });
  return title;
}

async function sourceHoverShots({ shoot, call, home }) {
  const { DESKTOP, PHONE, openHome, until } = kit;
  const visible = l => l.filter({ visible: true }).first();
  const RENAME = { issues: "linear", "team-chat": "slack", calendar: "google-calendar", notes: "notion" };
  await fs.writeFile(join(home, "sources-fixture.json"), JSON.stringify({ docs: true, rename: RENAME, extra: EXTRA }));
  await call("follow.overseer-start", {});
  const r = await call("follow.regenerate-day", {});
  if (!["started", "running"].includes(r.state)) throw new Error(`regenerate-day answered ${r.state}`);
  await until("the day's message", async () => { const d = await call("follow.daily-message", {}); return !d.running && !!d.message; }, { tries: 240, every: 250 });
  await call("follow.set-feature", { id: "compass", on: true });
  await call("follow.brief-sources", { check: true });
  await until("the sources", async () => { const v = await call("follow.brief-sources", {}); return !v.checking && EXTRA.every(n => v.sources.some(s => s.server === n)); }, { tries: 120, every: 250 });
  const open = size => async page => {
    await openHome(page); if (size) await page.setViewportSize(size);
    await visible(page.getByRole("button", { name: /^Assistant\. / })).click();
    await visible(page.getByTestId("follow-up-source-row")).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(900);
  };
  const chip = (page, name = "kestrel") => visible(page.getByTestId("follow-up-source-row").getByRole("button", { name: new RegExp(`^${name}: `, "i") }));
  await shoot("source-hover-desktop-light", DESKTOP, "light", async page => {
    await open(null)(page);
    await drawTitle(page, await chip(page));
  }, { noWide: true });
  await shoot("source-hover-connect-desktop-light", DESKTOP, "light", async page => {
    await open(null)(page);
    await drawTitle(page, visible(page.getByTestId("follow-up-source-row").getByRole("button", { name: /^Connect a source/ })));
  }, { noWide: true });
  // A phone has no hover: a long-press on the mark shows the same words as a label (a real touch, held).
  await shoot("source-hover-phone-dark", PHONE, "dark", async page => {
    await open(PHONE)(page);
    // A phone fits fewer marks; warehouse (a database server) is the first generic one in its row.
    const box = await (await chip(page, "warehouse")).boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const at = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at });
    await page.waitForTimeout(900);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await visible(page.getByText(/^Warehouse: /)).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(300);
    // Invariant 1009: the label stands against the pressed icon (within 3 px), never at the screen's foot.
    const tip = await page.locator("#follow-up-label-tip").boundingBox();
    const gap = Math.max(tip.x - (box.x + box.width), box.x - (tip.x + tip.width), tip.y - (box.y + box.height), box.y - (tip.y + tip.height), 0);
    if (gap > 3) throw new Error(`long-press label is ${gap}px from its icon: ${JSON.stringify({ tip, box })}`);
  }, { mobile: true });
}
