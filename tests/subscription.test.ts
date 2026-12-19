import { test } from "node:test";
import assert from "node:assert/strict";
import { subscription } from "../server/subscription";
import { ValueFeed } from "../server/feeds";

/**
 * a-subscription-ends-once (invariant 477): every feed handler returns its cleanup (Paseo 0.21, getpaseo/paseo#12585)
 * and also ends on `signal`'s abort, which is all a host before 0.21 does. Either way it ends exactly once.
 */
const context = () => { const c = new AbortController(); return { c, ctx: { push: async () => {}, signal: c.signal } }; };

test("a-subscription-ends-once: a 0.21 host calls the returned cleanup, and a later abort does nothing more", () => {
  let stops = 0;
  const { c, ctx } = context();
  const cleanup = subscription(() => () => { stops++; })(null, ctx);
  assert.equal(typeof cleanup, "function", "the handler hands the host its cleanup");
  cleanup(); assert.equal(stops, 1);
  c.abort(); cleanup(); assert.equal(stops, 1, "the abort and a second call do nothing");
});

test("a-subscription-ends-once: an older host ignores the return value; the abort ends it", () => {
  let stops = 0;
  const { c, ctx } = context();
  subscription(() => () => { stops++; })(null, ctx);
  assert.equal(stops, 0, "open until the subscriber leaves");
  c.abort(); assert.equal(stops, 1);
});

test("a-subscription-ends-once: a subscriber gone before the handler ran starts nothing", () => {
  let runs = 0;
  const { c, ctx } = context();
  c.abort();
  const cleanup = subscription(() => { runs++; return () => {}; })(null, ctx);
  assert.equal(runs, 0); cleanup();
});

test("a-subscription-ends-once: the handler never returns a promise (an async one resolving undefined would close it)", () => {
  const { ctx } = context();
  const result: unknown = subscription(() => () => {})(null, ctx);
  assert.ok(!(result instanceof Promise));
});

test("a-subscription-ends-once: a feed served through it stops its watcher on either path", async () => {
  for (const path of ["cleanup", "abort"] as const) {
    const events: string[] = [];
    const feed = new ValueFeed({ read: async () => 1, onFirst: () => events.push("first"), onLast: () => events.push("last") });
    const { c, ctx } = context();
    const cleanup = subscription((_input: null, push: (e: number) => Promise<void>) => feed.serve(push))(null, ctx);
    assert.deepEqual(events, ["first"]);
    if (path === "cleanup") { cleanup(); c.abort(); } else { c.abort(); cleanup(); }
    assert.deepEqual(events, ["first", "last"], `${path}: the watcher stops once`);
    assert.equal(feed.size, 0);
  }
});
