import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { bundleStores, fakeHost, settle } from "./client-stores";
import { displayPreferences } from "../shared/display";
import { SIDEBAR_CARD_ROWS, oneRowButtons, oneRowLit, oneRowOn, rowRegistered, sidebarBadges } from "../shared/sidebar-rows";

/**
 * The one sidebar row (`one-sidebar-row`): Display `enable_one_sidebar_row` swaps Follow-up's four sidebar items for
 * one, Follow-up's own row with a button for Dispatch, Catch up, Pull requests and Settings, and every button keeps
 * its row's count. The real client modules run against a fake host that records the registrations.
 */
const root = join(import.meta.dirname, "..");
const read = (f: string) => readFile(join(root, f), "utf8");
const on = { dispatch: true, prs: true };

test("one row: the setting is a Display field, off by default, unreadable means off", () => {
  assert.equal(displayPreferences.schema.parse({}).enable_one_sidebar_row, false);
  assert.equal(oneRowOn(null), false);
  assert.equal(oneRowOn({}), false);
  assert.equal(oneRowOn({ enable_one_sidebar_row: true }), true);
});

test("one row: only Follow-up's item is registered while it is on; off brings back each row by its own switch", () => {
  const ids = SIDEBAR_CARD_ROWS.map(r => r.id);
  const shown = (values: Record<string, unknown> | null, f = on) => ids.filter(id => rowRegistered(id, { values, ...f }));
  assert.deepEqual(shown({}), ["follow-up-overview", "catch-up", "new", "prs"], "four rows by default");
  assert.deepEqual(shown(null), ["follow-up-overview", "catch-up", "new", "prs"], "unread: four rows");
  assert.deepEqual(shown({ enable_one_sidebar_row: true }), ["follow-up-overview"], "one item, so Paseo's Show menu lists one");
  assert.deepEqual(shown({ enable_one_sidebar_row: true, enable_follow_up_sidebar_row: false }), [], "Follow-up's switch off: no row at all");
  assert.deepEqual(shown({ enable_catch_up_sidebar_row: false }), ["follow-up-overview", "new", "prs"]);
  assert.deepEqual(shown({}, { dispatch: false, prs: false }), ["follow-up-overview", "catch-up"], "a feature off removes its row");
});

test("one row: a button for each row that is on, in the four rows' order (Catch up, Dispatch, Pull requests), and Settings always last", () => {
  assert.deepEqual(oneRowButtons({ values: { enable_one_sidebar_row: true }, ...on }), ["catchUp", "dispatch", "prs", "settings"]);
  assert.deepEqual(oneRowButtons({ values: { enable_new_sidebar_row: false, enable_prs_sidebar_row: false }, ...on }), ["catchUp", "settings"]);
  assert.deepEqual(oneRowButtons({ values: {}, dispatch: false, prs: false }), ["catchUp", "settings"], "a feature off takes its button");
  assert.deepEqual(oneRowButtons({ values: { enable_catch_up_sidebar_row: false }, ...on }), ["dispatch", "prs", "settings"]);
});

