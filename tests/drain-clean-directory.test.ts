import test from "node:test";
import assert from "node:assert/strict";
import type { Daemon, withDaemon } from "../server/daemon";
import { BACKSTOP_REFRESH_MS, DaemonDirectory, DIRTY_REFRESH_MS } from "../server/directory";
import { drainPlan, drainState, ENGINE_TICK_MS } from "../scripts/scale-budget.mjs";
import { clock } from "./fixtures";

// Invariant the-idle-window-starts-with-a-clean-directory. 2026-12-15 (local, a loaded host): the governor paused the
// engine's ticks after the send phase, so the dirty re-read its last turn end made due was deferred past the drain's
// quiet span and landed in the idle window: 6 requests in 90 s, 4.0 a minute against 2. The worker now reports whether
// its directory owes a re-read (heartbeat.json's `directory`, written when it flips) and the drain waits for it.

function fake() {
  let requests = 0;
  const page = async () => { requests++; return { entries: [], pageInfo: { hasMore: false, nextCursor: null } }; };
  const client = { fetchAgents: page, fetchWorkspaces: page, listProjects: async () => { requests++; return { projects: [] }; } } as unknown as Daemon;
  return { requests: () => requests, connect: (async work => work(client)) as typeof withDaemon };
}

/**
 * The tail of plain test:scale on the real directory and the real drain: the send phase's last turn ends at 0, ticks
 * run every ENGINE_TICK_MS unless the governor pauses them, polls every 2 s as scale-check's drain does, and the idle
 * window counts the directory's requests for `windowMs` after the drain settles.
 */
async function tail(o: { pausedUntilMs: number; windowMs: number }) {
  const d = fake(); let now = clock;
  const directory = new DaemonDirectory(d.connect, () => now);
  const beats: boolean[] = []; directory.onPending = pending => beats.push(pending);
  await directory.read();
  const lastReadAt = now; now += 30_000;
  directory.markDirty(); // the last turn end
  let pending = beats.at(-1)!;
  directory.onPending = p => { pending = p; };
  const plan = drainPlan({ busyMs: 0 }); const polls: { atMs: number; running: number; reads: number; lists: number; clean: boolean }[] = [];
  const from = now; let nextTick = now; let settledAt: number | null = null; let windowStartRequests = 0;
  for (let t = 0; t < 30 * 60_000; t += 1_000) {
    now = from + t;
    if (now >= nextTick) { nextTick += ENGINE_TICK_MS; if (t >= o.pausedUntilMs) await directory.read(); }
    if (settledAt === null && t % 2_000 === 0 && t > 0) {
      polls.push({ atMs: t, running: 0, reads: 0, lists: d.requests(), clean: !pending });
      const state = drainState(polls, { ...plan, boundMs: Infinity });
      if (state.settled) { settledAt = t; windowStartRequests = d.requests(); }
    }
    if (settledAt !== null && t - settledAt >= o.windowMs) break;
  }
  assert.ok(settledAt !== null, "the drain settled");
  return { settledAt: settledAt!, inWindow: d.requests() - windowStartRequests, lastReadAt, from };
}

test("the-idle-window-starts-with-a-clean-directory: a re-read the governor deferred lands before the window", async () => {
  // Ticks paused for 4 minutes: without the clean wait the drain's quiet span (no read for SEND_DRAIN_QUIET_MS) passes
  // at ~87 s and the deferred re-read lands in the window.
  const r = await tail({ pausedUntilMs: 240_000, windowMs: 90_000 });
  assert.ok(r.settledAt >= 240_000, `the drain waits for the deferred re-read: settled at ${r.settledAt / 1000} s`);
  assert.equal(r.inWindow, 0, "nothing the send phase owed lands in the idle window");
  const without = drainState([{ atMs: 2_000, running: 0, reads: 0, lists: 3, clean: false }, { atMs: 90_000, running: 0, reads: 0, lists: 3, clean: false }], { ...drainPlan({ busyMs: 0 }), awaitClean: false });
  assert.equal(without.settled, true, "the old drain settled with the re-read still owed");
});

test("the-idle-window-starts-with-a-clean-directory: a periodic idle read still counts in the window", async () => {
  // Nothing paused: the dirty re-read lands a minute after the last read, inside the drain; then the clean directory's
  // 10-minute backstop re-reads inside a long window, and the window counts it.
  const r = await tail({ pausedUntilMs: 0, windowMs: BACKSTOP_REFRESH_MS });
  assert.ok(r.settledAt < DIRTY_REFRESH_MS + 2 * ENGINE_TICK_MS + 60_000, `no extra wait when nothing is deferred: ${r.settledAt / 1000} s`);
  assert.equal(r.inWindow, 3, "the backstop's full re-read (agents, workspaces, projects) counts");
});

test("the directory reports a re-read owed exactly when it flips", async () => {
  const d = fake(); let now = clock;
  const directory = new DaemonDirectory(d.connect, () => now);
  const beats: boolean[] = []; directory.onPending = pending => beats.push(pending);
  assert.equal(directory.pending(), true, "never read: owed");
  await directory.read();
  assert.deepEqual(beats, [true, false], "owed while the first read is in flight, then clean");
  directory.markDirty(); directory.markDirty();
  assert.deepEqual(beats, [true, false, true], "one beat per flip, not per mark");
  await directory.read(); assert.equal(directory.pending(), true, "not due yet: still owed");
  now += DIRTY_REFRESH_MS; await directory.read();
  assert.deepEqual(beats, [true, false, true, false]);
});
