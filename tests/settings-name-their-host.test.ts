// settings-name-their-host (AGENTS.md invariant 453). Each host runs its own copy of Follow-up with its own settings,
// and Paseo opens a plugin's settings per host (Settings → Hosts → <host> → Plugins). 2026-12-14: a developer with
// Follow-up on a laptop and a VM couldn't tell which host's settings were on screen. With two hosts or more that have
// Follow-up, every settings screen names its host and links to every other host's own settings; with one, nothing
// changes. Every id and label here is invented.
import { QueryClientProvider } from "@tanstack/react-query";
import { testQueryClient } from "./support/query-client";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as ce } from "react";
import { followUpHosts, otherHostLink, settingsHostLine } from "../shared/settings-hosts";
import { act, create, theme } from "./support/render";

type Node = { type: unknown; props: Record<string, unknown>; children?: (Node | string)[] };
type Root = { root: { findAll(f: (n: Node) => boolean): Node[] }; unmount(): void };
const native = await import("./support/native/plugin-client.mjs" as string) as { refHost: { set(next: unknown): void } };
const { SettingsHostBar, registerSettingsCopy } = await import("../client/settings-host");


const hosts = [
  { serverId: "srv-dev", label: "dev-box", status: "online" },
  { serverId: "srv-lap", label: "laptop", status: "online" },
  { serverId: "srv-plain", label: "spare-box", status: "online" },
];
const refs = [
  { hostId: "srv-dev", id: "wks_d1" }, { hostId: "srv-dev", id: "wks_d2" },
  { hostId: "srv-lap", id: "wks_l1" },
  { hostId: "srv-plain", id: "wks_p1" },
];

test("one host with Follow-up: no line, whatever other hosts the app has", () => {
  const placed = followUpHosts(hosts, refs, [{ key: "me", workspaceIds: ["wks_d1", "wks_d2"], knownHost: null }], { key: "me", hostId: "srv-dev" });
  assert.deepEqual(placed.map(p => p.host.serverId), ["srv-dev"], "a host without a copy (spare-box) has no Follow-up settings");
  assert.equal(settingsHostLine({ serverId: "srv-dev", label: "dev-box" }, placed), null);
  assert.equal(settingsHostLine({ serverId: "srv-dev", label: "dev-box" }, []), null, "a Paseo without useHosts: nothing");
});

test("two hosts: the screen names its own host and links to the other's settings", () => {
  const claims = [{ key: "me", workspaceIds: ["wks_d1", "wks_d2"], knownHost: null }, { key: "other", workspaceIds: ["wks_l1"], knownHost: null }];
  const placed = followUpHosts(hosts, refs, claims, { key: "me", hostId: "srv-dev" });
  const line = settingsHostLine({ serverId: "srv-dev", label: "dev-box" }, placed)!;
  assert.equal(line.title, "Settings for dev-box");
  assert.equal(line.line, "Each host has its own Follow-up settings.");
  assert.deepEqual(line.others.map(o => [o.label, o.key]), [["laptop", "other"]], "the link opens through the laptop's own copy");
  assert.equal(otherHostLink(line.others[0]), "Open settings for laptop");
});

test("this copy is always its screen's host, even when another copy lists the same workspaces", () => {
  // A copy with no workspaces yet, and another whose list (a moment stale) votes for this host.
  const claims = [{ key: "me", workspaceIds: [], knownHost: null }, { key: "other", workspaceIds: ["wks_d1", "wks_d2", "wks_l1"], knownHost: null }];
  const placed = followUpHosts(hosts, refs, claims, { key: "me", hostId: "srv-dev" });
  assert.deepEqual(placed.map(p => [p.host.serverId, p.key]), [["srv-dev", "me"], ["srv-lap", "other"]]);
});

