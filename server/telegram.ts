import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { runInNewContext } from "node:vm";
import { lstat, readFile, realpath, rm } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { writeFileAtomic } from "./atomic-write";
import { botKey, TelegramPoller } from "./telegram-poller";
import { redact, telegramApi, TELEGRAM_API, withRetries, type TelegramApi, type TgMessage, type TgUpdate } from "./telegram-api";
import { REDACTION_OFF, redactionSchema, type Redaction, type TransportStatus } from "../shared/channel";
import { cacheAge } from "../shared/cache-age";
import { botText } from "./telegram-text";
import { englishText } from "../shared/i18n";

/**
 * The Telegram channel (docs/channels.md#telegram): the bot token Follow-up keeps, pairing, and which messages count.
 *
 * - **The token.** Connect reads an attached secret's file once (Attach Secrets deletes its file after a day) and keeps
 *   a copy at `telegram/token`, mode 0600. It's read by this module and the poller only: never returned, logged,
 *   synced, exported or put in a report. Disconnect deletes it; connecting another bot replaces it and resets pairing.
 * - **Pairing.** Paseo shows a one-time code (10 minutes, five wrong tries over all senders); the developer sends it
 *   to the bot (or opens its `t.me/<bot>?start=<code>` link: Telegram shows only "/start" but sends the code). Only
 *   paired user ids in a private chat are accepted. The bot guides someone pairing (`botText`, server/telegram-text.ts): what to
 *   send, a wrong or an expired code; at most once per chat every `HINT_EVERY_MS`, and only while a code is open or
 *   nobody is paired yet (a bot in use doesn't explain itself to strangers). Everything else is dropped and counted.
 * - **Consumed (invariant 1021).** An update the pairing step handles, whatever came of it, never reaches `onMessage`:
 *   its id is saved as consumed in the same write as its effect, so a replay or a retry of it does nothing, and a
 *   paired person sending the code again (the link paired them; they typed it too) gets "Already connected".
 */

export const TOKEN_FILE = "token";
/** The redaction setting (docs/channels.md#redaction). Kept through disconnect and a bot change: it's the developer's choice, not the bot's. */
export const SETTINGS_FILE = "settings.json";
/** How long one redaction rule may run on one message before the message is dropped (a ReDoS can't stall the worker). */
export const RULE_TIMEOUT_MS = 50;

/** The rules, each in a fresh context with a time limit (V8 interrupts a backtracking regex at the timeout). */
export function redactWithin(text: string, r: Redaction, timeoutMs = RULE_TIMEOUT_MS): string {
  if (!r.enable_redaction) return text;
  return r.rules.reduce((t, rule) => runInNewContext("t.replace(new RegExp(p, f), w)", { t, p: rule.pattern, f: rule.ignoreCase ? "gi" : "g", w: rule.replace }, { timeout: timeoutMs }) as string, text);
}
const PAIRING_FILE = "pairing.json";
const OFFSET_FILE = "offset.json";
const JOURNAL_FILE = "inbox.json";
export const CODE_TTL_MS = 10 * 60_000;
export const CODE_TRIES = 5;
/** A guiding reply to one unpaired chat goes at most this often (a stranger can't make the bot talk). */
export const HINT_EVERY_MS = 5 * 60_000;
/** How long the code that paired someone still counts as theirs, so sending it again is consumed, not forwarded. */
const USED_KEPT_MS = 60 * 60_000;
const CONSUMED_KEPT = 200;
/** No 0/O, 1/I/L: a code read off a screen and typed on a phone. */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;
const TOKEN_SHAPE = /^\d{3,20}:[A-Za-z0-9_-]{30,64}$/;

