// Invariant 489 (rows-never-move-under-the-pointer). 2026-12-15, the developer: the Pull requests page drew the
// worker's last list, the fresh search re-sorted it a moment later, and a Merge click landed on another PR.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clickRefusal, layoutChanges, movedRows, MOVED_HINT, MOVED_MS, steadySections, type Placed } from "../shared/steady-rows";
import { Graphite, GRAPHITE_TIMEOUT_MS, GRAPHITE_UNCONFIRMED, GraphiteWriteError } from "../server/graphite";
import { tempDir } from "./support/store-temp-dir";

type R = { key: string; title: string; primary: string };
type S = { id: string; name: string; rows: R[]; count: number };
const row = (n: number, primary = "Merge", title = `Invented change ${n}`): R => ({ key: `acme/app#${n}`, title, primary });
const sec = (id: string, rows: R[], name = id): S => ({ id, name, rows, count: rows.length });
const placed = (ss: S[]): Placed[] => ss.flatMap(s => s.rows.map(r => ({ key: r.key, section: s.id, action: r.primary })));

// The load as it happened: the cached list first, then the fresh search a moment later.
const cached = [sec("review", [row(11, "Approve"), row(12, "Approve")]), sec("ready", [row(21), row(22), row(23)])];
const fresh = [sec("review", [row(12, "Approve")]), sec("ready", [row(23), row(21), row(11), row(22)])];
/** The PR whose Merge sits at a slot of Ready to merge (where the pointer is). */
const at = (ss: S[], slot: number) => ss.find(s => s.id === "ready")!.rows[slot]!.key;

test("the reproduction: the fresh read moves another PR under the pointer when nothing holds the list", () => {
  const aimed = at(cached, 0);
  assert.equal(aimed, "acme/app#21");
  const unheld = steadySections<R, S>(null, fresh).sections;
  assert.equal(at(unheld, 0), "acme/app#23", "the same slot now merges another PR: the bug");
});

test("held by the pointer, every row keeps its section and place, with its newest data", () => {
  const withTitles = fresh.map(s => ({ ...s, rows: s.rows.map(r => r.key === "acme/app#21" ? { ...r, title: "Renamed upstream" } : r) }));
  const { sections, waiting } = steadySections<R, S>(cached, withTitles);
  assert.deepEqual(sections.map(s => s.rows.map(r => r.key)), cached.map(s => s.rows.map(r => r.key)), "the layout drawn when the pointer arrived");
  assert.equal(at(sections, 0), "acme/app#21", "the click lands on the PR the developer saw");
  assert.equal(sections[1]!.rows[0]!.title, "Renamed upstream", "data updates in place");
  assert.ok(waiting > 0, "the quiet N updates says the read changed something");
  assert.equal(waiting, layoutChanges(cached, fresh));
});

test("a held list keeps a dropped PR drawn, keeps an added one back, and takes the developer's own section edits", () => {
  const next = [sec("review", [row(11, "Approve"), row(12, "Approve"), row(31, "Approve")], "Needs your review (renamed)"), sec("ready", [row(21), row(23)])];
  const { sections, waiting } = steadySections<R, S>(cached, next);
  assert.deepEqual(sections[0]!.rows.map(r => r.key), ["acme/app#11", "acme/app#12"], "a new PR waits: nothing is inserted above the pointer");
  assert.deepEqual(sections[1]!.rows.map(r => r.key), ["acme/app#21", "acme/app#22", "acme/app#23"], "a dropped PR keeps its slot until the pointer leaves");
  assert.equal(sections[0]!.name, "Needs your review (renamed)");
  assert.equal(waiting, 3, "#31 added, #22 dropped, #23 a place up");
  assert.deepEqual(steadySections<R, S>(null, next).sections, next, "nothing holds it: the read as it is");
});

test("a press on a row that took a new place within MOVED_MS is refused; after it, it runs", () => {
  const first = movedRows(null, placed(cached), 1_000);
  assert.ok([...first.values()].every(t => t === 0), "the first paint isn't a move");
  assert.equal(clickRefusal({ key: "acme/app#23", at: first, now: 1_050 }), null);
  const after = movedRows({ placed: placed(cached), at: first }, placed(fresh), 2_000);
  assert.equal(clickRefusal({ key: "acme/app#23", at: after, now: 2_100 }), MOVED_HINT, "moved to the top 100 ms ago");
  assert.equal(clickRefusal({ key: "acme/app#11", at: after, now: 2_100 }), MOVED_HINT, "moved to another section");
  assert.equal(clickRefusal({ key: "acme/app#23", at: after, now: 2_000 + MOVED_MS }), null);
  // Unchanged since: its time is kept, so a later read doesn't refresh it.
  const again = movedRows({ placed: placed(fresh), at: after }, placed(fresh), 9_000);
  assert.equal(again.get("ready|acme/app#23"), 2_000);
});

