import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeFileAtomic } from "./atomic-write";
import { backoffMs, channelInput, type ChannelItem, type ChannelTarget } from "../shared/channel";
import { UnreadableVoice, type VoiceResult } from "./telegram-voice";
import type { InboundMessage, InboundPress } from "./telegram";
import { TelegramError, withRetries, type SendOptions, type TelegramApi } from "./telegram-api";
import { botText } from "./telegram-text";

/**
 * A paired developer's messages, into Follow-up (docs/channels.md#inbound): collected, transcribed, routed, delivered
 * once.
 *
 * - **A stream of thoughts is one input.** A lone message (none in the `quietMs` before it) goes after `firstMs`
 *   (3 s). One that follows another within `quietMs` makes it a stream: they collect until it's been quiet for
 *   `quietMs`, and while a voice note is still being transcribed; then they go as ONE message, so the receiver answers
 *   once. `/send` sends what's collected now.
 * - **Acks.** Each message gets a reaction as soon as it's saved (eyes), a voice note writing-hand while it's transcribed, and thumbs-up
 *   once its batch is delivered, never before. A reaction that fails on the network goes again (backoff), and only the
 *   latest one for a message is sent. The reactions setting turns them off. A voice note's transcript comes back as a
 *   reply under it.
 * - **Commands and presses happen once (invariant 1021).** `/send`, `/to`, `/start` and a button press are marked
 *   handled before they run: a replay or a retry never runs one twice, and none is ever delivered as a message.
 * - **Routing.** To the Assistant by default. A reply to a message that's about a workspace (the bot's own messages
 *   and echoes are remembered with their target) goes to that workspace's agent. `/to` picks where messages go from
 *   now on (buttons, or `/to <words>`); `/to assistant` goes back.
 * - **Nothing lost or twice.** Everything is saved to `telegram/inbound.json` before the update leaves the poller's
 *   journal: the items, each chat's target, the update ids already handled, frozen batches and the keys of delivered
 *   ones. A batch is frozen before its first try and goes again unchanged under the same key; the receiver's queue
 *   takes each key once. The state is per bot. A restart resumes transcriptions, timers and frozen batches.
 */

export type DeliverTarget = ChannelTarget;
export type TargetChoice = { agentId: string; label: string };

export type InboundOptions = {
  directory: string;
  /** The Bot API with the kept token, or null when not connected. */
  withApi: <T>(fn: (api: TelegramApi) => Promise<T>) => Promise<T | null>;
  /** A voice note's file to text (download + `server/telegram-voice.ts`). Throws `UnreadableVoice` for a bad file. */
  transcribe: (fileId: string) => Promise<VoiceResult>;
  /** One batch to its target, idempotent by `key`. */
  deliver: (target: DeliverTarget, text: string, key: string) => Promise<void>;
  /** Where `/to` can send: live workspaces' main agents, best match first. */
  targets: (query?: string) => Promise<TargetChoice[]>;
  /** The connected bot's id: update and message ids are per bot, so the state is too (a new bot starts clean). */
  bot?: () => Promise<string | null>;
  /** Writes inbound.json (tests fail it); atomic by default. */
  write?: (path: string, text: string) => Promise<void>;
  /** The hook every outgoing text passes through (docs/channels.md#outbound): the worker's redaction setting. Null drops it. */
  filter?: (text: string) => string | null | Promise<string | null>;
  /** Whether messages get reactions (the setting); on when not given. */
  reactions?: () => Promise<boolean>;
  quietMs?: number;
  /** How soon a lone message goes (no other one in the `quietMs` before it). */
  firstMs?: number;
  /** The first wait before a failed delivery goes again (doubling to a minute). */
  retryMs?: number;
  now?: () => number;
  log?: (line: string) => void;
};

