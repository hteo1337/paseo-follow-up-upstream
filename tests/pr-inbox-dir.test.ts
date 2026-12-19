import test from "node:test";
import assert from "node:assert/strict";
import { PrInbox, type PrInboxDeps } from "../server/pr-inbox";
import { fileTempDir, trackPersistence } from "./support/store-temp-dir";

// Invariant 498 (`a-test-run-leaves-the-tree-clean`): PrInbox saves its files (pr-inbox-cache.json, pr-seen.json, ...)
// under its data dir. Seven test files passed `dir: ""`, which joined to the working directory, so every local test run
// rewrote a tracked pr-inbox-cache.json at the repo root and it was committed twice by accident. A dir that isn't
// absolute is refused where it is made; CI fails when a test run leaves the working tree dirty.

const base = { now: () => 0, on: () => true, workspaceOf: async () => null } as unknown as Omit<PrInboxDeps, "dir">;

test("PrInbox refuses a data dir that isn't absolute (it would write into the working directory)", () => {
  const ok = fileTempDir("pr-inbox-dir-");
  for (const dir of ["", ".", "plugin-data/follow-up"]) assert.throws(() => trackPersistence(ok, new PrInbox({ ...base, dir } as PrInboxDeps)), /absolute/, JSON.stringify(dir));
  assert.doesNotThrow(() => trackPersistence(ok, new PrInbox({ ...base, dir: ok } as PrInboxDeps)));
});
