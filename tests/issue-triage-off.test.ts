// issue-triage-off-means-zero-reads (invariant 1012): Issue triage is off by default, and while it is off nothing asks
// GitHub about issues: no read, no id lookup, no write, whoever asks (the page, an agent's tool, a stale client).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { checkedApi } from "./support/checked-graphql";
import { IssueTriage } from "../server/issue-triage";
import { FEATURES, featureOn } from "../shared/features.mjs";
import { displayPreferences } from "../shared/display";

const counting = () => {
  const calls: string[] = [];
  return { calls, api: checkedApi({ accounts: async () => ["fixture-kai"], graphqlAs: async (_a: string | null, q: string) => { calls.push(q.slice(0, 40)); return { data: { viewer: { login: "fixture-kai" }, search: { issueCount: 0, nodes: [] } } }; } }) };
};

test("Issue triage is off by default: a fresh Display document and an absent field both read off", () => {
  const f = FEATURES.find(x => x.id === "issues");
  assert.ok(f, "a feature row named issues");
  assert.equal(f!.default, false);
  assert.equal(featureOn("issues", displayPreferences.schema.parse({})), false);
  assert.equal(featureOn("issues", null), false);
  assert.equal(featureOn("issues", { enable_issues: true }), true);
});

test("off: read, decide and undo make zero GitHub calls", async t0 => {
  const dir = await tempDir(t0, "triage-off-");
  const { calls, api } = counting();
  const t = trackPersistence(dir, new IssueTriage({ dir, api, repos: async () => ["example/app"], on: async () => false }));
  const v = await t.read("example/app", true);
  assert.equal(v.off, true);
  assert.deepEqual(v.queue, []);
  await assert.rejects(t.decide({ repo: "example/app", number: 7418, decision: "not_planned", by: "agent" }), /turned off/);
  await assert.rejects(t.undo({ repo: "example/app", number: 7418 }), /turned off/);
  assert.deepEqual(calls, [], "no GitHub request while off");
});

test("on: the same read asks GitHub once", async t0 => {
  const dir = await tempDir(t0, "triage-on-");
  const { calls, api } = counting();
  const t = trackPersistence(dir, new IssueTriage({ dir, api, repos: async () => ["example/app"], on: async () => true }));
  const v = await t.read("example/app", true);
  assert.equal(v.off, false);
  assert.equal(calls.length, 1);
});
