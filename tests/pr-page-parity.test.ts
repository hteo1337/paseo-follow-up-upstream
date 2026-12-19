// pr-page-offers-what-the-panels-offer (invariant 927): the Pull requests page draws the same PR controls as the
// workspace panel, from the same components and actions, never a copy. 2026-12-16, the developer: "Make sure the Pull
// Request page displays the stuff available in the follow-up panels, like the "Add Reviewers" and stuff like that".
// Invented data only: example/app, alice, bo.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickerStart, type ReviewerEntry } from "../shared/reviewers";
import { waitingFor } from "../shared/home";

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const alice: ReviewerEntry = { login: "alice", name: "Alice Ng" };
const bo: ReviewerEntry = { login: "bo", name: null };

test("the picker starts from the saved list, else from whom Follow-up suggests", () => {
  assert.deepEqual(pickerStart([alice], [bo]), [alice]);
  assert.deepEqual(pickerStart([], [bo]), [bo]);
  assert.deepEqual(pickerStart([], undefined), []);
});

test("one reviewer picker: the page's Reviewers and the panel's PR sheet both draw ReviewerPicker with the suggestions", () => {
  const defs = ["client/pr-detail.tsx", "client/pr-controls.tsx", "client/prs.tsx", "client/pr-sheet.tsx", "client/needs-you.tsx"]
    .filter(f => /function \w*Picker\b/.test(src(f)));
  assert.deepEqual(defs, [], "no surface defines its own picker");
  for (const f of ["client/pr-detail.tsx", "client/pr-controls.tsx"]) {
    const uses = src(f).match(/<ReviewerPicker\b[^>]*>/gs) ?? [];
    assert.ok(uses.length > 0, `${f} draws ReviewerPicker`);
    for (const u of uses) assert.match(u, /suggested=\{/, `${f}: the picker gets the suggestions`);
  }
  // The panel's sheet names whom Add reviewers asks with the server's own rule (askedFor), not the saved list alone.
  assert.match(src("client/pr-controls.tsx"), /askedFor\(/);
});

test("the pane's head carries the row's ⋯ menu: the same prRowMenu items and handlers, on a phone too", () => {
  const prs = src("client/prs.tsx");
  const pane = prs.slice(prs.indexOf("function PrPane("), prs.indexOf("type PaneButton"));
  assert.match(pane, /<MoreButton\b[^>]*\balways\b/);
  assert.equal((prs.match(/prRowMenu\(/g) ?? []).length, 1, "one menu list for the row and the pane");
});

test("the pane's waiting line is this PR's own ask when its workspace has one", () => {
  const item = (key: string, line: string, url?: string) => ({ key, workspaceId: "w1", word: "Needs you", line, ...(url ? { pr: { url } } : {}) });
  const model = { groups: [{ id: "needs", items: [item("ws:w1", "Merge #7", "https://github.com/example/app/pull/7"), item("agent:a2", "Add reviewers to #9", "https://github.com/example/app/pull/9")] }] } as never;
  assert.equal(waitingFor(model, "w1", "example/app#9")?.line, "Add reviewers to #9");
  assert.equal(waitingFor(model, "w1", "example/app#3")?.line, "Merge #7");
  assert.equal(waitingFor(model, "w1")?.line, "Merge #7");
});

test("a phone's dock reads whole: what the ⋯ menu has (Pick others… is its Pick reviewers…) stays out of the dock", () => {
  const prs = src("client/prs.tsx");
  assert.match(prs, /title: "Pick others…", inMenu: true/);
  const dock = prs.slice(prs.indexOf("if (dock) return"), prs.indexOf("return <View", prs.indexOf("if (dock) return") + 20));
  assert.match(dock, /docked\.slice\(0, 2\)/);
  assert.doesNotMatch(dock, /buttons\.(slice|length)/);
  assert.match(src("shared/pr-menu.ts"), /action: "pr_pick_reviewers", label: "Pick reviewers…"/);
});

test("Reviewers folded says Nobody asked yet once: the line says it, the opened block doesn't repeat it", () => {
  assert.match(src("client/pr-detail.tsx"), /: folded \? null : <Text style=\{t\.meta\}>Nobody asked yet<\/Text>/);
});

test("the picker's save switch reads one way in every state: Remember these reviewers for <repo>, no '(no list yet)'", () => {
  const picker = src("client/reviewers.tsx");
  assert.match(picker, /label=\{`Remember these reviewers for \$\{repo\}`\}/);
  assert.doesNotMatch(picker, /no list yet/);
});
