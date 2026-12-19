// --only sending: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["sending"],
  review: true,
  traits: ["fake-cgroup"],
  init: k => { kit = k; },
  run: ({ shoot, seeded, call, home }) => sendingShots({ shoot, seeded, call, home }),
};

async function sendingShots({ shoot, seeded, call, home }) {
  const { ACT_TRUST, DESKTOP, PHONE, SENDING_STATES, WORKSPACES, activityLinkBox, clockFile, openChat, openHome, setDaemonClock, think, until } = kit;
  // Q51 Home "Sending", light, desktop and phone (phones filter to Sending with its strip chip).
  // 1. Checkout copy's tasks wait for its agent's turn (no Send now); Saved views and Invoice PDFs are out with their
  //    agents (the send glyph); Onboarding email's tasks wait on the developer (Auto off), in Needs you only, said once.
  const ws = key => seeded.workspaces.find(w => w.key === key);
  await call("follow.control", { workspaceId: ws("sd-busy").workspaceId, enable_auto_sends: true });
  await until("Checkout copy queued behind its turn", async () => {
    await call("follow.refresh", {});
    return (await call("follow.list", {})).workspaces.find(x => x.id === ws("sd-busy").workspaceId)?.batches.some(b => b.state === "pending");
  }, { tries: 120, every: 500 });
  const busyLine = /sends when the main agent's turn ends/;
  const shown = (wait, phone) => async page => {
    await openHome(page);
    if (phone) { await page.setViewportSize(PHONE); await page.getByRole("button", { name: /^Sending, \d+\. Show only these/ }).first().click(); }
    for (const w of wait) await page.getByText(w).filter({ visible: true }).first().waitFor({ timeout: 90000 });
  };
  await shoot("sending-home-light", DESKTOP, "light", shown([busyLine, "2 repairs ready · auto-send is off here"]));
  await shoot("sending-home-phone-light", PHONE, "light", shown([busyLine], true));
  // The phone strip on its own row: every chip reachable, nothing over it (the version moved to the end of the list).
  // Since invariant 155 (nothing hides past the edge) the strip wraps instead of scrolling, so there is no end to
  // scroll to: the shot checks every chip lies inside the viewport and nothing in the strip scrolls out of sight.
  await shoot("sending-strip-phone-light", PHONE, "light", async page => {
    await openHome(page); await page.setViewportSize(PHONE);
    await page.getByRole("toolbar", { name: "Status" }).first().getByText("Later").first().waitFor();
    let hidden = null;
    await until(() => `every strip chip on screen (${hidden})`, async () => {
      hidden = await page.evaluate(() => {
        const bar = document.querySelector('[role="toolbar"][aria-label="Status"]');
        if (!bar) return "no strip";
        for (let el = bar; el && el !== document.body; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") return "the strip scrolls sideways";
        const out = [...bar.querySelectorAll('[role="button"], button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth + 0.5); });
        return out.length ? `${out.length} chip(s) past the edge` : null;
      });
      return hidden === null;
    }, { tries: 40, every: 250 });
  });
  // Q96 = A: a waiting repair says what it waits for, the same words on Home's detail, the panel and a phone, light and
  // dark: the main agent's turn, its permission prompt, Auto-send off (Needs you's Send), and a message out (sent).
  await call("follow.control", { workspaceId: ws("sd-perm").workspaceId, enable_auto_sends: true });
  await until("Refund reasons queued behind its permission prompt", async () => {
    await call("follow.refresh", {});
    return (await call("follow.list", {})).workspaces.find(x => x.id === ws("sd-perm").workspaceId)?.batches.some(b => b.state === "pending");
  }, { tries: 120, every: 500 });
  const mainWaits = [
    ["busy", SENDING_STATES[0], busyLine],
    // Home and a phone show the permission itself (Needs you) for this row; the panel's Tasks strip says the repair waits on it.
    ["permission", SENDING_STATES[1], /main agent's permission prompt is answered/, /Run the refund backfill on staging/],
    ["auto-off", WORKSPACES.find(w => w.key === "email"), /auto-send is off here/],
    // A message out: the Messages strip says it, on every surface. The header's "Main agent is working on 2 repairs"
    // gave way to the agent line ("Repairing #205", client/header.tsx agentLines), so only Home's list row still says it.
    ["sent", WORKSPACES.find(w => w.key === "views"), /waiting for it to report back/],
  ];
  // The panel re-renders its rows on every list read, so an element found can be replaced before it scrolls ("Element
  // is not attached to the DOM"): scroll the locator again until one stays put. On a phone the workspace view's reply
  // box is docked over the bottom of the page, so the element goes to the middle, clear of it.
  const bring = async (page, el, what) => {
    await el.waitFor({ timeout: 90000 });
    const phone = (page.viewportSize()?.width ?? DESKTOP.width) < 768;
    let last = null;
    await until(() => `${what} to scroll into view (${last})`, () => (phone ? el.evaluate(e => e.scrollIntoView({ block: "center" }), undefined, { timeout: 10000 }) : el.scrollIntoViewIfNeeded({ timeout: 10000 }))
      .then(() => true, e => { last = e.message.split("\n")[0]; if (/not attached|detached/i.test(e.message)) return false; throw e; }), { tries: 20, every: 250 });
    await page.waitForTimeout(200);
  };
  const see = (page, words) => bring(page, page.getByText(words).filter({ visible: true }).first(), String(words));
  // Every surface that shows the main agent's wait offers Send now (a-repair-goes-to-a-free-main-agent): Home's row and
  // detail name the workspace, the Messages strip (the panel, a phone's workspace view) names the agent it goes to.
  const sendNowShown = page => bring(page, page.getByRole("button", { name: /^Send 2 repairs to (Checkout copy|Tighten the checkout button copy) now$/ }).filter({ visible: true }).first(), "Send now");
  const TALL_PANEL = { width: 1440, height: 1100 };
  for (const theme of ["light", "dark"]) for (const [state, spec, words, onHome = words] of mainWaits) {
    // Onboarding email's agent is closed: its Chat section reads it live when Paseo has it, else its saved transcript,
    // which the fixture doesn't write ("No saved chat", a-read-with-nothing-saved-says-so). Wait for either, not a spinner.
    const settled = page => state === "auto-off" ? page.getByText(/with the welcome template|^No saved chat for this agent\.$/).filter({ visible: true }).first().waitFor({ timeout: 90000 }) : undefined;
    await shoot(`mw-${state}-home-${theme}`, DESKTOP, theme, async page => { await openHome(page); await openHomeRow(page, spec.title); await settled(page); await see(page, onHome); if (state === "busy") await sendNowShown(page); });
    await shoot(`mw-${state}-panel-${theme}`, TALL_PANEL, theme, async page => { await page.setViewportSize(TALL_PANEL); await openChat(page, spec.title, spec.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await see(page, words); if (state === "busy") await sendNowShown(page); });
    await shoot(`mw-${state}-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await see(page, onHome); if (state === "busy") await sendNowShown(page); });
  }
  // 2. The machine-wide hold: Paseo's (fake) cgroup at 78% of memory.high pauses auto-sends; one hold line at the top
  //    of Sending, the same words on both widths. Onboarding email is signed off and its Auto turned on: its repairs
  //    were there when Auto-send turned on (invariant 203's baseline), so its Send stays in Needs you, said once, behind
  //    the backlog line (invariant 249).
  await fs.writeFile(process.env.FOLLOW_SHOTS_CGROUP, JSON.stringify({ high: 1000, current: 780 }));
  await until("the governor holds auto-sends", async () => (await call("follow.usage", {})).resources?.level === "constrained", { tries: 120, every: 500 });
  await call("follow.inbox-act", { action: "sign_off", agentIds: [ws("email").agentId] });
  await call("follow.control", { workspaceId: ws("email").workspaceId, enable_auto_sends: true });
  const held = [/^Auto-sends are paused on this machine/, busyLine];
  await shoot("sending-hold-home-light", DESKTOP, "light", shown([...held, /^2 repairs waiting for your OK$/]));
  await shoot("sending-hold-home-phone-light", PHONE, "light", shown(held, true));
  // The hold line's Why → (Follow-up activity's Right now), desktop and phone.
  await shoot("act-link-hold-why-desktop-light", DESKTOP, "light", async page => { await page.setViewportSize(DESKTOP); await openHome(page); await activityLinkBox(page, "act-link-hold-why-desktop-light", "follow-up-hold-why"); }, { init: ACT_TRUST });
  await shoot("act-link-hold-why-phone-dark", PHONE, "dark", async page => { await openHome(page); await page.setViewportSize(PHONE); await activityLinkBox(page, "act-link-hold-why-phone-dark", "follow-up-hold-why"); }, { init: ACT_TRUST });
  // Onboarding email's Auto goes back off first, so its repair doesn't take the one turn step 3 stages.
  await call("follow.control", { workspaceId: ws("email").workspaceId, enable_auto_sends: false });
  await fs.writeFile(process.env.FOLLOW_SHOTS_CGROUP, JSON.stringify({ high: 1000, current: 100 }));
  await until("the governor lets auto-sends go", async () => (await call("follow.usage", {})).resources?.level !== "constrained", { tries: 120, every: 500 });
  // 3. Invariant 133: Repairs at once at 1. Tax rates' repair goes out on its own and its agent keeps working on it, so
  //    Coupon codes' repair waits for that turn: Home's detail and the panel's Messages strip, light and dark, a phone dark.
  await call("follow.set-follow-settings", { maxAutoSends: 1 });
  const holder = ws("sd-hold"); const queued = ws("sd-limit");
  const scriptsFile = join(home, "fixture-scripts.json");
  const scripts = JSON.parse(await fs.readFile(scriptsFile, "utf8"));
  scripts[`agent:${holder.agentId}`] = [think("Rebase on main, then move the rate lookup to the new table."), { hold: true }];
  await fs.writeFile(scriptsFile, JSON.stringify(scripts));
  const record = async w => (await call("follow.list", {})).workspaces.find(x => x.id === w.workspaceId);
  // Invariant 203: a repair that was there when Auto-send turned on waits for the developer's Send. Both PRs conflict
  // from the start, so once each baseline has read its PR, a review thread appears on it: a new condition, so the
  // batch is no longer only backlog and Auto-send acts on it.
  const fixture = join(home, "gh-fixture.json");
  const newThreadAfterBaseline = async (w, number) => {
    let seen = null;
    await until(() => `${w.key}'s Auto-send baseline to read #${number} (${JSON.stringify(seen)})`, async () => {
      // The workspace's own Refresh reads its PRs fresh; the baseline closes on a complete read of every PR.
      await call("follow.refresh", { workspaceId: w.workspaceId });
      const full = (await call("follow.get", { workspaceId: w.workspaceId })).workspace;
      seen = full?.autoSendsBaseline ?? null;
      return !!full?.enable_auto_sends && Array.isArray(seen?.keys) && (seen.prs ?? []).some(k => k.endsWith(`#${number}`));
    }, { tries: 240, every: 500 });
    const d = JSON.parse(await fs.readFile(fixture, "utf8")); d[number] = { ...d[number], threads: 1 }; await fs.writeFile(fixture, JSON.stringify(d));
    await call("follow.refresh", { workspaceId: w.workspaceId });
  };
  await call("follow.control", { workspaceId: holder.workspaceId, enable_auto_sends: true });
  await newThreadAfterBaseline(holder, 244);
  // The clock crawls in the harness, so step it past the queue's quiet window once the repair is queued.
  const stepClock = async ms => { const c = JSON.parse(await fs.readFile(clockFile, "utf8")); await setDaemonClock(Math.round(c.fake + (Date.now() - c.real) * c.rate) + ms); };
  await until("Tax rates' repair is queued on its own", async () => { await call("follow.refresh", {}); return (await record(holder))?.batches.some(b => b.automatic); }, { tries: 240, every: 500 });
  await stepClock(5 * 60_000);
  await until("Tax rates' repair goes out on its own", async () => { await call("follow.refresh", {}); return (await record(holder))?.batches.some(b => b.state === "sent" && b.automatic); }, { tries: 240, every: 500 });
  // Its turn ended without an ask, so it would sit in Needs you; signed off, its row shows in Sending.
  await call("follow.inbox-act", { action: "sign_off", agentIds: [queued.agentId] });
  await call("follow.control", { workspaceId: queued.workspaceId, enable_auto_sends: true });
  await newThreadAfterBaseline(queued, 245);
  await until("Coupon codes waits for a free turn", async () => { await call("follow.refresh", {}); return (await record(queued))?.sendWait === "limit"; }, { tries: 240, every: 500 });
  const limitLine = /waits until another workspace's repair finishes/;
  const limitSpec = SENDING_STATES.find(w => w.key === "sd-limit");
  for (const theme of ["light", "dark"]) {
    await shoot(`limit-home-${theme}`, DESKTOP, theme, async page => { await openHome(page); await openHomeRow(page, limitSpec.title); await see(page, limitLine); });
    await shoot(`limit-panel-${theme}`, TALL_PANEL, theme, async page => { await page.setViewportSize(TALL_PANEL); await openChat(page, limitSpec.title, limitSpec.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await see(page, limitLine); });
  }
  await shoot("limit-phone-dark", PHONE, "dark", async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, limitSpec.title); await see(page, limitLine); });
}
