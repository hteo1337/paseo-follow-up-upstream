import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { backoffMs } from "../shared/channel";
import { botKey, MAX_TRIES, TelegramPoller } from "../server/telegram-poller";
import { telegramApi, TelegramError, type TgUpdate } from "../server/telegram-api";
import { fakeTelegram, type FakeTelegram } from "./support/fake-telegram";
import { tempDir } from "./support/store-temp-dir";
import { until } from "./support/until";

const text = (body: string, from = 7001) => ({ message: { message_id: 1, date: 1_700_000_000, chat: { id: from, type: "private" as const }, from: { id: from, is_bot: false, first_name: "Dana" }, text: body } });

function poller(fake: FakeTelegram, dir: string, over: Partial<ConstructorParameters<typeof TelegramPoller>[0]> = {}) {
  const got: TgUpdate[] = [];
  const logs: string[] = [];
  let token: string | null = fake.token;
  const p = new TelegramPoller({
    token: async () => token, offsetFile: join(dir, "offset.json"), journalFile: join(dir, "inbox.json"), timeoutS: 1, backoff: { min: 20, max: 200 },
    api: t => telegramApi({ token: t, base: fake.base, timeoutMs: 2_000 }),
    onUpdate: async u => { got.push(u); }, log: line => logs.push(line), random: () => 1, ...over,
  });
  return { p, got, logs, setToken: (t: string | null) => { token = t; p.wake(); } };
}

test("telegram poller: one long poll delivers pushed messages in order and saves the offset", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-poll-");
  const { p, got } = poller(fake, dir);
  p.start(); t.after(() => p.stop());
  await until(() => fake.open() === 1);
  fake.push(text("first")); fake.push(text("second"));
  await until(() => got.length === 2);
  assert.deepEqual(got.map(u => u.message?.text), ["first", "second"]);
  assert.equal(p.status().state, "polling");
  await until(async () => JSON.parse(await readFile(join(dir, "offset.json"), "utf8").catch(() => "{}")).offset === got[1].update_id + 1);
  const saved = JSON.parse(await readFile(join(dir, "offset.json"), "utf8"));
  assert.equal(saved.bot, botKey(fake.token));
  assert.ok(!JSON.stringify(saved).includes(fake.token), "the offset file never holds the token");
  // Never more than one request open at a time.
  assert.ok(fake.open() <= 1);
});

test("telegram poller: a restart resumes after the saved offset and never redelivers", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-restart-");
  const a = poller(fake, dir);
  a.p.start();
  await until(() => fake.open() === 1);
  fake.push(text("once"));
  await until(() => a.got.length === 1);
  await a.p.stop();
  const b = poller(fake, dir);
  b.p.start(); t.after(() => b.p.stop());
  await until(() => fake.open() === 1);
  fake.push(text("next"));
  await until(() => b.got.length === 1);
  assert.deepEqual(b.got.map(u => u.message?.text), ["next"]);
});

test("telegram poller: another bot's saved offset is ignored (update ids are per bot)", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-otherbot-");
  await writeFile(join(dir, "offset.json"), JSON.stringify({ version: 1, bot: botKey("9:another"), offset: 999_999 }));
  const { p, got } = poller(fake, dir);
  p.start(); t.after(() => p.stop());
  await until(() => fake.open() === 1);
  fake.push(text("hello"));
  await until(() => got.length === 1);
});

test("telegram poller: no token means no requests and no timers; wake starts it", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-off-");
  const { p, got, setToken } = poller(fake, dir);
  setToken(null);
  p.start(); t.after(() => p.stop());
  await new Promise(r => setTimeout(r, 100));
  assert.equal(fake.calls.length, 0);
  assert.equal(p.status().state, "off");
  setToken(fake.token);
  await until(() => fake.open() === 1);
  fake.push(text("on"));
  await until(() => got.length === 1);
  setToken(null);
  await until(() => p.status().state === "off");
  const before = fake.calls.length;
  await new Promise(r => setTimeout(r, 100));
  assert.equal(fake.calls.length, before, "disconnecting stops polling");
});

test("telegram poller: a refused token stops polling until the token changes", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-401-");
  const { p, setToken } = poller(fake, dir);
  setToken("1:wrong-token-value");
  p.start(); t.after(() => p.stop());
  await until(() => p.status().state === "unauthorized");
  const before = fake.calls.length;
  await new Promise(r => setTimeout(r, 150));
  assert.equal(fake.calls.length, before, "no retries against a refused token");
  assert.ok(!(p.status().lastError ?? "").includes("wrong-token-value"));
  setToken(fake.token);
  await until(() => p.status().state === "polling" && fake.open() === 1);
});

test("telegram poller: failures back off, 429 honours retry_after, 409 is a conflict, then it recovers", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-backoff-");
  fake.fail("getUpdates", 502, "Bad Gateway", 2);
  const { p, got } = poller(fake, dir);
  p.start(); t.after(() => p.stop());
  await until(() => p.status().state === "backoff");
  fake.push(text("after"));
  await until(() => got.length === 1);
  assert.equal(p.status().failures, 0, "a success resets the count");
  assert.equal(p.status().state, "polling");

  const slow = await fakeTelegram(); t.after(() => slow.close());
  slow.fail("getUpdates", 429, "Too Many Requests: retry after 1", 1, { parameters: { retry_after: 1 } });
  const q = poller(slow, await tempDir(t, "tg-429-"));
  q.p.start(); t.after(() => q.p.stop());
  await until(() => q.p.status().state === "backoff");
  assert.equal(q.p.status().retryInMs, 1000);

  const busy = await fakeTelegram(); t.after(() => busy.close());
  busy.fail("getUpdates", 409, "Conflict: terminated by other getUpdates request", 1);
  const c = poller(busy, await tempDir(t, "tg-409-"));
  c.p.start(); t.after(() => c.p.stop());
  await until(() => c.p.status().state === "conflict");
  assert.equal(c.p.status().retryInMs, 200, "a conflict waits the longest backoff");
});

