import test from "node:test";
import assert from "node:assert/strict";
import { bandNote, COORDINATION, hotFilesLine, hotNote, hotWhere, lanesOf, normPath, overlaps } from "../shared/coordination";
import { BAND_NOTES, fieldNotes, hotFileLine, touchesNote } from "../shared/agent-text.mjs";
import { updateObligation } from "../server/obligations";
import { FILES_FIELD, keptFiles, needsFiles, parsePr } from "../server/github";
import { listEntry } from "../shared/list";
import { tools } from "../server/mcp.mjs";
import type { Obligation } from "../shared/model";
import { clock, pr, snapshot, workspace } from "./fixtures";

/**
 * Lanes and hot files (docs/coordination.md section 2, step 2). 2026-12-14/15: 18 of 31 merged PRs edited one numbered
 * list and 10 one big script, so ten "independent" tasks were one queue. Invariant `coordination-lanes-follow-files`:
 * open tasks whose files overlap (update_obligation `touches`, plus the files their open PRs change) are one lane; the
 * band note counts lanes, never more than the open tasks; a file in COORDINATION.hotFile or more open PRs and tasks is
 * hot, named in workspace_status and the tasks fold (facts, tips off too) and once in the write's note (tips on).
 */
const task = (id: string, patch: Partial<Obligation> = {}): Obligation => ({ id, title: `Task ${id}`, status: "waiting", afterPrs: [], evidence: "", enable_follow_up: false, revision: 0, ...patch });
const open = (n: number, files: string[]) => pr({ key: `example/app#${n}`, number: n, snapshot: snapshot({ files }) });

test("coordination-lanes-follow-files: paths and globs overlap the way a file can be named twice", () => {
  assert.equal(normPath("./docs/"), "docs/**");
  assert.equal(normPath("/src/a.ts"), "src/a.ts");
  assert.ok(overlaps("AGENTS.md", "AGENTS.md"));
  assert.ok(!overlaps("AGENTS.md", "docs/AGENTS.md"));
  assert.ok(overlaps("docs/**", "docs/guide/setup.md"));
  assert.ok(overlaps("src/*.ts", "src/main.ts"));
  assert.ok(!overlaps("src/*.ts", "src/deep/main.ts"), "* stays in one folder");
  assert.ok(overlaps("**/*.md", "README.md"));
  assert.ok(overlaps("docs/**", "docs/guide/*.md"), "a ** covers a narrower glob under it");
  assert.ok(!overlaps("src/*.ts", "src/*.css"));
});

test("coordination-lanes-follow-files: tasks that touch the same files are one lane, and the band counts lanes", () => {
  // Five tasks that all edit one list: one lane, so no team advice.
  const listed = workspace({ prs: [], obligations: ["a", "b", "c", "d", "e"].map(id => task(id, { touches: ["notes/list.md"] })) });
  const one = lanesOf(listed);
  assert.equal(one.lanes.length, 1);
  assert.equal(one.band, "solo");
  assert.deepEqual(one.lanes[0].shared, ["notes/list.md"]);
  // Nothing declared: each task its own lane (nothing says they overlap), so lanes never outnumber open tasks.
  const blind = workspace({ prs: [], obligations: ["a", "b", "c"].map(id => task(id)) });
  assert.equal(lanesOf(blind).lanes.length, 3);
  assert.equal(lanesOf(blind).band, "team");
  // A glob joins what it covers; finished tasks don't count.
  const globbed = workspace({ prs: [], obligations: [task("a", { touches: ["web/**"] }), task("b", { touches: ["web/app/page.tsx"] }), task("c", { touches: ["api/server.ts"] }), task("d", { status: "done", evidence: "Shipped.", touches: ["api/server.ts"] })] });
  assert.deepEqual(lanesOf(globbed).lanes.map(l => l.tasks), [["a", "b"], ["c"]]);
});

