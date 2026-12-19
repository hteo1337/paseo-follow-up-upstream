// settings-sync-stays-off-start-up (invariant 481, #805): test:scale's cold-start peak is the worker's tightest
// budget, and settings sync only matters with two hosts. So importing its modules builds no zod schema (lazySchema),
// constructing SettingsSync reads nothing, and the worker never observes at start: the app's first read or write
// observes first, an RPC that may change a setting observes 500 ms later, and with two hosts the minute's beat does.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { builtSchemas } from "../shared/lazy-schema";
import "../shared/contracts";
import "../shared/settings-sync";
import { SettingsSync, type SyncAdapter } from "../server/settings-sync";
import { tempDir, trackPersistence } from "./support/store-temp-dir";

test("settings-sync-stays-off-start-up: importing the sync's modules builds no schema", () => {
  assert.equal(builtSchemas(), 0, "a top-level z.object in shared/settings-sync.ts, server/settings-sync.ts or its contracts: wrap it in lazySchema");
});

test("settings-sync-stays-off-start-up: SettingsSync reads no store until the app asks", async t => {
  const dir = await tempDir(t, "settings-sync-start-");
  let reads = 0;
  const adapter: SyncAdapter = { store: "display", families: ["display"], read: async () => { reads++; return { "display.home_sort": "recent" }; }, write: async () => [] } as unknown as SyncAdapter;
  const sync = trackPersistence(dir, new SettingsSync({ directory: dir, adapters: [adapter], here: () => "dev-box", tracked: async () => 0 }));
  await sync.flush(); // any observation queued at construction would have run by now
  assert.equal(reads, 0, "constructing it reads nothing");
  const view = await sync.view();
  assert.ok(reads > 0 && view.fields["display.home_sort"], "the app's first read observes, then answers");
  await sync.flush();
});

test("settings-sync-stays-off-start-up: the worker never observes at start", async () => {
  const src = await readFile(new URL("../index.server.ts", import.meta.url), "utf8");
  const calls = [...src.matchAll(/settingsSync\.observe\(\)/g)].map(m => src.slice(src.lastIndexOf("\n", m.index) + 1, src.indexOf("\n", m.index)));
  assert.ok(calls.length >= 2, "the touched debounce and the minute's beat observe");
  for (const line of calls) assert.match(line, /setTimeout|setInterval/, `only a timer observes, never start-up: ${line.trim().slice(0, 140)}`);
  assert.match(calls.find(l => /setInterval/.test(l)) ?? "", /fleet\.multiHost\(\)/, "the minute's beat runs only with two hosts");
});

test("settings-sync-stays-off-start-up: a change made while the worker was down is stamped on the first read or sync and never loses to an older value", async t => {
  const dir = await tempDir(t, "settings-sync-down-");
  let clock = 1_000;
  const store: Record<string, unknown> = { "display.home_sort": "priority" };
  const adapter = { store: "display", families: ["display"], read: async () => ({ ...store }), write: async (w: Record<string, unknown>) => { Object.assign(store, w); return []; } } as unknown as SyncAdapter;
  const start = () => trackPersistence(dir, new SettingsSync({ directory: dir, adapters: [adapter], here: () => "dev-box", tracked: async () => 0, now: () => clock }));
  // A first run: the baseline, then a change at 2_000 the worker saw.
  const first = start();
  await first.observe(); clock = 2_000; store["display.home_sort"] = "recent"; await first.observe(); await first.flush();
  // The worker is down: a hand edit (or an older Follow-up) changes the field. Then a new worker starts and observes nothing.
  clock = 5_000; store["display.home_sort"] = "name";
  const second = start();
  // The app syncs first, carrying laptop's value from 3_000: newer than the last stamp here, older than the edit.
  clock = 6_000;
  const written = await second.apply({ "display.home_sort": { value: "manual", at: 3_000, host: "laptop" } });
  assert.deepEqual(written, [], "the edit made while the worker was down is stamped first, so the older value loses");
  assert.equal(store["display.home_sort"], "name");
  const field = (await second.view()).fields["display.home_sort"]!;
  assert.deepEqual({ value: field.value, at: field.at, host: field.host }, { value: "name", at: 6_000, host: "dev-box" }, "stamped when first seen, from this host");
  // Reading first stamps it the same way.
  clock = 7_000; store["display.home_sort"] = "oldest"; await second.flush();
  const third = start(); clock = 8_000;
  const seen = (await third.view()).fields["display.home_sort"]!;
  assert.deepEqual({ value: seen.value, at: seen.at, host: seen.host }, { value: "oldest", at: 8_000, host: "dev-box" });
  await third.flush();
});
