// Invariant a-list-carries-live-work (shared/lite-list.ts). 2026-12-16, readout of a phone's open: follow.list was ~3 MB
// on the live store and 82% of it was settled history that Home, the sidebar and the
// row badges never drew, except the PR chip. The list now carries live work, the settled items a list surface still
// reads, and counts of the rest; these tests hold every list surface to what the whole list drew, on the live-sized seed
// and on one fixture per rule. Every name and number is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stateSchema, summary, completionGate, type State, type Workspace } from "../shared/model";
import { listEntry, listEntrySchema, listForm, provisionalWorkspace, splitReadStamps, isArchivedEntry, type ListWorkspace } from "../shared/list";
import { listWorkspaceSchema } from "../shared/list";
import { boundHistory } from "../shared/history";
import { buildHome, prChip, followUpLog } from "../shared/home";
import { liveLine, needsYou, headline, stackBar, mergeReady } from "../shared/attention";
import { taskSummary } from "../shared/task-view";
import { followUpObligations, lifecycleOnly } from "../shared/follow-up";
import { finishedTask } from "../shared/finished";
import { momentView } from "../shared/moments";
import { withSettledBrief } from "../shared/optimistic-answers";
import { needsYouBlock } from "../shared/needs-block";
import type { InboxRow } from "../shared/inbox";
import { doneBadge, waitingBadge } from "../shared/row-badges";
import { homeSearchDocs } from "../shared/search";
import { repairRows, messageStrip } from "../shared/task-rows";
import { taskViewRows } from "../shared/task-view";
import { prLinksByNumber } from "../shared/presentation";
import { linkablePrs, liteHistory } from "../shared/lite-list";
import { workspace, pr, snapshot, clock } from "./fixtures";
import { rm } from "./support/store-temp-dir";

const J = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => x instanceof Map ? [...x.entries()] : x));
/** What a worker before this change sent: the whole list form, settled history capped at 30 per kind. */
const whole = (w: Workspace) => splitReadStamps(listForm(boundHistory(w))).bare as ListWorkspace;
const lite = (w: Workspace) => splitReadStamps(listEntry(w)).bare as ListWorkspace;
// Short clocks too: a reader with a window (mergeReady's 30 s after a submitted merge) must draw the same inside it,
// at its edge and past it, from fixtures whose actions are fresh at `clock`.
const NOWS = [clock, clock + 10_000, clock + 29_000, clock + 31_000, clock + 60_000, clock + 3 * 3_600_000, clock + 9 * 86_400_000];

let seeded: Promise<State> | null = null;
/** test:scale's live-sized seed (synthetic names only), 60 workspaces. */
function seed(): Promise<State> {
  return seeded ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), "follow-list-lite-"));
    try {
      const created = Array.from({ length: 60 }, (_, i) => ({ workspaceId: `ws-${i}`, agentId: `agent-${i}`, agentIds: [`agent-${i}`] }));
      await writeFile(join(dir, "created.json"), JSON.stringify(created));
      const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/scale-seed.ts", join(dir, "state.json"), join(dir, "created.json"), "3", "0", "--live-sized"], { encoding: "utf8", timeout: 60_000 });
      assert.equal(run.status, 0, run.stderr);
      return stateSchema.parse(JSON.parse(await readFile(join(dir, "state.json"), "utf8")));
    } finally { await rm(dir, { recursive: true, force: true }); }
  })();
}

const iso = (m: number) => new Date(clock - m * 60_000).toISOString();
const merged = (n: number, patch: Partial<ReturnType<typeof pr>> = {}, snap: Partial<ReturnType<typeof snapshot>> = {}) =>
  pr({ key: `example/app#${n}`, number: n, stack: "rollout", snapshot: snapshot({ state: "MERGED", url: `https://github.com/example/app/pull/${n}`, title: `Merged change ${n}`, mergedAt: iso(1000 - n), ...snap }), ...patch });
const open = (n: number, patch: Partial<ReturnType<typeof pr>> = {}) => pr({ key: `example/app#${n}`, number: n, stack: "rollout", snapshot: snapshot({ url: `https://github.com/example/app/pull/${n}`, title: `Open change ${n}` }), ...patch });
// Shapes as tests/support/big-history.ts builds them.
const batch = (id: string, state: string, m: number, tasks: { key: string; kind: string }[], patch: Record<string, unknown> = {}) => ({ id, state, createdAt: iso(m + 5), sentAt: iso(m + 2), settledAt: state === "sent" ? null : iso(m),
  messageId: `m-${id}`, attempts: 1, result: `Result ${id}`, recipientAgentId: "main-agent", contextPath: null, activityAt: null, acknowledgmentError: null, recoveryHandoffs: [],
  tasks: tasks.map(t => ({ ...t, target: "example/app#40", title: `Fix ${t.key}`, fingerprint: `fp-${t.key}` })), ...patch });