test("coordination-lanes-follow-files: an open PR's changed files join its tasks, and a lane names its owners", () => {
  const w = workspace({
    mainAgentId: "main-agent",
    prs: [open(11, ["server/api.ts", "AGENTS.md"]), open(12, ["client/view.tsx", "AGENTS.md"])],
    obligations: [task("a", { afterPrs: ["example/app#11"], workingAgentId: "helper-one" }), task("b", { touches: ["server/api.ts"] }), task("c", { afterPrs: ["example/app#12"] })],
  });
  const { lanes } = lanesOf(w);
  // a and b meet on server/api.ts; c joins them on AGENTS.md through the PRs.
  assert.equal(lanes.length, 1);
  assert.deepEqual(lanes[0].owners.sort(), ["helper-one", "main-agent"], "two owners on overlapping files: said, not hidden");
  // A merged PR's files are gone from the snapshot: they join nothing.
  const merged = workspace({ prs: [pr({ key: "example/app#13", number: 13, snapshot: snapshot({ state: "MERGED", files: ["server/api.ts"] }) })], obligations: [task("a", { afterPrs: ["example/app#13"] }), task("b", { touches: ["server/api.ts"] })] });
  assert.equal(lanesOf(merged).lanes.length, 2);
});

test("coordination-lanes-follow-files: a hot file is in 3+ open PRs and tasks, each piece of work counted once", () => {
  assert.equal(COORDINATION.hotFile, 3);
  const w = workspace({
    prs: [open(21, ["AGENTS.md", "a.ts"]), open(22, ["AGENTS.md"]), open(23, ["AGENTS.md", "b.ts"]), pr({ key: "example/app#24", number: 24, snapshot: snapshot({ state: "CLOSED", files: ["b.ts"] }) })],
    obligations: [
      // Counts through its PR, not again on its own.
      task("a", { afterPrs: ["example/app#21"], touches: ["AGENTS.md"] }),
      task("b", { touches: ["AGENTS.md", "b.ts"] }),
      task("c", { touches: ["**/*.ts"] }),
    ],
  });
  const { hot } = lanesOf(w);
  assert.deepEqual(hot.find(h => h.path === "AGENTS.md"), { path: "AGENTS.md", prs: 3, tasks: 1 });
  // b.ts: PR 23, task b and task c's glob (the closed PR doesn't count).
  assert.deepEqual(hot.find(h => h.path === "b.ts"), { path: "b.ts", prs: 1, tasks: 2 });
  assert.equal(hot.find(h => h.path === "a.ts"), undefined, "a.ts: PR 21 (task a counts through it) and task c's glob: 2");
  assert.equal(hot[0].path, "AGENTS.md", "the hottest first");
  assert.equal(hotWhere({ prs: 4, tasks: 2 }), "4 open PRs and 2 tasks");
  assert.equal(hotWhere({ prs: 1, tasks: 0 }), "1 open PR");
  assert.equal(hotFilesLine(hot), "AGENTS.md is in 3 open PRs and 1 task · b.ts is in 1 open PR and 2 tasks");
  assert.equal(hotFilesLine([]), null);
  assert.equal(hotFileLine("AGENTS.md", "4 open PRs"), "AGENTS.md is in 4 open PRs: give its edits to one owner, or land them in one PR after the rest.");
});

test("coordination-lanes-follow-files: the write's note names a file once, when it turns hot or with the band tip", () => {
  const was = [{ path: "AGENTS.md", prs: 3, tasks: 0 }];
  const now = [...was, { path: "docs/list.md", prs: 2, tasks: 1 }];
  assert.equal(hotNote(was, now, false)?.path, "docs/list.md", "turned hot with this write");
  assert.equal(hotNote(now, now, false), null, "already hot: nothing again");
  assert.equal(hotNote(now, now, true)?.path, "AGENTS.md", "the band tip names the hottest");
  assert.equal(bandNote(2, 3), BAND_NOTES.team, "the band note's rule is unchanged; it's fed lanes now");
  for (const note of Object.values(BAND_NOTES)) assert.match(note, /groups that touch different files/);
});