test("telegram poller: a handler that throws doesn't stop polling or redeliver forever", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-throw-");
  let calls = 0;
  const { p, logs } = poller(fake, dir, { onUpdate: async () => { calls++; throw new Error(`boom with ${fake.token}`); } });
  p.start(); t.after(() => p.stop());
  await until(() => fake.open() === 1);
  fake.push(text("x"));
  fake.push(text("y"));
  await until(async () => (await p.backlog()).failed === 2, "both set aside after their tries");
  assert.equal(calls, 2 * MAX_TRIES, "each update is tried MAX_TRIES times, then set aside; neither blocks forever");
  assert.ok(fake.open() <= 1, "polling goes on");
  assert.ok(logs.some(l => l.includes("failed (try 1)")));
  assert.ok(logs.every(l => !l.includes(fake.token)), "the token is cut out of logs");
});

test("telegram api: a network error, a timeout and an API error never carry the token", async t => {
  const token = "5555:secret-token-never-shown";
  // Network error: nothing listens on this port; fetch's own message names the URL.
  const leaky: typeof fetch = async input => { throw new TypeError(`fetch failed for ${String(input)}`); };
  const lines: string[] = [];
  for (const api of [telegramApi({ token, base: "http://127.0.0.1:9", timeoutMs: 500 }), telegramApi({ token, fetch: leaky })]) {
    const error = await api.getMe().then(() => null, (e: unknown) => e);
    assert.ok(error instanceof TelegramError);
    lines.push(error.message, String(error), JSON.stringify(error), String(error.stack));
  }
  const fake = await fakeTelegram({ token }); t.after(() => fake.close());
  fake.fail("sendMessage", 400, `Bad Request: chat not found for bot${token}`);
  const error = await telegramApi({ token, base: fake.base }).sendMessage(1, "hi").then(() => null, (e: unknown) => e);
  assert.ok(error instanceof TelegramError);
  lines.push(error.message, String(error.stack));
  // And through the poller's status and log.
  const logs: string[] = [];
  const leakDir = await tempDir(t, "tg-leak-");
  const p = new TelegramPoller({ token: async () => token, offsetFile: join(leakDir, "o.json"), journalFile: join(leakDir, "j.json"), timeoutS: 1, backoff: { min: 50, max: 50 }, api: tk => telegramApi({ token: tk, fetch: leaky }), onUpdate: async () => {}, log: l => logs.push(l) });
  p.start();
  await until(() => p.status().state === "backoff");
  await p.stop();
  lines.push(...logs, JSON.stringify(p.status()));
  for (const line of lines) assert.ok(!line.includes(token) && !line.includes("secret-token-never-shown"), `leaked: ${line}`);
});

test("telegram poller: a handler that throws once still delivers the message exactly once, across a restart", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-journal-");
  // First run: the handler throws on its first try; the worker stops before the retry (a crash or a restart).
  let threw = 0;
  const a = poller(fake, dir, { onUpdate: async () => { threw++; throw new Error("the Assistant isn't up yet"); }, backoff: { min: 60_000, max: 60_000 } });
  a.p.start();
  await until(() => fake.open() === 1);
  fake.push(text("keep me"));
  await until(() => threw === 1, "the first try");
  await until(async () => JSON.parse(await readFile(join(dir, "offset.json"), "utf8").catch(() => "{}")).offset !== undefined, "the offset moved");
  await a.p.stop();
  const journal = JSON.parse(await readFile(join(dir, "inbox.json"), "utf8"));
  assert.equal(journal.entries.length, 1, "the message waits in the journal");
  assert.ok(!JSON.stringify(journal).includes(fake.token), "the journal never holds the token");
  // Second run: Telegram has nothing new (the offset moved), the journal replays it once.
  const b = poller(fake, dir);
  b.p.start(); t.after(() => b.p.stop());
  await until(() => b.got.length === 1, "the replay");
  assert.equal(b.got[0].message?.text, "keep me");
  await until(() => fake.open() === 1);
  fake.push(text("then this"));
  await until(() => b.got.length === 2);
  assert.deepEqual(b.got.map(u => u.message?.text), ["keep me", "then this"], "once each, in order");
  assert.equal((await b.p.backlog()).pending, 0);
});

test("telegram poller: an update Telegram sends twice or late is handled once", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const dir = await tempDir(t, "tg-dupe-");
  const { p, got } = poller(fake, dir);
  p.start(); t.after(() => p.stop());
  await until(() => fake.open() === 1);
  const first = fake.push(text("one"));
  await until(() => got.length === 1);
  // The offset file is lost (a crash right before saving it): Telegram sends the same update again, with a new one.
  await writeFile(join(dir, "offset.json"), "{}");
  await p.stop();
  const again = poller(fake, dir);
  again.p.start(); t.after(() => again.p.stop());
  await until(() => fake.open() === 1);
  fake.push({ ...first });
  fake.push(text("two"));
  await until(() => again.got.length === 1);
  await until(() => fake.open() === 1);
  assert.deepEqual(again.got.map(u => u.message?.text), ["two"], "the repeat is recognised by its update_id");
});

test("backoff: doubles from the minimum to the cap", () => {
  assert.deepEqual([1, 2, 3, 4, 10].map(f => backoffMs(f, { min: 1000, max: 8000, random: () => 1 })), [1000, 2000, 4000, 8000, 8000]);
  assert.equal(backoffMs(3, { min: 1000, max: 8000, random: () => 0 }), 1000, "never under the minimum");
});
