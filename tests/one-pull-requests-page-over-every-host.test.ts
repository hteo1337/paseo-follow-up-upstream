// One Pull requests page over every host (one-pull-requests-page-over-every-host). With Follow-up on two hosts the page
// read only its own host's copy: a PR tracked in a workspace on the other host showed without its workspace, Send fix
// and Add to repairs went to a host that doesn't track it, and Open workspace opened nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { mergeInboxViews, splitByOwner } from "../shared/prs-fleet";
import { createPrsFleet, type PrsCopy } from "../client/prs-fleet";
import { prBatchRpc, prDetailRpc, prInboxRpc, prSeenRpc, setPrSectionsRpc } from "../shared/contracts";
import type { PrInboxView } from "../shared/pr-inbox";

const pr = (repo: string, number: number, extra: Record<string, unknown> = {}) => ({ repo, number, title: `Change ${number}`, ...extra }) as never;
const view = (prs: unknown[], extra: Partial<PrInboxView> = {}): PrInboxView => ({
  prs: prs as never, logins: ["dana"], seen: {}, sections: { custom: [], prefs: {} }, customKeys: {}, at: 1, error: null, waitUntil: null, outcomes: {}, boot: "x", ...extra,
});

test("one row per PR; the host whose workspace tracks it owns it, else the lead", () => {
  const harbor = view([pr("acme/app", 1), pr("acme/app", 2)], { seen: { "acme/app#1": 5 }, boot: "h1" });
  const kiln = view([pr("acme/app", 1, { workspace: "ws-k" }), pr("acme/app", 2), pr("acme/web", 3)], { seen: { "acme/app#1": 9 }, logins: ["dana", "dana-bot"], boot: "k1" });
  const { view: v, owners } = mergeInboxViews([{ hostId: "kiln", view: kiln }, { hostId: "harbor", view: harbor }], "harbor");
  assert.deepEqual(v.prs.map(p => `${p.repo}#${p.number}`).sort(), ["acme/app#1", "acme/app#2", "acme/web#3"]);
  assert.equal((v.prs.find(p => p.number === 1) as { workspace?: string }).workspace, "ws-k", "the tracked row wins");
  assert.deepEqual(owners, { "acme/app#1": "kiln", "acme/app#2": "harbor", "acme/web#3": "harbor" });
  assert.equal(v.seen["acme/app#1"], 9, "the latest read mark");
  assert.deepEqual(v.logins, ["dana", "dana-bot"]);
  assert.equal(v.boot, "harbor:h1|kiln:k1");
});

test("an outcome comes from the PR's owner, its batch renamed to the page's", () => {
  const out = (batch: string) => ({ action: "send_fix", state: "submitted" as const, result: "ok", at: 1, batch });
  const harbor = view([pr("acme/app", 1)], { outcomes: { "acme/app#1": out("b2-1") } });
  const kiln = view([pr("acme/app", 1, { workspace: "ws-k" })], { outcomes: { "acme/app#1": out("b7-1") } });
  const { view: v } = mergeInboxViews([{ hostId: "harbor", view: harbor }, { hostId: "kiln", view: kiln }], "harbor", (h, b) => `${h}/${b}`);
  assert.equal(v.outcomes["acme/app#1"]!.batch, "kiln/b7-1");
});

test("splitByOwner sends each key to its owner; unknown keys to the lead", () => {
  const groups = splitByOwner(["a#1", "a#2", "b#3"], { "a#1": "kiln", "a#2": "harbor" }, "harbor");
  assert.deepEqual([...groups], [["kiln", ["a#1"]], ["harbor", ["a#2", "b#3"]]]);
});

/** A fake host copy: answers the page's reads and records every call. */
function fakeCopy(hostId: string, v: PrInboxView, calls: string[]): PrsCopy {
  const rpc = async (contract: unknown, input: { keys?: string[]; key?: string }) => {
    calls.push(`${hostId}:${(contract as { name?: string }).name ?? "?"}${input?.keys ? `:${input.keys.join(",")}` : input?.key ? `:${input.key}` : ""}`);
    if (contract === prInboxRpc) return v;
    if (contract === prBatchRpc) return { results: (input.keys ?? []).map(key => ({ key, state: "submitted", result: "ok" })), refused: [], batch: `b3-${hostId}`, boot: `${hostId}-boot` };
    if (contract === prSeenRpc) return { ok: true };
    return { ok: true };
  };
  return { hostId, rpc: rpc as never };
}

