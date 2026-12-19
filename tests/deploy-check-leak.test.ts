import test from "node:test";
import assert from "node:assert/strict";
import { Deployments } from "../server/deployments";
import { Github } from "../server/github";
import { bucketOf, httpApi } from "../server/github-api";
import { FIRST_MS, MAX_MS, ReadBackoff } from "../server/read-backoff";
import { limitLine } from "../shared/pr-inbox";
import { ACME_DEPLOY, clock, pr, snapshot } from "./fixtures";
import { checkedApi } from "./support/checked-graphql";

/**
 * Invariant 438 (`a-failing-read-backs-off`, `the-deploy-check-reads-no-diff`, `github-limits-rest-per-bucket`).
 * 2026-12-13 live: the deploy check's compare (merge...production) answered bodies over the 4 MB read limit, the
 * failure wasn't kept, and every 15 s tick asked again: ~5,450 failed reads an hour spent the account's REST budget,
 * and the token's rest then refused the pane's GraphQL reads too. Invented repositories and shas only.
 */
const merged = "a".repeat(40), serving = "b".repeat(40);
const fleetFetch = (async (input: unknown) => {
  const url = String(input);
  const body = url.includes("/services?") ? { items: ACME_DEPLOY.roles.map(role => ({ metadata: { name: `${ACME_DEPLOY.servicePrefix}${role}-x`, labels: { "cloud.googleapis.com/location": "us-central1" } }, status: { conditions: [{ type: "Ready", status: "True" }], traffic: [{ revisionName: "rev", percent: 100 }] } })) }
    : url.includes("/revisions/") ? { spec: { containers: [{ name: "app", image: `${ACME_DEPLOY.registry}/${ACME_DEPLOY.imagePath}/${ACME_DEPLOY.images[0]}@sha256:${"1".repeat(64)}` }] }, status: { conditions: [{ type: "Ready", status: "True" }] } }
    : url.includes("/manifests/") ? { config: { digest: `sha256:${"3".repeat(64)}` } } : { config: { Labels: { "org.opencontainers.image.revision": serving } } };
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
}) as unknown as typeof fetch;
const target = pr({ repo: "acme/acme-poc", key: "acme/acme-poc#7", snapshot: snapshot({ state: "MERGED", mergeCommit: merged }) });

test("the-deploy-check-reads-no-diff: ancestry compares production to the merge, one commit a page", async () => {
  for (const [status, state] of [["behind", "deployed"], ["identical", "deployed"], ["ahead", "pending"], ["diverged", "pending"]] as const) {
    const paths: string[] = [];
    const d = new Deployments(async () => "token", fleetFetch, () => clock, { rest: async (_r: string, path: string) => { paths.push(path); return { status }; } } as any, () => ACME_DEPLOY);
    assert.equal((await d.observe([target])).get(target.key)!.state, state, status);
    assert.deepEqual(paths, [`repos/acme/acme-poc/compare/${serving}...${merged}?per_page=1`], "production as base: the diff is empty once deployed");
  }
});

test("a-failing-read-backs-off: a failing compare is not asked again on every 15 s tick", async () => {
  let now = clock, reads = 0;
  const d = new Deployments(async () => "token", fleetFetch, () => now, { rest: async () => { reads++; throw new Error("GitHub response exceeds the read limit"); } } as any, () => ACME_DEPLOY);
  // Two and a half hours of 15 s ticks, as live.
  for (let tick = 0; tick < 600; tick++) { assert.equal((await d.observe([target])).get(target.key)!.state, "unknown"); now += 15_000; }
  // 1, 2, 4, 8, 16, 30, 30, ... minutes: about 9 reads instead of 600.
  assert.ok(reads <= 10, `${reads} reads`);
  assert.ok(reads >= 5, "it still tries again");
});

