import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createInterface } from "node:readline";
import { EngineLink } from "../server/dictation-engine";
import { telegramApi } from "../server/telegram-api";
import { DecoderPool, engineTranscriber, transcribeVoice, UnreadableVoice, type OpusDecoder } from "../server/telegram-voice";
import { OggOpusDemuxer } from "../server/ogg-demux";
import { fakeEngine } from "./support/fake-dictation";
import { fakeTelegram } from "./support/fake-telegram";
import { oggOpus } from "./support/ogg";
import { tempDir } from "./support/store-temp-dir";
import { until } from "./support/until";

async function* pieces(bytes: Uint8Array, size = 4096) { for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size); }

test("voice: a 3-minute note decodes as a stream into 6-10 s parts the engine gets in order", async t => {
  const pool = new DecoderPool(); t.after(() => pool.close());
  const engine = fakeEngine();
  const result = await transcribeVoice(pieces(oggOpus(180)), { pool, engine, sleep: async () => {} });
  assert.equal(result.seconds, 180);
  const [rec] = [...engine.recordings.values()];
  assert.ok(rec.finished);
  // Every 16 kHz sample arrives, none twice: 3 minutes less the Opus pre-skip (312 samples at 48 kHz).
  assert.ok(Math.abs(rec.parts.reduce((a, b) => a + b, 0) - 180 * 16_000) <= 160, "every sample arrives once");
  assert.ok(rec.parts.every(n => n <= 10 * 16_000), "no part longer than the dictation kit's 10 s");
  assert.ok(result.parts >= 18, `parts as it goes (${result.parts})`);
  assert.equal(result.text.split(" ").length, result.parts);
});

test("voice: a long note keeps memory flat (streamed, never its whole PCM)", async t => {
  const pool = new DecoderPool(); t.after(() => pool.close());
  // What the note holds while it decodes, measured after a full collection every 15 s of audio: a 1-minute note,
  // then a 20-minute one. Holding the 20-minute audio would take 38 MB as 16 kHz PCM16, 77 MB in floats (230 MB at
  // 48 kHz); streamed, what's held stays near the short note's, whatever the length.
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc") as () => void;
  const peak = async (minutes: number) => {
    gc();
    const base = process.memoryUsage();
    let top = 0, next = 0;
    const sample = (seconds: number) => {
      if (seconds < next) return;
      next = seconds + 15;
      gc();
      const m = process.memoryUsage();
      top = Math.max(top, (m.heapUsed - base.heapUsed) + (m.arrayBuffers - base.arrayBuffers));
    };
    const engine = fakeEngine();
    const result = await transcribeVoice(pieces(oggOpus(minutes * 60)), { pool, engine, sleep: async () => {}, onProgress: sample });
    assert.equal(result.seconds, minutes * 60);
    return top / 1e6;
  };
  await peak(1); // warm the decoder (its WASM memory counts once)
  const short = await peak(1);
  const long = await peak(20);
  assert.ok(long < 25 && long < short + 20, `held ${Math.round(long)} MB for 20 minutes (${Math.round(short)} MB for 1)`);
});

test("voice: back-to-back notes share one decoder, one at a time, and it's freed when idle", async t => {
  let made = 0, freed = 0;
  const pool = new DecoderPool({
    idleMs: 30,
    create: async options => {
      made++;
      const { OpusDecoder } = await import("opus-decoder");
      const real = new OpusDecoder({ ...options, preSkip: 0 }) as unknown as OpusDecoder;
      return { ready: real.ready, reset: () => real.reset(), free: () => { freed++; real.free(); }, decodeFrame: (p: Uint8Array) => real.decodeFrame(p) };
    },
  });
  t.after(() => pool.close());
  const engine = fakeEngine();
  const order: string[] = [];
  const chunk = engine.chunk.bind(engine);
  engine.chunk = async (id, seq, pcm) => { order.push(id); await chunk(id, seq, pcm); };
  const notes = await Promise.all([20, 35, 12].map(s => transcribeVoice(pieces(oggOpus(s)), { pool, engine, sleep: async () => {} })));
  assert.deepEqual(notes.map(n => n.seconds), [20, 35, 12], "each note whole, none mixed into another");
  assert.equal(made, 1, "one decoder for the three");
  assert.deepEqual(order.filter((id, i) => id !== order[i - 1]), ["rec-1", "rec-2", "rec-3"], "one note decodes at a time");
  assert.ok(pool.loaded);
  await until(() => !pool.loaded, "freed after the idle time");
  assert.equal(freed, 1);
  await transcribeVoice(pieces(oggOpus(3)), { pool, engine, sleep: async () => {} });
  assert.equal(made, 2, "made again on the next note");
});

