// Invariant `updates-replace-only-npm-installs`: Follow-up's updates (the schedule, Install automatically, Install now,
// Update all on the Hosts card, the detached installer, its rollbacks and 2.0's id move) only ever replace an install
// that came from npm (directly, or through a plugin registry's npm pin). A local folder, a linked checkout, a dev build
// or a Git checkout is never removed, disabled, updated or reinstalled over, not even when it shows up after an update
// started (between the check and the install, or while the new version is on probation).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Updater, type InstallJob } from "../server/updater";
import { EMPTY_SNAPSHOT, type RegistrySnapshot } from "../server/update-registry";
import { run, runMove } from "../server/update-watchdog.mjs";
import { describeSelf, type SelfInstall } from "../server/release-notes";
import { canUpdate, hostRow, updateAllHosts, type HostFacts } from "../shared/hosts-card";
import type { UpdatesFile } from "../server/updates";
import type { InstallKind } from "../shared/changelog";
import * as legacy from "../shared/legacy";
import { english } from "../shared/i18n";

const INTEGRITY = "sha512-kM/c8bZm2HxcQQMwaiSMYCyjq+HTquHiLEbam/EyTedfZ9H+os1VcSNtQecqKxvKA/LyO+rOzm8ShRSOSy/QVQ==";
const REGISTRY = { url: "https://plugins.example.test", id: "acme/follow-up" };
const LOCAL_KINDS = ["git", "directory", "unknown"] as const;

// ── The Updater: what decides to start an install ──

function updaterRig(kinds: () => InstallKind, o: { file?: UpdatesFile } = {}) {
  let file: UpdatesFile = o.file ?? {};
  const now = 1_000_000_000_000;
  const asked: string[] = [];
  const spawned: InstallJob[] = [];
  const timers: number[] = [];
  const snap: RegistrySnapshot = { ...EMPTY_SNAPSHOT, etag: "x", checkedAt: now, okAt: now, tags: { latest: "3.1.0", beta: "3.2.0-beta.1" }, versions: ["3.0.0", "3.1.0", "3.2.0-beta.1"] };
  const updater = new Updater({
    directory: "/nonexistent/follow-up-test", read: async () => file, write: async next => { file = next; },
    self: async (): Promise<SelfInstall> => { const kind = kinds(); return { id: "follow-up", path: "/x", version: "3.0.0", installKind: kind, status: "running", error: null, registry: kind === "registry" ? REGISTRY : null }; },
    registry: { check: async reason => { asked.push(reason); return snap; }, snapshot: async () => snap },
    provenance: async v => ({ ok: true, version: v, integrity: INTEGRITY, tarball: `https://r/${v}.tgz`, workflow: "w@t", publishedAt: null }),
    busy: async () => [],
    spawn: async job => { spawned.push(job); return true; },
    installerAlive: async () => false,
    now: () => now, setTimer: (_f, ms) => { timers.push(ms); return timers.length; }, clearTimer: () => undefined,
  });
  return { updater, asked, spawned, timers, get file() { return file; } };
}

