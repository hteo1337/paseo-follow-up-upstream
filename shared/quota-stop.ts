/**
 * A turn a provider stopped at a renewable usage limit (invariant 494, a-quota-stop-waits): Claude's and Codex's own
 * usage-limit words, read from a failed turn's error text (Paseo's agent.turn.after gives only `{ message, code? }`).
 * Such a turn waits for the window to reset: Home lists it under Waiting on others ("Waiting for provider quota"), never
 * as a Needs-you or Catch-up card. Anything this doesn't recognise stays an ordinary error: a generic rate limit (429,
 * "rate limit reached for <model>"), an empty credit balance, extra usage spent, a sign-in or billing ask.
 */
import type { Family, UsageAccount } from "./usage";

/** Words that mean someone must act (pay, sign in, change a plan): never a quota wait, whatever else the text says. */
const ACTS = /credit balance|out of (?:extra )?usage credits|out of extra usage|insufficient[_ ]quota|billing|payment|\/login|log ?in again|sign ?in|invalid api key|authenticat|exceeded your current quota/i;

/** Claude Code's usage-limit stops: "Claude AI usage limit reached|<epoch>", "5-hour limit reached · resets 3pm", "You've hit your limit · resets 4pm". */
const CLAUDE = [
  /\bclaude(?: ai)? usage limit reached\b/i,
  /\b(?:5-hour|five-hour|session|weekly|opus weekly|sonnet weekly) limit reached\b/i,
  /\byou(?:'|\u2019)ve hit your (?:session |weekly |opus |sonnet )?limit\b/i,
];
/** Codex's usage-limit stops: "You've hit your usage limit. ... try again in 2 hours", its `usage_limit_reached` code. */
const CODEX = [
  /\byou(?:'|\u2019)ve hit your usage limit\b/i,
  /\busage_limit_reached\b/i,
  /\busage ?limit ?exceeded\b/i,
];

/**
 * The provider whose usage limit stopped this turn, or null when the text isn't one of their explicit usage-limit
 * stops. `hint`: the agent's provider when known ("claude", "codex", "claude-acme"); it only breaks a tie.
 */
export function quotaStop(message: string | null | undefined, hint?: string | null): Family | null {
  const text = (message ?? "").replace(/\s+/g, " ").trim();
  if (!text || ACTS.test(text)) return null;
  const claude = CLAUDE.some(r => r.test(text));
  const codex = CODEX.some(r => r.test(text));
  if (claude && !codex) return "claude";
  if (codex && !claude) return "codex";
  if (!claude && !codex) return null;
  return hint && /codex/i.test(hint) ? "codex" : "claude";
}

/**
 * When the stop's window resets, from Smart Session's usage read: only a provider account whose window reads 100% with a
 * reset still ahead counts, and only when exactly one account of that provider is at its limit (several would each be a
 * guess; Follow-up doesn't know the agent's account). That account's latest full window is when it can run again.
 * Null: "reset time unknown".
 */
export function quotaResetsAt(accounts: readonly UsageAccount[], family: Family, now: number): string | null {
  const full = accounts.filter(a => a.family === family)
    .map(a => a.windows.filter(w => w.pct >= 100 && !!w.resetsAt && Date.parse(w.resetsAt) > now).map(w => w.resetsAt!))
    .filter(resets => resets.length);
  if (full.length !== 1) return null;
  return full[0].reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
}

/**
 * The quiet line under a quota-waiting row (invariant 494): Smart Session's Pause at the limit would have paused the
 * agent before the window ran out and continued it after the reset. `none`: Session Guard protects this agent (its own
 * waiting row shows) or Follow-up couldn't tell, so it says nothing. `settings`: Smart Session runs here without
 * protecting it. `readme`: Smart Session isn't installed.
 */
export const QUOTA_HINTS = ["none", "settings", "readme"] as const;
export type QuotaHint = typeof QUOTA_HINTS[number];
export const SMART_SESSION_README = "https://github.com/tomgrin10/paseo-smart-session";

/** What `smart-session.guard.agent` answered, read defensively (another plugin's shape). */
export function quotaHintOf(call: { status: "ok"; value: unknown } | { status: "absent"; reason: string } | { status: "unknown" }): QuotaHint {
  if (call.status === "absent") return call.reason === "not-installed" ? "readme" : "settings";
  if (call.status !== "ok") return "none";
  const v = call.value as { governor?: unknown; protected?: unknown } | null;
  if (!v || typeof v !== "object") return "none";
  // Another governor (the standalone Session Guard plugin) protects the host, or Smart Session protects this agent.
  if (v.governor === "deferred" || v.governor === "error") return "none";
  return v.governor === "active" && v.protected === true ? "none" : "settings";
}
