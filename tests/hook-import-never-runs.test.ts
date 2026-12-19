import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { shipped } from "./support/shipped";
import { tempDir } from "./support/store-temp-dir";

// hook-import-never-runs-main: importing the agent hook (server/agent-hook.mjs, or the copy the worker writes to the
// data directory) only loads its functions. Its main() reads a hook event from stdin, so it runs only when the file is
// the script node was started with. Before, only FOLLOW_UP_HOOK_IMPORT=1 stopped it: a test that imported the hook
// without setting it passed in CI and hung forever inside an agent's shell, where PASEO_AGENT_ID is set and stdin
// never closes. Fictional data only.

const repoHook = join(import.meta.dirname, "..", "server", "agent-hook.mjs");

/** Imports `hook` in a fresh node as a test would: inside an agent's shell, stdin held open, no import flag. */
function importInAgentShell(dir: string, hook: string): Promise<{ code: number | null; out: string; timedOut: boolean }> {
  return new Promise(async resolve => {
    const importer = join(dir, `import-${Math.random().toString(36).slice(2)}.mjs`);
    await writeFile(importer, `const hook = await import(${JSON.stringify(pathToFileURL(hook).href)});\nconsole.log(typeof hook.stopDecision);\n`);
    const env = { ...process.env, PASEO_AGENT_ID: "agent-a1", FOLLOW_UP_HOOK_IMPORT: "", FOLLOW_UP_RECOVERY: "", FOLLOW_UP_DATA_DIR: "" };
    const child = spawn(process.execPath, [importer], { env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", d => { out += d; });
    // stdin stays open, as an agent shell's does: a main() that reads it never returns.
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve({ code: null, out, timedOut: true }); }, 15_000);
    child.on("exit", code => { clearTimeout(timer); resolve({ code, out, timedOut: false }); });
  });
}

test("importing server/agent-hook.mjs inside an agent's shell returns at once, with no import flag", async t => {
  const dir = await tempDir(t, "fu-hook-import-");
  const r = await importInAgentShell(dir, repoHook);
  assert.equal(r.timedOut, false, "the import waited on stdin: the hook ran its main()");
  assert.equal(r.code, 0);
  assert.equal(r.out.trim(), "function");
});

test("importing the shipped hook copy inside an agent's shell returns at once too", async t => {
  const dir = await tempDir(t, "fu-hook-import-shipped-");
  const copy = join(dir, "agent-hook.mjs");
  await writeFile(copy, shipped("agent-hook.mjs"));
  const r = await importInAgentShell(dir, copy);
  assert.equal(r.timedOut, false, "the shipped copy waited on stdin: it ran its main()");
  assert.equal(r.code, 0);
});

test("run as the hook command (node <path>), the shipped copy still answers an event", async t => {
  const dir = await tempDir(t, "fu-hook-run-");
  const copy = join(dir, "agent-hook.mjs");
  await writeFile(copy, shipped("agent-hook.mjs"));
  await writeFile(join(dir, "hooks-enabled.json"), JSON.stringify({ expiresAt: 0 }));
  const env = { ...process.env, PASEO_AGENT_ID: "agent-a1", FOLLOW_UP_HOOK_IMPORT: "", FOLLOW_UP_RECOVERY: "", FOLLOW_UP_DATA_DIR: dir };
  const code = await new Promise<number | null>(resolve => {
    const child = spawn(process.execPath, [copy], { env, stdio: ["pipe", "ignore", "ignore"] });
    let read = false;
    // main() reads stdin to its end: it exits only once stdin closes, which proves it ran (an import would exit at once).
    const timer = setTimeout(() => { read = true; child.stdin.end(JSON.stringify({ hook_event_name: "Stop", stop_hook_active: false })); }, 1500);
    child.on("exit", c => { clearTimeout(timer); resolve(read ? c : -1); });
  });
  assert.equal(code, 0, "the script exited before its stdin closed: main() didn't run");
});
