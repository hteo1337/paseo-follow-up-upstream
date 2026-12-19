import test from "node:test";
import assert from "node:assert/strict";
import { completionGate, prSchema, settled, summary, type Pr } from "../shared/model";
import { finishedPr, prState } from "../shared/finished";
import { prPresentation, compactPrStatus } from "../shared/pr-status";
import { settledForDisplay } from "../shared/presentation";
import { headline, stackBar } from "../shared/attention";
import { prTally, sectionSummary } from "../shared/view-r";
import { registerPr } from "../server/register-pr";
import { tasksFor } from "../server/tasks";
import { clock, pr, snapshot, workspace } from "./fixtures";

/**
 * A PR reads one state on every host kind (`a-pr-reads-one-state`, invariant 442). Issue #771: a PR on a host
 * Follow-up can't read (no snapshot) stayed open in the PR list, the counts and the sidebar summary after the agent
 * said it merged. The agent's word is now a structured state (register_pr `state`), read only while no complete read
 * of the PR exists; GitHub's and GitLab's reads keep precedence.
 */
const HOST = "forge.example.test/kite/lantern";
const unread = (n: number, patch: Partial<Pr> = {}) => pr({ key: `${HOST}#${n}`, repo: HOST, number: n, stack: "Lantern wicks", snapshot: null, error: "This host can't be read.", ...patch });
const register = (w: ReturnType<typeof workspace>, n: number, state?: "open" | "merged" | "closed") => registerPr(w, "main-agent", { repo: HOST, number: n, stack: "Lantern wicks", ...(state ? { state } : {}) });
const ctx = { rows: [], needs: [], cards: [], permissions: 0, brief: undefined } as unknown as Parameters<typeof sectionSummary>[3];

test("register_pr state settles a PR no read can see, on every surface", () => {
  const w = workspace({ prs: [] });
  register(w, 7); register(w, 8);
  w.prs = w.prs.map(p => ({ ...p, error: "This host can't be read." }));
  assert.deepEqual(prTally(w), { open: 2, merged: 0, closed: 0, total: 2 });
  assert.equal(sectionSummary("prs", w, clock, ctx).state, "status unknown", "live PRs no read can see are never 'all merged'");

  register(w, 7, "merged"); register(w, 8, "closed");
  const [merged, closed] = w.prs;
  assert.equal(prState(merged!), "MERGED"); assert.equal(prState(closed!), "CLOSED");
  for (const p of w.prs) { assert.equal(finishedPr(p), true); assert.equal(settled(p), true); assert.equal(settledForDisplay(p), true); }
  assert.deepEqual(prPresentation(merged!), { label: "Merged", tone: "merged" });
  assert.deepEqual(prPresentation(closed!), { label: "Closed", tone: "neutral" });
  assert.equal(compactPrStatus(merged!).label, "Merged");
  assert.deepEqual(prTally(w), { open: 0, merged: 1, closed: 1, total: 2 });
  const s = sectionSummary("prs", w, clock, ctx);
  assert.equal(s.count, 0); assert.equal(s.all, 2);
  const bar = stackBar(w, clock);
  assert.deepEqual([bar.merged, bar.closed, bar.total], [1, 1, 2]);
  assert.notEqual(summary(w, clock).reason, "PR status unavailable; refresh will retry");
  assert.deepEqual(completionGate(w, clock).blockers, [], "nothing to refresh or settle");
  assert.ok(tasksFor(w, clock).some(t => t.kind === "completion"), "the completion check comes due");
  assert.equal(headline({ ...w, completion: { summary: "Wicks trimmed", at: new Date(clock).toISOString() } } as never, clock)[0]!.text, "Done · 1 MR shipped, 1 closed");
});

test("open is recorded too, and clears a settled record", () => {
  const w = workspace({ prs: [] });
  register(w, 3, "merged");
  assert.equal(finishedPr(w.prs[0]!), true);
  register(w, 3, "open");
  assert.equal(prState(w.prs[0]!), "OPEN"); assert.equal(finishedPr(w.prs[0]!), false);
  assert.equal(register(w, 3, "open").altered, false);
  register(w, 3);
  assert.equal(prState(w.prs[0]!), "OPEN", "a register without state keeps what was recorded");
});

test("a complete read of the PR always wins over the recorded state, on GitHub and GitLab", () => {
  const github = pr({ recordedState: "MERGED", snapshot: snapshot({ state: "OPEN" }) });
  const gitlab = pr({ key: "lab.example.test/kite/lantern#4", repo: "lab.example.test/kite/lantern", number: 4, recordedState: "CLOSED", snapshot: snapshot({ state: "OPEN" }) });
  for (const p of [github, gitlab]) { assert.equal(prState(p), "OPEN"); assert.equal(finishedPr(p), false); assert.equal(prPresentation(p).label, "In review"); }
  const mergedRead = pr({ recordedState: "OPEN", snapshot: snapshot({ state: "MERGED" }) });
  assert.equal(finishedPr(mergedRead), true);
  // A partial read never overrides the agent's record; without a record it still counts.
  assert.equal(prState(pr({ recordedState: "MERGED", snapshot: snapshot({ state: "OPEN", complete: false }) })), "MERGED");
  assert.equal(prState(pr({ snapshot: snapshot({ state: "CLOSED", complete: false }) })), "CLOSED");
  assert.equal(prState(unread(1)), null);
});

test("a disposition written before state existed is lifted once where the state is parsed", () => {
  assert.equal(prSchema.parse(unread(5, { disposition: "Merged into main after the wick review" })).recordedState, "MERGED");
  assert.equal(prSchema.parse(unread(6, { disposition: "closed: superseded by a smaller change" })).recordedState, "CLOSED");
  assert.equal(prSchema.parse(unread(7, { disposition: "Waiting on the wick review" })).recordedState, undefined);
  assert.equal(prSchema.parse(unread(8, { disposition: "Merged into main", recordedState: "OPEN" })).recordedState, "OPEN", "an explicit record wins");
  assert.equal(prSchema.parse(pr({ disposition: "merged elsewhere" })).recordedState, undefined, "a complete read needs no lift");
});
