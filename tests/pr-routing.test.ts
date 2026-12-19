import test from "node:test";
import assert from "node:assert/strict";
import { coordinatorsOf, MAIN_UNAVAILABLE, prRoutes, rollupOf } from "../shared/coordination";
import { turnEndDecision } from "../shared/turn-checks.mjs";
import { tasksFor } from "../server/tasks";
import { scopes } from "../server/scopes";
import { waitForChecksAnswer } from "../server/wait-for-checks";
import { CheckWatches } from "../server/check-watches";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import type { Obligation, Workspace } from "../shared/model";
import { clock, pr, snapshot, workspace } from "./fixtures";

/**
 * pr-events-go-to-the-pr-owner (docs/coordination.md, question 1 decided A). 2026-12-15: every check result and repair
 * of about 30 agents' PRs landed on one main agent. A PR a coordinator owns (it registered it in its own workspace, and
 * it owns one of the main agent's handed-off tasks) gets its repairs and check results there; the main agent gets one
 * roll-up line at its turn end. Merges stay with the main agent. Coordination tips off doesn't change it: these are facts.
 */
const iso = (ms: number) => new Date(ms).toISOString();
const handed = (to: string, patch: Partial<Obligation> = {}): Obligation => ({ id: "t-docs", title: "Rewrite the setup guide", status: "waiting", afterPrs: [], evidence: "", enable_follow_up: false, revision: 0, workingAgentId: to, updatedAt: iso(clock), ...patch });
const failing = (number: number) => pr({ key: `example/app#${number}`, number, snapshot: snapshot({ failedChecks: ["lint"], url: `https://github.com/example/app/pull/${number}` }) });
const lead = (patch: Partial<Workspace> = {}) => workspace({ id: "lead", mainAgentId: "lead-agent", obligations: [handed("docs-agent")], prs: [failing(40), failing(41)], ...patch });
const docs = (patch: Partial<Workspace> = {}) => workspace({ id: "docs", title: "Docs", mainAgentId: "docs-agent", mainAgentTitle: "Docs coordinator", prs: [failing(40)], ...patch });

test("pr-events-go-to-the-pr-owner: a PR its coordinator also registered routes there, nothing else does", () => {
  const routes = prRoutes([lead(), docs()]);
  assert.deepEqual(routes.get("lead"), { "example/app#40": { agentId: "docs-agent", workspaceId: "docs", title: "Docs coordinator" } });
  assert.equal(routes.get("docs"), undefined, "the coordinator keeps its own PRs");
  // Not a coordinator: no task handed to it, a hand-off both ways, an agent that can't take messages, a sleeping workspace.
  assert.equal(prRoutes([lead({ obligations: [] }), docs()]).size, 0);
  assert.equal(prRoutes([lead({ obligations: [handed("docs-agent", { status: "done" })] }), docs()]).size, 0, "a finished hand-off");
  assert.equal(prRoutes([lead(), docs({ obligations: [handed("lead-agent")] })]).size, 0, "two workspaces handing to each other route nothing");
  for (const patch of [{ runtimeReason: MAIN_UNAVAILABLE }, { goneAgent: { agentId: "docs-agent", at: iso(clock), reason: "gone" } }, { dormant: true }, { archived: true }, { enable_tracking: false }])
    assert.equal(prRoutes([lead(), docs(patch)]).size, 0, JSON.stringify(patch));
  // Ambiguous: two coordinators registered it. Never route by recency.
  const api = workspace({ id: "api", mainAgentId: "api-agent", prs: [failing(40)] });
  assert.equal(prRoutes([lead({ obligations: [handed("docs-agent"), handed("api-agent", { id: "t-api" })] }), docs(), api]).size, 0);
  // A merged PR isn't routed.
  assert.equal(prRoutes([lead({ prs: [pr({ key: "example/app#40", number: 40, snapshot: snapshot({ state: "MERGED" }) })] }), docs()]).size, 0);
  assert.deepEqual([...coordinatorsOf([lead(), docs()]).keys()], ["lead"]);
});

