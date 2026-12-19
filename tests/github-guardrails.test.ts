import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { httpApi } from "../server/github-api";
import { GithubUsage, COMMANDS_FILE, ingestCommands, withGithub } from "../server/github-usage";
import { githubUsageView, holds, tierOf, WARN_SHARE } from "../shared/github-usage";
import { tempDir, trackPersistence } from "./support/store-temp-dir";

/** A recorder never attached to a directory writes nothing; invariant 39 still wants every one registered. */
const UNATTACHED = "github-usage-unattached";

/**
 * Invariant 439 (`every-github-request-is-counted`, `clicks-first-background-last`, `rest-reads-are-conditional`,
 * `agents-gh-commands-are-counted`). 2026-12-13 live: one read path spent a whole REST bucket for hours and nothing
 * Follow-up showed said so. Invented accounts, repositories and numbers only.
 */
const clock = Date.parse("2026-03-02T10:00:00Z");
type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };
/** A fake GitHub: each request answers `reply(url, headers)`; every request is kept. */
function fakeFetch(reply: (url: string, headers: Record<string, string>) => Reply) {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const request = (async (input: unknown, init: RequestInit) => {
    const url = String(input), headers = init.headers as Record<string, string>;
    seen.push({ url, headers });
    const r = reply(url, headers), status = r.status ?? 200, h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return { status, ok: status < 400, headers: { get: (n: string) => h[n.toLowerCase()] ?? null }, text: async () => status === 304 ? "" : JSON.stringify(r.body ?? {}) };
  }) as unknown as typeof fetch;
  return { request, seen };
}
const budgetHeaders = (resource: string, remaining: number, limit = 5000) => ({ "x-ratelimit-resource": resource, "x-ratelimit-limit": String(limit), "x-ratelimit-remaining": String(remaining), "x-ratelimit-reset": String(Math.floor(clock / 1000) + 1800) });
const api = (request: typeof fetch, usage: GithubUsage, now = () => clock) => httpApi({ usage, tokens: async () => "token-acme", base: "https://github.test", request, now, log: () => {} });

test("every-github-request-is-counted: per path, bucket and account, with failures and the GraphQL cost", async () => {
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => clock }));
  const { request } = fakeFetch(url => url.endsWith("/graphql") ? { body: { data: { rateLimit: { cost: 3 } } }, headers: budgetHeaders("graphql", 4100) }
    : url.includes("/compare/") ? { status: 502, headers: budgetHeaders("core", 3900) } : { body: [], headers: budgetHeaders("core", 3899) });
  const gh = api(request, usage);
  await withGithub({ path: "pr-read" }, () => gh.graphql("acme/app", "query{rateLimit{cost}}", {}));
  for (let i = 0; i < 4; i++) await withGithub({ path: "deploy-check" }, () => gh.rest("acme/app", "repos/acme/app/compare/a...b")).catch(() => null);
  await gh.rest("acme/app", "repos/acme/app/labels");
  const view = usage.view();
  const row = (path: string) => view.paths.find(p => p.path === path)!;
  assert.deepEqual({ calls: row("pr-read").calls, units: row("pr-read").units, bucket: row("pr-read").bucket }, { calls: 1, units: 3, bucket: "graphql" });
  assert.deepEqual({ calls: row("deploy-check").calls, failed: row("deploy-check").failed, bucket: row("deploy-check").bucket }, { calls: 4, failed: 4, bucket: "core" });
  assert.equal(row("deploy-check").lastFailedAt, clock);
  assert.equal(row("deploy-check").lastOkAt, null);
  assert.equal(row("other").calls, 1, "an untagged read is counted as other");
  assert.deepEqual(view.accounts[0]!.buckets.map(b => [b.bucket, b.remaining]), [["core", 3899], ["graphql", 4100]]);
  assert.deepEqual(view.day, { calls: 6, failed: 4, notModified: 0, held: 0 });
  assert.deepEqual(view.hours.map(h => [h.bucket, h.calls, h.failed]), [["core", 5, 4], ["graphql", 1, 0]]);
});