test("a row whose button now does something else counts as moved", () => {
  const before = [sec("ready", [row(21, "Merge")])]; const now = [sec("ready", [row(21, "Approve")])];
  const t = movedRows({ placed: placed(before), at: movedRows(null, placed(before), 0) }, placed(now), 5_000);
  assert.equal(clickRefusal({ key: "acme/app#21", at: t, now: 5_200 }), MOVED_HINT);
});

test("a press bound to another PR than the row under the pointer at pointerdown never runs", () => {
  const t = movedRows(null, placed(cached), 0);
  assert.equal(clickRefusal({ key: "acme/app#21", at: t, now: 10_000, downKey: "acme/app#22" }), MOVED_HINT);
  assert.equal(clickRefusal({ key: "acme/app#21", at: t, now: 10_000, downKey: "acme/app#21" }), null);
});

test("every row button on the Pull requests page goes through the guard, and the list holds under the pointer", async () => {
  const src = await readFile(join(import.meta.dirname, "..", "client", "prs.tsx"), "utf8");
  const body = (fn: string) => src.slice(src.indexOf(`function ${fn}(`), src.indexOf("\n}\n", src.indexOf(`function ${fn}(`)));
  assert.match(body("ActionCell"), /onPress=\{\(\) => ctx\.guard\(row\.key, \(\) => runPrimary\(/, "the row's primary (Merge, Approve, Add reviewers, Send fix…)");
  assert.match(body("ActionCell"), /title="Retry"[^\n]*ctx\.guard\(row\.key/, "Retry");
  assert.match(body("MoreButton"), /ctx\.guard\(row\.key, \(\) => ctx\.openMenu/, "the row menu");
  assert.match(body("Lead"), /ctx\.guard\(row\.key, \(\) => toggle\(row\.key\)\)/, "the checkbox a batch acts on");
  assert.match(body("ListColumn"), /\{\.\.\.hold\.props\}/, "the list's hold and pointerdown handlers");
  assert.match(body("PrsPage"), /useSteadySections\(drawnSections\(/, "the page draws the held layout");
  assert.match(body("PrsPage"), /const shownSections = steady\.sections;/);
});

test("a Graphite merge gets the time a stack takes, and one that never answered says it may have gone through", async t => {
  assert.ok(GRAPHITE_TIMEOUT_MS.merge >= 30_000 && GRAPHITE_TIMEOUT_MS["mergeability-status"] <= 8_000);
  const dir = await tempDir(t, "follow-graphite-merge-");
  await mkdir(join(dir, "config", "graphite"), { recursive: true });
  await writeFile(join(dir, "config", "graphite", "user_config"), JSON.stringify({ authToken: "synthetic-cli-token" }), { mode: 0o600 });
  const saved = { xdg: process.env.XDG_CONFIG_HOME, home: process.env.HOME, fetch: globalThis.fetch };
  t.after(() => { globalThis.fetch = saved.fetch; if (saved.xdg === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = saved.xdg; if (saved.home === undefined) delete process.env.HOME; else process.env.HOME = saved.home; });
  process.env.XDG_CONFIG_HOME = join(dir, "config"); process.env.HOME = dir;
  globalThis.fetch = (async () => { throw new TypeError("network reset after the request went out"); }) as typeof fetch;
  const err = await new Graphite().merge("acme/app", [21], "main").then(() => null, (e: unknown) => e);
  assert.ok(err instanceof GraphiteWriteError && err.uncertain, "uncertain, never a plain failure");
  assert.equal(err.message, GRAPHITE_UNCONFIRMED);
  assert.doesNotMatch(GRAPHITE_UNCONFIRMED, /fail/i);
});

test("the row says an unconfirmed merge is not confirmed, offers Check instead of Retry, and a merged read settles it", async () => {
  const src = await readFile(join(import.meta.dirname, "..", "client", "prs.tsx"), "utf8");
  assert.match(src, /o\.state === "uncertain" \? \{ unconfirmed: true \}/);
  assert.match(src, /o\.phase === "failed" && o\.unconfirmed\) return <SmallButton[^\n]*title="Check"/);
  assert.match(src, /o\.unconfirmed \? `\$\{verb\} not confirmed: /);
  const server = await readFile(join(import.meta.dirname, "..", "server", "pr-inbox.ts"), "utf8");
  assert.match(server, /o\.action === "merge" && o\.state === "uncertain" && c\?\.prs\.some\(p => prKey\(p\) === k && p\.state === "MERGED"\)/);
});
