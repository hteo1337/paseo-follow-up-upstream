// --only view-r-resources: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";
import { tmpdir } from "node:os";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["view-r-resources"],
  review: true,
  traits: ["fixture-owners"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => viewRResourcesShots({ shoot, call, seeded }),
};

/**
 * One Resources section (`--only view-r-resources`, invariants 272 and 273) on view-r's packed workspace (R_STATES[0]),
 * light and dark, each the whole Paseo window: the tab (1440x900), the side panel (1440, beside the chat) and the
 * phone (390x844) with 3, 1 and 0 pinned resources; the side panel's Resources tile; the "N more found" row and its
 * page (Pin on each found link); a pinned resource's page (Unpin, the …'s Details); a row's hover with the pointer on its control, its … menu
 * and right-click menu (tab), and its long-press sheet (phone). Pinned counts come from the developer's own RPCs:
 * the spec through follow.workspace-spec, the seed's link_items through follow.set-linked-items remove. The found
 * links are the Decline code audit helper's prose (passive extraction). Drivers fall back to the old Spec and linked
 * section, so the same function shoots the before. Fails on sideways scroll.
 */
async function viewRResourcesShots({ shoot: shootAny, call, seeded }) {
  const { PHONE, R_CARDS, R_STATES, actPlanned, clockFile, log, openHome, setDaemonClock, writeCardFixtures } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const spec = R_STATES[0];
  const ws = seeded.workspaces.find(w => w.key === spec.key);
  await writeCardFixtures(join(tmpdir(), "follow-up-shots-fixture", "app"));
  for (let i = 0; i < 60; i++) { const w = (await call("follow.get", { workspaceId: ws.workspaceId }))?.workspace; if ((w?.questions ?? []).filter(q => !q.answer).length >= 3 && (w?.obligations ?? []).length >= 4) break; await new Promise(r => setTimeout(r, 1000)); }
  { const held = (await call("follow.get", { workspaceId: ws.workspaceId }))?.workspace?.hold; if (held) throw new Error(`view-r seed is held: ${held}`); }
  const clock = JSON.parse(await fs.readFile(clockFile, "utf8")); const nowFake = Math.round(clock.fake + (Date.now() - clock.real) * clock.rate);
  for (const [id, title, hours, blocks] of [...R_CARDS()].sort((a, b) => b[2] - a[2])) {
    await setDaemonClock(nowFake - Math.round(hours * 3600_000));
    await call("follow.show", { agentId: ws.agentId, id, title, blocks });
  }
  await setDaemonClock(nowFake);
  await actPlanned(call, ws.agentId, "set_display", { values: { enable_workspace_view_beta: true } });
  const SPEC = { url: "https://docs.acme.dev/payments/checkout-retry-spec", title: "Checkout retry spec" };
  await call("follow.workspace-spec", { workspaceId: ws.workspaceId, action: "set", ...SPEC });
  // The found links come from the helper's turn: wait until discovery has read them (it reads loaded agents' timelines).
  // The GitHub issue in that text is not extracted on this path (only the Slack thread and the artifact are).
  const FOUND = ["C0RISK", "acme-decline-table"];
  let items = [];
  for (let i = 0; i < 60; i++) {
    items = (await call("follow.linked-items", { workspaceId: ws.workspaceId }))?.items ?? [];
    if (FOUND.every(f => items.some(x => `${x.url ?? ""} ${x.key}`.includes(f)))) break;
    if (i === 59) log(`view-r-resources: found links not all extracted: ${items.map(x => `${x.origin}:${x.key}`).join(", ")}`);
    await new Promise(r => setTimeout(r, 1000));
  }
  log(`view-r-resources: linked ${items.map(x => `${x.origin}:${x.key}`).join(", ")}`);
  const unlink = async needle => {
    const x = items.find(i => `${i.url ?? ""} ${i.key}`.includes(needle) && (i.origin === "registered" || i.origin === "manual"));
    if (!x) throw new Error(`view-r-resources: no pinned item ${needle}`);
    items = (await call("follow.set-linked-items", { workspaceId: ws.workspaceId, action: "remove", ref: x.key }))?.items ?? items;
  };
  const TAB = { width: 1440, height: 900 };
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const reader = page => page.locator('[data-testid="follow-up-reader"]').filter({ visible: true }).first();
  const sideways = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`); };
  const rest = async page => { await page.mouse.move(Math.round(page.viewportSize().width / 2), 8); await page.waitForTimeout(500); };
  const openWs = async page => { await page.getByText(spec.title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
  const openTab = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await view(page, "tab").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const openPanel = async page => {
    await page.setViewportSize(TAB); await openWs(page);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
  };
  const openPhone = async page => {
    await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title);
    await view(page, "home").waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
  };
  // The Resources header (the base: Spec and linked) scrolled to the top of its list, so its rows are in the shot.
  const head = page => index(page).getByRole("button", { name: /^(Resources|Spec and linked)(,|$)/ }).first();
  const toResources = async page => {
    const h = head(page);
    // The base's phone lists no Spec and linked section in its index, only a Links tile: its list is the same place.
    if (!await h.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { if (!await panelTile(page)) throw new Error("no Resources section or tile"); return; }
    if (await h.getAttribute("aria-expanded") === "false") { await h.click(); await page.waitForTimeout(300); }
    await h.evaluate(el => el.scrollIntoView({ block: "start" })); await page.waitForTimeout(500);
  };
  // What a count shows: each pinned title drawn, each removed one gone (the view polls; this waits on the UI, not a clock).
  const expect = async (page, shown, gone) => {
    for (const t of shown) await index(page).getByText(t, { exact: true }).first().waitFor({ timeout: 30_000 });
    for (const t of gone) await index(page).getByText(t, { exact: true }).first().waitFor({ state: "hidden", timeout: 30_000 });
  };
  const panelTile = async page => {
    const tile = index(page).getByRole("button", { name: /^(Resources|Links) · / }).first();
    if (!await tile.count()) return false;
    await tile.click(); await page.waitForTimeout(1200); return true;
  };
  const STATES = [
    ["3", ["Checkout retry spec", "Payments data model", "Retry states, drawn"], ["ACME-431 · Retry state survives deploys", "#support-payments: charged twice on retry?"],
      // The seed's acme/payments-sdk#88 link_item is a PR, never a linked item: removing two of the other four leaves 3.
      async () => { for (const n of ["ACME-431", "C0PAYMENTS"]) await unlink(n); }],
    ["1", ["Checkout retry spec"], ["Payments data model", "Retry states, drawn"], async () => { for (const n of ["payments/data-model", "acme-retry-states"]) await unlink(n); }],
    ["0", [], ["Checkout retry spec"], async () => { await call("follow.workspace-spec", { workspaceId: ws.workspaceId, action: "remove" }); }],
  ];
  for (const [count, shown, gone, setup] of STATES) {
    await setup();
    log(`view-r-resources: ${count} pinned: ${items.filter(x => x.origin === "registered" || x.origin === "manual").map(x => x.title ?? x.key).join(", ") || "none"} (+ spec ${count === "0" ? "removed" : "set"})`);
    for (const theme of ["light", "dark"]) {
      await shoot(`rr-${count}-tab-${theme}`, TAB, theme, async page => { await openTab(page); await expect(page, shown, gone); await toResources(page); await rest(page); await sideways(page, `rr-${count}-tab`); });
      await shoot(`rr-${count}-panel-${theme}`, TAB, theme, async page => { await openPanel(page); await rest(page); await sideways(page, `rr-${count}-panel`); });
      await shoot(`rr-${count}-phone-${theme}`, PHONE, theme, async page => { await openPhone(page); await toResources(page); await expect(page, shown, gone); await sideways(page, `rr-${count}-phone`); });
      if (count !== "3") continue;
      // The side panel's Resources tile (the base: Links): its list in Needs you's place.
      await shoot(`rr-3-panel-tile-${theme}`, TAB, theme, async page => { await openPanel(page); if (!await panelTile(page)) log("view-r-resources: no Resources/Links tile"); await rest(page); });
      // The found links: "N more found" under the pinned rows, and its page with a Pin each (the base lists them inline).
      await shoot(`rr-found-${theme}`, TAB, theme, async page => {
        await openTab(page); await toResources(page);
        const found = index(page).getByRole("button", { name: /^\d+ (more )?found/ }).first();
        if (await found.count()) { await found.click(); await reader(page).getByRole("button", { name: /^Pin / }).first().waitFor({ timeout: 20_000 }); }
        else log("view-r-resources: no found row (base)");
        await rest(page); await sideways(page, "rr-found");
      });
      await shoot(`rr-found-phone-${theme}`, PHONE, theme, async page => {
        await openPhone(page); await toResources(page);
        const found = index(page).getByRole("button", { name: /^\d+ (more )?found/ }).first();
        if (await found.count()) { await found.click(); await page.getByRole("button", { name: /^Pin / }).first().waitFor({ timeout: 20_000 }); }
        await sideways(page, "rr-found-phone");
      });
      // A resource row hovered in the tab, then the pointer moved onto the control it shows (the … since invariant 287;
      // the base's Unpin icon). Logs whether the control is still there with the pointer on it: the base's vanished.
      const control = page => index(page).getByRole("button", { name: /^(Actions for|Unpin) Payments data model$/ }).filter({ visible: true }).first();
      const hoverRow = async page => {
        const row = index(page).getByRole("link", { name: /Payments data model/ }).or(index(page).getByRole("button", { name: /^Payments data model/ })).first();
        await row.hover(); await control(page).waitFor({ timeout: 10_000 });
      };
      await shoot(`rr-hover-${theme}`, TAB, theme, async page => {
        await openTab(page); await toResources(page); await hoverRow(page);
        const box = await control(page).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 }); await page.waitForTimeout(800);
        log(`view-r-resources: rr-hover-${theme}: the control with the pointer on it: ${await control(page).count() ? "still shown" : "GONE"}`);
        page.keepPointer = true; await sideways(page, "rr-hover");
      });
      // The … pressed: its menu (Details, Copy link, Unpin) at the button. The base has no … (logged).
      await shoot(`rr-menu-${theme}`, TAB, theme, async page => {
        await openTab(page); await toResources(page); await hoverRow(page);
        const dots = index(page).getByRole("button", { name: "Actions for Payments data model" });
        if (await dots.count()) { await dots.click(); await page.getByRole("menuitem", { name: /^Unpin/ }).waitFor({ timeout: 10_000 }); await page.getByRole("menuitem", { name: /^Details/ }).hover(); }
        else log("view-r-resources: no … (base)");
        page.keepPointer = true; await sideways(page, "rr-menu");
      });
      // A right-click on the row: the same menu at the pointer.
      await shoot(`rr-context-${theme}`, TAB, theme, async page => {
        await openTab(page); await toResources(page); await hoverRow(page);
        const row = index(page).getByRole("link", { name: /Payments data model/ }).first();
        if (await row.count()) { await row.click({ button: "right" }); await page.getByRole("menuitem", { name: /^Unpin/ }).waitFor({ timeout: 10_000 }); }
        else log("view-r-resources: no menu on right-click (base)");
        page.keepPointer = true; await sideways(page, "rr-context");
      });
      // A long-press (~600 ms) on a resource row on the phone: its sheet (title, Unpin, Open).
      await shoot(`rr-phone-menu-${theme}`, PHONE, theme, async page => {
        await openPhone(page); await toResources(page);
        const box = await index(page).getByRole("link", { name: /Payments data model/ }).or(index(page).getByRole("button", { name: /^Payments data model/ })).first().boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
        await page.getByText("Unpin", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10_000 }); await page.waitForTimeout(500);
        await sideways(page, "rr-phone-menu");
      });
      // A pinned resource's page: what it is, why it was pinned, Open, and Unpin.
      await shoot(`rr-page-${theme}`, TAB, theme, async page => {
        await openTab(page); await toResources(page);
        // Since invariant 287 the row opens the resource itself; its page is the …'s Details.
        const dots = index(page).getByRole("button", { name: "Actions for Payments data model" });
        await hoverRow(page).catch(() => undefined);
        if (await dots.count()) { await dots.click(); await page.getByRole("menuitem", { name: /^Details/ }).click(); }
        else await index(page).getByRole("button", { name: /Payments data model/ }).first().click();
        await page.waitForTimeout(1500);
        const un = reader(page).getByRole("button", { name: /^Unpin / }).first();
        if (await un.count()) await un.waitFor(); else log("view-r-resources: no Unpin (base)");
        await rest(page); await sideways(page, "rr-page");
      });
    }
  }
}
