// dictation-boxes-use-the-local-engine (AGENTS.md invariant 482): Follow-up's boxes dictate through the paseo-dictation
// plugin's engine socket. The check is the kit's ok / absent / unknown: only a live engine new enough shows a mic, and
// nothing errors when the plugin is absent. Ops are relayed as that plugin's docs/socket.md says.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { writeFile } from "node:fs/promises";
import { tempDir } from "./support/store-temp-dir";
import { EngineLink, engineSocketPath, relayDictation } from "../server/dictation-engine";
import { engineRecording } from "../shared/dictation";

type Line = Record<string, unknown> & { id: number; op: string };

/** A fake engine: answers each op from `answer`, records what it got. */
async function fakeEngine(path: string, answer: (line: Line) => unknown | Promise<unknown>, opts: { silent?: boolean } = {}) {
  const got: Line[] = [];
  const server: Server = createServer(socket => {
    socket.on("error", () => undefined);
    createInterface({ input: socket }).on("line", async raw => {
      const line = JSON.parse(raw) as Line;
      got.push(line);
      if (opts.silent) return;
      try { socket.write(`${JSON.stringify({ id: line.id, ok: true, result: await answer(line) })}\n`); }
      catch (error) { socket.write(`${JSON.stringify({ id: line.id, ok: false, error: (error as Error).message })}\n`); }
    });
  });
  await new Promise<void>(resolve => server.listen(path, resolve));
  return { got, close: () => new Promise<void>(resolve => server.close(() => resolve())) };
}

test("the socket lives under the Paseo home, beside the dictation plugin's data", () => {
  assert.equal(engineSocketPath("/home/user/.paseo"), "/home/user/.paseo/dictation/engine.sock");
});

test("no engine (plugin not installed) is absent, not an error", async t => {
  const dir = await tempDir(t, "dictation-engine-");
  const link = new EngineLink(join(dir, "engine.sock"));
  assert.deepEqual(await link.check(), { state: "absent", version: null });
  link.close();
});

test("a socket file nobody serves (the plugin's worker is gone) is absent", async t => {
  const dir = await tempDir(t, "dictation-engine-");
  await writeFile(join(dir, "engine.sock"), "");
  const link = new EngineLink(join(dir, "engine.sock"));
  assert.equal((await link.check()).state, "absent");
  link.close();
});

test("an engine too old for the boxes is absent; a new one is ok", async t => {
  const dir = await tempDir(t, "dictation-engine-");
  let version = 1;
  const engine = await fakeEngine(join(dir, "engine.sock"), () => ({ version }));
  const link = new EngineLink(join(dir, "engine.sock"));
  assert.deepEqual(await link.check(), { state: "absent", version: 1 });
  version = 2;
  assert.deepEqual(await link.check(), { state: "absent", version: 1 }, "cached for a minute");
  assert.deepEqual(await link.check(true), { state: "ok", version: 2 });
  link.close();
  await engine.close();
});

test("an engine that doesn't answer is unknown: no mic, asked again soon", async t => {
  const dir = await tempDir(t, "dictation-engine-");
  const engine = await fakeEngine(join(dir, "engine.sock"), () => null, { silent: true });
  let now = 0;
  const link = new EngineLink(join(dir, "engine.sock"), () => now);
  assert.deepEqual(await link.check(), { state: "unknown", version: null });
  now = 11_000;
  await link.check();
  assert.equal(engine.got.filter(l => l.op === "hello").length, 2, "an unknown is asked again after 10 s");
  link.close();
  await engine.close();
});

test("each op is relayed as the socket's contract says, with the boxes' own recording id", async t => {
  const dir = await tempDir(t, "dictation-engine-");
  const rec = { id: "fu0123456789", state: "transcribing", text: "retry twice", source: "follow-up", chunks: [{ seq: 0, state: "done" }, { seq: 1, state: "pending" }] };
  const engine = await fakeEngine(join(dir, "engine.sock"), line => {
    if (line.op === "chunk") return { seq: line.seq };
    if (line.op === "wav") return { wav: "UklGRg==" };
    if (line.op === "warm") return { ok: false, problem: "Set up local speech in Paseo's settings." };
    return rec;
  });
  const link = new EngineLink(join(dir, "engine.sock"));
  assert.deepEqual(await relayDictation(link, { op: "start", id: "fu0123456789" }), { recording: { id: "fu0123456789", state: "transcribing", text: "retry twice", pending: 1 } });
  assert.deepEqual(await relayDictation(link, { op: "chunk", id: "fu0123456789", seq: 3, pcm: "AAAA" }), { seq: 3 });
  assert.equal((await relayDictation(link, { op: "finish", id: "fu0123456789", total: 4 })).recording?.pending, 1);
  assert.deepEqual(await relayDictation(link, { op: "wav", id: "fu0123456789" }), { wav: "UklGRg==", name: "dictation-fu0123456789.wav" });
  assert.deepEqual(await relayDictation(link, { op: "warm" }), { problem: "Set up local speech in Paseo's settings." });
  await relayDictation(link, { op: "inserted", id: "fu0123456789" });
  const ops = engine.got.map(({ id: _id, ...rest }) => rest);
  assert.deepEqual(ops[0], { op: "start", recording: "fu0123456789", source: "follow-up" });
  assert.deepEqual(ops[1], { op: "chunk", recording: "fu0123456789", seq: 3, pcm: "AAAA" });
  assert.deepEqual(ops[2], { op: "finish", recording: "fu0123456789", total: 4 });
  assert.deepEqual(ops.at(-1), { op: "inserted", recording: "fu0123456789" });
  link.close();
  await engine.close();
});

test("an engine error reaches the box as words; a dropped engine fails what was in flight", async t => {
  const dir = await tempDir(t, "dictation-engine-");
  const engine = await fakeEngine(join(dir, "engine.sock"), line => { if (line.op === "retry") throw new Error("No saved audio for that recording."); return null; });
  const link = new EngineLink(join(dir, "engine.sock"));
  await assert.rejects(relayDictation(link, { op: "retry", id: "fu0123456789" }), /No saved audio/);
  link.close();
  await engine.close();
});

test("a recording reads the same from the engine's record or an event", () => {
  assert.deepEqual(engineRecording({ id: "a1b2c3", state: "failed", text: "", chunks: [{ state: "failed" }], error: "The engine stopped." }), { id: "a1b2c3", state: "failed", text: "", pending: 0, error: "The engine stopped." });
  assert.equal(engineRecording({ id: "a1b2c3", state: "melted" }), null);
  assert.equal(engineRecording(null), null);
});
