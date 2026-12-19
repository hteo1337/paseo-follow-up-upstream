import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInbox, countLine, drawnSections, searchInbox, type InboxPr } from "../shared/pr-inbox";
import { GROUP_STACK, STACKS_FOCUS, cardLines, groupByStack, inboxTone, isStackSection, railLinks, sharedPrefix, stackCounts, stackLabel, stackMergeLabel, stackSegments, stackTip } from "../shared/pr-stacks";
import { VIEW_CHOICES, mergeViewChoices } from "../shared/view-choices";
import { H, NOW, pr } from "./support/inbox-pr";

// Invented data only: people, repositories, numbers and titles are made up.
const ME = ["kai-dev"];
const approved = (o: Partial<InboxPr> & { number: number }) => pr({ decision: "approved", ...o });

/** A Graphite-style stack of three (base 3101 on main), a lone PR, and a stack in another repository. */
function fixture(): InboxPr[] {
  return [
    approved({ number: 3101, headRef: "s1", updatedAt: NOW - 4 * H }),
    approved({ number: 3102, baseRef: "s1", headRef: "s2", updatedAt: NOW - 2 * H }),
    pr({ number: 3103, baseRef: "s2", headRef: "s3", reviewers: [{ login: "dana-l", state: "waiting" }], updatedAt: NOW - 1 * H }),
    pr({ number: 3200, reviewers: [{ login: "dana-l", state: "waiting" }] }),
    pr({ repo: "acme/api", number: 41, headRef: "x1", reviewers: [{ login: "rin-q", state: "waiting" }] }),
    pr({ repo: "acme/api", number: 42, baseRef: "x1", headRef: "x2", reviewers: [{ login: "rin-q", state: "waiting" }] }),
  ];
}

test("prs-group-by-stack: each stack is one card, head at the top, base (the next to merge) at the bottom", () => {
  const sections = groupByStack(buildInbox({ prs: fixture(), logins: ME, now: NOW }));
  const cards = sections.filter(s => isStackSection(s.id));
  assert.equal(cards.length, 2, "one card per stack, across repositories");
  const app = cards.find(s => s.stack!.repo === "example/app")!;
  assert.deepEqual(app.rows.map(r => r.pr.number), [3103, 3102, 3101]);
  assert.equal(app.stack!.next?.number, 3101, "the base is the next to merge");
  assert.equal(app.stack!.trunk, "main");
  assert.equal(stackCounts(app.stack!), "3 open");
  assert.equal(app.name, "Change 3101", "no shared branch prefix (s1, s2, s3): the bottom PR's title");
  // A ready stack sorts before one waiting on review: cards follow the page's section order.
  assert.equal(cards[0]!.stack!.repo, "example/app");
});

test("prs-group-by-stack: standalone PRs stay plain in their sections, and no PR is drawn twice", () => {
  const sections = groupByStack(buildInbox({ prs: fixture(), logins: ME, now: NOW }));
  const drawn = drawnSections({ sections }, null, "");
  const keys = drawn.flatMap(s => s.rows.map(r => r.key));
  assert.equal(new Set(keys).size, keys.length, "each PR once");
  const plain = drawn.filter(s => !isStackSection(s.id)).flatMap(s => s.rows);
  assert.deepEqual(plain.map(r => r.pr.number), [3200]);
  assert.ok(drawn.every(s => s.count === s.rows.length), "every card counts what it draws");
  assert.ok(sections.find(s => s.id === "all")!.rows.length === 6, "All stays whole");
});

test("prs-group-by-stack: the card says what holds it and merges what is ready (Merge 2 of 3)", () => {
  const sections = groupByStack(buildInbox({ prs: fixture(), logins: ME, now: NOW }));
  const app = sections.find(s => s.stack?.repo === "example/app")!.stack!;
  assert.deepEqual(app.merge, { key: "example/app#3102", count: 2 });
  assert.equal(stackMergeLabel(app), "Merge 2 of 3");
  const api = sections.find(s => s.stack?.repo === "acme/api")!.stack!;
  assert.equal(api.merge, null, "nothing ready, no Merge");
  // One ready PR: its row's own Merge is the one button, never the card's too.
  const one = groupByStack(buildInbox({ prs: fixture().map(p => p.number === 3102 ? { ...p, decision: "required" as const } : p), logins: ME, now: NOW }));
  assert.equal(one.find(s => s.stack?.repo === "example/app")!.stack!.merge, null);
  assert.ok(api.blocker?.text, "the card names what holds it");
});

test("prs-group-by-stack: merged PRs of a stack fold into one line under the open ones, by the trunk", () => {
  const prs = [
    pr({ number: 3001, state: "MERGED", mergedAt: NOW - H, headRef: "m1" }),
    pr({ number: 3002, state: "MERGED", mergedAt: NOW - H, baseRef: "m1", headRef: "m2" }),
    approved({ number: 3003, baseRef: "m2", headRef: "m3" }),
    pr({ number: 3004, baseRef: "m3", headRef: "m4" }),
  ];
  const sections = groupByStack(buildInbox({ prs, logins: ME, now: NOW }));
  const card = sections.find(s => isStackSection(s.id))!;
  assert.equal(stackCounts(card.stack!), "2 open, 2 merged");
  const lines = cardLines(card, card.stack!, false);
  assert.deepEqual(lines.map(l => l.kind === "merged" ? `merged ${l.count}` : l.kind === "row" ? l.row.pr.number : `member ${l.pr.number}`), [3004, 3003, "merged 2"]);
  assert.equal(cardLines(card, card.stack!, true).length, 5, "opened: each merged PR shows");
  assert.ok(!sections.find(s => s.id === "merging")?.rows.some(r => r.pr.number <= 3002), "merged members live in their card");
  assert.deepEqual(stackSegments(card.stack!).map(s => s.tone).slice(0, 2), ["merged", "merged"]);
});

