import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TelegramChannel } from "../server/telegram";
import { TelegramInbound, type InboundOptions } from "../server/telegram-inbound";
import { TelegramError, withRetries } from "../server/telegram-api";
import { DecoderPool, transcribeVoice } from "../server/telegram-voice";
import type { ChannelTarget } from "../shared/channel";
import { channelReplyInstruction } from "../shared/agent-text.mjs";
import { fakeEngine } from "./support/fake-dictation";
import { fakeTelegram, type FakeTelegram } from "./support/fake-telegram";
import { oggOpus } from "./support/ogg";
import { tempDir } from "./support/store-temp-dir";
import { until } from "./support/until";

const DANA = 7001;
let nextMessage = 100;
const from = { id: DANA, is_bot: false, first_name: "Dana" };
const text = (body: string, extra: Record<string, unknown> = {}) => ({ message: { message_id: nextMessage++, date: 1_700_000_000, chat: { id: DANA, type: "private" as const }, from, text: body, ...extra } });
const voice = (fileId: string, duration = 30) => ({ message: { message_id: nextMessage++, date: 1_700_000_000, chat: { id: DANA, type: "private" as const }, from, voice: { file_id: fileId, file_unique_id: `u-${fileId}`, duration } } });

type Delivered = { target: ChannelTarget; text: string; key: string };

/** A connected, paired channel with the inbound path wired as the worker wires it (fake Bot API, fake engine). */
async function line(t: { after(fn: () => unknown): void }, over: Partial<InboundOptions> & { root?: string; fake?: FakeTelegram } = {}) {
  const fake = over.fake ?? await fakeTelegram();
  if (!over.fake) t.after(() => fake.close());
  const root = over.root ?? await tempDir(t, "tg-in-");
  const secrets = join(root, "secrets");
  await mkdir(join(secrets, "s"), { recursive: true });
  await writeFile(join(secrets, "s", "TELEGRAM_BOT_TOKEN"), fake.token);
  const delivered: Delivered[] = [];
  const engine = fakeEngine({ words: parts => `heard ${parts.length} parts` });
  const pool = new DecoderPool(); t.after(() => pool.close());
  let inbound: TelegramInbound;
  const channel: TelegramChannel = new TelegramChannel({
    directory: join(root, "telegram"), secretsDirectory: secrets, base: fake.base, poll: { timeoutS: 1, backoff: { min: 20, max: 100 } },
    onMessage: m => inbound.message(m), onPress: p => inbound.press(p),
  });
  inbound = new TelegramInbound({
    directory: join(root, "telegram"), quietMs: 150,
    bot: () => channel.botId(), // as the worker wires it: the state and the keys are per bot
    withApi: fn => channel.withApi(api => fn(api)),
    transcribe: async fileId => (await channel.withApi(async api => transcribeVoice(api.download((await api.getFile(fileId)).file_path!), { pool, engine, sleep: async () => {} })))!,
    deliver: async (target, body, key) => { delivered.push({ target, text: body, key }); },
    targets: async query => [{ agentId: "agent-checkout", label: "Fix the acme checkout total" }, { agentId: "agent-docs", label: "Rewrite the acme docs index" }]
      // Like production's targets() (index.server.ts): a query searches names only, never agent ids.
      .filter(c => !query || c.label.toLowerCase().includes(query.toLowerCase())),
    ...over,
  });
  t.after(() => { inbound.stop(); return channel.stop(); });
  await inbound.start();
  channel.start();
  if (!over.root) {
    await channel.connect(join(secrets, "s", "TELEGRAM_BOT_TOKEN"));
    const { pairing } = await channel.pair();
    fake.push(text(pairing!.code));
    await until(async () => (await channel.status()).paired.length === 1, "paired");
    // The "Paired." reply goes out after pairing is saved: wait for it, so it never takes a test's injected failure.
    await until(() => fake.sent.some(m => m.text.startsWith("Paired.")), "the pairing reply");
    fake.sent.length = 0;
  }
  return { fake, root, channel, inbound, delivered, engine };
}