test("a local install is never scheduled, checked or installed, in every mode and by every entry point", async () => {
  for (const kind of LOCAL_KINDS) for (const mode of ["auto", "notify", "off"] as const) {
    const r = updaterRig(() => kind, { file: { mode, ready: { version: "3.1.0", since: 0, manual: true, lastBusyAt: null } } });
    await r.updater.start();
    for (const reason of ["scheduled", "settings", "manual"] as const) await r.updater.check(reason);
    r.updater.activity();
    await r.updater.setSettings({ mode: "auto" });
    await r.updater.evaluate();
    for (const anyway of [false, true]) await assert.rejects(r.updater.install("3.1.0", anyway), /can't update itself/, `${kind}/${mode}: Install now refuses`);
    assert.deepEqual(r.spawned, [], `${kind}/${mode}: no installer started`);
    assert.deepEqual(r.asked, [], `${kind}/${mode}: npm never asked`);
    assert.deepEqual(r.timers, [], `${kind}/${mode}: no six-hour schedule`);
  }
});

test("an install that turns local between the check and the start is left alone", async () => {
  // The developer links a dev build while Install now looks up provenance: the last look before starting the installer wins.
  let calls = 0;
  const r = updaterRig(() => (++calls <= 1 ? "npm" : "directory"), { file: { mode: "notify" } });
  await assert.rejects(r.updater.install("3.1.0", true), /can't update itself/);
  assert.deepEqual(r.spawned, []);
});

test("Paseo's row decides the kind: only an npm identity (plain or a registry's npm pin) counts as npm", () => {
  const row = (identity: Record<string, unknown> | undefined, source?: string) => describeSelf([{ id: "follow-up", path: "/p", source, installation: identity ? { identity: identity as never, currentRevision: "3.0.0" } : undefined }]).installKind;
  assert.equal(row({ kind: "npm", packageName: "paseo-follow-up" }), "npm");
  assert.equal(row({ kind: "npm", packageName: "paseo-follow-up", registry: REGISTRY }), "registry");
  assert.equal(row({ kind: "directory", path: "/home/alice/src/follow-up" }), "directory");
  assert.equal(row({ kind: "git", remote: "https://example.test/acme/follow-up.git" }), "git");
  assert.equal(row({ kind: "git", remote: "https://example.test/acme/follow-up.git", registry: REGISTRY }), "git", "a registry entry backed by Git is not an npm install");
  assert.equal(row(undefined, "directory"), "directory");
  assert.equal(row(undefined), "unknown");
});

test("the Hosts card's Update and Update all skip a host that runs a local install", () => {
  for (const kind of LOCAL_KINDS) {
    const host: HostFacts = { hostId: "dev-box", label: "dev-box", online: true, here: false, assistant: false, copy: true, lastSeen: null,
      view: { version: "3.0.0", installKind: kind, phase: { kind: "available", version: "3.1.0", publishedAt: null }, mode: "auto" } };
    assert.equal(canUpdate(host, "3.1.0"), false, kind);
    assert.deepEqual(updateAllHosts([host], "3.1.0"), [], kind);
    assert.equal(hostRow(host, "3.1.0", 0, english, "auto").action, null, `${kind}: no Update button`);
  }
});

// ── The detached installer (server/update-watchdog.mjs) ──

type Identity = { kind: "npm"; packageName: string; registry?: typeof REGISTRY } | { kind: "directory"; path: string } | { kind: "git"; remote: string };
type Row = { id: string; status: string; version: string; identity: Identity };
const NPM: Identity = { kind: "npm", packageName: "paseo-follow-up" };
const REG: Identity = { kind: "npm", packageName: "paseo-follow-up", registry: REGISTRY };
const DIR: Identity = { kind: "directory", path: "/home/alice/src/follow-up" };
const GIT: Identity = { kind: "git", remote: "https://example.test/acme/follow-up.git" };

/** A daemon that follows Paseo's rules: a local folder refuses update targets, a Git install refuses npm ones, a configured id refuses install. */
function daemon(start: Row[]) {
  const rows = new Map(start.map(r => [r.id, { ...r }]));
  const calls: string[] = [];
  const client = {
    previewPluginUpdates: async ({ pluginId, target }: { pluginId: string; target: { kind: string; version: string } }) => {
      const row = rows.get(pluginId);
      if (!row) return [];
      if (row.identity.kind === "directory") throw new Error(`Plugin is a local directory: ${pluginId}`);
      if (row.identity.kind !== target.kind) throw new Error(`Update target does not match ${row.identity.kind} source: ${pluginId}`);
      return [{ id: pluginId, outcome: row.version === target.version ? "current" : "update", proposal: { pluginId, target: { kind: "npm", version: target.version, integrity: INTEGRITY, resolved: `https://r/${target.version}.tgz` } } }];
    },
    applyPluginUpdates: async ([p]: [{ pluginId: string; target: { version: string } }]) => { calls.push(`apply ${p.pluginId}@${p.target.version}`); rows.get(p.pluginId)!.version = p.target.version; return [{ outcome: "updated" }]; },
    removePlugin: async (id: string) => { calls.push(`remove ${id}`); rows.delete(id); },
    disablePlugin: async (id: string) => { calls.push(`disable ${id}`); rows.get(id)!.status = "disabled"; },
    enablePlugin: async (id: string) => { calls.push(`enable ${id}`); rows.get(id)!.status = "running"; },
    installPluginSource: async ({ source }: { source: string }) => {
      calls.push(`install ${source}`);
      const id = source.includes("legacy") ? "x" : legacy.PLUGIN_ID;
      if (rows.has(id)) throw new Error(`Plugin ID "${id}" is already configured; choose another ID with --id`);
      rows.set(id, { id, status: "running", version: source.startsWith("npm:") ? source.split("@").pop()! : "3.0.0", identity: source.startsWith("npm:") ? NPM : REG });
    },
    listPlugins: async () => [...rows.values()].map(r => ({ id: r.id, path: r.identity.kind === "directory" ? r.identity.path : `/home/alice/.paseo/plugins/${r.id}/v/node_modules/paseo-follow-up`, status: r.status, installation: { identity: r.identity, currentRevision: r.version } })),
    close: async () => undefined,
  };
  return { client, calls, rows };
}

/** One install of 3.0.0 → 3.1.0. `during(step, d)` runs on each probation tick, so a test can swap the install mid-check. */
async function install(o: { start: Identity; registry?: boolean; during?: (tick: number, d: ReturnType<typeof daemon>) => void; healthy?: boolean }) {
  const directory = await mkdtemp(join(tmpdir(), "local-install-"));
  const d = daemon([{ id: "follow-up", status: "running", version: "3.0.0", identity: o.start }]);
  let now = 1_000, tick = 0;
  const job = { directory, pluginId: "follow-up", from: "3.0.0", to: "3.1.0", integrity: INTEGRITY, tarball: "https://r/3.1.0.tgz", clientEntry: "", daemon: {}, packageName: "paseo-follow-up",
    ...(o.registry ? { registry: REGISTRY } : {}), timing: { probationMs: 60, loadTimeoutMs: 1_000, watchEveryMs: 10 } };
  const io = { connect: async () => d.client, now: () => now, integrityOf: async () => INTEGRITY, saveSettings: async () => undefined, restoreSettings: async () => undefined,
    sleep: async (ms: number) => {
      now += ms; tick++;
      o.during?.(tick, d);
      const row = d.rows.get("follow-up");
      // A healthy 3.1.0 reports in; a broken one stays silent (so probation would roll it back).
      if (o.healthy !== false && row?.version === "3.1.0" && row.identity.kind === "npm") await import("node:fs/promises").then(fs => fs.writeFile(join(directory, "heartbeat.json"), JSON.stringify({ version: "3.1.0", at: now, error: null })));
    } };
  const result = await run(job, io);
  const events = (await readFile(join(directory, "updates.jsonl"), "utf8")).trim().split("\n").map(l => JSON.parse(l) as { event: string; reason?: string });
  return { result, events, calls: d.calls, row: d.rows.get("follow-up") ?? null };
}

const mutations = (calls: string[]) => calls.filter(c => /^(apply|remove|install|disable|enable) /.test(c));

for (const [name, start] of [["a local folder", DIR], ["a Git checkout", GIT]] as const) {
  test(`installer: an npm update finds ${name} installed instead, and touches nothing`, async () => {
    const s = await install({ start });
    assert.deepEqual(mutations(s.calls), []);
    assert.deepEqual(s.row?.identity, start);
    assert.equal(s.result, "failed");
    assert.match(s.events.at(-1)!.reason ?? "", /left it alone/);
  });

  test(`installer: a registry switch finds ${name} installed instead, and never removes it`, async () => {
    const s = await install({ start, registry: true });
    assert.deepEqual(mutations(s.calls), [], "the switch removes and reinstalls, so it must look first");
    assert.deepEqual(s.row?.identity, start);
    assert.equal(s.result, "failed");
  });

  test(`installer: the developer swaps in ${name} during probation; no rollback reinstalls over it`, async () => {
    const swap = (tick: number, d: ReturnType<typeof daemon>) => { if (tick === 2) d.rows.set("follow-up", { id: "follow-up", status: "running", version: "3.2.0-dev.0", identity: start }); };
    const s = await install({ start: NPM, healthy: false, during: swap });
    assert.deepEqual(mutations(s.calls), ["apply follow-up@3.1.0"], "only the update itself; the rollback leaves the developer's install alone");
    assert.deepEqual(s.row?.identity, start);
    assert.ok(!s.events.some(e => e.event === "rolling-back" || e.event === "rollback-failed"), JSON.stringify(s.events));
    assert.match(s.events.at(-1)!.reason ?? "", /left it alone/);
  });

  test(`installer: a registry switch's probation sees ${name} swapped in; the switch back never removes it`, async () => {
    const swap = (tick: number, d: ReturnType<typeof daemon>) => { if (tick === 2) d.rows.set("follow-up", { id: "follow-up", status: "running", version: "3.2.0-dev.0", identity: start }); };
    const s = await install({ start: REG, registry: true, healthy: false, during: swap });
    assert.deepEqual(mutations(s.calls), ["remove follow-up", "install npm:paseo-follow-up@3.1.0"], "the switch itself, then nothing");
    assert.deepEqual(s.row?.identity, start);
  });
}

test("installer: npm and registry installs still update and roll back as before", async () => {
  const ok = await install({ start: NPM });
  assert.equal(ok.result, "updated");
  assert.deepEqual(mutations(ok.calls), ["apply follow-up@3.1.0"]);
  const bad = await install({ start: NPM, healthy: false });
  assert.equal(bad.result, "rolled-back");
  assert.deepEqual(mutations(bad.calls), ["apply follow-up@3.1.0", "apply follow-up@3.0.0"]);
  const reg = await install({ start: REG, registry: true });
  assert.equal(reg.result, "updated");
  assert.deepEqual(reg.row?.identity, NPM);
});

// ── 2.0's id move (runMove) ──

async function move(o: { old: Identity; during?: (tick: number, d: ReturnType<typeof daemon>) => void; healthy?: boolean }) {
  const directory = await mkdtemp(join(tmpdir(), "local-move-"));
  const OLD = legacy.LEGACY_PLUGIN_ID;
  const d = daemon([{ id: OLD, status: "running", version: "2.0.0", identity: o.old }]);
  let now = 0, tick = 0;
  const result = await runMove({ kind: "move", directory, oldId: OLD, newId: legacy.PLUGIN_ID, packageName: "paseo-follow-up", version: "2.0.0", registry: null, settingsRoot: join(directory, "plugin-settings"), clientEntry: "", daemon: {}, timing: { probationMs: 60, loadTimeoutMs: 1_000, watchEveryMs: 10 } },
    { connect: async () => d.client, now: () => now, copySettings: async () => undefined, sleep: async ms => {
      now += ms; tick++;
      o.during?.(tick, d);
      const row = d.rows.get(legacy.PLUGIN_ID);
      if (o.healthy !== false && row?.identity.kind === "npm") await import("node:fs/promises").then(fs => fs.writeFile(join(directory, "heartbeat.json"), JSON.stringify({ version: row.version, at: now, error: null })));
    } });
  const events = (await readFile(join(directory, "updates.jsonl"), "utf8")).trim().split("\n").map(l => JSON.parse(l) as { event: string; reason?: string });
  return { result, events, calls: d.calls, rows: d.rows, OLD };
}

for (const [name, kind] of [["a local folder", DIR], ["a Git checkout", GIT]] as const) {
  test(`move: an old id installed from ${name} is never disabled or replaced`, async () => {
    const m = await move({ old: kind });
    assert.deepEqual(mutations(m.calls), []);
    assert.equal(m.rows.get(m.OLD)?.status, "running");
    assert.equal(m.result, "move-failed");
    assert.match(m.events.at(-1)!.reason ?? "", /left it alone/);
  });

  test(`move: the developer installs ${name} under the new id during probation; the rollback never removes it`, async () => {
    const swap = (tick: number, d: ReturnType<typeof daemon>) => { if (tick === 2) d.rows.set(legacy.PLUGIN_ID, { id: legacy.PLUGIN_ID, status: "running", version: "2.1.0-dev.0", identity: kind }); };
    const m = await move({ old: NPM, healthy: false, during: swap });
    assert.deepEqual(m.rows.get(legacy.PLUGIN_ID)?.identity, kind, "the developer's install stays");
    assert.ok(!m.calls.includes(`remove ${legacy.PLUGIN_ID}`), m.calls.join(", "));
    assert.ok(!m.calls.includes(`enable ${m.OLD}`), "never a second worker next to the developer's install");
    assert.match(m.events.at(-1)!.reason ?? "", /left it alone/);
  });
}