const q = (id: string, patch: Record<string, unknown> = {}) => ({ id, title: `Question ${id}`, question: "Which region should the rollout start in?", options: [{ letter: "A", label: "West" }, { letter: "B", label: "East" }], recommend: "A", big: null,
  background: "", links: [], prKey: null, taskId: null, taskRevision: null, askedBy: "main-agent", askedAt: iso(50), mode: "keep-building", answer: null, closed: null, ...patch });
const answered = (m: number) => ({ choice: "A", words: "Go ahead", at: iso(m), by: "developer", delivery: { state: "sent", to: "main-agent", messageId: `a${m}`, at: iso(m - 1) } });
const task = (id: string, status: string, patch: Record<string, unknown> = {}) => ({ id, title: `Task ${id}`, status, afterPrs: [], evidence: "Checked", enable_follow_up: true, revision: 0, ...patch });

/** One workspace per keep rule, each with settled history around it that the list may drop. */
const RULES: Record<string, () => Workspace> = {
  "a merged stack with nothing open: the chip names its last PR and counts every one": () => workspace({ id: "ws-merged",
    prs: [merged(10), merged(11, { parent: "example/app#10" }), merged(12, { parent: "example/app#11" }), merged(20, { stack: "docs" })] }),
  "an open child of a merged parent keeps its depth (stack order)": () => workspace({ id: "ws-depth",
    prs: [merged(30, { stack: "a" }), open(25, { stack: "b", parent: "example/app#30" }), open(29, { stack: "c" }), merged(5, { stack: "old" }), merged(6, { stack: "old", parent: "example/app#5" }), merged(7, { stack: "old", parent: "example/app#6" }), merged(3, { stack: "older" })] }),
  "a merged PR whose deploy is pending holds Done": () => workspace({ id: "ws-deploy", completion: { summary: "Shipped", declaredAt: iso(5) } as never,
    prs: [merged(40, {}, { deployment: { state: "pending", environment: "production", observedAt: iso(0), commits: [], evidence: "" } as never }), merged(41, { stack: "x" }), merged(35, { stack: "w" })] }),
  "an uncertain PR action still asks to be checked": () => workspace({ id: "ws-action", prs: [merged(50), merged(51, { stack: "y" })],
    prActions: [{ id: "pa-1", kind: "merge", prs: ["example/app#50"], heads: {}, createdAt: iso(20), state: "uncertain", result: "No answer" }, { id: "pa-2", kind: "merge", prs: ["example/app#51"], heads: {}, createdAt: iso(400), state: "submitted", result: "", merge: "merged" }] as never }),
  "a blocked batch nobody moved on from needs the developer": () => workspace({ id: "ws-blocked", prs: [open(60)],
    batches: [batch("b-blocked", "blocked", 10, [{ key: "k1", kind: "checks" }]), batch("b-old", "completed", 500, [{ key: "k0", kind: "checks" }]), batch("b-gone", "cancelled", 600, [{ key: "k9", kind: "checks" }], { sentAt: null, settledAt: null })] as never }),
  "a live task's closed question still says whether it waits on the developer": () => workspace({ id: "ws-cover", prs: [open(70)],
    obligations: [task("t1", "blocked", { coveredBy: "Q2", ask: "Which region?" })] as never,
    questions: [q("Q1", { answer: answered(300) }), q("Q2", { closed: { at: iso(30), reason: "Asked again", by: null, dismissed: false } })] as never }),
  "a done task whose sent reply isn't recorded blocks Done": () => workspace({ id: "ws-reply", prs: [merged(80)],
    obligations: [task("t1", "done", { communication: { threadUrl: "https://example.slack.com/archives/C123/p1767261600000000", recipient: "Dana", purpose: "verified", authorization: "The developer asked for this reply", replyUrl: null } }), task("t2", "done"), task("t3", "waived")] as never }),
  "the view's done repairs come from the newest completed messages": () => workspace({ id: "ws-repairs", prs: [open(90)],
    batches: Array.from({ length: 40 }, (_, i) => batch(`b${i}`, "completed", 1000 - i * 10, [{ key: `r${i}`, kind: "checks" }, { key: `r${i}x`, kind: "review" }])) as never }),
  "a live task after a merged PR waits on its deploy": () => workspace({ id: "ws-after", prs: [merged(45, {}, { deployment: { state: "unknown", environment: "production", observedAt: iso(0), commits: [], evidence: "" } as never }), merged(44, { stack: "v" }), merged(46, { stack: "u" })],
    obligations: [task("t1", "pending", { afterPrs: ["example/app#45"] })] as never }),
  "a merge just submitted keeps Merge hidden for its 30 s, and a stale or settled action leaves": () => workspace({ id: "ws-submitted",
    prs: [open(110, { snapshot: snapshot({ url: "https://github.com/example/app/pull/110", title: "Open change 110", head: "h110", reviewDecision: "APPROVED" }) } as never),
      open(111, { stack: "s", snapshot: snapshot({ url: "https://github.com/example/app/pull/111", title: "Open change 111", head: "h111b", reviewDecision: "APPROVED" }) } as never),
      open(112, { stack: "t", snapshot: snapshot({ url: "https://github.com/example/app/pull/112", title: "Open change 112", head: "h112", reviewDecision: "APPROVED" }) } as never), merged(109, { stack: "m" })],
    prActions: [
      { id: "pa-fresh", kind: "merge", prs: ["example/app#110"], heads: { "example/app#110": "h110" }, createdAt: new Date(clock).toISOString(), state: "submitted", result: "", merge: "queued" },
      { id: "pa-stale-head", kind: "merge", prs: ["example/app#111"], heads: { "example/app#111": "h111a" }, createdAt: new Date(clock).toISOString(), state: "submitted", result: "", merge: "queued" },
      { id: "pa-sending", kind: "merge", prs: ["example/app#112"], heads: { "example/app#112": "h112" }, createdAt: new Date(clock).toISOString(), state: "sending", result: "" },
      { id: "pa-old", kind: "merge", prs: ["example/app#109"], heads: { "example/app#109": "h109" }, createdAt: iso(900), state: "submitted", result: "", merge: "merged" },
    ] as never }),
  "settled tasks and questions: the view's counts and the chat cards read their link forms": () => workspace({ id: "ws-settled", prs: [open(120)],
    obligations: [task("t1", "pending"), task("t2", "done", { finishedAt: iso(30) }), task("t3", "waived", { finishedAt: iso(20 * 1440) }), task("t4", "done"),
      task("t5", "done", { finishedAt: iso(60), afterPrs: ["example/app#120"], title: "Merge example/app#120" }), task("t6", "working", { movedTo: { host: "other-box", at: iso(5) } })] as never,
    questions: [q("Q1", { answer: answered(300) }), q("Q2", { answer: { ...answered(200), choice: "B", by: "agent", agentId: "agent-2", agentTitle: "Reviewer", words: "East first\nthen the rest" } }),
      q("Q3", { closed: { at: iso(30), reason: "Asked again\nwith more detail", by: null, dismissed: false } }), q("Q4", { closed: { at: iso(40), reason: "Not needed", by: "developer", dismissed: true } }),
      q("Q5", { answer: { ...answered(100), words: "x".repeat(400) } }), q("Q6")] as never }),
  "two repositories' #24 are two search hits": () => workspace({ id: "ws-repos", prs: [open(24), merged(24, { key: "example/web#24", repo: "example/web", stack: "web" }), merged(23, { stack: "z" })] }),
};