test("pr-events-go-to-the-pr-owner: the main agent's workspace sends no repair for a routed PR", () => {
  const w = lead();
  w.prRoutes = prRoutes([w, docs()]).get("lead");
  const targets = tasksFor(w, clock).filter(t => t.kind === "checks").map(t => t.target);
  assert.deepEqual(targets, ["example/app#41"], "#40's checks go to the coordinator; #41 stays");
  assert.deepEqual(tasksFor(docs(), clock).filter(t => t.kind === "checks").map(t => t.target), ["example/app#40"], "the coordinator's workspace repairs it");
});

test("pr-events-go-to-the-pr-owner: one roll-up line for the main agent, said once per change, coordination tips or not", () => {
  const green = pr({ key: "example/app#42", number: 42 });
  const running = pr({ key: "example/app#43", number: 43, snapshot: snapshot({ checksPending: true }) });
  const r = rollupOf([docs({ prs: [failing(40), green, running] })])!;
  assert.equal(r.line, "Coordinators' PRs: 1 green (example/app#42), 1 failing (with Docs coordinator), 1 running. Merges are yours.");
  assert.equal(rollupOf([docs({ prs: [running] })]), null, "only running: nothing to say");
  assert.deepEqual(r.prs, { "example/app#40": "failing", "example/app#42": "green" });
  assert.deepEqual(rollupOf([docs({ prs: [failing(40), green, running, pr({ key: "example/app#44", number: 44, snapshot: snapshot({ checksPending: true }) })] })])!.prs, r.prs, "another PR starting to run isn't news");
  const base = { trigger: "hook" as const, role: "main" as const, root: true, nudgeOn: false, changed: false, synced: false, needsYouCalled: false, askedElsewhere: false, now: clock };
  assert.equal(turnEndDecision({ ...base, rollup: r, rollupSaid: null }).rollup, r.line);
  assert.equal(turnEndDecision({ ...base, rollup: r, rollupSaid: r.prs }).any, false, "heard already");
  assert.equal(turnEndDecision({ ...base, rollup: r, rollupSaid: { "example/app#40": "failing" } }).rollup, r.line, "#42 turning green is news");
  assert.equal(turnEndDecision({ ...base, rollup: r, rollupSaid: { "example/app#42": "green", "example/app#40": "green" } }).rollup, r.line, "#40 failing again is news");
  assert.equal(turnEndDecision({ ...base, role: "contributor", rollup: r, rollupSaid: null }).rollup, null, "the main agent's only");
  const agents = scopes({ version: 1, workspaces: [lead(), docs()] });
  assert.equal(agents["lead-agent"].rollup!.line, "Coordinators' PRs: 1 failing (with Docs coordinator). Merges are yours.");
  assert.equal(agents["docs-agent"].rollup, undefined);
});

