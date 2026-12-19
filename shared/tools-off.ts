import { z } from "zod";
import { lazySchema } from "./lazy-schema";
import { english, type Tr } from "./i18n";
import { toolsOffText, TOOLS_OFF_REASONS, type ToolsOffWhy } from "./provider-support";

/**
 * Where the developer looks when Paseo gives a session none of Follow-up's tools (tools-off-shows-where-you-look): a
 * notice on Home and a card in that agent's chat, the first time a session opens without them, each naming the
 * provider, the reason and its fix in the words the agent and Settings use (toolsOffText, invariant 911). Got it on
 * either closes both: Display `notices_seen[key]`, which `set_display` writes for an agent (agent parity). The key is
 * the provider and its reasons, so a new reason shows again and a fixed one never comes back by itself. Pure.
 */
export const TOOLS_OFF_KIND = "follow-tools-off";
export const TOOLS_OFF_VERSION = 1;

export const toolsOffWhySchema = lazySchema(() => z.object({ reasons: z.array(z.enum(TOOLS_OFF_REASONS)), sure: z.boolean() }));
/** One provider whose last session got none of Follow-up's tools: what agent_settings returns as `toolsOff`. */
export const toolsOffRowSchema = lazySchema(() => z.object({ provider: z.string(), label: z.string(), why: toolsOffWhySchema, key: z.string(), agentId: z.string().nullable(), at: z.number() }));
export type ToolsOffRow = z.infer<typeof toolsOffRowSchema>;
/** The chat card's data: the session's provider and why, fixed when it opened. */
export const toolsOffCardSchema = lazySchema(() => z.object({ provider: z.string(), label: z.string(), why: toolsOffWhySchema, key: z.string() }));
export type ToolsOffCard = z.infer<typeof toolsOffCardSchema>;

/** FNV-1a, 32-bit, as 8 hex digits: the same on the daemon and in the app (no crypto API either side lacks). */
const fnv1a = (text: string) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, "0"); };
/**
 * `notices_seen` keys are at most 60 characters, the reasons always whole. A provider id that doesn't fit is cut and
 * ends in a digest of the whole id, so two ids that share a beginning never share a key (a short id stays as it is).
 */
export function toolsOffKey(provider: string, why: ToolsOffWhy): string {
  const tail = `:${why.reasons.join("+")}`;
  const room = 60 - "tools-off:".length - tail.length;
  const id = provider.length <= room ? provider : `${provider.slice(0, room - 9)}~${fnv1a(provider)}`;
  return `tools-off:${id}${tail}`;
}

/** Home's notice: the newest provider whose key isn't in `notices_seen`, or null. */
export function toolsOffNotice(rows: readonly ToolsOffRow[] | undefined, seen: Readonly<Record<string, string>> | undefined, t: Tr = english): { key: string; title: string; detail: string; tone: "warning"; action: "settings" } | null {
  const row = [...(rows ?? [])].sort((a, b) => b.at - a.at).find(r => !seen?.[r.key]);
  if (!row) return null;
  return { key: row.key, title: t("settings.toolPolicy.notice.title", { provider: row.label }), detail: toolsOffText(row.why, row.provider, row.label, t), tone: "warning", action: "settings" };
}

/** The chat card's words, or null once Got it closed its key (on Home, in a chat, or by an agent). */
export function toolsOffCardView(card: ToolsOffCard, seen: Readonly<Record<string, string>> | undefined, t: Tr = english): { title: string; detail: string } | null {
  if (seen?.[card.key]) return null;
  return { title: t("settings.toolPolicy.notice.card", { provider: card.label }), detail: toolsOffText(card.why, card.provider, card.label, t) };
}
