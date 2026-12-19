// Invariant 866 (`a-long-list-is-searchable`): a pick list longer than SEARCH_ABOVE rows (the Pull requests page's
// repository menu, Dispatch's project and model lists) has a search field at its top, focused when it opens; it
// matches the row's words case-insensitively (owner or repository name), the arrows and Enter pick, Escape clears the
// query and then closes, and "All repositories" stays first. 2026-12-15, the developer, on the repository filter with a
// list that ran past the screen: "Make this searchable."
import test from "node:test";
import assert from "node:assert/strict";
import { act, create, createElement as ce, theme, colors, type TestNode } from "./support/render";
import { filterPicks, inPickSearch, matches, pickKey, SEARCH_ABOVE, showsSearch, startAt } from "../shared/pick-list";
import { newKey } from "../shared/new-view";

const REPOS = ["example/app", "example/web", "example/api", "acme/web", "acme/docs", "acme/infra", "acme/mobile", "contoso/site",
  "contoso/tools", "fabrikam/billing", "fabrikam/search", "globex/portal", "globex/cli", "initech/reports", "initech/ledger", "umbrella/lab"];

test("matches: case-insensitive substring on the owner or the repository name", () => {
  assert.ok(matches("acme/web", "ACME"));
  assert.ok(matches("acme/web", "web"));
  assert.ok(matches("acme/web", "e/w"), "across the slash");
  assert.ok(matches("acme/web", "  we "), "the query's spaces are trimmed");
  assert.ok(!matches("acme/web", "docs"));
  assert.ok(matches("acme/web", ""), "an empty query shows everything");
});

test("filterPicks keeps order and the pinned row first", () => {
  const rows = [{ label: "All repositories", pinned: true }, ...REPOS.map(label => ({ label }))];
  assert.deepEqual(filterPicks(rows, "web").map(r => r.label), ["All repositories", "example/web", "acme/web"]);
  assert.deepEqual(filterPicks(rows, "zzz").map(r => r.label), ["All repositories"], "nothing matches: the way back to everything stays");
  assert.equal(filterPicks(rows, "").length, rows.length);
});

test("the search shows only past SEARCH_ABOVE rows", () => {
  assert.equal(SEARCH_ABOVE, 8);
  assert.ok(!showsSearch(8));
  assert.ok(showsSearch(9));
});

test("startAt: a query starts on the first match, not the pinned row; no query starts on the current row", () => {
  const rows = [{ pinned: true }, {}, { on: true }, {}];
  assert.equal(startAt(rows, ""), 2);
  assert.equal(startAt(rows, "x"), 1);
  assert.equal(startAt([{ pinned: true, on: true }], "x"), -1, "nothing matches: no highlight, so Enter never picks All repositories");
  assert.equal(startAt([], ""), -1);
});

test("pickKey: arrows wrap, Enter picks, Escape clears then closes, Tab closes", () => {
  assert.deepEqual(pickKey("ArrowDown", { active: 2, query: "", count: 3 }), { active: 0, query: "", act: null });
  assert.deepEqual(pickKey("ArrowUp", { active: 0, query: "", count: 3 }), { active: 2, query: "", act: null });
  assert.equal(pickKey("End", { active: 0, query: "", count: 5 }).active, 4);
  assert.equal(pickKey("Enter", { active: 1, query: "a", count: 3 }).act, "pick");
  assert.equal(pickKey("Enter", { active: -1, query: "a", count: 0 }).act, null, "nothing to pick");
  assert.deepEqual(pickKey("Escape", { active: 1, query: "acme", count: 3 }), { active: 1, query: "", act: null }, "first Escape clears");
  assert.equal(pickKey("Escape", { active: 1, query: "", count: 3 }).act, "close", "second Escape closes");
  assert.equal(pickKey("Tab", { active: 1, query: "acme", count: 3 }).act, "close");
  assert.equal(pickKey("a", { active: 1, query: "", count: 3 }).act, null);
});

// ---------- the real components ----------

const { RepoMenu } = await import("../client/repo-menu" as string) as { RepoMenu: (p: object) => unknown };
const { Choices } = await import("../client/action-row" as string) as { Choices: (p: object) => unknown };

