import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { needsYou } from "../shared/attention";
import { questionSchema } from "../shared/questions";
import { clock, workspace } from "./fixtures";

// Today's headline says what still waits on the developer (#884): "Nothing new since yesterday · 3 need you". The clause
// is the pill's number (homeCounts(...).needs, invariants 249 and 402) in the pill's words, joined by one pure function
// the app and the daily_message tool both call at read time; the stored headline never carries it. Modules are imported
// dynamically so a missing export fails its own test only.

const ask = (id: string) => questionSchema.parse({ id, title: `${id} title`, question: `${id} in full`, recommend: "A", askedBy: "main-agent",
  askedAt: new Date(clock - 60_000).toISOString(), mode: "stop", options: ["A", "B"].map(letter => ({ letter, label: `Option ${letter}`, consequence: `What ${letter} costs` })) });

/** Invented rows: two backlog workspaces (one line), a workspace with a question, a quiet one, and two raised issues. */
async function rows() {
  const { buildHome, homeCounts } = await import("../shared/home");
  const { batchSchema } = await import("../shared/model");
  const repair = (id: string) => batchSchema.parse({ id, tasks: [{ key: `checks:example/app#${id}`, kind: "checks", target: `example/app#7`, title: "Fix the failing checks on #7", fingerprint: id }],
    state: "pending", createdAt: new Date(clock - 3_600_000).toISOString(), sentAt: null, settledAt: null, messageId: `${id}-message`, attempts: 0, result: "", recipientAgentId: null });
  const backlog = (i: number) => workspace({ id: `ws-${i}`, mainAgentId: `main-${i}`, title: `Backlog ${i}`, prs: [], enable_auto_sends: true, autoSendsBaseline: { keys: null } as never, batches: [repair(`b${i}`)] });
  const ws = [backlog(1), backlog(2), workspace({ id: "asks", mainAgentId: "main-asks", title: "Retry queue", prs: [], questions: [ask("Q1")] }), workspace({ id: "calm", mainAgentId: "main-calm", title: "Calm", prs: [] })];
  assert.ok(needsYou(ws[0]!, clock).every(i => i.kind === "send" && i.backlog), "the backlog rows are a backlog");
  const model = buildHome({ rows: [], tracked: ws, paseo: ws.map(w => ({ id: w.id, name: w.title, project: "acme", activityAt: null }) as never), now: clock, raised: 2 });
  return { model, needs: homeCounts(model).needs };
}

const message = { headline: "Nothing new since yesterday", title: "Wednesday 16 December · Nothing new since yesterday" };

test("the clause is the pill's words, and 0 adds nothing", async () => {
  const { withNeeds } = await import("../shared/daily-message");
  assert.equal(typeof withNeeds, "function", "one pure joining function");
  assert.equal(withNeeds("Nothing new since yesterday", 3), "Nothing new since yesterday · 3 need you");
  assert.equal(withNeeds("2 PRs merged, a review asked of you", 1), "2 PRs merged, a review asked of you · 1 needs you");
  assert.equal(withNeeds("Nothing new since yesterday", 0), "Nothing new since yesterday", "nothing waits: no clause");
  const { english } = await import("../shared/i18n");
  assert.equal(withNeeds("X", 4).split(" · ")[1], english("app.live.sidebarNeed", { count: 4 }), "the badge's own words");
});

test("the clause's number is homeCounts(...).needs for the same rows (raised issues and a backlog row included)", async () => {
  const { withNeeds } = await import("../shared/daily-message");
  const { needsNow, DEFAULT_HOME_VIEW } = await import("../shared/home-arrange");
  const { model, needs } = await rows();
  assert.equal(needs, 4, "the question, one backlog line and two raised issues");
  assert.equal(needsNow(model, DEFAULT_HOME_VIEW, () => undefined), needs, "what the server counts is the pill's number");
  assert.equal(withNeeds(message.headline, needs), "Nothing new since yesterday · 4 need you");
});

test("the daily_message tool's clause matches the app's for the same rows, read at read time", async () => {
  const { withNeeds, liveDay } = await import("../shared/daily-message");
  const { needsNow, DEFAULT_HOME_VIEW } = await import("../shared/home-arrange");
  const { model, needs } = await rows();
  const tool = liveDay(message, needsNow(model, DEFAULT_HOME_VIEW, () => undefined));
  assert.equal(tool.headline, withNeeds(message.headline, needs), "the tool's headline is the app's");
  assert.equal(tool.title, withNeeds(message.title, needs), "and its title, the Assistant row's line");
  assert.deepEqual(liveDay(message, 0), message, "0 waiting: the stored words unchanged");
  assert.equal(message.headline, "Nothing new since yesterday", "the stored message is never changed");
});

test("the stored message never bakes the count in; the app and the server add it where they draw or return it", async () => {
  const src = (p: string) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
  assert.doesNotMatch(await src("server/daily-message.ts"), /withNeeds|liveDay/, "the build stores the news-only headline");
  assert.match(await src("client/daily-message.tsx"), /withNeeds\(m\.headline/, "the Today panel's headline");
  assert.match(await src("client/daily-message.tsx"), /withNeeds\(card\.title/, "today's chat card");
  for (const f of ["client/home.tsx", "client/sidebar-view.tsx", "client/assistant-side.tsx"]) assert.match(await src(f), /withNeeds\(/, `${f}: the Assistant row's line`);
  assert.match(await src("index.server.ts"), /liveDay\(/, "daily_message adds it at read time");
});
