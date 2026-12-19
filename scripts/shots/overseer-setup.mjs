// --only overseer-setup: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["overseer-setup"],
  // Opens Paseo's sidebar view (Settings > Sidebar > Default view), which Paseo 0.15 doesn't draw.
  paseo: 16,
  review: true,
  traits: ["fixture-owners", "seed-audit-billing-email"],
  init: k => { kit = k; },
  run: ({ shoot, call, home }) => overseerSetupShots({ shoot, call, home }),
};

/**
 * overseer-setup (setup by conversation, docs/morning-brief.md#setup-by-conversation): the invite on Home, Settings →
 * Sources' Start setup, then the Overseer's setup turn drawn as cards in its panel (desktop wide and phone, light and
 * dark): what I found and the test reads, the connect card (Apply / Cancel), the sign-in cards (a CLI login's link and
 * paste field with one button; a connector's link), the Ready card's switches and Build today's message, which must be
 * on screen once the conversation scrolls to its newest card. The fixture plays the turn; every name is invented.
 */
const INVITE_TITLE = "Connect Slack, Linear or your calendar to your day";

/**
 * The panel footer's Connect button (client/daily-message.tsx), drawn only while no invite row shows. Renamed from
 * "Connect Slack, Linear or your calendar" on 2026-12-14 (70aae7f0f); the scene kept the old name, so the removed shot
 * waited 30 s for a button that no longer exists and the invite shot's "not beside the invite" check passed vacuously.
 */
const PANEL_CONNECT = "Connect a source";

/** shared/source-setup.ts INVITE_KEY (this script imports no TypeScript). */
const INVITE_KEY = "sources-invite";

/** A long, invented failure for the setup test card (one unbroken request id included, to check it breaks). */
const SETUP_TEST_ERROR = "Couldn't read it: acme-chat refused the search: the workspace's search service is still indexing new channels, try again in a few minutes (request_id req_8f2c1a7e9b04d6f35e21c0a9b8d7e6f5a4c3b2a1f0e9d8c7)";