test("one row: the badge counts equal the rows' counts, and the needs count still shows once (invariant 333)", () => {
  const counts = { needs: 4, review: 2, reviewOverDay: false, inSidebarView: false };
  const rows = sidebarBadges({ ...counts, catchUp: true });
  assert.deepEqual(rows, { home: null, catchUp: { count: 4, tone: "warning" }, prs: { count: 2, tone: "muted" } });
  // The same function draws the four rows and the one row's buttons, so they can never disagree.
  assert.deepEqual(sidebarBadges({ ...counts, catchUp: false }), { home: { count: 4, tone: "warning" }, catchUp: null, prs: { count: 2, tone: "muted" } }, "no Catch up: Follow-up carries it");
  assert.deepEqual(sidebarBadges({ ...counts, reviewOverDay: true, catchUp: true }).prs, { count: 2, tone: "warning" }, "a review waiting over a day turns amber");
  assert.deepEqual(sidebarBadges({ ...counts, inSidebarView: true, catchUp: true }), { home: null, catchUp: null, prs: { count: 2, tone: "muted" } }, "Follow-up's view lists them right below");
  assert.deepEqual(sidebarBadges({ needs: 0, review: 0, reviewOverDay: false, inSidebarView: false, catchUp: true }), { home: null, catchUp: null, prs: null });
  for (const f of ["client/live.tsx", "client/sidebar-rows.tsx", "client/prs-entry.tsx", "client/one-row.tsx"]) assert.match(await_(f), /sidebarBadges\(/, `${f} reads the counts through sidebarBadges`);
});
// Source reads for the count test, loaded once.
const sources = new Map<string, string>();
const await_ = (f: string) => sources.get(f) ?? "";
test.before(async () => { for (const f of ["client/live.tsx", "client/sidebar-rows.tsx", "client/prs-entry.tsx", "client/one-row.tsx"]) sources.set(f, await read(f).catch(() => "")); });

test("one row: the open screen's button is lit, and only one thing is lit at a time", () => {
  const ids = { home: "overview", prs: "prs" };
  const all = ["dispatch", "catchUp", "prs", "settings"] as const;
  assert.equal(oneRowLit({ screen: { screenId: "overview", params: {} }, newOpen: false, prsShown: false, buttons: [...all] }, ids), "home");
  assert.equal(oneRowLit({ screen: { screenId: "overview", params: { view: "catchup" } }, newOpen: false, prsShown: false, buttons: [...all] }, ids), "catchUp");
  assert.equal(oneRowLit({ screen: { screenId: "overview", params: { view: "catchup" } }, newOpen: false, prsShown: false, buttons: ["dispatch", "settings"] }, ids), "home", "no Catch up button: the row stands for it");
  assert.equal(oneRowLit({ screen: { screenId: "prs", params: {} }, newOpen: false, prsShown: false, buttons: [...all] }, ids), "prs");
  assert.equal(oneRowLit({ screen: null, newOpen: false, prsShown: true, buttons: [...all] }, ids), "prs", "the page on screen though Paseo names no screen");
  assert.equal(oneRowLit({ screen: { screenId: "overview", params: {} }, newOpen: true, prsShown: false, buttons: [...all] }, ids), "dispatch", "Dispatch open over Home");
  assert.equal(oneRowLit({ screen: null, newOpen: false, prsShown: false, buttons: [...all] }, ids), null);
});

async function openHost() {
  const stores = await bundleStores();
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.parse("2026-11-25T10:00:00Z") });
  const host = fakeHost(true);
  const rows: { id: string; on: boolean }[] = [];
  host.client.addSidebarHeaderItem = (item: { id: string }) => { const r = { id: item.id, on: true }; rows.push(r); return () => { r.on = false; }; };
  stores.notePrsOffered(true);
  const display = stores.contributeDisplay(host.client as never, { id: "follow-up-overview", title: "Follow-up", Component: () => null } as never);
  const key = { subscribe: () => () => undefined, label: () => null };
  const dispatch = stores.contributeNewRow(host.client as never, key as never, (() => undefined) as never);
  const catchUp = stores.contributeCatchUpRow(host.client as never, {} as never, "overview", () => undefined);
  const prs = stores.contributePrsRow(host.client as never, (() => undefined) as never);
  const tick = async (ms: number) => { for (let t = 0; t < ms; t += 250) { mock.timers.tick(250); await settle(); } };
  await tick(500);
  const shown = () => [...new Set(rows.filter(r => r.on).map(r => r.id))].sort();
  const push = async (values: Record<string, unknown>) => { host.push("follow.display-feed", { status: "ready", revision: `r${Date.now()}`, values }); await tick(250); };
  const close = () => { prs(); catchUp(); dispatch(); display(); mock.timers.reset(); };
  return { rows, shown, push, close };
}

test("one row: switching swaps the registered items live, and back again, never registering one twice", { timeout: 60_000 }, async () => {
  const c = await openHost();
  try {
    await c.push({});
    assert.deepEqual(c.shown(), ["catch-up", "follow-up-overview", "new", "prs"], "four rows");
    await c.push({ enable_one_sidebar_row: true });
    assert.deepEqual(c.shown(), ["follow-up-overview"], "one item: Paseo's Show menu lists one");
    await c.push({ enable_one_sidebar_row: false });
    assert.deepEqual(c.shown(), ["catch-up", "follow-up-overview", "new", "prs"], "back to four");
    assert.equal(c.rows.filter(r => r.id === "follow-up-overview").length, 1, "Follow-up's item never re-registers: Paseo keeps its place and hide");
  } finally { c.close(); }
});

test("one row: settings sync carries it as one of yours, and set_display names it", async () => {
  const { kindOf } = await import("../shared/settings-sync");
  assert.equal(kindOf("display", "enable_one_sidebar_row"), "yours");
  const mcp = await read("server/mcp.mjs");
  assert.match(mcp.split("\n").find(l => l.includes('["set_display"'))!, /enable_one_sidebar_row/);
});
