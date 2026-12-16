import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tempDir } from "./support/store-temp-dir";
import { join } from "node:path";
import { english } from "../shared/i18n";
import { canUpdate, hostRow, hostsForAgent, hostsSeen, installHostRefusal, lastSeenOf, seenKey, targetVersion, updateAllHosts, type HostFacts } from "../shared/hosts-card";
import { HostsSeenStore, hostsSeenNow } from "../server/hosts-seen";
import { RPC_TOOLS } from "../server/agent-parity";
import type { UpdatePhase } from "../shared/updates";

/**
 * the-hosts-card-updates-every-host-to-one-version (AGENTS.md invariant 493): every host's version and state on one
 * card, Update / Update all landing every host on one version (never a downgrade), and agents told the same.
 */
const NOW = Date.UTC(2026, 11, 15, 10, 42);
const view = (version: string, phase: UpdatePhase = { kind: "current" }, installKind: "npm" | "git" = "npm") => ({ version, installKind, phase, mode: "notify" as const });
const host = (hostId: string, over: Partial<HostFacts> = {}): HostFacts => ({ hostId, label: hostId, online: true, here: false, assistant: false, copy: true, view: view("2.9.0"), lastSeen: null, ...over });

test("the target is the newest version any host runs or was offered, never a downgrade", () => {
  const hosts = [host("dev-box", { view: view("2.9.0") }), host("laptop", { view: view("2.8.0", { kind: "available", version: "2.9.1", publishedAt: null }) })];
  assert.equal(targetVersion(hosts), "2.9.1");
  // A host from a Git checkout counts for what it runs, never for an offer.
  assert.equal(targetVersion([host("dev-box", { view: view("2.9.0") }), host("build-box", { view: view("3.0.0-beta.1", { kind: "available", version: "3.0.0", publishedAt: null }, "git") })]), "3.0.0-beta.1");
  assert.equal(targetVersion([host("dev-box", { view: null })]), null);
});