test("inbound: a stream of thoughts (text and voice) is acked one by one and delivered as ONE input", async t => {
  // A quiet time well above a loaded runner's gap between two polled messages (CI split a 150 ms one in two):
  // the batch is what's under test, not the timer.
  const { fake, delivered, channel } = await line(t, { quietMs: 1_000 });
  const a = fake.push(text("ship the checkout fix today"));
  const id = fake.addFile(oggOpus(25));
  const b = fake.push(voice(id, 25));
  const c = fake.push(text("and ping me when it's green"));
  await until(() => delivered.length === 1, "one delivery");
  await new Promise(r => setTimeout(r, 300));
  assert.equal(delivered.length, 1, "one input, not one per message");
  assert.deepEqual(delivered[0].target, { kind: "assistant" });
  assert.equal(delivered[0].text, "Telegram, from Dana (3 messages, 1 voice note):\n\nship the checkout fix today\n\n[voice 0:25] heard 5 parts\n\nand ping me when it's green\n\n" + channelReplyInstruction);
  assert.equal(delivered[0].key, `telegram:${await channel.botId()}:${DANA}:${a.update_id}-${c.update_id}`);
  const ids = [a, b, c].map(u => u.message!.message_id);
  // Each message: an ack as soon as it's saved (✍ for the voice note while it's transcribed), 👍 once delivered.
  assert.deepEqual(fake.reactions.filter(r => r.messageId === ids[0]).map(r => r.emoji), ["👀", "👍"]);
  assert.deepEqual(fake.reactions.filter(r => r.messageId === ids[1]).map(r => r.emoji), ["✍", "👀", "👍"]);
  // The transcript comes back under the voice note.
  const echo = fake.sent.find(m => (m.options as { reply_to_message_id?: number }).reply_to_message_id === ids[1]);
  assert.equal(echo?.text, "<blockquote expandable>heard 5 parts</blockquote>");
  assert.equal((echo?.options as { parse_mode?: string }).parse_mode, "HTML");
});

test("inbound: /to sends to a workspace's agent; a reply to its message goes there too; /to assistant goes back", async t => {
  const { fake, delivered } = await line(t);
  fake.push(text("/to checkout"));
  await until(() => fake.sent.some(m => m.text.startsWith("Messages go to Fix the acme checkout total")));
  const routed = fake.sent.find(m => m.text.startsWith("Messages go to"))!;
  fake.push(text("the total is off by one cent"));
  await until(() => delivered.length === 1);
  assert.deepEqual(delivered[0].target, { kind: "agent", agentId: "agent-checkout", label: "Fix the acme checkout total" });
  fake.push(text("/to assistant"));
  await until(() => fake.sent.some(m => m.text === "Messages go to your Assistant."));
  fake.push(text("what's left today?"));
  await until(() => delivered.length === 2);
  assert.deepEqual(delivered[1].target, { kind: "assistant" });
  // A reply to the bot's message about the checkout workspace goes to its agent, whatever /to says now.
  fake.push(text("also add a test", { reply_to_message: { message_id: routed.message_id, date: 1_700_000_000, chat: { id: DANA, type: "private" } } }));
  await until(() => delivered.length === 3);
  assert.equal(delivered[2].target.kind === "agent" && delivered[2].target.agentId, "agent-checkout");
});

test("inbound: the /to picker's buttons route, and only a paired person's press counts", async t => {
  const { fake, delivered } = await line(t);
  fake.push(text("/to"));
  await until(() => fake.sent.some(m => m.text === "Where should your messages go?"));
  const picker = fake.sent.find(m => m.text === "Where should your messages go?")!;
  const buttons = (picker.options as { reply_markup: { inline_keyboard: { text: string; callback_data: string }[][] } }).reply_markup.inline_keyboard.flat();
  assert.deepEqual(buttons.map(b => b.callback_data), ["to:assistant", "to:agent-checkout", "to:agent-docs"]);
  fake.push({ callback_query: { id: "q1", from: { id: 6666, is_bot: false, first_name: "Mallory" }, message: picker, data: "to:agent-docs" } });
  fake.push({ callback_query: { id: "q2", from, message: picker, data: "to:agent-docs" } });
  await until(() => fake.sent.some(m => m.text.startsWith("Messages go to Rewrite the acme docs index")));
  fake.push(text("tighten the intro"));
  await until(() => delivered.length === 1);
  assert.equal(delivered[0].target.kind === "agent" && delivered[0].target.agentId, "agent-docs");
});