/**
 * Inbox rows for the workspaces: the main agent's row with an open brief over every question the workspace asked, and
 * one over its newest question alone (shared/optimistic-answers.ts withSettledBrief resolves each from the list).
 */
function rowsFor(ws: readonly Workspace[]): InboxRow[] {
  const at = new Date(clock - 3_600_000).toISOString();
  return ws.flatMap(w => {
    const ids = w.questions.map(q => q.id);
    const row = (agentId: string, questionIds: string[]): InboxRow => ({ agentId, workspaceId: w.id, title: "Main", workspaceTitle: w.title, multiRoot: false, status: "idle", delegatedFrom: null, resumesAt: null,
      lastActivityAt: at, needs: { reasons: [{ reason: "finished", at, detail: "Asks", dedupeKey: "finished" }], since: at }, snooze: null, signedOffAt: null, undoable: false, seq: 1, muteTurn: false,
      enable_finish_flags: true, brief: { kind: "decision", source: "agent", state: "open", ask: "Which one?", questionIds, at } } as InboxRow);
    return ids.length ? [row(w.mainAgentId ?? `agent-${w.id}`, ids), row(`helper-${w.id}`, ids.slice(-1))] : [];
  });
}

function sameSurfaces(name: string, ws: Workspace[]) {
  const full = ws.map(whole), small = ws.map(lite);
  const rows = rowsFor(ws);
  for (const now of NOWS) {
    const home = (es: ListWorkspace[]) => buildHome({ rows, tracked: es, paseo: es.map(e => ({ id: e.id, name: e.title })) as never, now });
    const a = home(full), b = home(small);
    assert.deepEqual(J(b), J(a), `${name}: Home's model (sidebar, rows, chips, groups)`);
    const docs = (es: ListWorkspace[], m: ReturnType<typeof home>) => homeSearchDocs({ model: m, paseo: [], tracked: es }).map(d => ({ ...d, fields: d.fields.map(f => `${f.field}:${f.text}`).sort() }));
    assert.deepEqual(J(docs(small, b)), J(docs(full, a)), `${name}: Home search`);
    full.forEach((f, i) => {
      const l = small[i]!;
      // Against every question the workspace holds: the older whole list's history cap (30) left a brief over an old
      // question unresolved, which the link forms fix.
      const every = splitReadStamps(listForm(ws[i]!)).bare as ListWorkspace;
      for (const r of rows.filter(r => r.workspaceId === f.id)) assert.deepEqual(J(withSettledBrief(r, l)), J(withSettledBrief(r, every)), `${name} ${f.id} ${r.agentId}: the brief resolves as the whole workspace resolves it`);
      assert.deepEqual(J(prChip(l)), J(prChip(f)), `${name} ${f.id}: the row's PR chip`);
      assert.deepEqual(J(summary(l, now)), J(summary(f, now)), `${name} ${f.id}: the status`);
      assert.deepEqual(J(completionGate(l, now).blockers), J(completionGate(f, now).blockers), `${name} ${f.id}: the Done gate`);
      assert.deepEqual(J(liveLine(l, now)), J(liveLine(f, now)), `${name} ${f.id}: the live line`);
      assert.deepEqual(J(doneBadge(l as never, now)), J(doneBadge(f as never, now)), `${name} ${f.id}: the done badge`);
      assert.deepEqual(J(waitingBadge(l as never, now, "UTC")), J(waitingBadge(f as never, now, "UTC")), `${name} ${f.id}: the waiting badge`);
      assert.deepEqual(J(needsYou(l, now)), J(needsYou(f, now)), `${name} ${f.id}: Needs you`);
      for (const p of l.prs) assert.equal(mergeReady(p, l, now), mergeReady(f.prs.find(x => x.key === p.key)!, f, now), `${name} ${f.id} ${p.key}: Merge at +${(now - clock) / 1000} s`);
      for (const n of f.prs.map(p => p.number)) assert.equal(prLinksByNumber(linkablePrs(l)).get(n)?.url, prLinksByNumber(f.prs).get(n)?.url, `${name} ${f.id}: "#${n}" links where it did`);
    });
  }
}