test("coordination-lanes-follow-files: touches are stored, kept and cleared by update_obligation", () => {
  const w = workspace({ prs: [] });
  const o = updateObligation(w, { title: "Move the guide", status: "working", touches: ["docs/guide.md", "docs/guide.md", "docs/img/**"], caller: "main-agent", now: clock });
  assert.deepEqual(o.touches, ["docs/guide.md", "docs/img/**"]);
  updateObligation(w, { id: o.id, status: "waiting", now: clock });
  assert.deepEqual(o.touches, ["docs/guide.md", "docs/img/**"], "left out keeps them");
  updateObligation(w, { id: o.id, status: "waiting", touches: [], now: clock });
  assert.equal(o.touches, undefined, "[] clears them");
  const tool = tools.find(t => t[0] === "update_obligation")!;
  assert.ok((tool[3] as Record<string, unknown>).touches, "the agent's tool takes touches");
  assert.deepEqual(fieldNotes({ touches: [] }), [touchesNote], "its rule comes with the reply that sets it (agent-text-has-one-home)");
});

test("coordination-lanes-follow-files: an open PR's files come with GitHub's full read, and never reach the lists", () => {
  const node = (state: string) => ({
    number: 31, title: "Split the guide", url: "https://github.com/example/app/pull/31", state, headRefOid: "head-31", headRefName: "split-guide", baseRefName: "main", isDraft: false,
    mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: "", author: { login: "acme-dev" }, reviewRequests: { pageInfo: { hasNextPage: false }, nodes: [] },
    latestReviews: { pageInfo: { hasNextPage: false }, nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] }, commits: { nodes: [] },
    files: { nodes: [{ path: "docs/guide.md" }, { path: "docs/setup.md" }] },
  });
  const at = new Date(clock).toISOString();
  assert.deepEqual(parsePr(node("OPEN"), "main", at, []).files, ["docs/guide.md", "docs/setup.md"]);
  assert.equal(parsePr(node("MERGED"), "main", at, []).files, undefined, "a merged PR keeps none");
  const entry = listEntry(workspace({ prs: [open(31, ["docs/guide.md"])] }));
  assert.ok(!("archived" in entry && entry.archived) && !("files" in (entry.prs[0].snapshot ?? {})), "the list leaves them out (a-list-carries-only-what-lists-draw)");
});

test("coordination-lanes-follow-files: a full read asks for files only when the head moved or none are stored", () => {
  const stored = snapshot({ head: "head-a", files: ["docs/guide.md"] });
  assert.equal(needsFiles(snapshot({ head: "head-a" }), undefined), true, "none stored (a new PR, or read before 2.9): ask");
  assert.equal(needsFiles(null, undefined), true, "never read: ask");
  assert.equal(needsFiles(stored, undefined), false, "a read with no probe this pass: same head assumed, no ask");
  assert.equal(needsFiles(stored, "head-a"), false, "the probe saw the same head: no ask");
  assert.equal(needsFiles(stored, "head-b"), true, "the probe saw a push: ask");
  assert.equal(needsFiles(snapshot({ state: "MERGED" }), "head-b"), false, "a merged PR never asks");
  // A read that didn't ask keeps the stored files only for the same head of an open PR: current or absent, never stale.
  assert.deepEqual(keptFiles(stored, { state: "OPEN", headRefOid: "head-a" }), ["docs/guide.md"]);
  assert.equal(keptFiles(stored, { state: "OPEN", headRefOid: "head-b" }), undefined, "a push nobody probed drops them; the next read asks");
  assert.equal(keptFiles(stored, { state: "MERGED", headRefOid: "head-a" }), undefined);
  assert.equal(FILES_FIELD, "files(first:100){nodes{path}}");
});