export type PairedUser = { userId: number; chatId: number; name: string; at: number };
type Pairing = {
  version: 1;
  /** The bot the token belongs to (never the token): its id, @username and `botKey`. */
  bot: { id: number; username: string; key: string } | null;
  paired: PairedUser[];
  code: { hash: string; expiresAt: number; tries: number } | null;
  /** The code that last paired someone (its hash): sending it again is consumed, never forwarded. */
  used?: { hash: string; at: number } | null;
  /** Update ids the pairing step handled: a replay or a retry of one does nothing (invariant 1021). */
  consumed?: number[];
  dropped: { count: number; lastAt: number | null };
};
const EMPTY: Pairing = { version: 1, bot: null, paired: [], code: null, used: null, consumed: [], dropped: { count: 0, lastAt: null } };
/** What a code-shaped message from someone not paired came to. */
type CodeOutcome = { kind: "paired" } | { kind: "wrong"; left: number } | { kind: "used-up"; now?: true } | { kind: "expired" } | { kind: "unexpected" };
/** The Telegram settings file: redaction, and whether messages get reactions (eyes thumbs-up). */
type TelegramSettings = { redaction: Redaction; reactions: boolean };

/** What the channel tells Settings and agents. Never the token. */
export type TelegramStatus = {
  connected: boolean;
  bot: string | null;
  paired: { name: string; at: number }[];
  pairing: { code: string; link: string; expiresAt: number; say: string } | null;
  dropped: number;
  transport: TransportStatus;
  redaction: Redaction;
  reactions: boolean;
  privacy: string;
};

/** A message from a paired developer, as the rest of Follow-up sees it. */
export type InboundMessage = { channel: "telegram"; updateId: number; chatId: number; messageId: number; userId: number; name: string; at: number; message: TgMessage };

export type InboundPress = { channel: "telegram"; updateId: number; chatId: number; messageId: number; userId: number; name: string; id: string; data: string };