test("inbound: back-to-back long voice notes are each transcribed whole, in order, then sent once", async t => {
  const { fake, delivered } = await line(t, { quietMs: 100 });
  const first = fake.addFile(oggOpus(240)), second = fake.addFile(oggOpus(180));
  fake.push(voice(first, 240));
  fake.push(voice(second, 180));
  await until(() => delivered.length === 1, "one delivery after both", 60_000);
  assert.match(delivered[0].text, /^Telegram, from Dana \(2 messages, 2 voice notes\):\n\n\[voice 4:00\] heard \d+ parts\n\n\[voice 3:00\] heard \d+ parts\n\nAnswer on Telegram with telegram_send/);
  assert.equal(fake.sent.filter(m => m.text.startsWith("<blockquote expandable>")).length, 2, "each transcript echoed once");
});

test("inbound: an unreadable voice note gets a clear reply, never blocks the batch and leaves nothing pending", async t => {
  const { fake, inbound, delivered, channel } = await line(t);
  const bad = fake.addFile(Buffer.from("definitely not an ogg file"));
  const v = fake.push(voice(bad, 3));
  fake.push(text("and the rest of my thought"));
  await until(() => delivered.length === 1);
  assert.equal(delivered[0].text, "Telegram, from Dana (a message):\n\nand the rest of my thought\n\n" + channelReplyInstruction);
  assert.ok(fake.sent.some(m => m.text.startsWith("Couldn't read that voice note") && (m.options as { reply_to_message_id?: number }).reply_to_message_id === v.message!.message_id));
  assert.deepEqual((await inbound.pending()).map(p => p.items), [0]);
  assert.deepEqual(await channel.poller.backlog(), { pending: 0, failed: 0 }, "nothing stuck in the journal");
});

test("inbound: a restart mid-collect resumes and delivers once; a repeated update counts once", async t => {
  const fake = await fakeTelegram(); t.after(() => fake.close());
  const root = await tempDir(t, "tg-in-restart-");
  const first = await line(t, { fake, root: undefined, quietMs: 60_000 });
  const a = fake.push(text("first thought"));
  await until(async () => (await first.inbound.pending())[0]?.items === 1, "saved");
  // The same update again (Telegram resent it, or the journal replayed it): still one item.
  await first.inbound.message({ channel: "telegram", updateId: a.update_id, chatId: DANA, messageId: a.message!.message_id, userId: DANA, name: "Dana", at: 0, message: a.message! });
  assert.equal((await first.inbound.pending())[0].items, 1);
  first.inbound.stop(); await first.channel.stop();
  const again = await line(t, { fake, root: first.root, quietMs: 50 });
  await until(() => again.delivered.length === 1, "delivered after the restart");
  assert.equal(again.delivered[0].text, "Telegram, from Dana (a message):\n\nfirst thought\n\n" + channelReplyInstruction);
  fake.push(text("/send"));
  await until(() => fake.calls.filter(c => c.method === "getUpdates").length > 3);
  assert.equal(again.delivered.length + first.delivered.length, 1, "never twice");
});

test("inbound: a failed delivery is retried with the same key; /send doesn't wait for the quiet time", async t => {
  let fail = 1;
  const keys: string[] = [];
  const { fake } = await line(t, { quietMs: 60_000, retryMs: 50, deliver: async (_t, _x, key) => { keys.push(key); if (fail-- > 0) throw new Error("the Assistant is restarting"); } });
  fake.push(text("one"));
  fake.push(text("/send"));
  await until(() => keys.length === 2, "retried", 20_000);
  assert.equal(keys[0], keys[1], "the same key, so the receiver takes it once");
});

test("outbound: telegram_send's path sends HTML once per key, and a reply to it goes back to the sender", async t => {
  const { fake, inbound, delivered } = await line(t);
  const agent: ChannelTarget = { kind: "agent", agentId: "agent-checkout", label: "Fix the acme checkout total" };
  const first = await inbound.reply(DANA, "<b>Checks green</b> on the checkout fix", "agent:agent-checkout:green-1", agent);
  assert.equal(first.sent, true);
  const again = await inbound.reply(DANA, "<b>Checks green</b> on the checkout fix", "agent:agent-checkout:green-1", agent);
  assert.deepEqual(again, { sent: true, messageId: first.messageId, duplicate: true });
  assert.equal(fake.sent.length, 1, "a repeated key sends nothing new");
  assert.equal((fake.sent[0].options as { parse_mode?: string }).parse_mode, "HTML");
  fake.push(text("great, merge it after review", { reply_to_message: { message_id: first.messageId, date: 1_700_000_000, chat: { id: DANA, type: "private" } } }));
  await until(() => delivered.length === 1, "the reply delivered");
  assert.deepEqual(delivered[0].target, agent);
  assert.equal(await inbound.lastChat(), DANA);
});

