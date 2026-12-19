import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { deadline, killGroup, timeoutLine } from "../scripts/deadline.mjs";
import { until } from "./support/until";

// measurement-steps-say-where-they-stuck (scripts/deadline.mjs). 2026-12-17: #1024's same-runner round ran 73 min and
// was cancelled by hand, its log silent about whether a read was stuck. A measurement that runs past its deadline
// ends itself, with a line saying how long and in which phase, and the step's timeout-minutes is only the backstop.

const run = (code: string) => new Promise<{ code: number | null; stderr: string; ms: number }>(resolve => {
  const at = Date.now();
  const p = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  p.stderr.on("data", d => { stderr += d; });
  p.on("close", c => resolve({ code: c, stderr, ms: Date.now() - at }));
});
const mod = new URL("../scripts/deadline.mjs", import.meta.url).href;

test("measurement-steps-say-where-they-stuck: a hung run ends at its deadline and says the phase", async () => {
  // The fake hang: an interval that never ends, in the phase the run last named.
  const r = await run(`
    import { deadline } from ${JSON.stringify(mod)};
    let phase = "creating 3 workspaces";
    deadline({ minutes: 0.005, what: "fake-check", phase: () => phase, onTimeout: async () => console.error("cleanup ran") });
    setTimeout(() => { phase = "the idle window"; }, 50);
    setInterval(() => {}, 1000);
  `);
  assert.equal(r.code, 124, r.stderr);
  assert.match(r.stderr, /^::error::fake-check timed out after 0\.005 min while the idle window$/m);
  assert.match(r.stderr, /cleanup ran/);
  assert.ok(r.ms < 20_000, `ended in ${r.ms} ms`);
});

test("measurement-steps-say-where-they-stuck: the run's own calls failing during cleanup still exit with the deadline's code", async () => {
  // scale-check's cleanup stops its daemon, so the call the run was waiting on rejects (2026-12-17: exit 1, not 124).
  const r = await run(`
    import { deadline } from ${JSON.stringify(mod)};
    let fail;
    const pending = new Promise((_, reject) => { fail = reject; });
    deadline({ minutes: 0.002, what: "fake-check", phase: () => "installing the plugin", onTimeout: async () => { fail(new Error("isolated daemon exited")); for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); } });
    setInterval(() => {}, 1000); // the run's daemon and sockets keep it alive
    try { await pending; } finally { console.error("finally ran"); }
  `);
  assert.equal(r.code, 124, r.stderr);
  assert.match(r.stderr, /timed out after 0\.002 min while installing the plugin/);
  assert.match(r.stderr, /\(after the deadline\) isolated daemon exited/);
});

test("measurement-steps-say-where-they-stuck: a run that ends in time never waits for its deadline", async () => {
  const r = await run(`
    import { deadline } from ${JSON.stringify(mod)};
    deadline({ minutes: 60, what: "fake-check", phase: () => "reading" });
    setTimeout(() => console.error("done"), 20);
  `);
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.stderr, /timed out/);
  assert.ok(r.ms < 20_000);
});

test("measurement-steps-say-where-they-stuck: cleanup that hangs too is cut off after the grace", async () => {
  const lines: string[] = [];
  let exited: number | null = null;
  await new Promise<void>(resolve => {
    deadline({ minutes: 0.0005, what: "fake", phase: () => null, graceMs: 30, onTimeout: () => new Promise(() => {}), log: (l: string) => lines.push(l), exit: (c: number) => { exited = c; resolve(); } });
  });
  assert.equal(exited, 124);
  assert.deepEqual(lines, [timeoutLine({ what: "fake", minutes: 0.0005, phase: null })]);
  assert.match(lines[0]!, /while starting$/, "no phase named yet: it was starting");
});

test("measurement-steps-say-where-they-stuck: a stuck child ends with everything it started", async () => {
  // A child that starts a grandchild and ignores SIGTERM, as a read that started a daemon might.
  const child = spawn(process.execPath, ["-e", `
    const { spawn } = require("node:child_process");
    const g = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    console.log(g.pid);
    process.on("SIGTERM", () => {});
    setInterval(() => {}, 1000);
  `], { detached: true, stdio: ["ignore", "pipe", "ignore"] });
  const grandchild = await new Promise<number>(resolve => child.stdout!.once("data", d => resolve(Number(String(d).trim()))));
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  assert.ok(alive(grandchild));
  await killGroup(child, 200);
  assert.ok(child.exitCode !== null || child.signalCode !== null, "the child is gone");
  await until(() => !alive(grandchild), "its grandchild to be gone too");
});

test("measurement-steps-say-where-they-stuck: CI's measurement steps carry a timeout and the scripts a deadline", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  for (const step of ["run: npm run verify\n", "run: npm run verify:quick", "node scripts/scale-paired.mjs", "run: npm run test:install"]) {
    const at = ci.indexOf(step);
    assert.ok(at > 0, step);
    const block = ci.slice(ci.lastIndexOf("\n      - ", at), ci.indexOf("\n      - ", at));
    assert.match(block, /timeout-minutes: \d+/, `${step.trim()} has a step timeout`);
  }
  const stepMin = (step: string) => { const at = ci.indexOf(step); return Number(/timeout-minutes: (\d+)/.exec(ci.slice(ci.lastIndexOf("\n      - ", at), ci.indexOf("\n      - ", at)))![1]); };
  const paired = readFileSync("scripts/scale-paired.mjs", "utf8");
  const num = (name: string) => Number(new RegExp(`const ${name} = (\\d+);`).exec(paired)![1]);
  assert.ok(num("ROUND_DEADLINE_MIN") < stepMin("node scripts/scale-paired.mjs"), "the round's own deadline speaks before the step's timeout");
  assert.ok(num("READ_DEADLINE_MIN") > 25, "a read's deadline sits above scale-check's own, so scale-check names its phase first");
  const jobMin = (id: string) => Number(new RegExp(`^  ${id}:\\n(?:(?: {4}.*)?\\n)*? {4}timeout-minutes: (\\d+)$`, "m").exec(ci)![1]);
  assert.ok(stepMin("run: npm run verify\n") + stepMin("run: npm run test:install") <= jobMin("tests"), "the tests job covers its steps");
  assert.ok(stepMin("node scripts/scale-paired.mjs") <= jobMin("paired"), "the paired job covers its round");
  const check = readFileSync("scripts/scale-check.mjs", "utf8");
  assert.match(check, /deadline\(\{ minutes: DEADLINE_MIN, what: "scale-check", phase: \(\) => phase/);
  for (const phase of ["the send phase", "the idle window", "cold start", "installing the plugin"]) assert.ok(check.includes(phase), phase);
});