test("every-github-request-is-counted: a path over 20% of a bucket in the last hour warns", () => {
  const rows = [{ m: Math.floor(clock / 60_000) - 5, path: "deploy-check" as const, bucket: "core" as const, account: "acme-dev", calls: 1200, units: 1200, failed: 1200, notModified: 0, held: 0 },
    { m: Math.floor(clock / 60_000) - 5, path: "pr-read" as const, bucket: "graphql" as const, account: "acme-dev", calls: 40, units: 40, failed: 0, notModified: 0, held: 0 },
    // Older than an hour: in the day's totals, not in the warning.
    { m: Math.floor(clock / 60_000) - 90, path: "compass" as const, bucket: "core" as const, account: "acme-dev", calls: 2000, units: 2000, failed: 0, notModified: 0, held: 0 }];
  const view = githubUsageView(rows, [{ account: "acme-dev", bucket: "core", limit: 5000, remaining: 1800, resetAt: clock + 600_000, at: clock }], [], clock);
  assert.ok(view.paths[0]!.share > WARN_SHARE);
  assert.deepEqual(view.warnings, ["Deploy check used 24% of the REST limit in the last hour; 1,200 of its requests failed."]);
  assert.equal(view.day.calls, 3240);
});

test("rest-reads-are-conditional: a REST GET sends its ETag again, and a 304 is free and answers the kept body", async () => {
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => clock }));
  const { request, seen } = fakeFetch((_url, headers) => headers["if-none-match"] === '"v1"' ? { status: 304, headers: budgetHeaders("core", 4000) } : { body: [{ name: "bug" }], headers: { ...budgetHeaders("core", 4000), etag: '"v1"' } });
  const gh = api(request, usage);
  const first = await withGithub({ path: "compass" }, () => gh.rest("acme/app", "repos/acme/app/labels"));
  const second = await withGithub({ path: "compass" }, () => gh.rest("acme/app", "repos/acme/app/labels"));
  assert.deepEqual(second, first);
  assert.equal(seen[0]!.headers["if-none-match"], undefined);
  assert.equal(seen[1]!.headers["if-none-match"], '"v1"');
  const row = usage.view().paths.find(p => p.path === "compass")!;
  assert.deepEqual({ calls: row.calls, units: row.units, notModified: row.notModified }, { calls: 2, units: 1, notModified: 1 });
  // GraphQL is never conditional (a POST).
  await gh.graphql("acme/app", "query{viewer{login}}", {});
  assert.equal(seen[2]!.headers["if-none-match"], undefined);
});

test("clicks-first-background-last: under 20% left background waits, under 100 only clicks go, with no request", async () => {
  for (const [remaining, sent] of [[4000, ["background", "agent", "click"]], [900, ["agent", "click"]], [60, ["click"]]] as const) {
    const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => clock }));
    const { request, seen } = fakeFetch(() => ({ body: { data: {} }, headers: budgetHeaders("graphql", remaining) }));
    const gh = api(request, usage);
    await withGithub({ priority: "click" }, () => gh.graphql("acme/app", "query{a}", {})); // learns the budget
    const before = seen.length; const went: string[] = [];
    for (const priority of ["background", "agent", "click"] as const) {
      try { await withGithub({ priority, path: "pr-read" }, () => gh.graphql("acme/app", "query{a}", {})); went.push(priority); }
      catch (error) { assert.equal((error as { rateLimited?: boolean; held?: boolean }).held, true); assert.equal((error as { resetAt?: number }).resetAt, clock + 1_800_000); }
    }
    assert.deepEqual(went, [...sent], `${remaining} left`);
    assert.equal(seen.length - before, sent.length, "a held request is never sent");
    const bucket = usage.view().accounts[0]!.buckets[0]!;
    if (remaining < 1000) { assert.equal(bucket.hold?.reason, remaining < 100 ? "critical" : "reserve"); assert.equal(bucket.hold?.until, clock + 1_800_000); }
    else assert.equal(bucket.hold, null);
  }
  // The rule itself, as one table.
  assert.deepEqual((["normal", "low", "reserve", "critical"] as const).map(t => (["click", "agent", "background"] as const).filter(p => !holds(t, p))), [["click", "agent", "background"], ["click", "agent", "background"], ["click", "agent"], ["click"]]);
  assert.equal(tierOf({ limit: 5000, remaining: 999, resetAt: clock + 1 }, clock), "reserve");
});