test("outbound: the filter hook can drop a send; HTML Telegram refuses goes as plain words; a failed send throws and retries once", async t => {
  const { fake, inbound } = await line(t, { filter: body => body.includes("drop me") ? null : body });
  const assistant: ChannelTarget = { kind: "assistant" };
  assert.deepEqual(await inbound.reply(DANA, "please drop me", "k-filtered", assistant), { sent: false, messageId: null, filtered: true });
  assert.equal(fake.sent.length, 0);
  fake.fail("sendMessage", 400, "Bad Request: can't parse entities: unclosed tag <b>");
  const plain = await inbound.reply(DANA, "<b>3 &lt; 4 done", "k-plain", assistant);
  assert.equal(plain.plain, true);
  assert.equal(fake.sent.at(-1)?.text, "3 < 4 done");
  assert.equal((fake.sent.at(-1)?.options as { parse_mode?: string }).parse_mode, undefined);
  fake.fail("sendMessage", 502, "Bad Gateway");
  await assert.rejects(inbound.reply(DANA, "the PR merged", "k-retry", assistant));
  const before = fake.sent.length;
  assert.equal((await inbound.reply(DANA, "the PR merged", "k-retry", assistant)).sent, true);
  assert.equal((await inbound.reply(DANA, "the PR merged", "k-retry", assistant)).duplicate, true);
  assert.equal(fake.sent.length, before + 1);
});

test("outbound: the Assistant lists telegram_send directly; any acting agent reaches it through run_action", async () => {
  const { availableTools } = await import("../server/native-tools");
  const { callableTools } = await import("../server/mcp.mjs");
  const listed = (overseer: boolean) => availableTools({ recovery: false, brief: true, root: true, overseer }, { role: null, inbox: true }).map(t => t[0]);
  assert.ok(listed(true).includes("telegram_send"));
  assert.ok(callableTools(false, false, true, false, true).some(t => t[0] === "telegram_send"), "the main agent may run it");
});

test("outbound: the filter is the channel's redaction setting, as the worker wires it (async), on every send", async t => {
  let channel: TelegramChannel | null = null;
  const made = await line(t, { filter: body => channel!.outgoing(body) });
  channel = made.channel;
  await channel.setRedaction({ enable_redaction: true, rules: [{ pattern: "ACME-\\d+", replace: "[issue]" }] });
  await made.inbound.reply(DANA, `ACME-7 merged (${made.fake.token})`, "k-redact", { kind: "assistant" });
  assert.equal(made.fake.sent.at(-1)?.text, "[issue] merged (<token>)");
});

// The worker's own calls, without Telegram (withApi answers null: not connected): what inbound.json keeps and when.
function bare(t: { after(fn: () => unknown): void }, root: string, over: Partial<InboundOptions> = {}) {
  const delivered: { target: ChannelTarget; text: string; key: string }[] = [];
  const inbound = new TelegramInbound({
    directory: join(root, "telegram"), quietMs: 60_000, retryMs: 20,
    withApi: async () => null, transcribe: async () => { throw new Error("no voice here"); },
    deliver: async (target, text, key) => { delivered.push({ target, text, key }); },
    targets: async query => [{ agentId: "agent-checkout", label: "Fix the acme checkout total" }].filter(c => !query || c.label.toLowerCase().includes(query.toLowerCase())),
    ...over,
  });
  t.after(() => inbound.stop());
  return { inbound, delivered };
}
let nextUpdate = 5000;
const said = (body: string, updateId = nextUpdate++) => ({ channel: "telegram" as const, updateId, chatId: DANA, messageId: updateId, userId: DANA, name: "Dana", at: 1_700_000_000_000, message: { message_id: updateId, date: 1_700_000_000, chat: { id: DANA, type: "private" }, from, text: body } as never });

