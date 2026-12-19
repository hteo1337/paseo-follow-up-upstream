import test from "node:test";
import assert from "node:assert/strict";
import { tempDir } from "./support/store-temp-dir";
import { isLive, isLoaded, liveStatus, waitingCount, workspaceBusy } from "../shared/agent-load";
import { daemonDirectory } from "../server/inbox-directory";
import { checkMainClaim, type MainAgentInfo } from "../server/discovery";
import { browserWorkspaceState } from "../server/pr-owner";
import { PaseoGateway, recoveryCollectable, type Agent, type Daemon, type withDaemon } from "../server/daemon";
import { SessionGuard } from "../server/session-guard";
import { archiveConfirm } from "../shared/row-menu";
import { clock, workspace } from "./fixtures";

// Invariant 416 (waiting-is-working, Paseo 0.21): Paseo 0.21 shows a Waiting state for an agent whose turn ended but
// that still waits on work it started: background jobs, or other agents it awaits (`waitingOn`, a count), and a
// workspace status `waiting` for a workspace whose agents do. Its lifecycle status stays "idle". For Follow-up that
// agent and workspace are at work, as with background work since 0.16 (background-work-is-running): no "finished",
// no Done, no archive without the working warning. Before, an agent waiting only on other agents read idle.

test("an idle agent Paseo counts as waiting reads as at work; absent, garbage and dead counts don't", () => {
  const waiting = { status: "idle", activeTurn: null, waitingOn: 2 };
  assert.equal(waitingCount(waiting), 2); assert.equal(isLive(waiting), true); assert.equal(liveStatus(waiting), "running");
  for (const bad of [undefined, null, 0, -1, "2", Number.NaN]) {
    const a = { status: "idle", waitingOn: bad as never };
    assert.equal(waitingCount(a), 0); assert.equal(isLive(a), false); assert.equal(liveStatus(a), "idle");
  }
  // A daemon before 0.21 sends only backgroundWork: the larger of the two counts decides.
  assert.equal(waitingCount({ status: "idle", backgroundWork: { count: 3 }, waitingOn: 1 }), 3);
  assert.equal(waitingCount({ status: "idle", backgroundWork: { count: 1 } }), 1);
  // An agent in error or closed can't finish what it waits on (invariant 104).
  assert.equal(waitingCount({ status: "error", waitingOn: 1 }), 0);
  assert.equal(liveStatus({ status: "closed", waitingOn: 1 }), "closed");
});

test("waiting on other agents alone never counts as a loaded runtime, so nothing reads its timeline and wakes it", () => {
  assert.equal(isLoaded({ status: "idle", waitingOn: 1 }), false);
  assert.equal(isLoaded({ status: "idle", waitingOn: 1, activeTurn: null }), true, "a loaded agent still reads loaded");
});

test("Paseo's workspace status waiting is a busy workspace, like running", () => {
  for (const s of ["running", "waiting"]) assert.equal(workspaceBusy(s), true, s);
  for (const s of ["done", "attention", "needs_input", "failed", null, undefined]) assert.equal(workspaceBusy(s), false, String(s));
  const facts = { kind: "worktree" as const, ownedWorktree: true, dirty: false, diff: null, ahead: 0, running: workspaceBusy("waiting") };
  assert.match(archiveConfirm("acme app", facts), /An agent is working in it now/);
});

test("the inbox reads an agent waiting on another agent as running, so its turn end isn't a finish", async () => {
  const agent = { id: "a1", workspaceId: "w1", status: "idle", activeTurn: null, labels: {}, pendingPermissions: [], lastUserMessageAt: null, createdAt: "x", provider: "claude", cwd: "/x", waitingOn: 1 };
  const shared = { read: async () => ({ agents: [{ agent }], workspaces: [{ id: "w1", name: "W" }], projects: [] }), cached: () => agent, live: async () => agent };
  const [info] = await daemonDirectory(shared as never).agents();
  assert.equal(info.status, "running"); assert.equal(info.backgroundWork, 1);
  assert.equal((await daemonDirectory(shared as never).agent("a1"))?.status, "running");
});

test("the browser line, Make main agent and a recovery agent's ending treat a waiting agent as at work", () => {
  const idle = { status: "idle", pendingPermissions: [], requiresAttention: true, attentionReason: "finished" };
  assert.equal(browserWorkspaceState(workspace(), { ...idle, waitingOn: 1 } as never, clock).state, "Working");
  const w = workspace({ mainAgentId: "main", contributorAgentIds: ["helper"] });
  const main: MainAgentInfo = { status: "idle", activeTurn: null, pendingPermissions: [] };
  assert.match(checkMainClaim(w, "helper", "developer", { ...main, waitingOn: 1 } as never, clock).blockers.join(), /still waiting on work it started/);
  assert.equal(recoveryCollectable({ status: "idle", activeTurn: null, pendingPermissions: [], waitingOn: 1 } as never), false);
});

test("a main agent waiting on another agent keeps the workspace busy for Done, and still takes repairs (Q96 = A)", async t => {
  const directory = await tempDir(t, "follow-waiting-");
  t.mock.method(Date, "now", () => clock);
  const main = { workspaceId: "workspace", provider: "claude", cwd: "/fixture", createdAt: "2026-01-01T00:00:00Z", labels: {}, lastUserMessageAt: "2026-01-01T09:59:00Z",
    pendingPermissions: [], id: "main-agent", status: "idle", activeTurn: null, waitingOn: 1 } as unknown as Agent;
  const client = {
    fetchAgents: async () => ({ entries: [{ agent: main }], pageInfo: { hasMore: false, nextCursor: null } }),
    fetchWorkspaces: async () => ({ entries: [{ id: "workspace", name: "acme app", projectId: "project" }], pageInfo: { hasMore: false, nextCursor: null } }),
    listProjects: async () => ({ projects: [{ projectId: "project", projectKey: "remote:github.com/example/app", projectKind: "git" }] }),
    fetchAgent: async () => ({ agent: main }),
    listProviderSubagents: async () => ({ subagents: [] }),
  } as unknown as Daemon;
  const gateway = new PaseoGateway((async work => work(client)) as typeof withDaemon, new SessionGuard(directory, () => clock), async () => false);
  const runtime = await gateway.observe(workspace({ enable_auto_sends: true }), true);
  assert.equal(runtime.backgroundBusy, true, "Done and 'all work finished' wait for it");
  assert.equal(runtime.mainBusy, null, "waiting on another agent isn't the main agent's own job, so a repair may go to it");
  (main as { backgroundWork?: { count: number } }).backgroundWork = { count: 1 };
  assert.equal((await gateway.observe(workspace())).mainBusy, "jobs", "its own background job still holds a repair");
});