type Item = ChannelItem & {
  updateId: number; messageId: number; state: "ready" | "transcribing" | "unreadable" | "failed"; target: ChannelTarget;
  /** A voice note: its file, failed tries, whether its transcript is in (`text`) and whether it was echoed back. */
  fileId?: string; tries?: number; heard?: boolean; echoed?: boolean; echoTries?: number;
};
/** A batch as it was first tried: a retry sends the same items under the same key. */
type Batch = { key: string; target: ChannelTarget; items: Item[]; name: string };
/** `lastAt`: the latest message's arrival; `prevAt`: the one before it (a stream, when they're close). */
type Chat = { chatId: number; name: string; items: Item[]; to: ChannelTarget | null; lastAt: number; prevAt?: number; batches?: Batch[] };
type Thread = { chatId: number; messageId: number; target: ChannelTarget };
type Sent = { key: string; chatId: number; messageId: number };
type State = { version: 1; bot?: string | null; chats: Chat[]; seen: number[]; delivered: string[]; threads: Thread[]; sent: Sent[] };
/** What an agent's send did (telegram_send): sent (or already sent under that key), or dropped by the filter. */
export type ReplyResult = { sent: boolean; messageId: number | null; duplicate?: true; filtered?: true; plain?: true };

export const QUIET_MS = 30_000;
export const FIRST_MS = 3_000;
const SEEN_KEPT = 1000;
const DELIVERED_KEPT = 200;
const THREADS_KEPT = 500;
const SENT_KEPT = 500;
const untag = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");
const VOICE_TRIES = 4;
const ECHO_MAX = 3_500;
const ACK = { received: "👀", transcribing: "✍", delivered: "👍" } as const;
const ASSISTANT: ChannelTarget = { kind: "assistant" };
const sameTarget = (a: ChannelTarget, b: ChannelTarget) => a.kind === b.kind && (a.kind === "assistant" || a.agentId === (b as { agentId: string }).agentId);
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export class TelegramInbound {
  private state: State | null = null;
  private lock: Promise<unknown> = Promise.resolve();
  private timers = new Map<number, ReturnType<typeof setTimeout>>();
  /** A failed delivery's retry: its own timer, so a new message's quiet time never pushes it back. */
  private retries = new Map<number, ReturnType<typeof setTimeout>>();
  private pumping: Promise<void> | null = null;
  private stopped = false;
  private failures = new Map<number, number>();
  private flushing = new Map<number, Promise<unknown>>();
  private readonly retryMs: number;
  private readonly now: () => number;
  private readonly quietMs: number;
  private readonly firstMs: number;
  /** The reaction each message should end with, and whether a send of it is running (latest wins, see react). */
  private marks = new Map<string, { emoji: string | null; running: boolean }>();
  constructor(private readonly o: InboundOptions) {
    this.now = o.now ?? Date.now;
    this.quietMs = o.quietMs ?? QUIET_MS;
    this.firstMs = Math.min(o.firstMs ?? FIRST_MS, this.quietMs);
    this.retryMs = o.retryMs ?? 5_000;
  }

  /** Resume after a start: transcriptions in flight and every chat's timer. */
  async start(): Promise<void> {
    const s = await this.read();
    for (const chat of s.chats) { if (chat.batches?.length) void this.flush(chat.chatId, false); else this.schedule(chat.chatId); }
    this.pump();
  }

  stop(): void {
    this.stopped = true;
    for (const timer of [...this.timers.values(), ...this.retries.values()]) clearTimeout(timer);
    this.timers.clear();
    this.retries.clear();
  }

  /** A paired developer's message (the poller's journal: a throw retries it, so everything is saved first). */
  async message(m: InboundMessage): Promise<void> {
    const text = (m.message.text ?? m.message.caption ?? "").trim();
    const voice = m.message.voice;
    const fresh = await this.locked(async () => {
      const s = await this.current();
      if (s.seen.includes(m.updateId)) return null;
      s.seen = [...s.seen, m.updateId].slice(-SEEN_KEPT);
      // A command is handled once (invariant 1021): saved as seen before it runs (see once).
      if (!voice && text.startsWith("/")) { await this.save(); return { kind: "command" as const, text }; }
      const chat = this.chat(s, m.chatId, m.name);
      if (!voice && !text) { await this.save(); return { kind: "unsupported" as const }; }
      const reply = m.message.reply_to_message?.message_id;
      const target = (reply ? s.threads.find(t => t.chatId === m.chatId && t.messageId === reply)?.target : null) ?? chat.to ?? ASSISTANT;
      chat.items.push(voice
        ? { updateId: m.updateId, messageId: m.messageId, at: m.at, kind: "voice", text: "", state: "transcribing", fileId: voice.file_id, seconds: voice.duration, target }
        : { updateId: m.updateId, messageId: m.messageId, at: m.at, kind: "text", text, state: "ready", target });
      chat.prevAt = chat.lastAt;
      chat.lastAt = this.now();
      await this.save();
      return { kind: "item" as const, voice: !!voice };
    });
    if (!fresh) return;
    if (fresh.kind === "command") { await this.once(m.updateId, () => this.command(m.chatId, fresh.text)); return; }
    if (fresh.kind === "unsupported") { await this.send(m.chatId, "Only text and voice notes reach Follow-up for now."); return; }
    void this.react(m.chatId, m.messageId, fresh.voice ? ACK.transcribing : ACK.received);
    if (fresh.voice) this.pump();
    this.schedule(m.chatId);
  }

  /** A button under the bot's messages (the `/to` picker). */
  async press(p: InboundPress): Promise<void> {
    // Handled once (invariant 1021): marked before it runs, so a replay or a retry never routes twice.
    const fresh = await this.locked(async () => {
      const s = await this.current();
      if (s.seen.includes(p.updateId)) return false;
      s.seen = [...s.seen, p.updateId].slice(-SEEN_KEPT);
      await this.save();
      return true;
    });
    if (!fresh) return;
    await this.once(p.updateId, async () => {
      await this.o.withApi(api => api.answerCallbackQuery(p.id)).catch(() => undefined);
      if (p.data.startsWith("to:")) await this.route(p.chatId, p.name, p.data.slice(3));
    });
  }

  /**
   * A command or a press, already saved as seen: a crash part way never runs it again. One that throws (Paseo
   * restarting, say) did nothing that counts, so it's unmarked and the poller's retry runs it.
   */
  private async once(updateId: number, run: () => Promise<void>): Promise<void> {
    try { await run(); } catch (error) {
      await this.locked(async () => { const s = await this.current(); s.seen = s.seen.filter(id => id !== updateId); await this.save(); });
      throw error;
    }
  }

  /**
   * An agent's message to the developer (telegram_send, docs/channels.md#outbound): HTML, through the filter hook, at
   * most once per `key` (a repeated call returns the first send). A reply to it goes back to `target`. Telegram
   * refusing the HTML sends the same words as plain text instead. A failed send throws, so the caller can try again.
   */
  async reply(chatId: number, text: string, key: string, target: ChannelTarget): Promise<ReplyResult> {
    return this.locked(async () => {
      const s = await this.current();
      const done = s.sent.find(x => x.key === key);
      if (done) return { sent: true, messageId: done.messageId, duplicate: true as const };
      const kept = this.o.filter ? await this.o.filter(text) : text;
      if (kept === null) return { sent: false, messageId: null, filtered: true as const };
      const once = (body: string, html: boolean) => this.o.withApi(api => api.sendMessage(chatId, body, { ...(html ? { parse_mode: "HTML" as const } : {}), link_preview_options: { is_disabled: true } }));
      let plain = false;
      let message;
      try { message = await once(kept, true); } catch (error) {
        if (!(error instanceof TelegramError) || error.status !== 400 || !/parse entities/i.test(error.description)) throw error;
        plain = true; message = await once(untag(kept), false);
      }
      if (!message) throw new Error("Telegram isn't connected.");
      s.sent = [...s.sent, { key, chatId, messageId: message.message_id }].slice(-SENT_KEPT);
      s.threads = [...s.threads.filter(t => !(t.chatId === chatId && t.messageId === message.message_id)), { chatId, messageId: message.message_id, target }].slice(-THREADS_KEPT);
      await this.save();
      return { sent: true, messageId: message.message_id, ...(plain ? { plain: true as const } : {}) };
    });
  }

  /** The chat the developer wrote from last (where a reply goes by default), or null before any message. */
  async lastChat(): Promise<number | null> {
    const s = await this.read();
    return [...s.chats].sort((a, b) => b.lastAt - a.lastAt)[0]?.chatId ?? null;
  }

  /** Remember that a message the bot sent is about `target`: a reply to it goes there. */
  async noteThread(chatId: number, messageId: number, target: ChannelTarget): Promise<void> {
    await this.locked(async () => {
      const s = await this.current();
      s.threads = [...s.threads.filter(t => !(t.chatId === chatId && t.messageId === messageId)), { chatId, messageId, target }].slice(-THREADS_KEPT);
      await this.save();
    });
  }

  /** What's collected and waiting, per chat (status and tests). */
  async pending(): Promise<{ chatId: number; items: number; transcribing: number; to: string }[]> {
    const s = await this.read();
    return s.chats.map(c => ({ chatId: c.chatId, items: c.items.length + (c.batches ?? []).reduce((n, b) => n + b.items.length, 0), transcribing: c.items.filter(i => i.state === "transcribing").length, to: c.to?.kind === "agent" ? c.to.label : "Assistant" }));
  }

  private async command(chatId: number, text: string): Promise<void> {
    const [word, ...rest] = text.slice(1).split(/\s+/);
    const verb = word.replace(/@\w+$/, "").toLowerCase();
    const arg = rest.join(" ").trim();
    if (verb === "send") { await this.flush(chatId, true); return; }
    if (verb === "start") { await this.send(chatId, botText.alreadyPaired); return; }
    if (verb === "to") {
      if (arg) { await this.route(chatId, null, arg); return; }
      const choices = (await this.o.targets()).slice(0, 8);
      // A button's label is outgoing text too: it passes the filter hook (redaction), and one it drops isn't offered.
      const labels = await Promise.all(choices.map(async c => this.o.filter ? await this.o.filter(c.label) : c.label));
      const keyboard = [[{ text: "Assistant", callback_data: "to:assistant" }], ...choices.flatMap((c, i) => labels[i] === null ? [] : [[{ text: labels[i]!.slice(0, 60), callback_data: `to:${c.agentId}` }]])];
      await this.send(chatId, "Where should your messages go?", { reply_markup: { inline_keyboard: keyboard } });
      return;
    }
    await this.send(chatId, "Write or send voice notes: they go to your Assistant once you pause. /to picks a workspace instead, /send sends now.");
  }

  /** `/to <words>`, a picker button, or `assistant`. */
  private async route(chatId: number, name: string | null, choice: string): Promise<void> {
    let target: ChannelTarget = ASSISTANT;
    if (choice.toLowerCase() !== "assistant") {
      // A picker button carries the agent id, which a name search never finds: match it exactly first.
      const hit = (await this.o.targets()).find(c => c.agentId === choice) ?? (await this.o.targets(choice))[0];
      if (!hit) { await this.send(chatId, "No workspace matches that. /to shows them."); return; }
      target = { kind: "agent", agentId: hit.agentId, label: hit.label };
    }
    await this.locked(async () => { const s = await this.read(); this.chat(s, chatId, name ?? "").to = target.kind === "assistant" ? null : target; await this.save(); });
    const sent = await this.send(chatId, target.kind === "assistant" ? "Messages go to your Assistant." : `Messages go to ${escape(target.label)} now. /to assistant goes back.`);
    if (sent && target.kind === "agent") await this.noteThread(chatId, sent, target);
  }

  /** Transcribe waiting voice notes, one at a time, in arrival order. */
  private pump(): void {
    if (this.pumping || this.stopped) return;
    this.pumping = (async () => {
      for (;;) {
        if (this.stopped) return;
        const s = await this.read();
        const chat = s.chats.find(c => c.items.some(i => i.state === "transcribing"));
        const item = chat?.items.find(i => i.state === "transcribing");
        if (!chat || !item) return;
        // The note stays "transcribing" (so no batch is sent without it) until its echo and ack are out: its thumbs-up from
        // the delivery must be the last reaction it gets. `heard` keeps a transcript across a restart.
        let echo: string | null = null;
        let settled: Item["state"] = "ready";
        if (item.heard === undefined) {
          try {
            const voice = await this.o.transcribe(item.fileId!);
            await this.locked(async () => { item.text = voice.text; item.seconds = voice.seconds; item.heard = !!voice.text; await this.save(); });
          } catch (error) {
            const unreadable = error instanceof UnreadableVoice;
            const tries = (item.tries ?? 0) + 1;
            this.o.log?.(`telegram: voice note ${item.updateId}: ${String((error as Error)?.message ?? error)}`);
            if (!unreadable && tries < VOICE_TRIES) {
              await this.locked(async () => { item.tries = tries; await this.save(); });
              await new Promise(resolve => setTimeout(resolve, backoffMs(tries, { min: 2_000, max: 30_000 })));
              continue;
            }
            settled = unreadable ? "unreadable" : "failed";
            echo = unreadable ? "Couldn't read that voice note. Send it again, or write it." : `Couldn't transcribe that voice note: ${escape(String((error as Error)?.message ?? error).slice(0, 160))}`;
          }
        }
        if (!echo) {
          // Telegram takes 4096 characters: a long note's echo shows its start (the whole text goes in the batch).
          if (item.heard) echo = `<blockquote expandable>${escape(item.text.length > ECHO_MAX ? `${item.text.slice(0, ECHO_MAX)}…` : item.text)}</blockquote>`;
          else { settled = "unreadable"; echo = "Nothing to hear in that voice note."; }
        }
        if (!item.echoed) {
          const sent = await this.send(chat.chatId, echo, { reply_to_message_id: item.messageId });
          if (sent) await this.noteThread(chat.chatId, sent, item.target);
          else if (settled !== "ready" && (item.echoTries ?? 0) + 1 < VOICE_TRIES) {
            // A note that won't be delivered is only ever answered here: the developer must hear about it, so a
            // failed answer goes again (a transcript's echo is a courtesy: its words go in the batch anyway).
            const echoTries = (item.echoTries ?? 0) + 1;
            await this.locked(async () => { item.echoTries = echoTries; await this.save(); });
            await new Promise(resolve => setTimeout(resolve, backoffMs(echoTries, { min: 2_000, max: 30_000 })));
            continue;
          }
        }
        await this.react(chat.chatId, item.messageId, settled === "ready" ? ACK.received : null);
        await this.locked(async () => { item.echoed = true; item.state = settled; await this.save(); });
        this.schedule(chat.chatId);
      }
    })().catch(error => this.o.log?.(`telegram: transcribing stopped: ${String((error as Error)?.message ?? error)}`)).finally(() => { this.pumping = null; });
  }

  /** The chat's timer: deliver once it's been quiet for `quietMs` (or now, if it already has). */
  private schedule(chatId: number, delayMs?: number): void {
    if (this.stopped) return;
    const chat = this.state?.chats.find(c => c.chatId === chatId);
    if (!chat?.items.length) return;
    const old = this.timers.get(chatId);
    if (old) clearTimeout(old);
    const wait = delayMs ?? Math.max(0, chat.lastAt + this.waitFor(chat) - this.now());
    const timer = setTimeout(() => { this.timers.delete(chatId); void this.flush(chatId, false); }, wait);
    (timer as { unref?: () => void }).unref?.();
    this.timers.set(chatId, timer);
  }

  /**
   * Deliver what's collected: consecutive items to the same target as one message. Waits while a voice note is being
   * transcribed (its text belongs in the batch); `now` (from `/send`) doesn't wait for the quiet time.
   */
  private flush(chatId: number, now: boolean): Promise<void> {
    // One flush per chat at a time: a timer and a finished transcription can ask together, and the second must see
    // what the first delivered, never build the same batch again.
    const run = (this.flushing.get(chatId) ?? Promise.resolve()).then(() => this.flushOnce(chatId, now));
    // A failed save must not strand the messages until the next one arrives: it goes again like a failed delivery.
    const kept = run.catch(error => { this.o.log?.(`telegram: flush failed: ${String((error as Error)?.message ?? error)}`); this.retry(chatId); });
    this.flushing.set(chatId, kept);
    void kept.finally(() => { if (this.flushing.get(chatId) === kept) this.flushing.delete(chatId); });
    return run;
  }

  private async flushOnce(chatId: number, now: boolean): Promise<void> {
    const plan = await this.locked(async () => {
      const s = await this.current();
      const chat = s.chats.find(c => c.chatId === chatId);
      if (!chat) return { batches: [] as Batch[], early: false };
      const transcribing = chat.items.some(i => i.state === "transcribing");
      const due = now || this.now() >= chat.lastAt + this.waitFor(chat);
      if (chat.items.length && !transcribing && due) {
        // Freeze the batches before their first try, saved: a retry sends the same items under the same key, and
        // messages that arrive meanwhile form the next batch (never a new key for words that may have gone already).
        const ready = chat.items.filter(i => i.state === "ready"); // unreadable and failed notes were answered already
        const out: Batch[] = [];
        for (const item of ready) {
          const last = out[out.length - 1];
          if (last && sameTarget(last.target, item.target)) last.items.push(item);
          else out.push({ target: item.target, items: [item], key: "", name: chat.name });
        }
        for (const b of out) b.key = `telegram:${s.bot ?? "bot"}:${chatId}:${b.items[0].updateId}-${b.items[b.items.length - 1].updateId}`;
        chat.batches = [...(chat.batches ?? []), ...out];
        chat.items = [];
        await this.save();
      }
      return { batches: [...(chat.batches ?? [])], early: chat.items.length > 0 && !transcribing && !due };
    });
    for (const batch of plan.batches) {
      if (!(await this.read()).delivered.includes(batch.key)) {
        try {
          await this.o.deliver(batch.target, channelInput({ channel: "telegram", name: batch.name, items: batch.items }), batch.key);
        } catch (error) {
          this.o.log?.(`telegram: delivering ${batch.key} failed: ${String((error as Error)?.message ?? error)}`);
          this.retry(chatId);
          if (plan.early) this.schedule(chatId);
          return;
        }
      }
      await this.locked(async () => {
        const st = await this.read();
        st.delivered = [...st.delivered.filter(k => k !== batch.key), batch.key].slice(-DELIVERED_KEPT);
        const chat = st.chats.find(c => c.chatId === chatId);
        if (chat) chat.batches = (chat.batches ?? []).filter(b => b.key !== batch.key);
        await this.save();
      });
      for (const item of batch.items) await this.react(chatId, item.messageId, ACK.delivered);
    }
    this.failures.delete(chatId);
    if (plan.early) this.schedule(chatId);
  }

  /** A lone message waits `firstMs`; a stream (a message within `quietMs` of the one before) waits `quietMs`. */
  private waitFor(chat: Chat): number {
    const lone = chat.items.length <= 1 && chat.lastAt - (chat.prevAt ?? 0) >= this.quietMs;
    return lone ? this.firstMs : this.quietMs;
  }

  /** A failed delivery goes again soon, on its own timer: the frozen batches first, new messages after their quiet. */
  private retry(chatId: number): void {
    if (this.stopped) return;
    const failures = (this.failures.get(chatId) ?? 0) + 1;
    this.failures.set(chatId, failures);
    const old = this.retries.get(chatId);
    if (old) clearTimeout(old);
    const timer = setTimeout(() => { this.retries.delete(chatId); void this.flush(chatId, false); }, backoffMs(failures, { min: this.retryMs, max: 60_000 }));
    (timer as { unref?: () => void }).unref?.();
    this.retries.set(chatId, timer);
  }

  private chat(s: State, chatId: number, name: string): Chat {
    let chat = s.chats.find(c => c.chatId === chatId);
    if (!chat) { chat = { chatId, name, items: [], to: null, lastAt: 0 }; s.chats.push(chat); }
    if (name) chat.name = name;
    return chat;
  }

  /** Send through the filter hook; the sent message's id, or null (dropped, not connected or failed). */
  private async send(chatId: number, text: string, options: SendOptions = {}): Promise<number | null> {
    const kept = this.o.filter ? await this.o.filter(text) : text;
    if (kept === null) return null;
    try {
      const sent = await this.o.withApi(api => api.sendMessage(chatId, kept, { parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...options }));
      return sent?.message_id ?? null;
    } catch (error) { this.o.log?.(`telegram: sending failed: ${String((error as Error)?.message ?? error)}`); return null; }
  }

  /**
   * A message's reaction (unless the setting is off). It never holds up the caller: a send that fails on the network
   * goes again with backoff, and only the latest reaction asked for a message is sent (a thumbs-up is never undone by a late
   * eyes). The latest is recorded before anything is awaited, and the setting is read before every attempt: turned off,
   * nothing more is sent. Resolves once this one is sent or given up (tests wait on it).
   */
  private async react(chatId: number, messageId: number, emoji: string | null): Promise<void> {
    const id = `${chatId}:${messageId}`;
    const mark = this.marks.get(id);
    if (mark) { mark.emoji = emoji; if (mark.running) return; }
    const m = mark ?? { emoji, running: false };
    this.marks.set(id, m);
    m.running = true;
    try {
      for (;;) {
        let off = false;
        const want = m.emoji;
        try {
          await withRetries(async () => {
            if (this.o.reactions && !await this.o.reactions().catch(() => true)) { off = true; return null; }
            return m.emoji === want ? this.o.withApi(api => api.setMessageReaction(chatId, messageId, want)) : null;
          }, { stopped: () => this.stopped || m.emoji !== want });
        } catch (error) { this.o.log?.(`telegram: reaction failed: ${String((error as Error)?.message ?? error)}`); }
        if (off || this.stopped || m.emoji === want) break;
      }
    } finally {
      m.running = false;
      this.marks.delete(id);
    }
  }

  /** One change at a time. A change that throws (a failed save) leaves nothing behind in memory: the next read is
   *  what's on disk, so an update id is never kept as handled when its save didn't land. */
  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn).catch(error => { this.state = null; throw error; });
    this.lock = run.catch(() => undefined);
    return run;
  }
  private async read(): Promise<State> {
    if (this.state) return this.state;
    try {
      const s = JSON.parse(await readFile(join(this.o.directory, "inbound.json"), "utf8")) as State;
      if (s?.version === 1 && Array.isArray(s.chats)) { this.state = { ...s, seen: s.seen ?? [], delivered: s.delivered ?? [], threads: s.threads ?? [], sent: s.sent ?? [] }; return this.state; }
    } catch { /* none yet */ }
    this.state = { version: 1, chats: [], seen: [], delivered: [], threads: [], sent: [] };
    return this.state;
  }
  /** The state for this bot (every write of a bot-scoped field goes through it, so the state is stamped with its bot
   *  before the first such write): another bot's update and message ids mean nothing here, so its seen ids, threads,
   *  delivered keys and sent messages go (collected items stay: they're the developer's words, still to be delivered). */
  private async current(): Promise<State> {
    const s = await this.read();
    const bot = this.o.bot ? await this.o.bot().catch(() => null) : null;
    if (bot !== null && (s.bot ?? null) !== bot) { s.seen = []; s.threads = []; s.delivered = []; s.sent = []; s.bot = bot; }
    return s;
  }
  private async save(): Promise<void> {
    // After stop the next worker owns inbound.json: a late save from this one would overwrite its state.
    if (this.stopped) throw new Error("Telegram inbound stopped.");
    const path = join(this.o.directory, "inbound.json");
    const text = JSON.stringify(this.state);
    if (this.o.write) await this.o.write(path, text); else await writeFileAtomic(path, text, { mkdir: true });
  }
}