test("the merged page sends each action and pane read to the PR's owner, read marks to every host", async () => {
  const calls: string[] = [];
  const harbor = fakeCopy("harbor", view([pr("acme/app", 1), pr("acme/app", 2)]), calls);
  const kiln = fakeCopy("kiln", view([pr("acme/app", 1, { workspace: "ws-k" })]), calls);
  const fleet = createPrsFleet([harbor, kiln], () => "harbor")!;
  assert.ok(fleet);
  await fleet.read({});
  calls.length = 0;
  const reply = await fleet.batch({ action: "send_fix", keys: ["acme/app#1", "acme/app#2"] });
  assert.deepEqual(calls.sort(), [`harbor:${prBatchRpc.name}:acme/app#2`, `kiln:${prBatchRpc.name}:acme/app#1`].sort());
  assert.equal(reply.results.length, 2);
  assert.match(reply.batch, /^b\d+-/);
  assert.equal(fleet.rpcForKey("acme/app#1"), kiln.rpc);
  assert.equal(fleet.rpcForKey("acme/app#2"), harbor.rpc);
  assert.equal(fleet.hostOfWorkspace("ws-k"), "kiln");
  calls.length = 0;
  await fleet.seen({ key: "acme/app#2", updatedAt: 3 });
  assert.deepEqual(calls.sort(), [`harbor:${prSeenRpc.name}:acme/app#2`, `kiln:${prSeenRpc.name}:acme/app#2`]);
  calls.length = 0;
  await fleet.saveSections({ custom: [], prefs: {} });
  assert.deepEqual(calls, [`harbor:${setPrSectionsRpc.name}`], "sections are the lead's");
  void prDetailRpc;
});

test("a host that doesn't answer leaves the other host's rows", async () => {
  const calls: string[] = [];
  const harbor = fakeCopy("harbor", view([pr("acme/app", 2)]), calls);
  const down: PrsCopy = { hostId: "kiln", rpc: (async () => { throw new Error("offline"); }) as never };
  const fleet = createPrsFleet([harbor, down], () => "kiln")!;
  const v = await fleet.read({});
  assert.deepEqual(v.prs.map(p => p.number), [2]);
});

test("one host: no fleet, the page calls its own copy exactly as before", async () => {
  assert.equal(createPrsFleet([fakeCopy("harbor", view([]), [])], () => null), null);
  assert.equal(createPrsFleet([], () => null), null);
  const src = await readFile(join(import.meta.dirname, "..", "client", "prs.tsx"), "utf8");
  assert.match(src, /fleet \? fleet\.|fleet\?\./, "the page falls back to its own rpc without a fleet");
});

test("the merged page reads under its own query key, never one host's", async () => {
  const { prsPageKey } = await import("../client/prs-fleet");
  const base = ["follow-up", "prs"];
  assert.deepEqual(prsPageKey(base, null), base, "one host: the key as before");
  const fleet = createPrsFleet([fakeCopy("kiln", view([]), []), fakeCopy("harbor", view([]), [])], () => null)!;
  assert.deepEqual(prsPageKey(base, fleet), [...base, "fleet", "harbor|kiln"]);
  // The 2-host harness caught it (12-16): the first read ran before host B's copy registered, stayed cached as fresh
  // under PRS_KEY, and the page drew one host's rows (no workspace on B's tracked PR). Every page read and write uses pageKey.
  const src = await readFile(join(import.meta.dirname, "..", "client", "prs.tsx"), "utf8");
  const body = src.slice(src.indexOf("function useInboxRead("));
  assert.equal((body.match(/\bPRS_KEY\b/g) ?? []).length, 2, "PRS_KEY only inside prsPageKey(PRS_KEY, fleet)");
});
