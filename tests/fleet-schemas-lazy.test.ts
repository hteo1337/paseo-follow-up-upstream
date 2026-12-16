import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isLazySchema } from "../shared/lazy-schema.ts";

// fleet-schemas-build-on-first-use (invariant 870, shared/lazy-schema.ts). 2026-12-15: #802 (one Assistant
// across hosts) added the fleet's zod objects to modules the worker imports at start, and they were built inside
// test:scale's cold-start peak on every setup, one host or not. They now wait for the first call that parses one.

const run = (code: string) => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { encoding: "utf8" }).trim();

test("fleet-schemas-build-on-first-use: importing what the worker imports builds no fleet schema; the first parse does", () => {
  const out = run(`
    await import("./shared/contracts.ts"); await import("./server/fleet.ts"); await import("./shared/assistant-host.ts");
    const { builtSchemas } = await import("./shared/lazy-schema.ts");
    const before = builtSchemas();
    const { fleetRecordSchema } = await import("./shared/assistant-host.ts");
    const ok = fleetRecordSchema.safeParse({ assistantHost: "a", assistantLabel: "dev-box", here: "a", hosts: [{ id: "a", label: "dev-box" }], at: 1 }).success;
    const bad = fleetRecordSchema.safeParse({ assistantHost: "" }).success;
    console.log(JSON.stringify({ before, after: builtSchemas(), ok, bad }));`);
  const { before, after, ok, bad } = JSON.parse(out.split("\n").at(-1)!);
  assert.equal(before, 0, "no fleet schema is built by an import");
  assert.ok(after > 0, "the first parse builds it");
  assert.equal(ok, true); assert.equal(bad, false, "a lazy schema validates as the eager one did");
});

test("fleet-schemas-build-on-first-use: every fleet contract's input and output, and every fleet module's schema, is lazy", async () => {
  const contracts = await import("../shared/contracts.ts");
  const fleet = Object.entries(contracts).filter(([name]) => /^(fleet\w*|setFleet|assistantHost)Rpc$/.test(name)) as [string, { input: unknown; output: unknown }][];
  assert.ok(fleet.length >= 7, `found the fleet contracts (${fleet.map(([n]) => n).join(", ")})`);
  for (const [name, c] of fleet) {
    assert.ok(isLazySchema(c.input), `${name}.input is built on first use (lazySchema)`);
    assert.ok(isLazySchema(c.output), `${name}.output is built on first use (lazySchema)`);
  }
  for (const file of ["shared/assistant-host.ts", "server/fleet.ts"]) {
    const eager = readFileSync(file, "utf8").split("\n").filter(l => /^(export )?const \w+ = z\./.test(l));
    assert.deepEqual(eager, [], `${file}: a top-level schema is declared with lazySchema(() => z...)`);
  }
});
