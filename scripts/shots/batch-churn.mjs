// --only batch-churn: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["batch-churn"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded, call, home, cli }) => batchChurnShots({ shoot, seeded, call, home, cli }),
};

/**
 * batch-churn (a-changed-review-updates-never-cancels): Webhook signatures in three states, each as the panel (Messages
 * to the agent, then Activity) and Home's detail (Needs you), desktop light and 390 dark.
 * a. churn: the agent answered the review blocked, then Sam added two threads and replied on one; the answer is kept
 *    (moved on: changed) and the next message, queued, says what moved.
 * b. on it: that message went out and the agent answered in_progress while it keeps working ("Sent to … · already on it" on the strip, "Sent" on each row); #271
 *    got a conflict, so a repair on another PR waits.
 * c. healed: records an older release left (a changed review cancelled "No longer needed", an answer a Retry rewrote as
 *    cancelled) are healed at start-up: the plugin is disabled, they are written to state.json, and it is enabled again.
 */
async function batchChurnShots({ shoot, seeded, call, home, cli }) {
  const { BASE, BATCH_CHURN_STATES, DESKTOP, PHONE, clockFile, msg, openChat, openHome, setDaemonClock, think, until } = kit;
  const w = seeded.workspaces.find(x => x.key === "bc-review");
  const spec = BATCH_CHURN_STATES[0];
  const ws = async () => (await call("follow.list", {})).workspaces.find(x => x.id === w.workspaceId);
  const pendingBatch = async (test = () => true) => {
    let batch = null;
    await until("Webhook signatures queued batch", async () => { await call("follow.refresh", {}); batch = (await ws())?.batches.find(b => b.state === "pending" && test(b)); return !!batch; }, { tries: 240, every: 500 });
    return batch;
  };
  const scriptsFile = join(home, "fixture-scripts.json");
  const agentSays = async steps => { const scripts = JSON.parse(await fs.readFile(scriptsFile, "utf8")); scripts[`agent:${w.agentId}`] = steps; await fs.writeFile(scriptsFile, JSON.stringify(scripts)); };
  const sendAndWait = async batch => {
    await call("follow.send", { workspaceId: w.workspaceId, batchId: batch.id });
    await until("Webhook signatures sent", async () => ["sent", "sending"].includes((await ws())?.batches.find(b => b.id === batch.id)?.state), { tries: 120, every: 500 });
  };
  const fixture = join(home, "gh-fixture.json");
  const editPr = async (n, change) => { const d = JSON.parse(await fs.readFile(fixture, "utf8")); d[n] = { ...d[n], ...change }; await fs.writeFile(fixture, JSON.stringify(d)); };

  // a. The first message goes out; the agent answers blocked. Then the review moves: two new threads, a reply on one.
  const first = await pendingBatch();
  await agentSays([msg("Thread 2 on #270 asks for key rotation, which needs Sam's call.")]);
  await sendAndWait(first);
  await call("follow.acknowledge", { agentId: w.agentId, batchId: first.id, outcome: "blocked",
    result: "Fixed thread 1 on #270. Thread 2 asks whether signing keys rotate; that needs Sam's call before I change the scheme.",
    // a-person-part-is-a-person-item: the part only Sam can move shows in Needs you, and the next message leaves it.
    waitingOn: "Thread 2 on #270: whether signing keys rotate is Sam's call." });
  await editPr(270, { threads: 4, replies: { 1: "2026-03-04T11:40:00Z" } });
  const second = await pendingBatch(b => b.id !== first.id);
  await until("the blocked answer moved on", async () => (await ws())?.batches.find(b => b.id === first.id)?.movedOn?.why === "changed", { tries: 120, every: 500 });

  const stepClock = async ms => { const c = JSON.parse(await fs.readFile(clockFile, "utf8")); await setDaemonClock(Math.round(c.fake + (Date.now() - c.real) * c.rate) + ms); };
  const runningNotFinished = async label => {
    await stepClock(5_000);
    let row = null;
    await until(`${label}: Webhook signatures working, not finished`, async () => {
      row = (await call("follow.inbox-list", {})).rows.find(r => r.agentId === w.agentId);
      return row?.status === "running" && !row.needs?.reasons.some(r => r.reason === "finished");
    }, { tries: 120, every: 500 }).catch(error => { throw new Error(`${error.message}: ${JSON.stringify({ status: row?.status, turnStartedAt: row?.turnStartedAt, needs: row?.needs, brief: row?.brief && { kind: row.brief.kind, source: row.brief.source, state: row.brief.state } })}`); });
  };

  const TALL = { width: DESKTOP.width, height: 1300 };
  // Activity folds after a few rows; the older (healed) ones sit behind "Show all N".
  const showAllActivity = async (page, scroll) => {
    if (scroll !== "Activity") return;
    await page.getByText("Activity", { exact: true }).filter({ visible: true }).last().waitFor({ timeout: 90000 });
    const more = page.getByText(/^Show all \d+$/).filter({ visible: true }).last();
    if (await more.isVisible().catch(() => false)) await more.click();
  };
  const panel = (scroll, words) => async page => {
    await page.setViewportSize(TALL);
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await showAllActivity(page, scroll);
    const el = page.getByText(words).filter({ visible: true }).first(); await el.waitFor({ timeout: 90000 });
    await page.getByText(scroll, { exact: true }).filter({ visible: true }).last().evaluate(e => e.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(400);
  };
  const panelPhone = (scroll, words) => async page => {
    await openChat(page, spec.title, spec.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await showAllActivity(page, scroll);
    await page.getByText(words).filter({ visible: true }).first().waitFor({ timeout: 90000 });
    await page.setViewportSize(PHONE);
    await page.getByText(scroll, { exact: true }).filter({ visible: true }).last().evaluate(e => e.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(400);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error("batch-churn panel scrolls sideways at 390");
  };
  const homeShot = (words, phone) => async page => {
    await openHome(page);
    if (phone) await page.setViewportSize(PHONE);
    await openHomeRow(page, spec.title);
    await page.getByText(words).filter({ visible: true }).first().waitFor({ timeout: 90000 });
    await page.waitForTimeout(400);
  };
  const state = async (name, words, extra) => {
    await shoot(`bc-${name}-panel-light`, TALL, "light", panel("Messages to the agent", words.panel));
    await shoot(`bc-${name}-activity-light`, TALL, "light", panel("Activity", words.activity));
    await shoot(`bc-${name}-home-light`, DESKTOP, "light", homeShot(words.home));
    await shoot(`bc-${name}-panel-phone-dark`, PHONE, "dark", panelPhone("Messages to the agent", words.panel));
    await shoot(`bc-${name}-activity-phone-dark`, PHONE, "dark", panelPhone("Activity", words.activity));
    await shoot(`bc-${name}-home-phone-dark`, PHONE, "dark", homeShot(words.home, true));
    if (extra) await extra();
  };
  const PART = /Part of #270 waits on its reviewer/;
  await state("churn", { panel: /Next message to Webhook signatures/, activity: /#270 changed on GitHub/, home: PART }, async () => {
    // The person part in the panel's Needs you.
    await shoot("bc-churn-needs-light", TALL, "light", panel("Needs you", PART));
    await shoot("bc-churn-needs-phone-dark", PHONE, "dark", panelPhone("Needs you", PART));
    // The queued message itself (Preview): the review line says what moved since the last message.
    for (const [theme, viewport] of [["light", DESKTOP], ["dark", PHONE]]) await shoot(`bc-churn-preview-${theme === "light" ? "light" : "phone-dark"}`, viewport, theme, async page => {
      await panel("Messages to the agent", /Next message to Webhook signatures/)(page);
      await page.getByRole("button", { name: /^Preview the next message/ }).filter({ visible: true }).first().click();
      await page.getByText(/since the last message: 2 new threads, 1 with new replies/).filter({ visible: true }).first().waitFor({ timeout: 60000 });
      await page.getByText(/Leave this part for a person: "Thread 2 on #270/).filter({ visible: true }).first().waitFor({ timeout: 60000 });
      if (viewport === PHONE) await page.setViewportSize(PHONE);
      await page.waitForTimeout(400);
    });
  });

  // b. The update goes out to an agent that keeps working; it answers in_progress. #271 gets a conflict meanwhile.
  await agentSays([think("A subagent is already going through the new threads on #270."), { hold: true }]);
  await sendAndWait(second);
  await until("Webhook signatures' agent at work", async () => (await kit.client.fetchAgent(w.agentId)).agent?.status === "running", { tries: 120, every: 500 });
  await call("follow.acknowledge", { agentId: w.agentId, batchId: second.id, outcome: "in_progress", result: "Already on it: a subagent is working through the new threads on #270." });
  // Auto-send on, so the queued repair on #271 says what it waits for (not "auto-send is off").
  await call("follow.control", { workspaceId: w.workspaceId, enable_auto_sends: true });
  await editPr(271, { conflict: true });
  await pendingBatch(b => b.tasks.some(t => t.kind === "conflict"));
  // a-running-agent-is-not-finished: the agent is on a new turn, so its last finish (no ask) leaves Needs you. The inbox
  // reads Paseo's agent list through a cache timed on the crawling clock, so step the clock past it first.
  await runningNotFinished("on-it");
  await state("on-it", { panel: /already on it/, activity: /already on/, home: spec.title });

  // c. Records an older release left, healed at start-up.
  await cli("plugin", "disable", "follow-up");
  await new Promise(r => setTimeout(r, 4000));
  const stateFile = join(home, "plugin-data", "follow-up", "state.json");
  const saved = JSON.parse(await fs.readFile(stateFile, "utf8"));
  const stored = saved.workspaces.find(x => x.id === w.workspaceId);
  const review = stored.batches.find(b => b.id === first.id).tasks.find(t => t.kind === "review");
  const iso = minutes => new Date(BASE + minutes * 60_000).toISOString();
  const old = (id, minute, fingerprint, state, result, attempts = 1) => ({ id, messageId: `${id}-message`, tasks: [{ ...review, fingerprint, parts: undefined }], state, createdAt: iso(minute), sentAt: iso(minute + 1),
    settledAt: iso(minute + 4), attempts, result, recipientAgentId: null, contextPath: null, activityAt: null, acknowledgmentError: null, recoveryHandoffs: [] });
  stored.batches.unshift(
    // A changed review a release before the fix cancelled as gone.
    old("shots-old-churn", 120, "older-a", "cancelled", "No longer needed: GitHub no longer shows what it asked for."),
    // The agent's answer, then the developer's Retry, which rewrote the answer as cancelled.
    old("shots-old-answer", 140, "older-b", "cancelled", "Thread 1 needs Sam to confirm the header name before I rename it."),
    old("shots-old-retry", 150, "older-b", "completed", "Renamed the header to X-Signature after Sam confirmed it.", 2));
  await fs.writeFile(stateFile, JSON.stringify(saved));
  // Enabling compiles the worker again, which can outlast the CLI's 60 s request: wait for the worker instead.
  await cli("plugin", "enable", "follow-up").catch(error => { if (!/DAEMON_REQUEST_TIMEOUT/.test(`${error?.stdout ?? ""}${error?.message ?? ""}`)) throw error; });
  await until("Follow-up back after the heal", async () => {
    try { const b = (await ws())?.batches ?? []; return b.find(x => x.id === "shots-old-churn")?.movedOn?.why === "changed" && b.find(x => x.id === "shots-old-answer")?.movedOn?.why === "retried"; }
    catch { return false; }
  }, { tries: 600, every: 500 });
  await runningNotFinished("healed");
  const healed = (await ws()).batches;
  if (healed.find(x => x.id === "shots-old-answer").state !== "blocked") throw new Error("the answered batch wasn't restored as blocked");
  await state("healed", { panel: "Messages to the agent", activity: /sent again/, home: spec.title });
}