test("clicks-first-background-last: a spent bucket shows a hold since when it began, and GraphQL still goes", async () => {
  let now = clock;
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => now }));
  const { request } = fakeFetch(url => url.endsWith("/graphql") ? { body: { data: {} }, headers: budgetHeaders("graphql", 4500) } : { status: 403, headers: budgetHeaders("core", 0) });
  const gh = api(request, usage, () => now);
  await gh.rest("acme/app", "repos/acme/app/labels").catch(() => null);
  now += 60_000;
  await gh.rest("acme/app", "repos/acme/app/labels").catch(() => null); // rests: held, never sent
  await withGithub({ path: "pr-details" }, () => gh.graphql("acme/app", "query{a}", {}));
  const core = usage.view().accounts[0]!.buckets.find(b => b.bucket === "core")!;
  assert.deepEqual({ reason: core.hold?.reason, since: core.hold?.since, until: core.hold?.until }, { reason: "spent", since: clock, until: clock + 1_800_000 });
  assert.equal(usage.view().day.held, 1);
});

test("agents-gh-commands-are-counted: the hook's lines become counts, never arguments, and none counts twice", async t => {
  const dir = await tempDir(t, "gh-commands-");
  // @ts-expect-error: plain-JS hook, no declarations
  const hook = await import("../server/agent-hook.mjs") as { ghCommands(tool: string, input: unknown): string[] };
  assert.deepEqual(hook.ghCommands("Bash", { command: "gh pr view 12 --json title && gh api repos/example/app/pulls | jq . ; gh auth status; gh run watch 7" }), ["gh pr view", "gh api", "gh run watch"]);
  assert.deepEqual(hook.ghCommands("Read", { file_path: "notes about gh pr view" }), [], "only shell calls");
  const m = Math.floor(clock / 60_000);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, COMMANDS_FILE), [{ m, c: "gh pr view" }, { m, c: "gh pr view" }, { m, c: "gh api" }, { m, c: "gh api repos/example/app --paginate" }].map(l => JSON.stringify(l)).join("\n") + "\n{torn");
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => clock }));
  assert.equal(await ingestCommands(dir, usage), 3, "a line with arguments is refused");
  assert.equal(await ingestCommands(dir, usage), 0, "the file was taken");
  assert.deepEqual(usage.view().commands, [{ command: "gh pr view", count: 2 }, { command: "gh api", count: 1 }]);
});

test("every-github-request-is-counted: the counts survive a restart", async t => {
  const dir = await tempDir(t, "gh-usage-");
  const a = trackPersistence(dir, new GithubUsage({ now: () => clock })); await a.attach(dir);
  a.record({ path: "pr-page", bucket: "graphql", account: "acme-dev", outcome: "ok", units: 2 });
  a.noteBudget("acme-dev", "graphql", 5000, 4800, clock + 600_000);
  await a.flush();
  assert.match(await readFile(join(dir, "github-usage.json"), "utf8"), /"pr-page"/);
  const b = trackPersistence(dir, new GithubUsage({ now: () => clock })); await b.attach(dir);
  assert.equal(b.view().paths[0]!.units, 2);
  assert.equal(b.view().accounts[0]!.buckets[0]!.remaining, 4800);
});