test("each row says its host's version and state in its own updater's words", () => {
  const target = "2.9.0";
  const row = (h: HostFacts) => hostRow(h, target, NOW, english, "notify");
  const here = row(host("dev-box", { here: true, assistant: true }));
  assert.deepEqual(here.tags, ["You're here", "The Assistant runs here"]);
  assert.equal(here.line, "2.9.0 · Up to date");
  assert.equal(here.action, null);
  const behind = row(host("laptop", { view: view("2.8.0") }));
  assert.equal(behind.line, "2.8.0 · 2.9.0 is ready");
  assert.equal(behind.action, "update");
  const waiting = row(host("laptop", { view: view("2.8.0", { kind: "waiting", version: "2.9.0", busy: "2 agents are mid-turn", idleAt: null, capAt: NOW, capped: false }) }));
  assert.equal(waiting.line, "2.8.0 · Installs 2.9.0 when its agents are idle (2 agents are mid-turn)");
  assert.equal(waiting.action, "update-anyway");
  const rolled = row(host("laptop", { view: view("2.8.0", { kind: "rolled-back", version: "2.9.0", from: "2.8.0", reason: "didn't start", at: NOW }) }));
  assert.equal(rolled.line, "2.8.0 · 2.9.0 rolled back: didn't start");
  assert.equal(rolled.action, "retry");
  const pinned = row(host("build-box", { view: view("2.8.0", { kind: "current" }, "git") }));
  assert.match(pinned.line, /Updates by hand: a Git checkout/);
  assert.equal(pinned.action, null);
  const none = row(host("tablet-box", { copy: false, view: null }));
  assert.equal(none.line, "No Follow-up here");
  assert.match(none.hint ?? "", /Paseo's Settings → tablet-box → Plugins/);
});

test("an offline host shows the version it ran when last seen; nothing is queued for it", () => {
  const off = host("laptop", { online: false, view: null, lastSeen: { version: "2.8.0", at: NOW - 60_000 } });
  const notify = hostRow(off, "2.9.0", NOW, english, "notify");
  assert.deepEqual(notify.tags, ["Offline"]);
  assert.match(notify.line, /^2\.8\.0 when last seen at \d\d:\d\d$/);
  assert.equal(notify.action, null);
  assert.match(hostRow(off, "2.9.0", NOW, english, "auto").line, /Updates itself when it's back$/);
  assert.equal(canUpdate(off, "2.9.0"), false);
});

test("Update all reaches only hosts behind, online, self-updating and not already installing", () => {
  const hosts = [
    host("dev-box", { view: view("2.9.0") }),
    host("laptop", { view: view("2.8.0") }),
    host("vm", { view: view("2.8.1") }),
    host("build-box", { view: view("2.8.0", { kind: "current" }, "git") }),
    host("tablet-box", { view: view("2.8.0", { kind: "installing", version: "2.9.0", since: NOW }) }),
    host("phone-box", { online: false, view: null, lastSeen: { version: "2.8.0", at: NOW } }),
  ];
  assert.deepEqual(updateAllHosts(hosts, targetVersion(hosts)).map(h => h.hostId), ["laptop", "vm"]);
});

test("every copy is handed the same summary with itself marked here; agents read it from updates_status", () => {
  const hosts = [host("dev-box", { here: true }), host("laptop", { view: view("2.8.0") }), host("vm", { online: false, view: null, lastSeen: { version: "2.8.1", at: NOW - 3_600_000 } })];
  const rows = hosts.map(h => hostRow(h, "2.9.0", NOW, english, "notify"));
  const forLaptop = hostsSeen(hosts, rows, "2.9.0", "laptop", NOW);
  assert.deepEqual(forLaptop.hosts.map(h => h.here), [false, true, false]);
  assert.deepEqual(lastSeenOf(forLaptop, "vm"), { version: "2.8.1", at: NOW - 3_600_000 });
  // A later pass with nothing new is the same key: an idle page sends nothing.
  assert.equal(seenKey(hostsSeen(hosts, rows, "2.9.0", "laptop", NOW + 60_000)), seenKey(forLaptop));
  const agent = hostsForAgent(forLaptop, NOW)!;
  assert.equal(agent.target, "2.9.0");
  assert.deepEqual(agent.hosts.map(h => [h.label, h.version, h.behind]), [["dev-box", "2.9.0", false], ["laptop", "2.8.0", true], ["vm", "2.8.1", true]]);
  assert.equal(hostsForAgent({ ...forLaptop, hosts: forLaptop.hosts.slice(0, 1) }, NOW), null);
  const tool = RPC_TOOLS.find(t => t.name === "updates_status")!;
  assert.equal((tool.view!({ version: "2.8.0", hosts: forLaptop }, {}) as { hosts: { target: string } }).hosts.target, "2.9.0");
});

test("install_update { host } installs here only; another host is refused with how it gets the update (U8)", async t => {
  const hosts = [host("dev-box", { here: true }), host("laptop", { view: view("2.8.0") }), host("tablet-box", { copy: false, view: null })];
  const seen = hostsSeen(hosts, hosts.map(h => hostRow(h, "2.9.0", NOW, english, "notify")), "2.9.0", "dev-box", NOW);
  assert.equal(installHostRefusal(undefined, seen), null);
  assert.equal(installHostRefusal("dev-box", seen), null);
  assert.match(installHostRefusal("Laptop", seen)!, /laptop updates itself.*Nothing changed/);
  assert.match(installHostRefusal("tablet-box", seen)!, /has no Follow-up/);
  assert.match(installHostRefusal("nowhere", seen)!, /no host named/);
  assert.equal(installHostRefusal("laptop", null), null); // one host: the only one is this one
  const tool = RPC_TOOLS.find(t => t.name === "install_update")!;
  const dir = await tempDir(t, "hosts-seen-");
  try {
    HostsSeenStore.reset();
    const store = new HostsSeenStore(dir);
    await store.set(seen);
    assert.equal(hostsSeenNow()?.target, "2.9.0");
    assert.match(tool.guard!({ version: "2.9.0", host: "laptop" }, "agent")!, /laptop updates itself/);
    assert.equal(tool.guard!({ version: "2.9.0" }, "agent"), null);
    assert.deepEqual(tool.toRpc!({ version: "2.9.0", host: "dev-box" }), { version: "2.9.0" });
    const saved = JSON.parse(await readFile(join(dir, "hosts-seen.json"), "utf8"));
    assert.equal(saved.hosts.length, 3);
    // The same summary again writes nothing new (its time aside), and a fresh store reads it back.
    await store.set({ ...seen, at: NOW + 1 });
    HostsSeenStore.reset();
    assert.equal((await new HostsSeenStore(dir).read())?.hosts[1]?.label, "laptop");
  } finally { HostsSeenStore.reset(); }
});

test("with the other host offline (its copy gone), General still draws the card from what this host last saw", async () => {
  const { seenFleetLine } = await import("../shared/hosts-card");
  const hosts = [host("dev-box", { here: true }), host("laptop", { view: view("2.8.0") }), host("tablet-box", { copy: false, view: null })];
  const seen = hostsSeen(hosts, hosts.map(h => hostRow(h, "2.9.0", NOW, english, "notify")), "2.9.0", "dev-box", NOW);
  const line = seenFleetLine(seen)!;
  assert.equal(line.title, "Follow-up on dev-box and laptop");
  assert.ok(line.lines.some(l => l.startsWith("laptop is offline")));
  assert.equal(seenFleetLine({ ...seen, hosts: seen.hosts.slice(0, 1) }), null);
  assert.equal(seenFleetLine(null), null);
});
