import { z } from "zod";
import { lazySchema } from "./lazy-schema";
import { channelReplyInstruction } from "./agent-text.mjs";

/**
 * Channels: outside chat lines into the Assistant (docs/channels.md). A channel brings the developer's text in from
 * somewhere other than Paseo (Telegram is the first) and carries the Assistant's replies back. Everything here is
 * channel-neutral; one file per channel holds its transport (`server/telegram-api.ts`, `server/telegram-poller.ts`).
 */

/** The channels Follow-up knows. One entry per transport; the rest of Follow-up reads only `ChannelId`. */
export const CHANNELS = ["telegram"] as const;
export type ChannelId = (typeof CHANNELS)[number];

/**
 * A channel's transport, as its status line shows it. `off`: not configured (no token), nothing runs. `polling`: one
 * request open, waiting for messages. `backoff`: the last request failed, the next waits `retryInMs`. `conflict`:
 * something else reads this bot's messages (another poller or a webhook). `unauthorized`: the service refused the
 * credentials; nothing runs until they change.
 */
export type TransportState = "off" | "polling" | "backoff" | "conflict" | "unauthorized";

export type TransportStatus = {
  state: TransportState;
  /** Failed requests in a row (0 after a success). */
  failures: number;
  /** The last error in plain words, never a credential or a URL that carries one. */
  lastError: string | null;
  /** When the last request succeeded, ms since the epoch. */
  lastOkAt: number | null;
  /** While backing off: how long until the next request. */
  retryInMs: number | null;
};

export const TRANSPORT_OFF: TransportStatus = { state: "off", failures: 0, lastError: null, lastOkAt: null, retryInMs: null };

/** The Telegram channel as Settings and agents see it: never the token (docs/channels.md#settings-and-tools). */
export const REDACTION_PATTERN_MAX = 200;
/**
 * Patterns that can backtrack catastrophically (ReDoS): a quantified group whose body is itself quantified or has
 * alternatives (`(a+)+`, `(a|aa)*`, `(\w+\s?)*`), or a backreference. Refused when a rule is set; the worker also
 * runs each rule under a time limit (server/telegram.ts), since no static check catches every case.
 */
export function riskyPattern(pattern: string): boolean {
  if (/\\[1-9]|\\k</.test(pattern)) return true;
  // Find each group's body (innermost first is enough: nesting repeats the test outward) followed by a quantifier.
  const plain = pattern.replace(/\\./g, "x").replace(/\[(?:[^\]\\]|\\.)*\]/g, "x");
  const stack: number[] = [];
  for (let i = 0; i < plain.length; i++) {
    if (plain[i] === "(") stack.push(i);
    else if (plain[i] === ")" && stack.length) {
      const open = stack.pop()!;
      const body = plain.slice(open + 1, i).replace(/^\?[:=!]|^\?<[=!]|^\?<\w+>/, "");
      const quantified = /^(?:[*+]|\{\d*,?\d*\})/.test(plain.slice(i + 1));
      if (quantified && (/[*+]|\{\d*,\d*\}|\{\d+,\}/.test(body) || body.includes("|"))) return true;
    }
  }
  return false;
}

/** One redaction rule: a JavaScript regular expression (always global), and what replaces each match. */
export const REDACTION_RULES_MAX = 20;
export const redactionRuleSchema = lazySchema(() => z.strictObject({
  // Zod runs refinements even after .max fails: the compile and the scan check the length first, so an oversized
  // pattern is refused for its length alone and never compiled or scanned.
  pattern: z.string().min(1).max(REDACTION_PATTERN_MAX)
    .refine(p => p.length > REDACTION_PATTERN_MAX || (() => { try { new RegExp(p, "g"); return true; } catch { return false; } })(), "Not a valid regular expression.")
    .refine(p => p.length > REDACTION_PATTERN_MAX || !riskyPattern(p), "That pattern can take exponential time (a repeated group that repeats inside, or a backreference). Write it without nesting, e.g. ACME-\\d+."),
  ignoreCase: z.boolean().optional(),
  replace: z.string().max(80).default("[redacted]"),
}));
export type RedactionRule = { pattern: string; ignoreCase?: boolean; replace: string };
export const redactionSchema = lazySchema(() => z.object({ enable_redaction: z.boolean(), rules: z.array(redactionRuleSchema).max(REDACTION_RULES_MAX) }));
export type Redaction = { enable_redaction: boolean; rules: RedactionRule[] };
export const REDACTION_OFF: Redaction = { enable_redaction: false, rules: [] };


export const telegramStatusSchema = lazySchema(() => z.object({
  connected: z.boolean(),
  /** The bot's @username while connected. */
  bot: z.string().nullable(),
  paired: z.array(z.object({ name: z.string(), at: z.number() })),
  /** The open one-time code and its t.me link, while one is open. */
  pairing: z.object({ code: z.string(), link: z.string(), expiresAt: z.number(),
    /** What to tell the developer, word for word: the link to tap, and the code to send if it doesn't open. */
    say: z.string() }).nullable(),
  /** Messages from anyone not paired that didn't pair (wrong or expired codes, anything else). */
  dropped: z.number(),
  transport: z.object({ state: z.enum(["off", "polling", "backoff", "conflict", "unauthorized"]), failures: z.number(), lastError: z.string().nullable(), lastOkAt: z.number().nullable(), retryInMs: z.number().nullable() }),
  /** The redaction setting (docs/channels.md#redaction): off by default; when on, each rule rewrites outgoing text. */
  redaction: redactionSchema,
  /** Whether the bot reacts to messages (eyes saved, writing-hand transcribing, thumbs-up delivered). On by default. */
  reactions: z.boolean(),
  /** What the chat is: Telegram bot chats are cloud chats, not end-to-end encrypted (Settings shows it as written). */
  privacy: z.string(),
}));

/** Where a channel's messages go: the Assistant, or one agent (a workspace's main agent, picked with `/to`). */
export type ChannelTarget = { kind: "assistant" } | { kind: "agent"; agentId: string; label: string };

/** One collected message: typed, or a voice note's transcript. */
export type ChannelItem = { kind: "text" | "voice"; text: string; at: number; seconds?: number };

const CHANNEL_NAMES: Record<ChannelId, string> = { telegram: "Telegram" };
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/**
 * A batch of a developer's channel messages as one input for the Assistant or an agent: a header line that says where
 * it came from (so the receiver knows to answer there), then each message in order, voice notes marked with their
 * length. Their words are passed as they are.
 */
export function channelInput({ channel, name, items }: { channel: ChannelId; name: string; items: ChannelItem[] }): string {
  const voices = items.filter(i => i.kind === "voice").length;
  const count = items.length === 1 ? (voices ? "a voice note" : "a message") : `${items.length} messages${voices ? `, ${voices === 1 ? "1 voice note" : `${voices} voice notes`}` : ""}`;
  const head = `${CHANNEL_NAMES[channel]}, from ${name || "the developer"} (${count}):`;
  return [head, ...items.map(i => i.kind === "voice" ? `[voice ${clock(i.seconds ?? 0)}] ${i.text}` : i.text), channelReplyInstruction].join("\n\n");
}

/** Exponential backoff with full jitter: `min * 2^(failures-1)`, capped at `max`, then a random part of it (at least `min`). */
export function backoffMs(failures: number, { min = 1_000, max = 60_000, random = Math.random } = {}): number {
  const ceiling = Math.min(max, min * 2 ** Math.max(0, failures - 1));
  return Math.max(min, Math.round(ceiling * random()));
}