test("pr-events-go-to-the-pr-owner: wait_for_checks watches a routed PR for its owner too, and the caller keeps its watch", async () => {
  const w = lead(); w.prRoutes = prRoutes([w, docs()]).get("lead");
  const state = { version: 1 as const, workspaces: [w, docs()] };
  const added: { agentId: string; workspaceId: string; prKey: string }[] = [];
  const watches = {
    add: async (i: { agentId: string; workspaceId: string; prKey: string; url: string; ms: number }) => { added.push({ agentId: i.agentId, workspaceId: i.workspaceId, prKey: i.prKey }); return { id: `w${added.length}`, ...i, createdAt: iso(clock), until: iso(clock + 1), answering: true, runningHead: null }; },
    answered: async () => undefined, cancel: async () => 0, check: async () => ({ fire: null }),
  };
  const answer = await waitForChecksAnswer({ agentId: "lead-agent" }, { state: async () => state as never, watches: watches as never, nudge: async () => undefined, hostVersion: async () => "0.17.1", readMs: 10 });
  assert.deepEqual(added, [{ agentId: "docs-agent", workspaceId: "docs", prKey: "example/app#40" }, { agentId: "lead-agent", workspaceId: "lead", prKey: "example/app#40" }, { agentId: "lead-agent", workspaceId: "lead", prKey: "example/app#41" }],
    "an agent that asked to be told is told: ending its turn, nothing else would wake it");
  assert.deepEqual(answer.waiting, ["example/app#40", "example/app#41"]);
  assert.match(answer.text, /With their coordinators, who also get their results and repairs: example\/app#40 \(Docs coordinator\)\. Merges are yours\./);
  assert.match(answer.text, /End your turn now/, "the turn ends as usual");
});

test("pr-events-go-to-the-pr-owner: the caller's message names the owner, and its roll-up doesn't repeat it", async t => {
  const directory = await tempDir(t, "pr-routing-");
  const later = (x: Workspace) => { for (const p of x.prs) p.snapshot = { ...p.snapshot!, observedAt: iso(clock + 200_000) }; return x; };
  const w = later(lead()); w.prRoutes = prRoutes([w, docs()]).get("lead");
  const state = { version: 1 as const, workspaces: [w, later(docs())] };
  const items: { text: string; ref: { agentId?: string } }[] = [];
  const store = trackPersistence(directory, new CheckWatches(directory, { snapshot: async () => state as never, agent: async () => ({ status: "idle", archived: false, workspaceId: "lead" }), quietSince: () => clock - 600_000, now: () => clock + 90_000 }));
  store.attachQueue({ enqueue: (i: never) => { items.push(i); }, register: () => undefined } as never);
  for (const agentId of ["lead-agent", "docs-agent"]) { const x = await store.add({ agentId, workspaceId: agentId === "docs-agent" ? "docs" : "lead", prKey: "example/app#40", url: "", ms: 3600_000 }); await store.answered(x.id, false); }
  await store.evaluate();
  const lead40 = items.find(i => i.ref.agentId === "lead-agent")!, docs40 = items.find(i => i.ref.agentId === "docs-agent")!;
  assert.match(lead40.text, /lint.* With Docs coordinator, who gets the repair; merges are yours\.$/);
  assert.doesNotMatch(docs40.text, /With Docs coordinator/, "the owner's own message is the plain one");
  const said = JSON.parse(await readFile(join(directory, "hook-state", "rollup-lead-agent.json"), "utf8"));
  assert.deepEqual(said.prs, { "example/app#40": "failing" });
  const r = rollupOf([docs()])!;
  assert.equal(turnEndDecision({ trigger: "hook", role: "main", root: true, nudgeOn: false, changed: false, synced: false, needsYouCalled: false, askedElsewhere: false, now: clock, rollup: r, rollupSaid: said.prs }).any, false, "told by its own watch: the roll-up stays quiet");
});

test("pr-events-go-to-the-pr-owner: the main agent's Stop hook says the roll-up once", async () => {
  process.env.FOLLOW_UP_HOOK_IMPORT = "1";
  // @ts-expect-error plain JS hook, generated into hook-source.ts
  const hook = await import("../server/agent-hook.mjs") as { stopDecision: (f: Record<string, unknown>) => { rollup: string | null; any: boolean } };
  const rollup = { line: "Coordinators' PRs: 1 failing (with Docs coordinator). Merges are yours.", prs: { "example/app#40": "failing" } };
  const facts = { workspace: { id: "lead" }, contributor: false, root: true, brief: null, agentId: "lead-agent", turn: { startedAt: clock - 1000 }, synced: null, called: null, due: [], receipt: {}, now: clock, rollup };
  assert.equal(hook.stopDecision({ ...facts, rollupSaid: null }).rollup, rollup.line);
  assert.equal(hook.stopDecision({ ...facts, rollupSaid: { "example/app#40": "failing" } }).any, false);
});