async function overseerSetupShots({ shoot, call, home }) {
  const { DESKTOP, PHONE, SIDEBAR, openHome, openSettingsAt, scrollsSideways, until } = kit;
  const visible = l => l.filter({ visible: true }).first();
  const out = v => ({ type: "unknown", output: JSON.stringify(v) });
  const card = (n, name, input, output) => ({ item: { type: "tool_call", callId: `setup-${n}`, name: `mcp__paseo__follow_${name}`, status: "completed", error: null, detail: { ...out(output), input } } });
  const msg = text => ({ item: { type: "assistant_message", text } });
  const explain = [{ kind: "Linear or Jira", gives: "Your queue, what was raised overnight, Open a workspace on an issue" }, { kind: "Slack or Teams", gives: "Asks to you from DMs and the channels you pick" }, { kind: "Google Calendar or Outlook", gives: "Your meetings on the day line, so tasks fit the gaps" }];
  const turn = [
    card(1, "sources_scan", {}, { explain, found: [
      { server: "acme-issues", label: "acme-issues", kind: "Linear", via: "Claude Code", state: "Connected", tone: "ok", tested: null },
      { server: "acme-chat", label: "acme-chat", kind: "Slack", via: "claude.ai connector", state: "Needs sign-in", tone: "warn", tested: null },
      { server: "acme-wiki", label: "acme-wiki", kind: null, via: "Claude Code", state: "Connected", tone: "ok", tested: null },
      // A server only Pi lists (shared/source-setup.ts scanCard): listed, never read, so it reads as off.
      { server: "acme-notes", label: "acme-notes", kind: null, via: "Pi", state: "Reads need Claude Code", tone: "off", tested: null },
    ], github: "Already on: merges and reviews asked of you" }),
    card(2, "source_test", { server: "acme-issues" }, { server: "acme-issues", label: "acme-issues", ok: true, count: 23, noun: "issues", line: "Read 23 issues" }),
    // A test read that failed with a long reason (invariant 441's card half): the name keeps its width, the reason wraps
    // under it, clamped, and the whole message is behind Details.
    card(7, "source_test", { server: "acme-chat" }, { server: "acme-chat", label: "acme-chat", ok: false, line: SETUP_TEST_ERROR, detail: `Command failed: mcpproxy call tool-read --tool-name=acme-chat:search_messages_all --json_args={"keywords":["standup"],"filters":"in:#acme-team"} --reason=Follow-up: setup: one test read --log-level=error -o json\nError: ${SETUP_TEST_ERROR.slice("Couldn't read it: ".length)}` }),
    msg("Linear reads fine. Your calendar isn't set up for Claude Code here, so this adds it for your user:"),
    card(3, "source_connect", { name: "acme-cal", url: "https://cal.acme.example/mcp" }, { dryRun: true, planId: "plan-cal", tool: "source_connect", change: { name: "acme-cal", url: "https://cal.acme.example/mcp" },
      before: { command: "claude mcp add --transport http --scope user acme-cal https://cal.acme.example/mcp", scope: "your user settings, so every project can read it", name: "acme-cal" } }),
    card(4, "source_sign_in", { server: "acme-tracker" }, { server: "acme-tracker", label: "acme-tracker", url: "https://auth.acme.example/authorize?client_id=demo&redirect_uri=http%3A%2F%2Flocalhost%3A41873%2Fcallback", paste: true, connector: false }),
    card(5, "source_sign_in", { server: "acme-chat" }, { server: "acme-chat", label: "acme-chat", url: "https://claude.ai/settings/connectors", paste: false, connector: true }),
    msg("Once you've signed in, I'll test them. Here's what your day would read:"),
    card(6, "set_compass", { inputs: { on: { "mcp:acme-issues": true, "mcp:acme-cal": true, "mcp:acme-wiki": false } } }, { dryRun: true, planId: "plan-on", tool: "set_compass", change: { inputs: { on: { "mcp:acme-issues": true, "mcp:acme-cal": true, "mcp:acme-wiki": false } } } }),
  ];
  const started = await call("follow.overseer-start", {});
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8").catch(() => "{}"));
  scripts["Set up my sources."] = turn;
  scripts[`agent:${started.agentId}`] = [msg("Ready when you are.")];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  const r = await call("follow.regenerate-day", {});
  if (!["started", "running"].includes(r.state)) throw new Error(`regenerate-day answered ${r.state}`);
  await until("the day's first message", async () => { const d = await call("follow.daily-message", {}); return !d.running && !!d.message; }, { tries: 240, every: 250 });
  // The invite sits below every other Needs-you row, and Needs you's count leaves it out (its header reads the rows that need you).
  const inviteLast = async (page, scope = page) => {
    const y = async l => (await visible(l).boundingBox())?.y ?? -1;
    const invite = await y(scope.getByText(INVITE_TITLE, { exact: true }));
    for (const name of ["Billing retries", "Onboarding email"]) {
      const at = await y(scope.getByText(name, { exact: true }));
      if (at < 0 || at > invite) throw new Error(`invite: not last in Needs you (${name} at ${at}, invite at ${invite})`);
    }
    const counts = await scope.getByText(/^\d+$/).filter({ visible: true }).allInnerTexts().catch(() => []);
    if (counts.includes("3")) throw new Error(`invite: a Needs-you count includes it (${counts.join(",")})`);
  };
  // The invite and Settings → Sources first, before setup starts (the invite is for a host that never set up).
  for (const theme of ["light", "dark"]) {
    for (const [device, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      await shoot(`overseer-setup-settings-${device}-${theme}`, vp, theme, async page => {
        await openSettingsAt(page, "brief", vp);
        await visible(page.getByText("Let the Assistant connect your tools", { exact: true })).waitFor({ timeout: 60_000 });
        await visible(page.getByRole("button", { name: "Start setup" })).waitFor();
        if (await scrollsSideways(page)) throw new Error("settings: Sources scrolls sideways");
      });
      await shoot(`overseer-setup-invite-${device}-${theme}`, vp, theme, async page => {
        await openHome(page); if (device === "phone") await page.setViewportSize(PHONE);
        // The invite is a teammate's whole way in: it must show on this host (no mcpproxy, nothing turned on yet).
        const row = visible(page.getByText(INVITE_TITLE, { exact: true }));
        await row.waitFor({ timeout: 60_000 });
        await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
        if (await page.getByText(/No GitHub token/).filter({ visible: true }).count()) throw new Error("invite: a GitHub token error is on screen");
        // A suggestion: last in Needs you, and counted nowhere (Needs you says 2 with the invite and two rows).
        await inviteLast(page);
        // Said once: while the invite shows, the panel has no card and no Connect button of its own.
        if (device === "desktop") {
          await visible(page.getByTestId("follow-up-overseer-panel").getByRole("button", { name: "Regenerate", exact: true })).waitFor({ timeout: 60_000 });
          if (await page.getByTestId("follow-up-overseer-panel").getByRole("button", { name: PANEL_CONNECT, exact: true }).filter({ visible: true }).count()) throw new Error("invite: the panel's Connect button shows beside the invite");
          if (await page.getByText(/to see asks and changes here/).filter({ visible: true }).count()) throw new Error("invite: the panel still shows the zero-sources card");
          if (await page.getByRole("button", { name: "Set up", exact: true }).filter({ visible: true }).count() !== 1) throw new Error("invite: Set up is said more than once");
        }
      });
    }
    // The sidebar view is Home's list, so the invite is there too.
    await shoot(`overseer-setup-invite-sidebar-${theme}`, SIDEBAR, theme, async page => {
      await page.goto(`${kit.ORIGIN}/settings/sidebar`);
      await page.getByText("Default view", { exact: true }).first().click();
      await page.getByText("Follow-up: Needs you", { exact: true }).last().click();
      await openHome(page);
      await visible(page.getByTestId("plugin-sidebar-view").getByText(INVITE_TITLE, { exact: true })).waitFor({ timeout: 60_000 });
      await inviteLast(page, page.getByTestId("plugin-sidebar-view"));
    });
    // Remove takes two clicks in place: the x arms Keep and Remove on the same spot.
    await shoot(`overseer-setup-invite-remove-desktop-${theme}`, DESKTOP, theme, async page => {
      await openHome(page);
      const row = visible(page.getByText(INVITE_TITLE, { exact: true }));
      await row.waitFor({ timeout: 60_000 }); await row.hover();
      await visible(page.getByRole("button", { name: `Remove ${INVITE_TITLE}` })).click();
      await visible(page.getByRole("button", { name: /^Keep / })).waitFor();
      await visible(page.getByRole("button", { name: `Remove ${INVITE_TITLE}`, exact: true })).waitFor();
      // Set up steps aside while Remove is armed, so Keep never slides over the green button.
      if (await page.getByRole("button", { name: "Set up", exact: true }).filter({ visible: true }).count()) throw new Error("invite armed: Set up still shows beside Keep");
      page.keepPointer = true; page.keepFocus = true;
      await page.waitForTimeout(300);
    });
  }
  // The second click removes it for good (recorded): it leaves Home, and Undo brings it back for the shots after.
  await shoot("overseer-setup-invite-removed-desktop-light", DESKTOP, "light", async page => {
    // Each pass (the wide copy too) starts with the invite there: a pass before this one removed it.
    await call("follow.dismiss", { alert: `follow-up/${INVITE_KEY}`, undo: true }).catch(() => null);
    await openHome(page);
    const row = visible(page.getByText(INVITE_TITLE, { exact: true }));
    await row.waitFor({ timeout: 60_000 }); await row.hover();
    await visible(page.getByRole("button", { name: `Remove ${INVITE_TITLE}` })).click();
    await visible(page.getByRole("button", { name: /^Keep / })).waitFor();
    await visible(page.getByRole("button", { name: `Remove ${INVITE_TITLE}`, exact: true })).click();
    await until("the invite leaves Home", async () => !(await page.getByText(INVITE_TITLE, { exact: true }).filter({ visible: true }).count()), { tries: 40, every: 250 });
    // With no invite row, the panel's footer offers the Connect button instead.
    await visible(page.getByTestId("follow-up-overseer-panel").getByRole("button", { name: PANEL_CONNECT, exact: true })).waitFor({ timeout: 30_000 });
  });
  await call("follow.dismiss", { alert: `follow-up/${INVITE_KEY}`, undo: true }).catch(() => null);
  await call("follow.source-setup-start", {});
  await until("setup's turn", async () => { const s = await call("follow.source-setup-state", {}); return s.active; }, { tries: 60, every: 250 });
  const panel = page => page.getByTestId("follow-up-overseer-panel");
  const open = async (page, device) => {
    if (device === "phone") { await openHome(page); await page.setViewportSize(PHONE); await visible(page.getByRole("button", { name: /^Assistant\. / })).click(); }
    else { await openHome(page); }
    await visible(panel(page).getByText("Setting up your sources", { exact: true })).waitFor({ timeout: 60_000 });
    await visible(panel(page).getByText("Ready: what your day reads", { exact: true })).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1600);
  };
  const at = async (page, words) => { const el = visible(panel(page).getByText(words, { exact: true })); await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(400); };
  for (const theme of ["light", "dark"]) {
    for (const [device, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      // The newest card is on screen without a scroll, its last button included (the open point from the design).
      await shoot(`overseer-setup-ready-${device}-${theme}`, vp, theme, async page => {
        await open(page, device);
        const build = visible(panel(page).getByRole("button", { name: "Build today's message" }));
        const box = await build.boundingBox(); const h = page.viewportSize().height;
        if (!box || box.y < 0 || box.y + box.height > h) throw new Error(`ready: Build today's message is out of view (${box ? Math.round(box.y) : "none"} in ${h})`);
        if (await scrollsSideways(page)) throw new Error("setup: the panel scrolls sideways");
      });
      await shoot(`overseer-setup-found-${device}-${theme}`, vp, theme, async page => { await open(page, device); await at(page, "What connecting gives you"); });
      // The test cards: a pass keeps its short line beside the name; a long failure goes under it, clamped, with Details.
      await shoot(`overseer-setup-test-${device}-${theme}`, vp, theme, async page => {
        await open(page, device); await at(page, "Tested acme-chat with one read");
        const p = panel(page);
        const name = visible(p.getByText("acme-chat", { exact: true }));
        const nameBox = await name.boundingBox();
        if (!nameBox || nameBox.width < 50 || nameBox.height > 30) throw new Error(`test card: the name is squeezed (${nameBox ? `${Math.round(nameBox.width)}x${Math.round(nameBox.height)}` : "none"})`);
        const reason = visible(p.getByText(SETUP_TEST_ERROR, { exact: true }));
        const rb = await reason.boundingBox();
        if (!rb || rb.y < nameBox.y + nameBox.height - 2) throw new Error("test card: the failure isn't under the name");
        if (rb.height > 3 * 20) throw new Error(`test card: the failure runs past three lines (${Math.round(rb.height)} px)`);
        await visible(p.getByRole("button", { name: "Details" })).waitFor();
        await visible(p.getByRole("button", { name: "More" })).waitFor();
        if (await p.getByText(/Command failed/).filter({ visible: true }).count()) throw new Error("test card: the command line shows before Details");
        await visible(p.getByText("Read 23 issues", { exact: true })).waitFor();
        if (await scrollsSideways(page)) throw new Error("test card: the panel scrolls sideways");
      });
      await shoot(`overseer-setup-test-details-${device}-${theme}`, vp, theme, async page => {
        await open(page, device); await at(page, "Tested acme-chat with one read");
        const p = panel(page);
        await visible(p.getByRole("button", { name: "Details" })).click();
        const cmd = visible(p.getByText(/^Command failed/));
        await cmd.waitFor(); await cmd.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
        if (await scrollsSideways(page)) throw new Error("test card: Details scrolls sideways");
      });
      await shoot(`overseer-setup-connect-${device}-${theme}`, vp, theme, async page => {
        await open(page, device); await at(page, "Connect acme-cal");
        await visible(panel(page).getByRole("button", { name: "Apply" })).waitFor();
      });
      await shoot(`overseer-setup-sign-in-${device}-${theme}`, vp, theme, async page => {
        await open(page, device); await at(page, "acme-tracker needs a sign-in");
        // One button: I signed in, until an address is pasted; then Finish sign-in only.
        const card = panel(page);
        if (await card.getByRole("button", { name: "Finish sign-in" }).filter({ visible: true }).count()) throw new Error("sign-in: Finish shows before a paste");
        await visible(card.getByLabel("The address the sign-in ended on")).fill("http://localhost:41873/callback?code=demo&state=demo");
        await visible(card.getByRole("button", { name: "Finish sign-in" })).waitFor();
        await page.waitForTimeout(300);
      });
    }
  }
}