test("a-list-carries-live-work: every list surface draws the same from the lite list as from the whole one (live-sized seed)", async () => {
  const state = await seed();
  sameSurfaces("seed", state.workspaces.filter(w => w.enable_tracking && !w.archived));
});

for (const [name, make] of Object.entries(RULES)) {
  test(`a-list-carries-live-work: ${name}`, () => {
    const w = workspaceSchema(make());
    const l = lite(w);
    assert.ok(l.settled, "the fixture has settled history the list leaves out");
    sameSurfaces(name, [w]);
    // the-view-draws-before-its-read: the first frame from the lite copy draws what the read draws.
    const read = boundHistory(w), first = provisionalWorkspace(listEntry(read) as ListWorkspace);
    for (const now of NOWS) {
      assert.deepEqual(J(repairRows(first, 20, now)), J(repairRows(read, 20, now)), `${name}: the view's repairs`);
      assert.deepEqual(J(messageStrip(first, now)), J(messageStrip(read, now)), `${name}: the message strip`);
      assert.deepEqual(taskViewRows(first, first.taskAgents ?? {}, now).map(r => [r.o.id, r.kind, r.meta]), taskViewRows(read, read.taskAgents ?? {}, now).map(r => [r.o.id, r.kind, r.meta]), `${name}: the task rows`);
      assert.deepEqual(J(headline(first, now)), J(headline(read, now)), `${name}: the headline`);
      assert.deepEqual(J(stackBar(first, now)), J(stackBar(read, now)), `${name}: the stack bar`);
      assert.deepEqual(J(taskSummary(first, now)), J(taskSummary(read, now)), `${name}: the Tasks card's counts (finished, this week)`);
    }
    assert.equal(first.prs.length, read.prs.length, `${name}: every PR is in the first frame`);
    assert.deepEqual(followUpObligations(first).map(o => [o.id, finishedTask(o)]).sort(), followUpObligations(read).map(o => [o.id, finishedTask(o)]).sort(), `${name}: every task is in the first frame ("N tasks done", "Show all N")`);
    // Chat cards (shared/moments.ts): a question that left the list says how it ended from its link form, no read.
    for (const x of w.questions) {
      const card = { kind: "question" as const, workspaceId: w.id, id: x.id, title: x.title };
      assert.deepEqual(momentView(card, { workspace: l }), momentView(card, { workspace: whole(w) }), `${name} ${x.id}: its chat card`);
    }
  });
}
function workspaceSchema(w: Workspace): Workspace { return stateSchema.shape.workspaces.element.parse(w) as Workspace; }

