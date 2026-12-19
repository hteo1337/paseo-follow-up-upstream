// --only needs-you-rows: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";
import { tmpdir } from "node:os";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["needs-you-rows"],
  review: true,
  traits: ["fixture-owners", "repo-ops"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home }) => needsYouRowsShots({ shoot, call, seeded, home }),
};

async function needsYouRowsShots({ shoot: shootAny, call, seeded, home }) {
  const { DESKTOP, NEEDS_YOU_ROWS_BACKLOG, NEEDS_YOU_ROWS_STATES, PHONE, R_CARDS, R_STATES, actPlanned, agentTitleFor, bash, cdpRowChips, clickWorkspaceTab, clockFile, failures, inboxTicks, log, msg, openHome, rpc, sendAgentNote, setDaemonClock, think, until, writeCardFixtures } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const spec = key => NEEDS_YOU_ROWS_STATES.find(w => w.key === key);
  const workspace = async id => (await call("follow.list", {})).workspaces.find(x => x.id === id);
  const setScript = async (agentId, steps) => {
    const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
    scripts[`agent:${agentId}`] = steps;
    await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  };
  // 2. The Done check: sent, answered without a declaration (doneCheckResult), then Ask again (retry_batch), whose
  // new check stays out while the agent works on it.
  const finish = ws("nr-finish");
  let check = null;
  await until("acme-coupon-expiry's Done check", async () => {
    await call("follow.refresh", {});
    check = (await workspace(finish.workspaceId))?.batches.find(b => b.tasks.some(t => t.kind === "completion") && ["pending", "sending", "sent"].includes(b.state));
    return !!check;
  }, { tries: 120, every: 500 });
  // The agent answers the check through acknowledge_batch, as the check message asks, without declaring Done.
  await setScript(finish.agentId, [rpc("follow.acknowledge", { batchId: check.id, outcome: "completed", result: "Not yet: the email telling customers their code expired isn't written." }),
    msg("Not yet: the email telling customers their code expired isn't written.")]);
  if (check.state === "pending") await call("follow.send", { workspaceId: finish.workspaceId, batchId: check.id });
  let settled = null;
  await until("acme-coupon-expiry's check answered", async () => {
    const w = await workspace(finish.workspaceId);
    settled = w?.doneCheckResult ?? null;
    return !!settled && (await kit.client.fetchAgent(finish.agentId)).agent?.status === "idle";
  }, { tries: 240, every: 500 });
  log(`nr-finish: Done check answered (${JSON.stringify(settled)})`);
  await setScript(finish.agentId, [think("Write the expiry email, then check the workspace again."), { hold: true }]);
  await call("follow.control", { workspaceId: finish.workspaceId, retryBatchId: settled.batchId });
  await until("acme-coupon-expiry's check out again", async () => {
    const w = await workspace(finish.workspaceId);
    const out = w?.batches.filter(b => b.tasks.some(t => t.kind === "completion")).at(-1);
    return !w?.doneCheckResult && ["sending", "sent"].includes(out?.state);
  }, { tries: 120, every: 500 });
  // 5. Another agent's note to acme-invoice-pdf's main agent (from that agent, as the host delivers it), which works on while its review ask stays open.
  const review = ws("nr-review");
  const helper = review.helpers[0];
  await setScript(review.agentId, [think("Swap the logo in the PDF template for the exported files."), bash("pnpm test invoices/pdf", "pass 14"), { hold: true }]);
  await sendAgentNote(kit.client, review.agentId, helper, "The logo is exported as logo.svg and logo@2x.png in assets/brand; the PDF can use the SVG.", "shots-nr-review-helper-note");
  await until("acme-invoice-pdf working on the note", async () => ["running", "initializing"].includes((await kit.client.fetchAgent(review.agentId)).agent?.status), { tries: 120, every: 500 });
  // 3. The fresh-install backlog: each workspace's conflict repair is already waiting when Auto-send comes on.
  for (const [i] of NEEDS_YOU_ROWS_BACKLOG.entries()) {
    const w = ws(`nr-bl-${i + 1}`);
    await until(`${w.title}'s repair`, async () => { await call("follow.refresh", {}); return !!(await workspace(w.workspaceId))?.batches.some(b => b.state === "pending"); }, { tries: 120, every: 500 });
    await call("follow.control", { workspaceId: w.workspaceId, enable_auto_sends: true });
  }
  // The baseline is taken on the workspace's next full pass. follow.refresh doesn't wait, and a refresh that arrives
  // while another pass runs folds into it (Engine.tick), so refresh one workspace still missing it per try.
  let missingBase = [];
  await until(() => `the backlog's baseline (missing ${missingBase.join(", ")})`, async () => {
    const list = (await call("follow.list", {})).workspaces;
    missingBase = NEEDS_YOU_ROWS_BACKLOG.map((_, i) => ws(`nr-bl-${i + 1}`)).filter(w => !list.find(x => x.id === w.workspaceId)?.autoSendsBaseline?.keys?.length);
    if (missingBase.length) await call("follow.refresh", { workspaceId: missingBase[0].workspaceId });
    missingBase = missingBase.map(w => w.title);
    return !missingBase.length;
  }, { tries: 240, every: 1000 });
  // 1. Display's Project filter keeps app and web, so acme-nightly-export's question (ops) is hidden: every Needs-you
  // count should leave it out. (A background workspace has no main agent Follow-up can activate, so a filter stands in.)
  await actPlanned(call, review.agentId, "set_display", { values: { home_view: { projects: ["app", "web"] } } });
  await inboxTicks(null, 2);
  const rows = (await call("follow.inbox-list", {})).rows.filter(r => r.needs);
  log(`nr: flagged agent rows: ${rows.map(r => `${r.workspaceTitle ?? r.title} (${r.status}, ${r.needs.reasons.map(x => x.reason).join("+")}${r.brief ? `, ${r.brief.kind}` : ""})`).join("; ")}`);

  const size = { ...DESKTOP, height: 1000 };
  const park = async (page, vp) => { page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(500); };
  // Every number and Needs-you line the page shows: the strip, group headers, the sidebar's badges, row lines.
  const report = async (page, name) => {
    const seen = await page.evaluate(() => [...document.querySelectorAll("[aria-label]")].filter(el => el.getClientRects().length)
      .map(el => el.getAttribute("aria-label")).filter(l => /needs you|repairs? waiting|running|See its last message|checking|#\d+/i.test(l)).slice(0, 40));
    log(`${name}: ${[...new Set(seen)].join(" | ") || "nothing labelled"}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  // a-row-never-clips-a-chip: no drawn chip is cut by its rail, and no row's chips, "+N" or running mark is drawn over
  // its time (rowchips' CDP measure), on Home, the sidebar view and a phone. Phones draw no rail (chips sit on their
  // own line under the row's words), so there a rail cuts nothing; the time is still checked.
  const clipCheck = async (page, name) => {
    const rows = await cdpRowChips(page, { rowsWithTime: true });
    const sidebar = rows.filter(r => r.row.x2 <= 400).length;
    const checks = [
      ["no visible chip is cut by its rail", rows.filter(r => r.cut.length).map(r => ({ row: r.label, cut: r.cut }))],
      [`no row's chips, "+N" or running mark covers its time`, rows.filter(r => r.overTime.length).map(r => ({ row: r.label, over: r.overTime }))],
    ];
    for (const [what, bad] of checks) {
      const okay = rows.length > 0 && !bad.length;
      if (!okay) failures.push(`needs-you-rows: ${name}: ${what}`);
      log(`${name} check ${okay ? "ok" : "FAILED"}: ${what} ${JSON.stringify({ rows: rows.length, sidebarRows: sidebar, rails: rows.filter(r => r.total).length, running: rows.filter(r => r.running).length, more: rows.filter(r => r.moreBox).length, bad })}`);
    }
  };
  // A workspace opens on whichever agent tab Paseo picks; the main agent's tab (titled agentTitleFor, not the
  // workspace's name) holds its prompt. Found in Paseo's tab row, never by position: a tab label's top sits on the
  // header's edge, so a y window missed it.
  const openWorkspace = async (page, key) => {
    const s = spec(key);
    await page.getByText(s.title, { exact: true }).first().click({ timeout: 30_000 });
    const prompt = page.getByText(s.prompt).filter({ visible: true }).first();
    if (!await prompt.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
      await clickWorkspaceTab(page, agentTitleFor(s));
      // A long chat (acme-invoice-pdf's, after the other agent's note) scrolls its first prompt out of view.
      await prompt.waitFor({ timeout: 8000 }).catch(() => page.waitForTimeout(1500));
    }
  };
  const sidebarView = async (page, on) => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText(on ? "Follow-up: Needs you" : "Workspaces", { exact: true }).last().click();
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`nr-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await (await homeRow(page, spec("nr-chip").title)).waitFor(); await park(page, size); await report(page, `nr-home-1440-${theme}`); await clipCheck(page, `nr-home-1440-${theme}`);
    });
    await shoot(`nr-home-backlog-open-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await (await homeRow(page, spec("nr-chip").title)).waitFor();
      const line = page.getByText(/repairs? waiting for your OK/).filter({ visible: true }).first();
      if (await line.waitFor({ timeout: 5000 }).then(() => true, () => false)) { await line.click(); await page.waitForTimeout(800); } else log(`nr-home-backlog-open-1440-${theme}: no backlog line`);
      await park(page, size); await report(page, `nr-home-backlog-open-1440-${theme}`);
    });
    await shoot(`nr-home-action-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page);
      await openHomeRow(page, spec("nr-action").title);
      await page.getByText("Check the reminder emails in production after #479").filter({ visible: true }).first().waitFor({ timeout: 30_000 }).catch(() => log(`nr-home-action-1440-${theme}: the Action brief's ask isn't on screen`));
      await page.waitForTimeout(1500); await park(page, size); await report(page, `nr-home-action-1440-${theme}`);
      const done = await page.getByRole("button", { name: /^Done\b/ }).filter({ visible: true }).count();
      log(`nr-home-action-1440-${theme}: ${done} visible Done button(s)`);
    });
    await shoot(`nr-sidebar-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
      await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: new RegExp(`^${spec("nr-chip").title}`) }).first().waitFor({ timeout: 60_000 });
      await park(page, size); await report(page, `nr-sidebar-1440-${theme}`); await clipCheck(page, `nr-sidebar-1440-${theme}`);
    });
    await shoot(`nr-phone-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE);
      await (await homeRow(page, spec("nr-chip").title)).waitFor(); await page.waitForTimeout(600); await report(page, `nr-phone-390-${theme}`); await clipCheck(page, `nr-phone-390-${theme}`);
    });
  }
  // Trial pauses: its row keeps "#341" in the Action's words, on Home at 1440 and on a phone.
  const trialRow = async page => { const row = await homeRow(page, spec("nr-trial").title); await row.waitFor(); await row.scrollIntoViewIfNeeded(); return row; };
  for (const theme of ["light", "dark"]) {
    await shoot(`nr-trial-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page); const row = await trialRow(page);
      log(`nr-trial-home-1440-${theme}: row "${(await row.getAttribute("aria-label")) ?? (await row.textContent())}"`);
      await park(page, size); await report(page, `nr-trial-home-1440-${theme}`);
    });
    await shoot(`nr-trial-phone-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); const row = await trialRow(page); await page.waitForTimeout(600);
      log(`nr-trial-phone-390-${theme}: row "${(await row.getAttribute("aria-label")) ?? (await row.textContent())}"`);
      await report(page, `nr-trial-phone-390-${theme}`);
    });
  }
  // The new workspace view (Display enable_workspace_view_beta on), set through set_display as an agent's would.
  const setView = on => actPlanned(call, review.agentId, "set_display", { values: { enable_workspace_view_beta: on } });
  // view-r's packed workspace (Retry failed card payments at checkout), set up as viewRShots does: the spec and its cards.
  const packed = seeded.workspaces.find(w => w.key === R_STATES[0].key);
  await writeCardFixtures(join(tmpdir(), "follow-up-shots-fixture", "app"));
  await call("follow.workspace-spec", { workspaceId: packed.workspaceId, action: "set", url: "https://docs.acme.dev/payments/checkout-retry-spec", title: "Checkout retry spec" });
  for (let i = 0; i < 60; i++) { const w = (await call("follow.get", { workspaceId: packed.workspaceId }))?.workspace; if ((w?.questions ?? []).filter(q => !q.answer).length >= 3 && (w?.obligations ?? []).length >= 4) break; await new Promise(r => setTimeout(r, 1000)); }
  const clock = JSON.parse(await fs.readFile(clockFile, "utf8")); const nowFake = Math.round(clock.fake + (Date.now() - clock.real) * clock.rate);
  for (const [id, title, hours, blocks] of [...R_CARDS()].sort((a, b) => b[2] - a[2])) {
    await setDaemonClock(nowFake - Math.round(hours * 3600_000));
    await call("follow.show", { agentId: packed.agentId, id, title, blocks });
  }
  await setDaemonClock(nowFake);
  await setView(true);
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const sections = async (page, name) => {
    const heads = await index(page).getByRole("button").evaluateAll(els => els.map(el => el.getAttribute("aria-label") ?? el.textContent ?? "").filter(Boolean).slice(0, 14));
    log(`${name}: index ${heads.join(" | ") || "empty"}`);
    const header = await page.getByText(/\bneeds? you\b/i).filter({ visible: true }).allTextContents().catch(() => []);
    log(`${name}: "need you" texts ${JSON.stringify([...new Set(header)].slice(0, 6))}`);
  };
  const asTab = (key, name, theme) => shoot(name, size, theme, async page => {
    await page.setViewportSize(size); await openWorkspace(page, key);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await park(page, size);
    await sections(page, name); await report(page, name);
  });
  // The packed workspace's default tab and phone (Needs you: Send 2 repairs and #2152's conflict), as viewRShots shoots them.
  const reader = page => page.locator('[data-testid="follow-up-reader"]').filter({ visible: true }).first();
  for (const theme of ["light", "dark"]) {
    await shoot(`nr-r-default-tab-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await page.getByText(R_STATES[0].title, { exact: true }).first().click({ timeout: 30_000 }); await page.waitForTimeout(1500);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500);
      await reader(page).getByRole("radio", { name: /^A\. / }).first().waitFor({ timeout: 20_000 }).catch(() => log(`nr-r-default-tab-1440-${theme}: Q1's options not on screen`));
      await park(page, size); await sections(page, `nr-r-default-tab-1440-${theme}`); await report(page, `nr-r-default-tab-1440-${theme}`);
    });
    await shoot(`nr-r-default-phone-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, R_STATES[0].title);
      await page.locator('[data-testid="follow-up-view-home"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
      await sections(page, `nr-r-default-phone-390-${theme}`); await report(page, `nr-r-default-phone-390-${theme}`);
    });
  }
  // f. A Send row that carries a brief folded into it (Follow-up's own "Merge conflict to fix on #N" review brief rides on
  // the conflict repair's Send row): the reader shows the brief's words under the Send head (follow-up-r-folded-brief).
  // No seed here reaches it yet: view-r's packed workspace has the "Merge conflict to fix on #2152" flag, but its agent's
  // own "Nothing needed" brief wins, so nothing folds; a conflict with no ask of the agent's own (tried) is never flagged,
  // and a backlog conflict has no flag. So this shot opens the Send row and says whether the words are there (no fail).
  const foldCandidates = [{ title: R_STATES[0].title, agentId: packed.agentId, tag: "" }];
  const inbox = (await call("follow.inbox-list", {})).rows;
  for (const f of foldCandidates) {
    const r = inbox.find(x => x.agentId === f.agentId);
    log(`nr-r-send-reader: ${f.title}: row ${JSON.stringify(r ? { status: r.status, needs: r.needs?.reasons.map(x => `${x.reason}:${x.detail ?? ""}`) ?? null, brief: r.brief ? { kind: r.brief.kind, source: r.brief.source, ask: r.brief.ask?.ask ?? r.brief.ask } : null } : null)}`);
  }
  for (const theme of ["light", "dark"]) {
    let found = false;
    for (const [i, f] of foldCandidates.entries()) {
      if (found) break;
      const name = `nr-r-send-reader-${f.tag}1440-${theme}`;
      await shoot(name, size, theme, async page => {
        await page.setViewportSize(size);
        if (f.key) await openWorkspace(page, f.key); else { await page.getByText(f.title, { exact: true }).first().click({ timeout: 30_000 }); await page.waitForTimeout(1500); }
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500);
        await index(page).getByText(/^Send \d+ repairs?/).first().click({ timeout: 20_000 });
        await reader(page).getByText(/^Send \d+ repairs?/).first().waitFor({ timeout: 20_000 });
        const words = reader(page).locator('[data-testid="follow-up-r-folded-brief"]').filter({ visible: true }).first();
        found = await words.waitFor({ timeout: 10_000 }).then(() => true, () => false);
        const text = found ? (await words.textContent())?.trim() : null;
        log(`${name}: ${found ? "the folded brief's words under the Send row" : "no folded brief under the Send row"} ${JSON.stringify({ text })}`);
        await page.waitForTimeout(800); await park(page, size); await sections(page, name);
      });
    }
    log(`nr-r-send-reader-1440-${theme}: ${found ? "a reader shows the folded brief's words under its Send row" : "NOT REACHED: no seed folds a brief into a Send row"}`);
  }
  for (const theme of ["light", "dark"]) {
    await asTab("nr-decision", `nr-newview-decision-tab-1440-${theme}`, theme);
    await asTab("nr-review", `nr-newview-review-tab-1440-${theme}`, theme);
    await asTab("nr-trial", `nr-newview-trial-tab-1440-${theme}`, theme);
    await shoot(`nr-newview-trial-panel-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openWorkspace(page, "nr-trial");
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await park(page, size);
      await sections(page, `nr-newview-trial-panel-1440-${theme}`); await report(page, `nr-newview-trial-panel-1440-${theme}`);
    });
    await shoot(`nr-newview-review-panel-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openWorkspace(page, "nr-review");
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      const panel = page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first();
      await panel.waitFor({ timeout: 60_000 });
      await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000);
      // The panel's chat, down to the other agent's note.
      const note = panel.getByText(/logo is exported/).first();
      if (await note.count()) await note.scrollIntoViewIfNeeded().catch(() => {}); else log(`nr-newview-review-panel-1440-${theme}: the note isn't in the panel`);
      const from = await panel.getByText(/From /).allTextContents().catch(() => []);
      log(`nr-newview-review-panel-1440-${theme}: sender lines ${JSON.stringify(from.slice(0, 4))}`);
      await page.waitForTimeout(600); await park(page, size); await sections(page, `nr-newview-review-panel-1440-${theme}`); await report(page, `nr-newview-review-panel-1440-${theme}`);
    });
  }
  await setView(false);
}
