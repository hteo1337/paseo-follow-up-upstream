// one-shot-route-requests-act-once (invariant 452). 2026-12-14, a developer with two hosts, both running Follow-up:
// clicking the Assistant opened Dispatch. Home opened Dispatch from `?new=<token>` on every mount, and Paseo mounts Home
// again with the same route on its own: its host picker moves the route, params and all, to the other host's copy; a
// host that reconnects or a plugin reload remounts it. And a New request no screen showed waited for good, then opened
// on whatever next mounted that copy's Home. Each host's Follow-up is its own module on one page, so the record of
// what was taken is the page's. Fixtures are fictional.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createElement as ce } from "react";
import { ONE_SHOT_KEEP, ONE_SHOT_MS, oneShotActs, oneShotToken, remember, tokenTime } from "../shared/one-shot";
import { act, create } from "./support/render";

// Two hosts' copies of Follow-up on one page: two module instances of the same file.
const copyA = await import("../client/one-shot");
const copyB = await import("../client/one-shot.ts?host=b" as string) as typeof copyA;
const { createHostSlot, NEVER_SHOWN_MS, LEFT_BEHIND_MS, requestExpired } = await import("../client/host-slot");

const NOW = Date.UTC(2026, 11, 14, 10, 0, 0);

test("a token acts once, and not when stale; an older copy's counter still acts once", () => {
  const t = oneShotToken(NOW, () => 0.5);
  assert.equal(tokenTime(t), NOW);
  assert.equal(oneShotActs(t, new Set(), NOW + 1000), true);
  assert.equal(oneShotActs(t, new Set([t]), NOW + 1000), false, "taken: never again");
  assert.equal(oneShotActs(t, new Set(), NOW + ONE_SHOT_MS + 1), false, "a reload restoring an old route: stale");
  assert.equal(oneShotActs("7", new Set(), NOW), true, "an older copy's String(++n)");
  assert.equal(oneShotActs("", new Set(), NOW), false);
  assert.notEqual(oneShotToken(NOW, () => 0.1), oneShotToken(NOW, () => 0.2), "two copies minting at the same ms differ");
  const many = Array.from({ length: ONE_SHOT_KEEP + 5 }, (_, i) => `t${i}`).reduce<string[]>((l, t) => remember(l, t), []);
  assert.equal(many.length, ONE_SHOT_KEEP); assert.equal(many.at(-1), `t${ONE_SHOT_KEEP + 4}`);
});

test("Home mounted again with the same route (another host's copy, a reconnect) never opens Dispatch again", async () => {
  copyA.resetOneShots();
  assert.notEqual(copyA, copyB, "two module instances, as two hosts' copies are");
  const opened: string[] = [];
  const token = copyA.newOneShot();
  const Home = ({ copy, host }: { copy: typeof copyA; host: string }) => { copy.useOneShot("new", token, () => opened.push(host)); return null; };
  let r: { unmount(): void } | undefined;
  await act(async () => { r = create(ce(Home, { copy: copyA, host: "dev-box" })); });
  assert.deepEqual(opened, ["dev-box"], "the request's own Home opens Dispatch");
  // Paseo's host picker: router.replace to the other host's route with the same params; its copy mounts Home.
  await act(async () => { r!.unmount(); r = create(ce(Home, { copy: copyB, host: "laptop" })); });
  // The host comes back after a drop: the surface mounts again.
  await act(async () => { r!.unmount(); r = create(ce(Home, { copy: copyB, host: "laptop" })); });
  await act(async () => { r!.unmount(); r = create(ce(Home, { copy: copyA, host: "dev-box" })); });
  assert.deepEqual(opened, ["dev-box"], "no replay on any later mount, on either host");
  await act(async () => { r!.unmount(); });
  // A new request does open.
  const next = copyB.newOneShot();
  assert.equal(copyB.takeOneShot("new", next), true);
  assert.equal(copyA.takeOneShot("new", next), false);
  // Each kind is its own: an `ask` with the same token string still acts.
  assert.equal(copyA.takeOneShot("ask", next), true);
});

test("a request no screen shows within NEVER_SHOWN_MS is dropped, so it never pops up on a later Home", async () => {
  assert.equal(requestExpired({ owner: null, shownAt: null, openedAt: NOW }, NOW + NEVER_SHOWN_MS - 1), false, "still on its way");
  assert.equal(requestExpired({ owner: null, shownAt: null, openedAt: NOW }, NOW + NEVER_SHOWN_MS), true);
  assert.equal(requestExpired({ owner: 3, shownAt: null, openedAt: NOW }, NOW + 10 * NEVER_SHOWN_MS), false, "on screen: kept");
  assert.equal(requestExpired({ owner: null, shownAt: NOW, openedAt: NOW }, NOW + LEFT_BEHIND_MS), true, "shown, then left behind");
  let at = NOW;
  const slot = createHostSlot<{ source?: string }>({ now: () => at });
  try {
    slot.open({ source: "ACME-12" }, { navigate: null });
    slot.look();
    assert.ok(slot.now(), "kept while it may still be shown");
    at += NEVER_SHOWN_MS + 1;
    slot.look();
    assert.equal(slot.now(), null, "dropped: the next Home this copy mounts shows nothing");
  } finally { slot.close(); }
});

test("every one-shot route param is minted by newOneShot and taken through the one guard", () => {
  const KINDS = ["new", "ask", "next", "setup"];
  const files = ["index.client.tsx", ...readdirSync("client").filter(f => /\.tsx?$/.test(f)).map(f => join("client", f))];
  const bad: string[] = [];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const kind of KINDS) {
      // Minted: `<kind>: …` inside an openScreen params object must be newOneShot().
      for (const m of src.matchAll(new RegExp(`params: \\{[^}]*\\b${kind}: ([^,}]+)`, "g"))) if (!m[1].startsWith("newOneShot()")) bad.push(`${file}: ${kind} minted as ${m[1]}`);
      // Taken: a read of params.<kind> as a trigger lives only beside takeOneShot/useOneShot.
      for (const m of src.matchAll(new RegExp(`(?:params\\??\\.)${kind}\\b`, "g"))) {
        const line = src.slice(src.lastIndexOf("\n", m.index) + 1, src.indexOf("\n", m.index));
        // An effect's dependency list names it without acting on it.
        if (!/takeOneShot|useOneShot|const token = params\.next|^\s*\}, \[/.test(line)) bad.push(`${file}: params.${kind} read outside the guard: ${line.trim().slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