test("a copy with no workspaces is placed by the host its surface was given", () => {
  const claims = [{ key: "me", workspaceIds: ["wks_d1"], knownHost: null }, { key: "other", workspaceIds: [], knownHost: "srv-lap" }];
  assert.deepEqual(followUpHosts(hosts, refs, claims, { key: "me", hostId: "srv-dev" }).map(p => p.host.serverId), ["srv-dev", "srv-lap"]);
});

test("three hosts, an offline one and a blank label read plainly", () => {
  const placed = [
    { host: hosts[0], key: "me" },
    { host: { serverId: "srv-lap", label: "laptop", status: "offline" }, key: "a" },
    { host: { serverId: "srv-x", label: "  ", status: "online" }, key: "b" },
  ];
  const line = settingsHostLine({ serverId: "srv-dev", label: "dev-box" }, placed)!;
  assert.equal(line.line, "Each host has its own Follow-up settings.");
  assert.deepEqual(line.others.map(otherHostLink), ["Open settings for laptop (offline)", "Open settings for srv-x"]);
  assert.equal(settingsHostLine({ serverId: "srv-x", label: "" }, placed)!.title, "Settings for srv-x");
});

const texts = (r: Root) => r.root.findAll(n => n.type === "Text").flatMap(n => (n.children ?? []).filter(c => typeof c === "string")).join(" ");

test("the bar draws on a settings screen with two hosts, and its link opens the other host's settings on the same category", async () => {
  const opened: string[] = [];
  const mine = registerSettingsCopy({ workspaceIds: () => ["wks_d1"], subscribe: () => () => undefined, knownHost: () => null, open: c => { opened.push(`dev:${c}`); } });
  const other = registerSettingsCopy({ workspaceIds: () => ["wks_l1"], subscribe: () => () => undefined, knownHost: () => null, open: c => { opened.push(`lap:${c}`); } });
  try {
    native.refHost.set({ hosts, workspaces: refs, titles: {} });
    let r!: Root;
    await act(() => { r = create(ce(QueryClientProvider, { client: testQueryClient() }, ce(SettingsHostBar, { own: mine.key, host: { id: "srv-dev", label: "dev-box" }, category: "agents", theme, compact: false }))); });
    const words = texts(r);
    assert.match(words, /Settings for dev-box/);
    assert.match(words, /Open settings for laptop/);
    assert.doesNotMatch(words, /spare-box/, "a host without Follow-up gets no link");
    const link = r.root.findAll(n => n.props?.testID === "follow-up-settings-host-srv-lap" && typeof n.props.onPress === "function")[0];
    await act(() => { (link.props.onPress as () => void)(); });
    assert.deepEqual(opened, ["lap:agents"], "the laptop's own copy opens its settings, on the category on screen");
    r.unmount();

    // The laptop leaves the page: one host again, nothing drawn.
    await act(() => { other.remove(); });
    await act(() => { r = create(ce(QueryClientProvider, { client: testQueryClient() }, ce(SettingsHostBar, { own: mine.key, host: { id: "srv-dev", label: "dev-box" }, category: "agents", theme, compact: true }))); });
    assert.equal(texts(r), "");
    r.unmount();
  } finally { mine.remove(); other.remove(); native.refHost.set({ hosts: [], workspaces: [], titles: {} }); }
});

test("every settings layout draws the bar (Paseo's tabs, 0.15's tabs, the phone list)", () => {
  const src = readFileSync(new URL("../client/settings.tsx", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export function FollowSettings"));
  const returns = body.split(/\n  (?:if \([^)]*\) )?return /).slice(1);
  assert.equal(returns.length, 3, "FollowSettings has three layouts");
  for (const r of returns) assert.match(r.slice(0, 600), /\{hostBar/, "each layout draws hostBar above its content");
  const entry = readFileSync(new URL("../index.client.tsx", import.meta.url), "utf8");
  assert.match(entry, /settingsCopy=\{settingsCopy\.key\}/, "the settings screen gets this copy's key");
  assert.match(entry, /registerSettingsCopy\(/);
});