const textOf = (n: TestNode | string): string => typeof n === "string" ? n : n.children.map(textOf).join("");
const field = (r: { root: TestNode }) => r.root.findAll(n => typeof n.type === "string" && n.props.accessibilityLabel === "Search the list" && typeof n.props.onChangeText === "function")[0];
const press = async (r: { root: TestNode }, key: string, extra: object = {}) => {
  let prevented = false;
  await act(async () => { (field(r)!.props.onKeyPress as (e: unknown) => void)({ nativeEvent: { key, ...extra }, preventDefault: () => { prevented = true; }, stopPropagation: () => undefined }); });
  return prevented;
};
const field_ = field;
const type = async (r: { root: TestNode }, q: string) => { await act(async () => { (field(r)!.props.onChangeText as (v: string) => void)(q); }); };

async function openMenu(choices: string[], value: string | null = null) {
  const picks: (string | null)[] = [];
  const r = create(null as never);
  await act(async () => { r.update(ce(RepoMenu, { theme, compact: false, value, all: "All repositories", choices: choices.map(value => ({ value })), onPick: (v: string | null) => picks.push(v) })); });
  const button = r.root.findAll(n => n.props.accessibilityRole === "button" && typeof n.props.onPress === "function" && /^Repository: /.test(String(n.props.accessibilityLabel)))[0]!;
  await act(async () => { (button.props.onPress as () => void)(); });
  const items = () => r.root.findAll(n => n.props.accessibilityRole === "menuitem" && typeof n.props.onPress === "function" && typeof n.type === "string").map(i => textOf(i));
  const expanded = () => (button.props.accessibilityState as { expanded: boolean }).expanded;
  return { r, picks, items, expanded };
}

test("a-long-list-is-searchable: the repository menu with 16 repositories filters as you type, All repositories first", async () => {
  const m = await openMenu(REPOS);
  assert.ok(field(m.r), "a search field at the top");
  assert.equal(m.items().length, REPOS.length + 1);
  assert.equal(m.items()[0], "All repositories");
  await type(m.r, "Acme");
  assert.deepEqual(m.items(), ["All repositories", "acme/web", "acme/docs", "acme/infra", "acme/mobile"]);
  await type(m.r, "web");
  assert.deepEqual(m.items(), ["All repositories", "example/web", "acme/web"], "the repository name matches too");
  await type(m.r, "nothing-here");
  assert.deepEqual(m.items(), ["All repositories"]);
  assert.match(textOf(m.r.root), /Nothing matches “nothing-here”/);
});

test("a-long-list-is-searchable: arrows and Enter pick the highlighted match; Escape clears, then closes", async () => {
  const m = await openMenu(REPOS, "acme/docs");
  await type(m.r, "web");
  assert.ok(await press(m.r, "Enter"), "Enter is taken by the list");
  assert.deepEqual(m.picks, ["example/web"], "typing then Enter picks the first match, not All repositories");
  assert.equal(m.expanded(), false, "a pick closes the menu");

  const n = await openMenu(REPOS, "acme/docs");
  await type(n.r, "web");
  await press(n.r, "ArrowDown");
  await press(n.r, "Enter");
  assert.deepEqual(n.picks, ["acme/web"], "ArrowDown moves to the next match");

  const e = await openMenu(REPOS);
  await type(e.r, "acme");
  await press(e.r, "Escape");
  assert.equal(e.expanded(), true, "the first Escape only clears");
  assert.equal(field(e.r)!.props.value, "");
  assert.equal(e.items().length, REPOS.length + 1);
  await press(e.r, "Escape");
  assert.equal(e.expanded(), false, "the second closes");
  assert.deepEqual(e.picks, [], "closing picks nothing");
});

test("a-long-list-is-searchable: the query is not kept; reopening starts clean", async () => {
  const m = await openMenu(REPOS);
  await type(m.r, "acme");
  await press(m.r, "Escape"); await press(m.r, "Escape");
  const button = m.r.root.findAll(n => n.props.accessibilityRole === "button" && /^Repository: /.test(String(n.props.accessibilityLabel)))[0]!;
  await act(async () => { (button.props.onPress as () => void)(); });
  assert.equal(field(m.r)!.props.value, "");
  assert.equal(m.items().length, REPOS.length + 1);
});