test("prs-group-by-stack: a search keeps a stack's card while one of its PRs matches; the others read as members", () => {
  const prs = fixture().map(p => p.number === 3102 ? { ...p, title: "Rotate the billing keys" } : p);
  const read = searchInbox(buildInbox({ prs, logins: ME, now: NOW }), "billing");
  const sections = groupByStack(read);
  const cards = drawnSections({ sections }, null, "billing").filter(s => isStackSection(s.id));
  assert.equal(cards.length, 1);
  const lines = cardLines(cards[0]!, cards[0]!.stack!, false);
  assert.deepEqual(lines.map(l => l.kind), ["member", "row", "member"]);
});

test("prs-group-by-stack: the Stacks item in the sections column shows every stack card alone", () => {
  const sections = groupByStack(buildInbox({ prs: fixture(), logins: ME, now: NOW }));
  assert.ok(drawnSections({ sections }, STACKS_FOCUS, "").every(s => isStackSection(s.id)));
  assert.equal(drawnSections({ sections }, STACKS_FOCUS, "").length, 2);
});

test("prs-group-by-stack: not grouped, a stack's rows sit head first and its rail joins them", () => {
  const inbox = buildInbox({ prs: fixture(), logins: ME, now: NOW });
  const ready = inbox.sections.find(s => s.id === "ready")!;
  assert.deepEqual(ready.rows.map(r => r.pr.number), [3103, 3102, 3101]);
  const links = railLinks(ready.rows);
  assert.deepEqual(links.get("example/app#3103"), { up: false, down: true });
  assert.deepEqual(links.get("example/app#3102"), { up: true, down: true });
  assert.deepEqual(links.get("example/app#3101"), { up: true, down: false });
  const waiting = inbox.sections.find(s => s.id === "waiting")!;
  assert.equal(railLinks(waiting.rows).get("example/app#3200"), undefined, "a lone PR has no rail");
  const row = inbox.rows.get("example/app#3102")!;
  assert.equal(stackTip(row, inbox.stacks.get(row.key)!.prs), "Stack Change 3101 · 2 of 3 open, counting from the base · on #3101 · under #3103");
});

test("prs-group-by-stack: the choice is a kept view choice (invariant 500)", () => {
  assert.ok(VIEW_CHOICES.prs_group(GROUP_STACK));
  assert.ok(!VIEW_CHOICES.prs_group("sections"));
  assert.deepEqual(mergeViewChoices({}, { prs_group: GROUP_STACK }), { prs_group: "stack" });
  assert.deepEqual(mergeViewChoices({ prs_group: "stack" }, { prs_group: null }), {});
});

test("inboxTone paints a stack bar mark in the panel's colour language", () => {
  assert.equal(inboxTone(pr({ number: 1, checks: { state: "failed", passed: 0, failed: 1, running: 0, failedNames: ["unit"] } })), "danger");
  assert.equal(inboxTone(pr({ number: 2, decision: "approved" })), "approved");
  assert.equal(inboxTone(pr({ number: 3, draft: true })), "draft");
  assert.equal(inboxTone(pr({ number: 4 })), "pending");
});

test("prs-group-by-stack: a stack's name is its registered name, else its branches' shared prefix, else the bottom PR's title", () => {
  const a = pr({ number: 3101, headRef: "kai/roles-1", title: "Roles table" });
  const b = pr({ number: 3102, baseRef: "kai/roles-1", headRef: "kai/roles-2" });
  assert.equal(stackLabel([a, b]), "kai/roles");
  assert.equal(stackLabel([{ ...a, stackName: "Roles rework" }, b]), "Roles rework", "the name the agent registered wins");
  assert.equal(stackLabel([{ ...a, headRef: "s1" }, { ...b, headRef: "s2" }]), "Roles table", "nothing shared: the bottom PR's title");
  assert.equal(sharedPrefix(["kai/roles", "kai/route"]), null, "only the owner's folder names nothing");
  assert.equal(sharedPrefix(["kai/web-totals-1", "kai/web-totals-2", "kai/web-totals-3"]), "kai/web-totals");
  assert.equal(sharedPrefix(["12-17-a", "12-17-b"]), null, "a date prefix is too short to name anything");
  const sections = groupByStack(buildInbox({ prs: [a, b].map(p => ({ ...p, decision: "approved" as const })), logins: ME, now: NOW }));
  const card = sections.find(s => isStackSection(s.id))!;
  assert.equal(card.name, "kai/roles");
  assert.match(stackTip(card.rows[0]!, card.stack!.prs), /^Stack kai\/roles · /, "the place's hover names the same stack");
});

test("prs-group-by-stack: the one-line index counts the stack cards as one entry", () => {
  const sections = groupByStack(buildInbox({ prs: fixture(), logins: ME, now: NOW }));
  const line = countLine(sections, "Stacks");
  assert.equal(line[0]!.text, "Stacks 5");
  assert.ok(!line.some(x => x.id.startsWith("stack:")));
  assert.ok(!countLine(buildInbox({ prs: fixture(), logins: ME, now: NOW }).sections, "Stacks").some(x => x.id === "stacks"), "not grouped: no Stacks entry");
});