test("a-list-carries-live-work: the lite list is a fraction of the whole one on the live-sized seed, and keeps the counts", async () => {
  const state = await seed();
  const ws = state.workspaces.filter(w => w.enable_tracking && !w.archived);
  const full = JSON.stringify(ws.map(whole)).length, small = JSON.stringify(ws.map(lite)).length;
  // Settled tasks and questions travel in link form (titles, how each ended), so on this seed, heavy in both, the lite
  // list is about two thirds of the whole one; on the live store, about half.
  assert.ok(small < full * 0.72, `lite ${Math.round(small / 1024)} KB vs whole ${Math.round(full / 1024)} KB`);
  for (const w of ws) {
    const l = lite(w);
    const s = l.settled ?? { prs: 0, tasks: 0, questions: 0, batches: 0, prActions: 0 };
    assert.equal(l.prs.length + s.prs, w.prs.length, `${w.id}: every PR is kept or counted`);
    assert.equal((l.settledPrs ?? []).length, s.prs, `${w.id}: every PR left out has its link form`);
    assert.equal(l.obligations.length + s.tasks, w.obligations.length);
    assert.equal(l.questions.length + s.questions, w.questions.length);
    assert.equal((l.settledQuestions ?? []).length, s.questions, `${w.id}: every question left out has its link form`);
    assert.equal((l.settledTasks ?? []).length, w.obligations.filter(o => !l.obligations.some(k => k.id === o.id) && !lifecycleOnly(o)).length, `${w.id}: every follow-up task left out has its link form`);
    assert.equal(l.batches.length + s.batches, w.batches.length);
    assert.equal(l.prActions.length + s.prActions, w.prActions.length);
    assert.deepEqual(liteHistory(l as never), l, `${w.id}: cutting a lite entry again changes nothing`);
  }
});

test("a-list-carries-live-work: version skew, an older client reads a lite list", async () => {
  // The client before this change: its schema has neither field. Parsing strips them and every row still draws; the
  // chip then counts only the PRs it got ("+N" shorter), the one thing it loses.
  const older = listWorkspaceSchema.omit({ settled: true, settledPrs: true, settledTasks: true, settledQuestions: true });
  const state = await seed();
  const ws = state.workspaces.filter(w => w.enable_tracking && !w.archived);
  const parsed = ws.map(w => older.parse(JSON.parse(JSON.stringify(lite(w)))) as ListWorkspace);
  const home = buildHome({ rows: [], tracked: parsed, paseo: parsed.map(e => ({ id: e.id, name: e.title })) as never, now: NOWS[0]! });
  assert.equal(home.byKey.size, buildHome({ rows: [], tracked: ws.map(whole), paseo: ws.map(e => ({ id: e.id, name: e.title })) as never, now: NOWS[0]! }).byKey.size, "every row is drawn");
  for (const w of parsed) assert.equal(summary(w, NOWS[0]!).status, summary(whole(ws.find(x => x.id === w.id)!), NOWS[0]!).status, `${w.id}: the status is the same`);
});