test("inbound: an update whose save failed isn't kept as handled: the poller's retry delivers it", async t => {
  const root = await tempDir(t, "tg-in-unit-");
  let fail = 1;
  const { inbound, delivered } = bare(t, root, { write: async (path, text) => { if (fail-- > 0) throw new Error("disk full"); await mkdir(join(root, "telegram"), { recursive: true }); await writeFile(path, text); } });
  const m = said("ship the checkout fix today");
  await assert.rejects(inbound.message(m), /disk full/);
  await inbound.message(m); // the poller's retry
  await inbound.message(said("/send"));
  await until(() => delivered.length === 1, "one delivery");
  assert.match(delivered[0].text, /ship the checkout fix today/);
});

test("inbound: a failed batch goes again whole under its first key, on its own timer; later messages make the next batch", async t => {
  const root = await tempDir(t, "tg-in-unit-");
  let fail = 1;
  const keys: string[] = [];
  const { inbound } = bare(t, root, { deliver: async (_t, text, key) => { keys.push(`${key} ${text.split("\n\n").slice(1).filter(p => p !== channelReplyInstruction).join("|")}`); if (fail-- > 0) throw new Error("the Assistant is restarting"); } });
  const a = said("first thought");
  await inbound.message(a);
  await inbound.message(said("/send"));
  const b = said("a later thought");
  await inbound.message(b); // during the retry's backoff: must not join the batch or push the retry back
  await until(() => keys.length === 2, "the retry");
  assert.equal(keys[0], keys[1], "the same items under the same key");
  assert.match(keys[0], new RegExp(`:${a.updateId}-${a.updateId} first thought$`));
  assert.deepEqual(await inbound.pending(), [{ chatId: DANA, items: 1, transcribing: 0, to: "Assistant" }], "the later thought waits for its own quiet time");
});

test("inbound: another bot starts clean: its update ids aren't the old bot's, so nothing of it is skipped", async t => {
  const root = await tempDir(t, "tg-in-unit-");
  let bot = "4242";
  const { inbound, delivered } = bare(t, root, { bot: async () => bot });
  await inbound.message(said("to the old bot", 7));
  await inbound.message(said("/send"));
  bot = "9999"; // connected another bot: update ids start over
  await inbound.message(said("to the new bot", 7));
  await inbound.message(said("/send"));
  await until(() => delivered.length === 2, "both delivered");
  assert.deepEqual(delivered.map(d => d.key), ["telegram:4242:7001:7-7", "telegram:9999:7001:7-7"]);
});

test("inbound: a command counts as handled only once it ran: a /to whose lookup failed runs again on the retry", async t => {
  const root = await tempDir(t, "tg-in-unit-");
  let fail = 1;
  const { inbound } = bare(t, root, { targets: async query => { if (fail-- > 0) throw new Error("Paseo is restarting"); return [{ agentId: "agent-checkout", label: "Fix the acme checkout total" }].filter(c => !query || c.label.toLowerCase().includes(query.toLowerCase())); } });
  const m = said("/to checkout");
  await assert.rejects(inbound.message(m), /Paseo is restarting/);
  await inbound.message(m); // the poller's retry
  await inbound.message(said("fix the total"));
  assert.deepEqual((await inbound.pending()).map(p => p.to), ["Fix the acme checkout total"]);
});

test("inbound: a long note's transcript echo fits Telegram's 4096 characters; the batch carries every word", async t => {
  const long = Array.from({ length: 1500 }, (_, i) => `word${i}`).join(" ");
  const { fake, delivered } = await line(t, { quietMs: 100, transcribe: async () => ({ text: long, seconds: 600, parts: 20 }) });
  const v = fake.push(voice("long-note", 600));
  await until(() => delivered.length === 1, "one delivery");
  const echo = fake.sent.find(m => (m.options as { reply_to_message_id?: number }).reply_to_message_id === v.message!.message_id);
  assert.ok(echo, "the echo went out (the fake refuses over 4096, like Telegram)");
  assert.ok(echo.text.startsWith("<blockquote expandable>word0 word1"));
  assert.ok(delivered[0].text.includes("word1499"), "the whole transcript is delivered");
});