test("a-long-list-is-searchable: a short list has no search field", async () => {
  const m = await openMenu(REPOS.slice(0, 8));
  assert.equal(field(m.r), undefined);
  assert.equal(m.items().length, 9);
});

test("a-long-list-is-searchable: Dispatch's Choices search the same way past eight", async () => {
  const picks: string[] = []; let closed = 0;
  const r = create(null as never);
  const items = REPOS.map((label, i) => ({ id: `p${i}`, label: label.split("/")[1]!, on: i === 3 }));
  await act(async () => { r.update(ce(Choices, { c: colors, compact: false, items, onPick: (id: string) => picks.push(id), onClose: () => closed++ })); });
  const rows = () => r.root.findAll(n => n.props.accessibilityRole === "button" && typeof n.props.onPress === "function" && typeof n.type === "string").map(n => textOf(n));
  assert.ok(field(r));
  await type(r, "WEB");
  assert.deepEqual(rows(), ["web", "web"]);
  await press(r, "ArrowDown"); await press(r, "Enter");
  assert.deepEqual(picks, ["p3"], "the second match, acme/web's project");
  await press(r, "Escape"); assert.equal(closed, 0, "the first Escape clears");
  await press(r, "Escape"); assert.equal(closed, 1);
  const short = create(null as never);
  await act(async () => { short.update(ce(Choices, { c: colors, compact: false, items: items.slice(0, 4), onPick: () => undefined })); });
  assert.equal(field(short), undefined, "four choices: no field");
});

test("a-long-list-is-searchable: Enter under \"Nothing matches\" picks nothing; the arrows still reach All repositories", async () => {
  const m = await openMenu(REPOS, "acme/docs");
  await type(m.r, "nothing-here");
  await press(m.r, "Enter");
  assert.deepEqual(m.picks, [], "the saved repository stays");
  assert.equal(m.expanded(), true);
  await press(m.r, "ArrowDown"); await press(m.r, "Enter");
  assert.deepEqual(m.picks, [null], "All repositories, picked on purpose");
});

test("a-long-list-is-searchable: an IME's confirming Enter only commits the text", async () => {
  const m = await openMenu(REPOS);
  await type(m.r, "web");
  await press(m.r, "Enter", { isComposing: true });
  await press(m.r, "Enter", { keyCode: 229 });
  assert.deepEqual(m.picks, []);
  assert.equal(m.expanded(), true);
});

test("a-long-list-is-searchable: in Dispatch, Escape in a picker's field is the list's, not Dispatch's", async () => {
  assert.ok(inPickSearch({ getAttribute: (n: string) => n === "data-pick-search" ? "1" : null }));
  assert.ok(!inPickSearch({ getAttribute: () => null }));
  const esc = (list: boolean) => newKey({ key: "Escape", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }, true, { editing: true, list });
  assert.equal(esc(true), null, "the field clears its query, then closes the list");
  assert.equal(esc(false), "close", "anywhere else Escape still closes Dispatch");
  const r = create(null as never);
  await act(async () => { r.update(ce(Choices, { c: colors, compact: false, items: REPOS.map((label, i) => ({ id: `p${i}`, label })), onPick: () => undefined })); });
  assert.equal((field_(r)!.props as { dataSet?: { pickSearch?: string } }).dataSet?.pickSearch, "1", "the field carries the mark");
});

test("a-long-list-is-searchable: Dispatch's Choices keep the highlighted choice in view", async () => {
  const scrolled: number[] = [];
  let n = 0;
  const r = create(null as never, { createNodeMock: () => { const i = n++; return { scrollIntoView: () => scrolled.push(i) }; } });
  await act(async () => { r.update(ce(Choices, { c: colors, compact: false, items: REPOS.map((label, i) => ({ id: `p${i}`, label })), onPick: () => undefined })); });
  scrolled.length = 0;
  await press(r, "End");
  assert.ok(scrolled.length > 0, "End scrolls the last choice into view");
});