test("a-failing-read-backs-off: the fleet read and the branch-rules fallback rest too", async () => {
  let now = clock, fleetReads = 0;
  const failing = (async () => { fleetReads++; return { ok: false, status: 503, text: async () => "" }; }) as unknown as typeof fetch;
  const d = new Deployments(async () => "token", failing, () => now, { rest: async () => ({ status: "behind" }) } as any, () => ACME_DEPLOY);
  for (let tick = 0; tick < 40; tick++) { await d.observe([target]); now += 15_000; }
  // 15 s, 30 s, 1, 2, 4 minutes: 6 reads in 10 minutes, not 40.
  assert.ok(fleetReads <= 6, `fleet: ${fleetReads} reads in 10 minutes`);

  let rules = 0; now = clock;
  const github = new Github(undefined, undefined, undefined, checkedApi({ graphql: async () => ({}), rest: async () => { rules++; throw Object.assign(new Error("GitHub HTTP 502"), { status: 502 }); } }), () => now);
  const read = (github as unknown as { ruleContexts(repo: string, branch: string): Promise<string[]> }).ruleContexts.bind(github);
  for (let tick = 0; tick < 40; tick++) { await read("example/app", "main").catch(() => null); now += 15_000; }
  assert.ok(rules <= 4, `rules: ${rules} reads in 10 minutes`);
});

test("a-failing-read-backs-off: delays double to the cap, a limit rests until its reset, a success clears", async () => {
  let now = clock; const b = new ReadBackoff(() => now);
  const waits = [1, 2, 3, 4, 5, 6, 7].map(() => b.failed("k", new Error("x")) - now);
  assert.deepEqual(waits, [FIRST_MS, 2 * FIRST_MS, 4 * FIRST_MS, 8 * FIRST_MS, 16 * FIRST_MS, MAX_MS, MAX_MS]);
  assert.ok(b.resting("k")); b.succeeded("k"); assert.equal(b.resting("k"), null);
  const reset = now + 50 * 60_000;
  assert.equal(b.failed("limit", Object.assign(new Error("limit"), { rateLimited: true, resetAt: reset })), reset);
  let calls = 0; const read = () => b.guard("g", async () => { calls++; throw new Error("down"); });
  await assert.rejects(read()); await assert.rejects(read()); assert.equal(calls, 1, "the kept failure, without a request");
  now += FIRST_MS; await assert.rejects(read()); assert.equal(calls, 2);
});

test("github-limits-rest-per-bucket: a spent REST core never stops GraphQL on the same token, nor the reverse", async () => {
  const reset = Math.floor(clock / 1000) + 600;
  for (const spent of ["core", "graphql"] as const) {
    const sent: string[] = [];
    const api = httpApi({ tokens: async () => "token-a", base: "https://github.test", now: () => clock, log: () => {}, request: (async (url: string) => {
      const bucket = bucketOf(url); sent.push(bucket);
      if (bucket === spent) return bucket === "graphql"
        ? new Response(JSON.stringify({ errors: [{ type: "RATE_LIMITED" }] }), { status: 200, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset), "x-ratelimit-resource": "graphql" } })
        : new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset), "x-ratelimit-resource": "core" } });
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    }) as typeof fetch });
    const read = (b: string) => b === "graphql" ? api.graphql("example/app", "{x}", {}) : api.rest("example/app", "repos/example/app/compare/x...y");
    await assert.rejects(read(spent), (e: { rateLimited?: boolean }) => !!e.rateLimited);
    await assert.rejects(read(spent), (e: { rateLimited?: boolean }) => !!e.rateLimited);
    const other = spent === "core" ? "graphql" : "core";
    await read(other);
    assert.deepEqual(sent, [spent, other], `${spent} spent: it rests without a request, ${other} still reads`);
  }
  // A secondary limit (retry-after, budget left) rests every bucket of the token.
  const sent: string[] = [];
  const api = httpApi({ tokens: async () => "token-a", base: "https://github.test", now: () => clock, log: () => {}, request: (async (url: string) => { sent.push(bucketOf(url)); return new Response("{}", { status: 403, headers: { "retry-after": "60", "x-ratelimit-remaining": "100" } }); }) as typeof fetch });
  await assert.rejects(api.rest("example/app", "repos/example/app"));
  await assert.rejects(api.graphql("example/app", "{x}", {}), (e: { rateLimited?: boolean }) => !!e.rateLimited);
  assert.deepEqual(sent, ["core"]);
  assert.deepEqual(["https://api.github.com/graphql", "https://api.github.com/search/issues?q=x", "https://api.github.com/repos/a/b"].map(bucketOf), ["graphql", "search", "core"]);
});

test("the pane's limit line says when GitHub resets", () => {
  assert.equal(limitLine(clock, () => "14:05"), "GitHub limit reached, updates again at 14:05");
});
