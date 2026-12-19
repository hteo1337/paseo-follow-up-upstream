import test from "node:test";
import assert from "node:assert/strict";
import { Github } from "../server/github";
import { GithubUsage } from "../server/github-usage";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { MAX_COUNTERS } from "../shared/poll";

/** A recorder never attached to a directory writes nothing; invariant 39 still wants every one registered. */
const UNATTACHED = "github-budget-counters-unattached";

/**
 * Invariant 955 (`a-bucket-is-its-lowest-counter`). 2026-12-16 live: GitHub counted one account's GraphQL bucket on two
 * counters at once, each with its own reset, and each reply reported only the counter it was charged to. Follow-up
 * kept whichever reply came last, so the "left" line and the low/reserve tier jumped between them, and could read the
 * fuller counter while the other one ran low. Invented accounts, resets and numbers only.
 */
const clock = Date.parse("2026-03-02T10:00:00Z");
const resetA = clock + 20 * 60_000, resetB = clock + 26 * 60_000;

test("a-bucket-is-its-lowest-counter: Settings and the tier read the lowest counter still running, replies interleaved", () => {
  let now = clock;
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => now }));
  usage.noteBudget("acme-dev", "graphql", 5000, 4500, resetB);
  usage.noteBudget("acme-dev", "graphql", 5000, 900, resetA);
  usage.noteBudget("acme-dev", "graphql", 5000, 4460, resetB);
  const shown = () => usage.view().accounts.find(a => a.account === "acme-dev")!.buckets.find(b => b.bucket === "graphql")!;
  assert.equal(shown().remaining, 900, "the fuller counter's later reply doesn't hide the low one");
  assert.equal(shown().resetAt, resetA);
  assert.equal(shown().tier, "reserve");
  assert.ok(usage.held("acme-dev", "graphql", "background"), "background reads wait on the low counter");
  assert.equal(usage.held("acme-dev", "graphql", "click"), null, "a click still goes");
  // Within one counter, `remaining` only falls until its reset: a reply that lands late can't raise it.
  usage.noteBudget("acme-dev", "graphql", 5000, 950, resetA);
  assert.equal(shown().remaining, 900);
  // The low counter's reset passes: it's dropped, and the other one decides.
  now = resetA + 1000;
  assert.equal(shown().remaining, 4460);
  assert.equal(shown().tier, "normal");
  assert.equal(usage.held("acme-dev", "graphql", "background"), null);
  usage.noteBudget("acme-dev", "graphql", 5000, 4400, resetB);
  assert.equal(shown().remaining, 4400);
});

test("a-bucket-is-its-lowest-counter: every counter survives a restart", async t => {
  const dir = await tempDir(t, "gh-counters-");
  const a = trackPersistence(dir, new GithubUsage({ now: () => clock })); await a.attach(dir);
  a.noteBudget("acme-dev", "graphql", 5000, 900, resetA);
  a.noteBudget("acme-dev", "graphql", 5000, 4500, resetB);
  await a.flush();
  let now = clock;
  const b = trackPersistence(dir, new GithubUsage({ now: () => now })); await b.attach(dir);
  assert.equal(b.view().accounts[0]!.buckets[0]!.remaining, 900);
  now = resetA + 1000;
  assert.equal(b.view().accounts[0]!.buckets[0]!.remaining, 4500, "the other counter was kept too");
});

test("a-bucket-is-its-lowest-counter: the PR poller's tier and wait read the lowest counter too", () => {
  let now = clock;
  const github = new Github(undefined, undefined, undefined, undefined, () => now);
  const iso = (t: number) => new Date(t).toISOString();
  github.noteRateLimit("acme", { remaining: 4500, resetAt: iso(resetB), limit: 5000 });
  github.noteRateLimit("acme", { remaining: 900, resetAt: iso(resetA), limit: 5000 });
  github.noteRateLimit("acme", { remaining: 4460, resetAt: iso(resetB), limit: 5000 });
  assert.equal(github.budget("acme")?.remaining, 900);
  assert.equal(github.waitUntil("acme/app"), resetA, "background PR reads wait for the low counter's reset");
  now = resetA + 1000;
  assert.equal(github.budget("acme")?.remaining, 4460);
  assert.equal(github.waitUntil("acme/app"), null);
  // GitHub refusing a read for the limit is a counter at zero until its reset, beside the others.
  github.noteLimited("acme", resetB);
  assert.equal(github.budget("acme")?.remaining, 0);
  assert.equal(github.waitUntil("acme/app"), resetB);
});

test("a-bucket-is-its-lowest-counter: counters stay few when every reply guesses a new reset", () => {
  // A reply without a reset gets a guessed one (now + 1 h, or 10 min after a refusal), and a fake GitHub stamps
  // each reply with now + 1 h: every reply is a "new" counter that runs for an hour. They stay bounded.
  let now = clock;
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => now }));
  const github = new Github(undefined, undefined, undefined, undefined, () => now);
  usage.noteBudget("acme-dev", "graphql", 5000, 700, clock + 30 * 60_000);
  github.noteRateLimit("acme", { remaining: 700, resetAt: new Date(clock + 30 * 60_000).toISOString() });
  for (let i = 0; i < 500; i++) {
    now += 1500;
    usage.noteBudget("acme-dev", "graphql", 5000, 4900 - i, now + 3_600_000 + (i % 7));
    github.noteRateLimit("acme", { remaining: 4900 - i });
  }
  const counters = (o: object) => [...((o as unknown as { counters: Map<string, unknown[]> }).counters.values())].flat().length;
  assert.ok(counters(usage) <= MAX_COUNTERS, `usage keeps ${counters(usage)} counters`);
  assert.ok(counters(github) <= MAX_COUNTERS, `the poller keeps ${counters(github)} counters`);
  assert.equal(usage.budget("acme-dev", "graphql")?.remaining, 700, "the low counter is never the one dropped");
  assert.equal(github.budget("acme")?.remaining, 700);
});

test("a-bucket-is-its-lowest-counter: a reset that moves with every reply stays one counter", () => {
  let now = clock;
  const usage = trackPersistence(UNATTACHED, new GithubUsage({ now: () => now }));
  for (let i = 0; i < 30; i++) { now += 2000; usage.noteBudget("acme-dev", "graphql", 5000, 4900 - i, now + 3_600_000); }
  const counters = [...((usage as unknown as { counters: Map<string, unknown[]> }).counters.values())].flat().length;
  assert.equal(counters, 1);
  assert.equal(usage.budget("acme-dev", "graphql")?.remaining, 4871);
});

test("a-bucket-is-its-lowest-counter: a reset that moves with every reply stays one counter, and a bucket keeps a few at most", async () => {
  const { noteCounter, MAX_COUNTERS } = await import("../shared/poll");
  // A server that answers "an hour from now" on every reply (the scale check's fake GitHub): 2000 replies, 2 s apart.
  let now = clock, counters: { remaining: number; resetAt: number }[] | undefined;
  for (let i = 0; i < 2000; i++, now += 2000) counters = noteCounter(counters, { remaining: 4900, resetAt: now + 3_600_000 }, now);
  assert.equal(counters!.length, 1, "one moving reset is one counter, not one per reply");
  // Resets far apart are separate counters, but never more than a few.
  counters = undefined;
  for (let i = 0; i < 20; i++) counters = noteCounter(counters, { remaining: 4000 - i, resetAt: clock + (10 + 2 * i) * 60_000 }, clock);
  assert.equal(counters!.length, MAX_COUNTERS);
  assert.equal(counters!.at(-1)!.remaining, 4000 - 19, "the most recently reported are kept");
});