test("a-list-carries-live-work: version skew, a newer client reads an older worker's whole list", async () => {
  // An older worker sends every item and no `settled`: the new schema takes it, and it draws as it always did.
  const state = await seed();
  const ws = state.workspaces.filter(w => w.enable_tracking && !w.archived);
  const wire = ws.map(w => listEntrySchema.parse(JSON.parse(JSON.stringify(whole(w)))) as ListWorkspace);
  for (const e of wire) assert.ok(!isArchivedEntry(e) && e.settled === undefined && e.settledPrs === undefined);
  sameSurfaces("older worker", ws);
  const home = (es: ListWorkspace[]) => J(buildHome({ rows: [], tracked: es, paseo: es.map(e => ({ id: e.id, name: e.title })) as never, now: NOWS[1]! }));
  assert.deepEqual(home(wire), home(ws.map(lite)), "the older worker's list and the lite list draw one Home");
  // The Activity page's log: with no follow.log, the client's own copy holds every batch an older worker sent.
  const since = clock - 365 * 86_400_000;
  assert.deepEqual(followUpLog(wire, since), followUpLog(ws.map(w => boundHistory(w)), since));
});

test("a-list-carries-live-work: a brief whose question hasn't reached the list yet stays an open ask", () => {
  // The worker stores Q9 and writes the brief in one pass, but the inbox feed and the workspaces feed push on their own:
  // the inbox row can land first. On a lite entry every settled question is in settledQuestions, so Q9 in neither list
  // is on its way, not settled. Only an entry without link forms (an older worker's history cap) can have dropped one.
  const w = workspace({ id: "wks_weir", mainAgentId: "agent-main", questions: [] });
  const entry = lite(w);
  assert.ok(entry.settled, "a lite entry");
  const row = { workspaceId: "wks_weir", agentId: "agent-main", needs: null, snooze: null, brief: { state: "open", questionIds: ["Q9"] } } as unknown as InboxRow;
  assert.equal(withSettledBrief(row, entry).brief?.state, "open", "lite: the new ask stays open until its question arrives");
  assert.equal(withSettledBrief(row, { ...entry, settledQuestions: [{ id: "Q9", title: "Pick a weir", options: [], answer: null, closed: { reason: "Withdrawn" } }] } as never).brief?.state, "answered", "lite: one that ended is in settledQuestions");
  const older = { ...entry, settled: undefined, settledQuestions: undefined };
  assert.equal(withSettledBrief(row, older as never).brief?.state, "answered", "an older worker's whole list: missing is its history cap");
  // The Needs-you block reads the same rule, and a caller with no question data (the status checks) sees every brief.
  const brief = { questionIds: ["Q9"], kind: "decision" };
  assert.deepEqual(needsYouBlock([], brief, entry).cards.map(c => c.kind), ["brief"], "lite: the brief card shows");
  assert.deepEqual(needsYouBlock([], brief, older as never).cards.map(c => c.kind), [], "older worker: resolving");
  assert.deepEqual(needsYouBlock([], brief, null).cards.map(c => c.kind), ["brief"], "no question data: nothing has ended");
});

test("a-list-carries-live-work: the view's first frame keeps a brief whose question hasn't reached the list yet open", async () => {
  // The view draws the list copy first (provisionalWorkspace) while follow.get reads the detail. That copy is lite, so
  // a question in neither list is on its way; before, the first frame dropped `settled` and read it as settled, hiding
  // the brief's card until the read landed. A settled question in settledQuestions still reads as ended.
  const { askEnded, liteMarks } = await import("../shared/ask-ended");
  const { needsEntries } = await import("../shared/view-r");
  const w = workspace({ id: "wks_weir", mainAgentId: "agent-main", questions: [] });
  const shown = provisionalWorkspace(lite(w));
  assert.equal(askEnded(shown, "Q9"), false, "first frame: the new ask's question is on its way");
  const brief = { questionIds: ["Q9"], kind: "decision" };
  const kinds = (copy: Workspace) => needsEntries([], { permissions: 0, brief, questions: copy.questions, lite: liteMarks(copy) }).map(e => e.kind);
  assert.deepEqual(kinds(shown), ["brief"], "first frame: the view's Needs you shows the brief");
  const ended = provisionalWorkspace({ ...lite(w), settledQuestions: [{ id: "Q9", title: "Pick a weir", options: [], answer: null, closed: { reason: "Withdrawn" } }] } as never);
  assert.equal(askEnded(ended, "Q9"), true, "first frame: a question in settledQuestions has ended");
  assert.deepEqual(kinds(ended), [], "first frame: its brief is resolving");
  // follow.get's bounded read has no link forms: missing there is its history cap, as before.
  assert.deepEqual(liteMarks(boundHistory(w)), {}, "a read carries no lite marks");
  assert.deepEqual(kinds(boundHistory(w)), [], "a read: missing means settled");
});