test("inbound: a reaction that fails on the network goes again (the 👀 isn't lost)", async t => {
  // The delivery waits for the 👀: once a 👍 is asked for, a 👀 still retrying is obsolete and never sent.
  let fake: FakeTelegram | undefined;
  const eyes = () => !!fake?.reactions.some(r => r.emoji === "👀");
  ({ fake } = await line(t, { deliver: async () => { await until(eyes, "the 👀 before the delivery", 15_000); } }));
  fake.fail("setMessageReaction", 502, "Bad Gateway"); // Telegram unreachable for a moment, as on beta.9
  const m = fake.push(text("did you get this?"));
  await until(() => fake.reactions.some(r => r.messageId === m.message!.message_id && r.emoji === "👀"), "the 👀 after a retry", 15_000);
  await until(() => fake.reactions.some(r => r.messageId === m.message!.message_id && r.emoji === "👍"), "then the 👍", 15_000);
  const last = fake.reactions.filter(r => r.messageId === m.message!.message_id).at(-1);
  assert.equal(last?.emoji, "👍", "a late 👀 retry never replaces the 👍");
});

test("inbound: 👍 only once the delivery really went; a failed delivery leaves the 👀", async t => {
  let fail = 2;
  const delivered: string[] = [];
  const thumbsWhileFailing: boolean[] = [];
  let mine = (): (string | null)[] => [];
  const { fake } = await line(t, { retryMs: 300, deliver: async (_t, body) => {
    if (fail-- > 0) { thumbsWhileFailing.push(mine().includes("👍")); throw new Error("the Assistant is restarting"); }
    delivered.push(body);
  } });
  const m = fake.push(text("ship it"));
  mine = () => fake.reactions.filter(r => r.messageId === m.message!.message_id).map(r => r.emoji);
  await until(() => mine().includes("👀"), "👀");
  await until(() => delivered.length === 1, "delivered on a retry", 10_000);
  assert.deepEqual(thumbsWhileFailing, [false, false], "no 👍 while the delivery fails");
  await until(() => mine().includes("👍"), "👍 after it went");
});

test("inbound: with reactions off, the bot sets none", async t => {
  const { fake, delivered } = await line(t, { reactions: async () => false });
  fake.push(text("quietly"));
  await until(() => delivered.length === 1, "delivered");
  await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(fake.reactions, []);
});

test("inbound: a lone message goes within about 3 s; a stream still goes as one input", async t => {
  // Arrival -> delivered with the defaults (firstMs 3 s, quietMs 30 s): before this change a lone message waited 30 s.
  const at = new Map<string, number>();
  const { fake, delivered } = await line(t, { quietMs: undefined, deliver: async (_t, body) => { at.set(body, Date.now()); delivered.push({ target: { kind: "assistant" }, text: body, key: "" }); } });
  const sent = Date.now();
  fake.push(text("is the build green?"));
  await until(() => delivered.length === 1, "the lone message", 10_000);
  const took = [...at.values()][0] - sent;
  console.log(`telegram: lone message arrival -> delivered ${took} ms`);
  assert.ok(took >= 2_500 && took <= 4_500, `about 3 s, took ${took} ms`);
  // A stream (each within quietMs of the one before) waits for the quiet, then goes once.
  const stream = await line(t, { quietMs: 1_000, firstMs: 200 });
  stream.fake.push(text("first thought"));
  stream.fake.push(text("second thought"));
  stream.fake.push(text("third thought"));
  await until(() => stream.delivered.length === 1, "one input", 10_000);
  assert.ok(["first", "second", "third"].every(w => stream.delivered[0].text.includes(`${w} thought`)));
});