export type TelegramChannelOptions = {
  /** `plugin-data/follow-up/telegram`. */
  directory: string;
  /** Where Attach Secrets writes secrets (`$PASEO_HOME/secrets`): connect reads only files under it. */
  secretsDirectory: string;
  base?: string;
  fetch?: typeof globalThis.fetch;
  onMessage?: (message: InboundMessage) => Promise<void>;
  /** A paired person pressed a button under one of the bot's messages. */
  onPress?: (press: InboundPress) => Promise<void>;
  log?: (line: string) => void;
  now?: () => number;
  /** The poller's long-poll and backoff, for tests. */
  poll?: { timeoutS?: number; backoff?: { min: number; max: number } };
};

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const nameOf = (m: TgMessage) => [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ").slice(0, 80) || "Telegram user";

/** The code the developer sent: `/start CODE`, `CODE` or `code` with spaces or a dash. Null when it isn't code-shaped. */
export function codeIn(text: string | undefined): string | null {
  const t = (text ?? "").trim().replace(/^\/start(@\w+)?\s*/i, "").replace(/[\s-]/g, "").toUpperCase();
  return t.length === CODE_LENGTH && [...t].every(c => CODE_ALPHABET.includes(c)) ? t : null;
}

export class TelegramChannel {
  readonly poller: TelegramPoller;
  private pairing: Pairing | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly now: () => number;
  constructor(private readonly o: TelegramChannelOptions) {
    this.now = o.now ?? Date.now;
    this.poller = new TelegramPoller({
      token: () => this.token(), offsetFile: join(o.directory, OFFSET_FILE), journalFile: join(o.directory, JOURNAL_FILE), log: o.log, now: this.now,
      api: token => this.api(token), onUpdate: update => this.handle(update), ...o.poll,
    });
  }

  start(): void { this.poller.start(); }
  stop(): Promise<void> { return this.poller.stop(); }

  /** The Bot API for `token`. Only this module and the poller hold a token. */
  api(token: string): TelegramApi { return telegramApi({ token, base: this.o.base ?? process.env.FOLLOW_UP_TELEGRAM_API ?? TELEGRAM_API, fetch: this.o.fetch }); }

  /** The kept token, or null. Never leaves the worker. */
  async token(): Promise<string | null> {
    try { const t = (await readFile(join(this.o.directory, TOKEN_FILE), "utf8")).trim(); return TOKEN_SHAPE.test(t) ? t : null; } catch { return null; }
  }

  /** Run `fn` on the kept token and API; null when not connected. For the send tool and acks. */
  async withApi<T>(fn: (api: TelegramApi, token: string) => Promise<T>): Promise<T | null> {
    const token = await this.token();
    if (!token) return null;
    try { return await fn(this.api(token), token); } catch (error) {
      // The same error (its class tells callers what it means), with the token cut out of its words.
      if (error instanceof Error) { error.message = redact(error.message, token); if (error.stack) error.stack = redact(error.stack, token); throw error; }
      throw new Error(redact(String(error), token));
    }
  }

  /** The connected bot's id (the inbound state is per bot), or null. */
  async botId(): Promise<string | null> { const p = await this.read(); return p.bot ? String(p.bot.id) : null; }

  async status(): Promise<TelegramStatus> {
    const p = await this.read();
    const connected = !!await this.token() && !!p.bot;
    const code = p.code && p.code.expiresAt > this.now() && p.code.tries < CODE_TRIES ? this.shown : null;
    return {
      connected, bot: connected ? `@${p.bot!.username}` : null,
      paired: connected ? p.paired.map(u => ({ name: u.name, at: u.at })) : [],
      pairing: connected && code && p.code ? {
        code, link: `https://t.me/${p.bot!.username}?start=${code}`, expiresAt: p.code.expiresAt,
        say: botText.pairSteps(p.bot!.username, code),
      } : null,
      dropped: p.dropped.count, transport: this.poller.status(),
      redaction: await this.redaction(), reactions: await this.reactions(), privacy: englishText().settings.telegram.cloud,
    };
  }

  /** The redaction setting: off with no rules until the developer (or an agent, planned) sets it. */
  async redaction(): Promise<Redaction> { return (await this.settings()).redaction; }
  /** Whether messages get reactions (eyes when saved, writing-hand while a voice note is transcribed, thumbs-up once delivered). On by default. */
  async reactions(): Promise<boolean> { return (await this.settings()).reactions; }
  private async settings(): Promise<TelegramSettings> {
    if (this.settingsKept) return this.settingsKept;
    let saved: { redaction?: unknown; reactions?: unknown } = {};
    try { saved = JSON.parse(await readFile(join(this.o.directory, SETTINGS_FILE), "utf8")) ?? {}; } catch { /* none yet */ }
    const parsed = redactionSchema.safeParse(saved.redaction);
    // A change that landed while this read was out wins: a cold read never puts the old value back.
    this.settingsKept ??= { redaction: parsed.success ? parsed.data as Redaction : REDACTION_OFF, reactions: saved.reactions !== false };
    return this.settingsKept;
  }
  private settingsKept: TelegramSettings | null = null;
  private settingsLock: Promise<unknown> = Promise.resolve();
  /** One settings change at a time: read, merge, write and keep, so two changes at once both land. */
  private changeSettings(change: (now: TelegramSettings) => TelegramSettings): Promise<void> {
    const run = this.settingsLock.then(async () => {
      const next = change(await this.settings());
      await writeFileAtomic(join(this.o.directory, SETTINGS_FILE), JSON.stringify({ version: 1, ...next }), { mkdir: true });
      this.settingsKept = next;
    });
    this.settingsLock = run.catch(() => undefined);
    return run;
  }

  /** Turn redaction on or off and/or replace its rules (each a regular expression; checked before it's kept). */
  async setRedaction(change: { enable_redaction?: boolean; rules?: unknown }): Promise<TelegramStatus> {
    await this.changeSettings(now => ({ ...now, redaction: redactionSchema.parse({ enable_redaction: change.enable_redaction ?? now.redaction.enable_redaction, rules: change.rules ?? now.redaction.rules }) as Redaction }));
    return this.status();
  }

  /** Turn message reactions on or off (telegram_act `reactions`). */
  async setReactions(on: boolean): Promise<TelegramStatus> {
    await this.changeSettings(now => ({ ...now, reactions: on }));
    return this.status();
  }

  /**
   * Every text the line sends, last (the inbound path's `filter`): the bot token is always cut out, and the rules
   * apply while redaction is on. What the Assistant says otherwise goes as written (Q315: everywhere, no exclusions).
   */
  async outgoing(text: string): Promise<string | null> {
    const token = await this.token();
    const plain = token ? redact(text, token) : text;
    try { return redactWithin(plain, await this.redaction()); } catch (error) {
      // Fail closed: a rule that ran too long (or threw) means the words weren't checked, so they aren't sent.
      this.o.log?.(`telegram: a redaction rule failed (${String((error as Error)?.message ?? error).slice(0, 120)}); that message wasn't sent`);
      return null;
    }
  }
  /** The live code, in memory only (the file keeps its hash). Gone after a restart: Pair again makes a new one. */
  private shown: string | null = null;

  /**
   * Connect a bot from an attached secret's file: read it once, check it with Telegram (getMe), keep a 0600 copy.
   * A different bot than before resets pairing and the offset.
   */
  async connect(secretFile: string): Promise<TelegramStatus> {
    const token = await this.readSecret(secretFile);
    let me;
    try { me = await this.api(token).getMe(); } catch (error) { throw new Error(`Telegram didn't accept that token: ${redact(String((error as Error)?.message ?? error), token)}`); }
    if (!me.is_bot || !me.username) throw new Error("That token isn't a bot's. Make one with @BotFather and attach its token.");
    await this.locked(async () => {
      const p = await this.read();
      const key = botKey(token);
      const same = p.bot?.key === key;
      await writeFileAtomic(join(this.o.directory, TOKEN_FILE), token + "\n", { mode: 0o600, mkdir: true });
      if (!same) { this.shown = null; await this.forgetUpdates(); }
      await this.save(same ? { ...p, bot: { id: me.id, username: me.username!, key } } : { ...EMPTY, bot: { id: me.id, username: me.username!, key } });
    });
    this.poller.wake();
    return this.status();
  }

  /** Delete the kept token and forget pairing; the poller stops. */
  async disconnect(): Promise<TelegramStatus> {
    await this.locked(async () => {
      await rm(join(this.o.directory, TOKEN_FILE), { force: true });
      await this.forgetUpdates();
      this.shown = null;
      await this.save({ ...EMPTY, dropped: (await this.read()).dropped });
    });
    this.poller.wake();
    return this.status();
  }

  /** A new one-time code (replacing any open one). */
  async pair(): Promise<TelegramStatus> {
    if (!await this.token()) throw new Error("Connect a Telegram bot first.");
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    await this.locked(async () => {
      const p = await this.read();
      await this.save({ ...p, code: { hash: sha(code), expiresAt: this.now() + CODE_TTL_MS, tries: 0 } });
      this.shown = code; // only once the hash it matches is on disk
    });
    return this.status();
  }

  /** Remove one paired person (by name or user id), or everyone. */
  async unpair(who?: string | number): Promise<TelegramStatus> {
    await this.locked(async () => {
      const p = await this.read();
      const keep = who === undefined ? [] : p.paired.filter(u => u.userId !== who && u.name !== who);
      await this.save({ ...p, paired: keep });
    });
    return this.status();
  }

  /** Paired chats, for the send tool. */
  async chats(): Promise<PairedUser[]> { return (await this.read()).paired; }

  /**
   * One update from the poller's journal: a pairing step, a paired developer's message or press, or dropped and counted.
   * What the pairing step handles is consumed (invariant 1021): never `onMessage`, also on a replay or a retry.
   */
  async handle(update: TgUpdate): Promise<void> {
    if ((await this.read()).consumed?.includes(update.update_id)) return;
    const press = update.callback_query;
    if (press) {
      // A button under one of the bot's messages: only a paired person's counts.
      const paired = (await this.read()).paired.find(u => u.userId === press.from.id);
      if (!paired || !press.message || press.message.chat.type !== "private") return this.drop(update.update_id);
      await this.o.onPress?.({ channel: "telegram", updateId: update.update_id, chatId: press.message.chat.id, messageId: press.message.message_id, userId: paired.userId, name: paired.name, id: press.id, data: press.data ?? "" });
      return;
    }
    const message = update.message;
    if (!message?.from || message.from.is_bot || message.chat.type !== "private") return this.drop(update.update_id);
    const userId = message.from.id;
    const code = codeIn(message.text);
    const paired = (await this.read()).paired.find(u => u.userId === userId);
    if (paired) {
      // The code again (the link paired them, then they typed it), or a fresh one: consumed, never forwarded.
      if (code && await this.isPairingCode(code)) {
        await this.consume(update.update_id);
        return this.answer(message.chat.id, botText.alreadyPaired);
      }
      // A throw here leaves the update in the journal for another try (server/telegram-poller.ts).
      await this.o.onMessage?.({ channel: "telegram", updateId: update.update_id, chatId: message.chat.id, messageId: message.message_id, userId, name: paired.name, at: message.date * 1000, message });
      return;
    }
    if (code) {
      const outcome = await this.tryCode(code, message, update.update_id);
      if (outcome.kind === "paired") return this.answer(message.chat.id, await this.pairedText());
      if (outcome.kind === "wrong") return this.answer(message.chat.id, botText.wrongCode(outcome.left));
      // The guess that used the code up was made while it was open; any later one is a stranger's once someone is paired.
      if (outcome.kind === "used-up" && (outcome.now || await this.guiding()) && this.hintDue(message.chat.id, !!outcome.now)) return this.answer(message.chat.id, botText.usedUp);
      if (outcome.kind === "expired" && await this.guiding() && this.hintDue(message.chat.id)) return this.answer(message.chat.id, botText.expired);
      if (outcome.kind === "unexpected" && await this.guiding() && this.hintDue(message.chat.id)) return this.answer(message.chat.id, botText.unexpectedCode);
      return;
    }
    await this.drop(update.update_id);
    if (await this.guiding() && this.hintDue(message.chat.id)) await this.answer(message.chat.id, botText.askForCode);
  }

  /** "Paired." and what works now; the reactions' meaning only while they're on. */
  private async pairedText(): Promise<string> {
    return [botText.paired, ...(await this.reactions() ? [botText.marks] : []), botText.pairedTo].join(" ");
  }

  /** The bot answers someone not paired only while pairing is possible: a code is open, or nobody is paired yet. */
  private async guiding(): Promise<boolean> {
    const p = await this.read();
    return !p.paired.length || this.codeOpen(p);
  }
  private codeOpen(p: Pairing): boolean { return !!p.code && p.code.expiresAt > this.now() && p.code.tries < CODE_TRIES; }

  /** One guiding reply per chat every `HINT_EVERY_MS` (in memory: a restart may answer once more, never a flood). */
  private hintDue(chatId: number, force = false): boolean {
    const last = this.hinted.get(chatId);
    if (!force && last !== undefined && cacheAge(this.now(), last) < HINT_EVERY_MS) return false;
    this.hinted.set(chatId, this.now());
    if (this.hinted.size > 500) this.hinted.delete(this.hinted.keys().next().value!);
    return true;
  }
  private hinted = new Map<number, number>();

  /** The open code or the one that last paired someone (recently): a paired person sending it is pairing, not talk. */
  private async isPairingCode(code: string): Promise<boolean> {
    const p = await this.read();
    const hash = sha(code);
    return (!!p.code && sameHash(hash, p.code.hash)) || (!!p.used && cacheAge(this.now(), p.used.at) < USED_KEPT_MS && sameHash(hash, p.used.hash));
  }

  /** A code from someone not paired. Its effect and the update's id are saved together: a replay changes nothing. */
  private async tryCode(code: string, message: TgMessage, updateId: number): Promise<CodeOutcome> {
    return this.locked(async () => {
      const p = await this.read();
      const consumed = [...(p.consumed ?? []), updateId].slice(-CONSUMED_KEPT);
      const hash = sha(code);
      let outcome: CodeOutcome;
      let next: Pairing = { ...p, consumed };
      if (!p.code) outcome = { kind: "unexpected" };
      else if (p.code.expiresAt <= this.now()) outcome = sameHash(hash, p.code.hash) ? { kind: "expired" } : { kind: "unexpected" };
      else if (p.code.tries >= CODE_TRIES) outcome = { kind: "used-up" };
      else if (!sameHash(hash, p.code.hash)) {
        const tries = p.code.tries + 1;
        next = { ...next, code: { ...p.code, tries } };
        outcome = tries >= CODE_TRIES ? { kind: "used-up", now: true } : { kind: "wrong", left: CODE_TRIES - tries };
      } else {
        const user: PairedUser = { userId: message.from!.id, chatId: message.chat.id, name: nameOf(message), at: this.now() };
        next = { ...next, code: null, used: { hash, at: this.now() }, paired: [...p.paired.filter(u => u.userId !== user.userId), user] };
        outcome = { kind: "paired" };
      }
      if (outcome.kind !== "paired") next = { ...next, dropped: { count: p.dropped.count + 1, lastAt: this.now() } };
      await this.save(next);
      if (outcome.kind === "paired") this.shown = null;
      return outcome;
    });
  }

  /**
   * The bot's answer while pairing: through the redaction rules like every text the line sends, retried on a network
   * failure in the background (the update is done), and only through the bot that got the message: another bot
   * connected during a retry's wait means the answer is dropped.
   */
  private answer(chatId: number, text: string): void {
    void (async () => {
      const bot = await this.token();
      const kept = bot ? await this.outgoing(text) : null;
      if (!bot || kept === null) return;
      await withRetries(() => this.withApi((api, token) => token === bot ? api.sendMessage(chatId, kept) : Promise.resolve(null)));
    })().catch(error => this.o.log?.(`telegram: pairing reply failed: ${String((error as Error)?.message ?? error)}`));
  }

  private async consume(updateId: number): Promise<void> {
    await this.locked(async () => { const p = await this.read(); await this.save({ ...p, consumed: [...(p.consumed ?? []), updateId].slice(-CONSUMED_KEPT) }); });
  }

  private async drop(updateId: number): Promise<void> {
    await this.locked(async () => {
      const p = await this.read();
      await this.save({ ...p, consumed: [...(p.consumed ?? []), updateId].slice(-CONSUMED_KEPT), dropped: { count: p.dropped.count + 1, lastAt: this.now() } });
    });
  }

  /** The secret's value, only from a regular file under the secrets folder. */
  private async readSecret(path: string): Promise<string> {
    const root = await realpath(this.o.secretsDirectory).catch(() => resolve(this.o.secretsDirectory));
    const full = await realpath(resolve(path)).catch(() => null);
    if (!full || !full.startsWith(root + sep)) throw new Error("Attach the bot token with Attach Secrets and pass its file (under Paseo's secrets folder).");
    const info = await lstat(full);
    if (!info.isFile() || info.size > 256) throw new Error("That secret isn't a bot token file.");
    const token = (await readFile(full, "utf8")).trim();
    if (!TOKEN_SHAPE.test(token)) throw new Error("That secret doesn't look like a bot token (digits, a colon, then letters). Copy it again from @BotFather.");
    return token;
  }

  /** Another bot, or none: its offset and journal mean nothing now (update ids are per bot). */
  private async forgetUpdates(): Promise<void> {
    await rm(join(this.o.directory, OFFSET_FILE), { force: true });
    await rm(join(this.o.directory, JOURNAL_FILE), { force: true });
  }

  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }
  private async read(): Promise<Pairing> {
    if (this.pairing) return this.pairing;
    try {
      const p = JSON.parse(await readFile(join(this.o.directory, PAIRING_FILE), "utf8")) as Pairing;
      this.pairing = p?.version === 1 ? { ...EMPTY, ...p, dropped: p.dropped ?? EMPTY.dropped, paired: Array.isArray(p.paired) ? p.paired : [], consumed: Array.isArray(p.consumed) ? p.consumed : [] } : { ...EMPTY };
    } catch { this.pairing = { ...EMPTY }; }
    return this.pairing;
  }
  /** Disk first, then memory: a failed write never leaves someone paired (or an update consumed) in memory only. */
  private async save(p: Pairing): Promise<void> {
    await writeFileAtomic(join(this.o.directory, PAIRING_FILE), JSON.stringify(p), { mkdir: true });
    this.pairing = p;
  }
}