test("voice: a corrupt or empty file is UnreadableVoice and its recording is cancelled", async t => {
  const pool = new DecoderPool(); t.after(() => pool.close());
  for (const bytes of [Buffer.from("this is not an ogg file, just words in a buffer"), Buffer.alloc(0), Buffer.from(oggOpus(5)).subarray(0, 60)]) {
    const engine = fakeEngine();
    const error = await transcribeVoice(pieces(bytes), { pool, engine, sleep: async () => {} }).then(() => null, (e: unknown) => e);
    assert.ok(error instanceof UnreadableVoice, String(error));
    assert.match((error as Error).message, /^Couldn't read that voice note/);
    assert.ok([...engine.recordings.values()].every(r => r.cancelled && !r.finished), "nothing half-sent stays in the engine");
  }
});

test("voice: waits while the engine transcribes, and an engine failure is an error", async t => {
  const pool = new DecoderPool(); t.after(() => pool.close());
  const engine = fakeEngine({ words: () => "ship the onboarding fix today" });
  engine.hold();
  let waits = 0;
  const done = transcribeVoice(pieces(oggOpus(8)), { pool, engine, sleep: async () => { if (++waits === 3) engine.release(); } });
  assert.equal((await done).text, "ship the onboarding fix today");
  assert.equal(waits, 3);
  const failing = fakeEngine();
  failing.finish = async (id) => { failing.recordings.get(id)!.failed = "no speech model"; failing.recordings.get(id)!.finished = true; };
  await assert.rejects(transcribeVoice(pieces(oggOpus(4)), { pool, engine: failing, sleep: async () => {} }), /couldn't transcribe it: no speech model/);
});

test("voice: the note downloads from the Bot API as a stream (getFile, then the file path)", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const api = telegramApi({ token: fake.token, base: fake.base });
  const id = fake.addFile(oggOpus(30), 1024);
  const file = await api.getFile(id);
  const pool = new DecoderPool(); t.after(() => pool.close());
  const engine = fakeEngine();
  let reads = 0;
  async function* counted() { for await (const p of api.download(file.file_path!)) { reads++; yield p; } }
  const result = await transcribeVoice(counted(), { pool, engine, sleep: async () => {} });
  assert.equal(result.seconds, 30);
  assert.ok(reads >= 1);
  assert.ok(fake.calls.filter(c => c.method === "file").every(c => c.token === fake.token));
  await assert.rejects(api.getFile("nope"), (e: Error) => /invalid file_id/.test(e.message) && !e.message.includes(fake.token));
});

test("ogg demuxer: packets across pages and pieces, the head read, damage refused", () => {
  const file = oggOpus(3, Uint8Array.from({ length: 300 }, (_, i) => (i * 7) & 0xff)); // 300-byte packets span lacing
  for (const size of [1, 17, 4096]) {
    const d = new OggOpusDemuxer();
    const packets: Uint8Array[] = [];
    for (let i = 0; i < file.length; i += size) packets.push(...d.push(file.subarray(i, i + size)));
    d.end();
    assert.equal(packets.length, 150, `150 packets in ${size}-byte pieces`);
    assert.ok(packets.every(p => p.length === 300));
    assert.deepEqual(d.head, { channels: 1, preSkip: 312, inputRate: 48_000, mappingFamily: 0 });
  }
  const damaged = Buffer.from(file); damaged[200] ^= 0xff;
  assert.throws(() => [...new OggOpusDemuxer().push(damaged)], /damaged page/);
  assert.throws(() => [...new OggOpusDemuxer().push(Buffer.from("RIFF....WAVEfmt this is a wav header, not ogg"))], /not an Ogg file/);
  const cut = new OggOpusDemuxer(); [...cut.push(file.subarray(0, file.length - 5))];
  assert.throws(() => cut.end(), /ends in the middle of a page/);
});

test("voice: the engine socket transcriber speaks the dictation plugin's contract", async t => {
  const dir = await tempDir(t, "tg-engine-");
  const path = join(dir, "engine.sock");
  const seen: Record<string, unknown>[] = [];
  const server = createServer(socket => {
    createInterface({ input: socket }).on("line", line => {
      const req = JSON.parse(line) as Record<string, unknown>;
      seen.push(req);
      const result = req.op === "start" ? { id: "rec-9", state: "recording", text: "" }
        : req.op === "get" ? { id: "rec-9", state: "done", text: "  merge it when green  ", chunks: [] }
        : req.op === "chunk" ? { seq: req.seq } : { id: "rec-9", state: "transcribing", text: "" };
      socket.write(JSON.stringify({ id: req.id, ok: true, result }) + "\n");
    });
  });
  await new Promise<void>(r => server.listen(path, r)); t.after(() => server.close());
  const link = new EngineLink(path); t.after(() => link.close());
  const pool = new DecoderPool(); t.after(() => pool.close());
  const result = await transcribeVoice(pieces(oggOpus(14)), { pool, engine: engineTranscriber(link), sleep: async () => {} });
  assert.equal(result.text, "merge it when green");
  assert.equal(seen[0].op, "start");
  assert.equal(seen[0].source, "follow-up-telegram");
  const chunks = seen.filter(r => r.op === "chunk");
  assert.ok(chunks.length >= 2 && chunks.every((c, i) => c.recording === "rec-9" && c.seq === i && typeof c.pcm === "string"));
  assert.deepEqual(seen.find(r => r.op === "finish"), { ...seen.find(r => r.op === "finish"), recording: "rec-9", total: chunks.length });
});

test("voice: the worker's audio helpers are client/dictation-kit/audio.ts word for word, and no server file imports client/", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const body = (t: string) => t.split("\n").filter(l => !l.startsWith("//")).join("\n");
  assert.equal(body(await readFile("server/dictation-audio.ts", "utf8")), body(await readFile("client/dictation-kit/audio.ts", "utf8")));
  const files = ["index.server.ts", ...(await readdir("server", { recursive: true })).filter(f => /\.(ts|mjs)$/.test(f)).map(f => `server/${f}`)];
  for (const f of files) assert.doesNotMatch(await readFile(f, "utf8"), /from "(\.\.\/)+client\/|from "\.\/client\//, `${f} imports client/ (Paseo's server bundle refuses it)`);
});
