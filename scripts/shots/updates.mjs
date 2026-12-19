// --only updates: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { homeRow } from "../ui-home.mjs";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["updates"],
  review: true,
  traits: ["fixture-owners"],
  init: k => { kit = k; },
  run: ({ shoot, call, seeded, home, cli }) => updatesShots({ shoot, call, seeded, home, cli }),
};

/**
 * The Updates renders (`--only updates`, review only; invariants 281, 282): UPDATES_STATES on Home at 1440, Follow-up's
 * sidebar view, the new workspace view as a tab and as the side panel for acme-sitemap (the done turn) and
 * acme-checkout-copy (the answer), and Home on a 390 phone, light and dark, full Paseo window; each list also with the
 * Updates filter on (`-updates-filter`). Then the 12-updates volume (UPDATES_VOLUME): Home with the fold, opened ("N
 * more"), the Updates filter, the sidebar, the phone, and right after Read all. Logs what each fixture row reads as on
 * each surface. Files: updates-A-<surface>-<theme>.png.
 */
async function updatesShots({ shoot: shootAny, call, seeded, home, cli }) {
  const { DESKTOP, PHONE, UPDATES_SCENARIOS, UPDATES_STATES, UPDATES_VOLUME, actPlanned, at, inboxTicks, log, msg, openHome, rpc, until } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  // Updates direction A is the behaviour now (invariant 281): no Display switch, one pass ("A" in the file names).
  const directions = ["A"];
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const spec = key => UPDATES_STATES.find(w => w.key === key);
  const workspace = async id => (await call("follow.list", {})).workspaces.find(x => x.id === id);
  const setScript = async (agentId, steps) => {
    const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
    scripts[`agent:${agentId}`] = steps;
    await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  };
  // The answer: the developer asks acme-checkout-copy's main agent a question (as the field does); the agent's turn on
  // it answers through context_reply, as a real agent does. Left unread.
  const answerWs = ws("up-answer");
  const question = (await call("follow.context-ask", { workspaceId: answerWs.workspaceId, ask: "Do the new error messages still show the decline code for support?", via: "field" })).request;
  const ANSWER = "Yes, in small print under each message (\"Code: card_declined\"), so support can still search for it. Shoppers see the plain sentence first.";
  await setScript(answerWs.agentId, [msg(ANSWER), rpc("follow.context-reply", { requestId: question.id, text: ANSWER })]);
  // agentQuestionPrompt's format (shared/your-questions.ts), as yourQuestionsShots sends it.
  const promptFile = join(home, "up-question.txt");
  await fs.writeFile(promptFile, `Your question (${question.id}) · answer with context_reply:\n${question.ask}`);
  await cli("send", answerWs.agentId, "--prompt-file", promptFile, "--no-wait");
  let asked = null;
  await until(() => `acme-checkout-copy's answer (last: ${JSON.stringify(asked)})`, async () => {
    asked = (await call("follow.context-list", { workspaceId: answerWs.workspaceId })).requests.find(r => r.id === question.id);
    return !!asked?.answer || asked?.state === "answered";
  }, { tries: 240, every: 500 });
  await until("acme-checkout-copy idle", async () => (await kit.client.fetchAgent(answerWs.agentId)).agent?.status === "idle", { tries: 120, every: 500 });
  log(`up: the question ${JSON.stringify({ id: asked.id, state: asked.state, read: asked.readAt ?? asked.read ?? null })}`);
  // Volume's second unread answer: acme-gift-cards, the same way.
  {
    const vw = ws("vol-answer");
    const vq = (await call("follow.context-ask", { workspaceId: vw.workspaceId, ask: "Can a gift card pay for part of an order, with a card for the rest?", via: "field" })).request;
    const VA = "Yes. The gift card is used first and the rest goes to the saved card or a new one; the receipt shows both.";
    await setScript(vw.agentId, [msg(VA), rpc("follow.context-reply", { requestId: vq.id, text: VA })]);
    const vf = join(home, "up-question-2.txt");
    await fs.writeFile(vf, `Your question (${vq.id}) · answer with context_reply:\n${vq.ask}`);
    await cli("send", vw.agentId, "--prompt-file", vf, "--no-wait");
    await until("acme-gift-cards' answer", async () => { const r = (await call("follow.context-list", { workspaceId: vw.workspaceId })).requests.find(x => x.id === vq.id); return r?.state === "answered" || !!r?.answer; }, { tries: 240, every: 500 });
    await until("acme-gift-cards idle", async () => (await kit.client.fetchAgent(vw.agentId)).agent?.status === "idle", { tries: 120, every: 500 });
  }
  // The scenarios: specs (the developer's Set spec), then finished's question, answered in a turn that ends with its
  // Done again, and its PR merging (the fake gh's file flips it, as GitHub would).
  for (const sc of UPDATES_SCENARIOS.filter(x => x.spec)) await call("follow.workspace-spec", { workspaceId: ws(sc.key).workspaceId, action: "set", url: sc.spec[0], title: sc.spec[1] });
  const fin = ws("sc-finished");
  const fq = (await call("follow.context-ask", { workspaceId: fin.workspaceId, ask: "Does the low-stock email go to every warehouse or only the one that ships the item?", via: "field" })).request;
  const FA = "Only the warehouse that ships the item. Each product has one shipping warehouse, and the email goes to that warehouse's inbox.";
  await setScript(fin.agentId, [msg(FA), rpc("follow.context-reply", { requestId: fq.id, text: FA }), rpc("follow.needs-you", { kind: "done", ask: "Nothing needed. Answered: only the shipping warehouse gets the email." })]);
  await fs.writeFile(promptFile, `Your question (${fq.id}) · answer with context_reply:\n${fq.ask}`);
  await cli("send", fin.agentId, "--prompt-file", promptFile, "--no-wait");
  await until("acme-low-stock's answer", async () => { const r = (await call("follow.context-list", { workspaceId: fin.workspaceId })).requests.find(x => x.id === fq.id); return r?.state === "answered" || !!r?.answer; }, { tries: 240, every: 500 });
  await until("acme-low-stock idle", async () => (await kit.client.fetchAgent(fin.agentId)).agent?.status === "idle", { tries: 120, every: 500 });
  const ghFile = join(home, "gh-fixture.json");
  const gh = JSON.parse(await fs.readFile(ghFile, "utf8")); gh[850].state = "MERGED"; gh[850].mergedAt = new Date(at(346)).toISOString(); await fs.writeFile(ghFile, JSON.stringify(gh));
  await until("acme-low-stock's #850 merged", async () => { await call("follow.refresh", { workspaceId: fin.workspaceId }); return (await workspace(fin.workspaceId))?.prs.some(p => (p.number === 850 || String(p.key).endsWith("#850")) && p.snapshot?.state === "MERGED"); }, { tries: 120, every: 1000 });
  // Home and the sidebar keep the original fixture: Display's Project filter shows app and web (the scenarios are lab).
  await actPlanned(call, ws("up-decision").agentId, "set_display", { values: { home_view: { projects: ["app", "web"] } } });
  await call("follow.refresh", {});
  await inboxTicks(null, 2);
  // Every fixture row as the inbox has it, before any shot.
  const inboxRows = async label => {
    const rows = (await call("follow.inbox-list", {})).rows;
    for (const s of [...UPDATES_STATES, ...UPDATES_SCENARIOS, ...UPDATES_VOLUME]) {
      const w = ws(s.key); const r = rows.find(x => x.agentId === w.agentId);
      const wsInfo = await workspace(w.workspaceId);
      log(`up ${label}: ${s.title} (${s.key}): ${JSON.stringify(r ? { status: r.status, needs: r.needs?.reasons.map(x => `${x.reason}${x.detail ? `:${String(x.detail).slice(0, 80)}` : ""}`) ?? null, brief: r.brief ? { kind: r.brief.kind, source: r.brief.source, state: r.brief.state, ask: String(r.brief.ask?.ask ?? r.brief.ask ?? "").slice(0, 80) } : null } : null)} prs ${JSON.stringify((wsInfo?.prs ?? []).map(p => `${p.key}:${p.snapshot?.state ?? "?"}`))} batches ${JSON.stringify((wsInfo?.batches ?? []).map(b => `${b.state}:${b.tasks.map(t => t.kind).join("+")}`))}`);
    }
  };

  const size = { ...DESKTOP, height: 1000 };
  const park = async (page, vp) => { page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(500); };
  // What each fixture row reads as: Home's rows and the sidebar view's entries, by their accessible labels.
  const report = async (page, name) => {
    const labels = await page.evaluate(() => [...document.querySelectorAll('[id^="follow-up-row-"], [data-testid="plugin-sidebar-view"] [role="button"], [aria-label]')]
      .filter(el => el.getClientRects().length).map(el => el.getAttribute("aria-label") ?? "").filter(Boolean));
    for (const s of UPDATES_STATES) {
      const mine = [...new Set(labels.filter(l => l.includes(s.title)))].slice(0, 3);
      log(`${name}: ${s.title}: ${mine.length ? mine.join(" || ") : "not on screen"}`);
    }
    const heads = [...new Set(labels.filter(l => /needs? you|update|read|sign off|waiting|working|finished|error|failed/i.test(l) && !UPDATES_STATES.some(s => l.includes(s.title))))].slice(0, 24);
    log(`${name}: other labels ${JSON.stringify(heads)}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  const updatesButton = page => page.getByRole("button", { name: /^Updates\b/ }).filter({ visible: true }).first();
  const hasUpdates = page => updatesButton(page).count().then(n => n > 0);
  const openWorkspace = async (page, key) => {
    const s = spec(key);
    await page.getByText(s.title, { exact: true }).first().click({ timeout: 30_000 });
    const prompt = page.getByText(s.prompt).filter({ visible: true }).first();
    if (!await prompt.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
      for (const el of await page.getByText(s.title, { exact: true }).filter({ visible: true }).all()) {
        const b = await el.boundingBox(); if (b && b.x > 400 && b.y > 46 && b.y < 95) { await el.click(); break; }
      }
      await prompt.waitFor({ timeout: 8000 }).catch(() => page.waitForTimeout(1500));
    }
  };
  const sidebarView = async (page, on) => {
    await page.goto(`${kit.ORIGIN}/settings/sidebar`);
    await page.getByText("Default view", { exact: true }).first().click();
    await page.getByText(on ? "Follow-up: Needs you" : "Workspaces", { exact: true }).last().click();
  };
  const index = page => page.locator('[data-testid="follow-up-index"]').filter({ visible: true }).first();
  const sections = async (page, name) => {
    const heads = await index(page).getByRole("button").evaluateAll(els => els.map(el => el.getAttribute("aria-label") ?? el.textContent ?? "").filter(Boolean).slice(0, 16)).catch(() => []);
    log(`${name}: index ${heads.join(" | ") || "empty"}`);
  };
  const agent = ws("up-decision").agentId;
  const setView = on => actPlanned(call, agent, "set_display", { values: { enable_workspace_view_beta: on } });
  const viewTab = (key, name, theme) => shoot(name, size, theme, async page => {
    await page.setViewportSize(size); await openWorkspace(page, key);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await park(page, size);
    await sections(page, name); await report(page, name);
  });
  const viewPanel = (key, name, theme) => shoot(name, size, theme, async page => {
    await page.setViewportSize(size); await openWorkspace(page, key);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await index(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000); await park(page, size);
    await sections(page, name); await report(page, name);
  });
  // A scenario's workspace in the new view as it opens (the reader's overview unless an ask is selected): the tab, the
  // side panel (its empty space is proto/updates' board when nothing needs you) or a phone. Logs what it shows.
  // `tall`: the full 1440×1125 window, so the space under a short panel shows.
  const TALL = { width: 1440, height: 1125 };
  // `overview` (tab only): click the goal row first, for scenarios whose tab opens on their first Needs-you item.
  const scenarioShot = (sc, name, theme, surface, tall = false, overview = false) => shoot(name, surface === "phone" ? PHONE : tall ? TALL : size, theme, async page => {
    const vp = surface === "phone" ? PHONE : tall ? TALL : size;
    const s = { title: sc.title, prompt: sc.prompt };
    const openIt = async () => {
      // The sidebar shows 8 workspaces per project; an older one sits under "Show more".
      const name = page.getByText(s.title, { exact: true }).filter({ visible: true }).first();
      if (!await name.waitFor({ timeout: 5000 }).then(() => true, () => false))
        for (const more of await page.getByText("Show more", { exact: true }).filter({ visible: true }).all()) { await more.click().catch(() => {}); if (await name.isVisible().catch(() => false)) break; }
      await name.click({ timeout: 30_000 });
      const prompt = page.getByText(s.prompt).filter({ visible: true }).first();
      if (!await prompt.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
        for (const el of await page.getByText(s.title, { exact: true }).filter({ visible: true }).all()) {
          const b = await el.boundingBox(); if (b && b.x > 400 && b.y > 46 && b.y < 95) { await el.click(); break; }
        }
        await prompt.waitFor({ timeout: 8000 }).catch(() => page.waitForTimeout(1500));
      }
    };
    if (surface === "phone") {
      await openHome(page); await page.setViewportSize(PHONE);
      // An empty or quiet workspace sits in Home's folded Quiet group, so no Home row may exist for it.
      const row = await homeRow(page, s.title).catch(() => null);
      if (row && await row.waitFor({ timeout: 15_000 }).then(() => true, () => false)) await row.click();
      else {
        // Home's Quiet group folds the empty and quiet workspaces: unfold it and tap the row there.
        const quiet = page.getByRole("button", { name: /^Quiet\b/ }).filter({ visible: true }).first();
        if (await quiet.count()) { await quiet.click().catch(() => {}); await page.waitForTimeout(800); }
        const again = await homeRow(page, s.title).catch(() => null);
        if (again && await again.waitFor({ timeout: 8000 }).then(() => true, () => false)) { log(`${name}: opened from Home's Quiet group`); await again.click(); }
        else {
          // Else the workspace view as a tab at 1440, then narrowed (never the bare chat).
          log(`${name}: no Home row on the phone; opened the Follow-up tab at 1440, then narrowed`);
          await page.setViewportSize(size); await openIt();
          await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
          await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
          await page.setViewportSize(PHONE);
        }
      }
      await page.locator('[data-testid="follow-up-view-home"], [data-testid="follow-up-index"], [data-testid="follow-up-update-board"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 }).catch(() => log(`${name}: no workspace view on the phone`));
    } else {
      await page.setViewportSize(vp); await openIt();
      if (surface === "tab") {
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await page.locator('[data-testid="follow-up-view-tab"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      } else {
        await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
        await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
        await page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      }
    }
    await page.waitForTimeout(2000);
    if (overview) {
      const goal = index(page).getByRole("button", { name: /^Goal: / }).first();
      if (await goal.waitFor({ timeout: 15_000 }).then(() => true, () => false)) { await goal.click(); await page.waitForTimeout(1500); } else log(`${name}: no goal row to open the overview`);
    }
    if (surface !== "phone") await park(page, vp);
    const textOf = async sel => { const l = page.locator(sel).filter({ visible: true }); return await l.count() ? (await l.first().innerText()).replace(/\s+/g, " ").slice(0, 700) : null; };
    const board = await textOf('[data-testid="follow-up-update-board"]');
    const reader = board ? null : await textOf('[data-testid="follow-up-reader"]');
    const fill = board || surface !== "panel" ? null : await textOf('[data-testid="follow-up-needs-fill"]');
    log(`${name}: ${board ? `update board: ${board}` : reader ? `reader: ${reader}` : fill ? `panel fill: ${fill}` : "no board, reader or fill text"}`);
    await sections(page, name);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  });
  const first = spec("up-decision").title;
  // Volume: the Home fixture plus UPDATES_VOLUME (Project filter app, web, ops, docs), light. For A also Updates
  // expanded ('N more') and, after every direction (it marks the updates read), Read all in its held state.
  const VOL_PROJECTS = ["app", "web", "ops", "docs"];
  const moreButton = page => page.getByRole("button", { name: /\b\d+ more\b/ }).filter({ visible: true }).first();
  const volLabels = async (page, name) => {
    const labels = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter(el => el.getClientRects().length).map(el => el.getAttribute("aria-label")).filter(l => /update|more|read/i.test(l)));
    log(`${name}: ${JSON.stringify([...new Set(labels)].slice(0, 30))}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
  };
  const volumeShots = async (dir, readAll = false) => {
    await actPlanned(call, agent, "set_display", { values: { home_view: { projects: VOL_PROJECTS } } });
    await inboxTicks(null, 1);
    const v = surface => `updates-${dir}-volume-${surface}-light`;
    if (readAll) {
      await shoot(v("home-1440-readall"), size, "light", async page => {
        await page.setViewportSize(size); await openHome(page); await (await homeRow(page, first)).waitFor();
        const b = page.getByRole("button", { name: /Read all/ }).filter({ visible: true }).first();
        if (await b.waitFor({ timeout: 10_000 }).then(() => true, () => false)) { await b.click(); await page.waitForTimeout(400); } else log(`${v("home-1440-readall")}: no Read all button`);
        await park(page, size); await volLabels(page, v("home-1440-readall"));
      });
    } else {
      await shoot(v("home-1440"), size, "light", async page => {
        await page.setViewportSize(size); await openHome(page); await (await homeRow(page, first)).waitFor(); await park(page, size); await volLabels(page, v("home-1440"));
      });
      // The Updates filter on (its strip chip): every update, no fold.
      await shoot(v("home-1440-updates-filter"), size, "light", async page => {
        await page.setViewportSize(size); await openHome(page); await (await homeRow(page, first)).waitFor();
        await updatesButton(page).click(); await page.waitForTimeout(1200); await park(page, size); await volLabels(page, v("home-1440-updates-filter"));
      });
      if (dir === "A") await shoot(v("home-1440-expanded"), size, "light", async page => {
        await page.setViewportSize(size); await openHome(page); await (await homeRow(page, first)).waitFor();
        if (await moreButton(page).waitFor({ timeout: 10_000 }).then(() => true, () => false)) { await moreButton(page).click(); await page.waitForTimeout(800); } else log(`${v("home-1440-expanded")}: no 'N more' button`);
        await park(page, size); await volLabels(page, v("home-1440-expanded"));
      });
      await shoot(v("sidebar-1440"), size, "light", async page => {
        await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
        await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: new RegExp(`^${first}`) }).first().waitFor({ timeout: 60_000 });
        await park(page, size); await volLabels(page, v("sidebar-1440"));
      });
      await shoot(v("home-390"), PHONE, "light", async page => {
        await openHome(page); await page.setViewportSize(PHONE); await (await homeRow(page, first)).waitFor(); await page.waitForTimeout(600); await volLabels(page, v("home-390"));
      });
    }
    await actPlanned(call, agent, "set_display", { values: { home_view: { projects: ["app", "web"] } } });
    await inboxTicks(null, 1);
  };
  for (const dir of directions) {
    await inboxTicks(null, 1);
    await inboxRows(dir);
    const n = surface => `updates-${dir}-${surface}`;
    for (const theme of ["light", "dark"]) {
      let homeTab = false; let sideTab = false;
      await shoot(`${n("home-1440")}-${theme}`, size, theme, async page => {
        await page.setViewportSize(size); await openHome(page);
        await (await homeRow(page, first)).waitFor(); await park(page, size); await report(page, `${n("home-1440")}-${theme}`);
        homeTab = await hasUpdates(page);
      });
      if (homeTab) await shoot(`${n("home-1440")}-updates-filter-${theme}`, size, theme, async page => {
        await page.setViewportSize(size); await openHome(page);
        await (await homeRow(page, first)).waitFor(); await updatesButton(page).click(); await page.waitForTimeout(1200);
        await park(page, size); await report(page, `${n("home-1440")}-updates-filter-${theme}`);
      });
      await shoot(`${n("sidebar-1440")}-${theme}`, size, theme, async page => {
        await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
        await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: new RegExp(`^${first}`) }).first().waitFor({ timeout: 60_000 });
        await park(page, size); await report(page, `${n("sidebar-1440")}-${theme}`);
        sideTab = await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: /^Updates\b/ }).filter({ visible: true }).count() > 0;
      });
      if (sideTab) await shoot(`${n("sidebar-1440")}-updates-filter-${theme}`, size, theme, async page => {
        await page.setViewportSize(size); await sidebarView(page, true); await openHome(page);
        await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: new RegExp(`^${first}`) }).first().waitFor({ timeout: 60_000 });
        await page.getByTestId("plugin-sidebar-view").getByRole("button", { name: /^Updates\b/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(1200);
        await park(page, size); await report(page, `${n("sidebar-1440")}-updates-filter-${theme}`);
      });
      await shoot(`${n("home-390")}-${theme}`, PHONE, theme, async page => {
        await openHome(page); await page.setViewportSize(PHONE);
        await (await homeRow(page, first)).waitFor(); await page.waitForTimeout(600); await report(page, `${n("home-390")}-${theme}`);
      });
      if (homeTab) await shoot(`${n("home-390")}-updates-filter-${theme}`, PHONE, theme, async page => {
        await openHome(page); await page.setViewportSize(PHONE);
        await (await homeRow(page, first)).waitFor();
        if (await hasUpdates(page)) { await updatesButton(page).click(); await page.waitForTimeout(1200); } else log(`${n("home-390")}-updates-filter-${theme}: no Updates button on the phone`);
        await report(page, `${n("home-390")}-updates-filter-${theme}`);
      });
    }
    await volumeShots(dir);
    await setView(true);
    for (const theme of ["light", "dark"]) {
      await viewTab("up-done", `${n("newview-done-tab-1440")}-${theme}`, theme);
      await viewPanel("up-done", `${n("newview-done-panel-1440")}-${theme}`, theme);
      await viewTab("up-answer", `${n("newview-answer-tab-1440")}-${theme}`, theme);
      await viewPanel("up-answer", `${n("newview-answer-panel-1440")}-${theme}`, theme);
    }
    await actPlanned(call, agent, "set_display", { values: { home_view: { projects: ["app", "web"] } } });
    await setView(false);
  }
  await volumeShots("A", true);
}