test("inbound (1021): a replayed /send, /to or button press runs once; /start answers and is never delivered", async t => {
  const root = await tempDir(t, "tg-in-once-");
  let routed = 0;
  const sent: string[] = [];
  const { inbound, delivered } = bare(t, root, {
    withApi: async fn => fn({ sendMessage: async (_c: number, body: string) => { sent.push(body); return { message_id: 9000 + sent.length }; }, answerCallbackQuery: async () => true, setMessageReaction: async () => true } as never),
    targets: async () => { routed++; return [{ agentId: "agent-checkout", label: "Fix the acme checkout total" }]; },
  });
  await inbound.message(said("ship it"));
  const send = said("/send");
  await inbound.message(send);
  await until(() => delivered.length === 1, "sent");
  await inbound.message(send); // the poller hands it over again
  const to = said("/to checkout");
  await inbound.message(to);
  await inbound.message(to);
  const press = { channel: "telegram" as const, updateId: nextUpdate++, chatId: DANA, messageId: 9001, userId: DANA, name: "Dana", id: "cb-1", data: "to:agent-checkout" };
  await inbound.press(press);
  await inbound.press(press);
  assert.ok(routed > 0);
  assert.equal(sent.filter(m => m.startsWith("Messages go to")).length, 2, "the /to and the press each routed once");
  await inbound.message(said("/start"));
  await inbound.message(said("/send"));
  await new Promise(r => setTimeout(r, 50));
  assert.equal(delivered.length, 1, "nothing more delivered: commands are never messages");
  assert.ok(sent.includes("Already connected. Just write or send a voice note."));
});

test("inbound: the /to picker's button labels pass the redaction filter; a label it drops isn't offered", async t => {
  const { fake } = await line(t, { filter: async (body: string) => body.includes("docs") ? null : body.replace(/acme/gi, "[redacted]") });
  fake.push(text("/to"));
  await until(() => fake.sent.some(m => m.text === "Where should your messages go?"));
  const picker = fake.sent.find(m => m.text === "Where should your messages go?")!;
  const buttons = (picker.options as { reply_markup: { inline_keyboard: { text: string; callback_data: string }[][] } }).reply_markup.inline_keyboard.flat();
  assert.deepEqual(buttons.map(b => [b.text, b.callback_data]), [["Assistant", "to:assistant"], ["Fix the [redacted] checkout total", "to:agent-checkout"]]);
});

// CodeRabbit on #1021 (review 6398113084).
test("telegram api: a 429 waits the retry_after Telegram asked for before trying again", async () => {
  const at: number[] = [];
  await withRetries(async () => { at.push(Date.now()); if (at.length === 1) throw new TelegramError(429, "Too Many Requests", 0.4); return true; }, { minMs: 10 });
  assert.ok(at[1]! - at[0]! >= 390, `retried after ${at[1]! - at[0]!} ms`);
});

test("telegram api: a retry stopped during its wait never calls again", async () => {
  let stop = false, calls = 0;
  await assert.rejects(withRetries(async () => { calls++; setImmediate(() => { stop = true; }); throw new TelegramError(502, "Bad Gateway"); }, { minMs: 100, stopped: () => stop }));
  assert.equal(calls, 1);
});

test("inbound: a slow reactions read for the 👀 never lands it over the 👍", async t => {
  let reads = 0, firstRead = false;
  let fake: FakeTelegram | undefined;
  const thumbs = () => !!fake?.reactions.some(r => r.emoji === "👍");
  const sets = () => fake!.calls.filter(c => c.method === "setMessageReaction").length;
  const line_ = await line(t, { firstMs: 50, reactions: async () => {
    if (++reads === 1) { await until(thumbs, "the 👍 first (never, once fixed)", 2_000).catch(() => {}); firstRead = true; }
    return true;
  } });
  fake = line_.fake;
  const m = fake.push(text("order matters"));
  await until(() => line_.delivered.length === 1, "delivered");
  await until(() => firstRead && sets() >= 1, "the slow read answered and a reaction went", 5_000);
  await until(() => sets() >= 2, "a second reaction (none, once fixed)", 1_000).catch(() => {});
  assert.deepEqual(fake.reactions.filter(r => r.messageId === m.message!.message_id).map(r => r.emoji), ["👍"]);
});

test("inbound: reactions turned off while a 👀 waits to retry: the retry never sends it", async t => {
  let on = true;
  const { fake, delivered } = await line(t, { reactions: async () => on });
  fake.fail("setMessageReaction", 502, "Bad Gateway");
  const m = fake.push(text("quiet now"));
  await until(() => fake.calls.some(c => c.method === "setMessageReaction"), "the first, failed 👀");
  on = false;
  await until(() => delivered.length === 1, "delivered");
  await until(() => fake.calls.filter(c => c.method === "setMessageReaction").length >= 2, "a retry (none, once fixed)", 3_000).catch(() => {});
  assert.deepEqual(fake.reactions.filter(r => r.messageId === m.message!.message_id), [], "no reaction after the setting went off");
});
