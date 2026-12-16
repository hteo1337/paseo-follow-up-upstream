import { hostToolsOff, providerToolsOff, toolsOffText } from "../shared/provider-support";
import { turnOnPatch, turnOnWords, type TurnOnTarget } from "../shared/tools-off";
import { english, type Tr } from "../shared/i18n";

export type TurnOnDeps = {
  /** Paseo's config file as it is now (`~/.paseo/config.json`), null when unread. */
  config(): Promise<unknown>;
  /** The plugin SDK's `paseo.config.patch` (Paseo 0.18.2+); null on a Paseo without it. */
  patch: ((patch: Record<string, unknown>) => Promise<{ config?: unknown }>) | null;
  label?: (provider: string) => string;
};

/**
 * Turn on (tools-turn-on-waits-for-a-person): flips back the switches in Paseo's settings that keep Follow-up's tools
 * from a provider's agents, through Paseo's own config API, never by writing its config file. Writes only what is still
 * off, reads the result back, and says to start a new agent (Paseo picks a session's tools when it opens). Runs only
 * for a person: the developer's button, or the developer's Approve of an agent's request (shared/approvals.ts).
 */
export async function turnOnTools(input: { provider: string; turn_on: TurnOnTarget[] }, d: TurnOnDeps, t: Tr = english): Promise<{ changed: TurnOnTarget[]; text: string }> {
  const label = d.label?.(input.provider) ?? input.provider;
  const words = turnOnWords(input.turn_on, label, t);
  if (!d.patch) {
    const fix = toolsOffText({ reasons: input.turn_on, sure: true }, input.provider, label, t);
    throw new Error(t("settings.toolPolicy.turnOn.unsupported", { fix }));
  }
  const config = await d.config();
  // Unread config: write what was asked (each patch is idempotent); read: only what is still off.
  const off = input.turn_on.filter(target => !config || (target === "host" ? hostToolsOff(config) : providerToolsOff(config, input.provider)));
  if (!off.length) return { changed: [], text: words.already };
  const out = await d.patch(turnOnPatch(off, input.provider));
  // Read back Paseo's answer: a switch still off is a failure, never a "turned on".
  const after = out?.config as { tools?: { enabled?: unknown }; providers?: Record<string, { paseoTools?: { enabled?: unknown } } | undefined> } | undefined;
  const stillOff = after ? off.filter(target => target === "host" ? after.tools?.enabled === false : after.providers?.[input.provider]?.paseoTools?.enabled === false) : [];
  if (stillOff.length) throw new Error(t("settings.toolPolicy.turnOn.failed", { error: `Paseo still reports it off (${stillOff.join(", ")})` }));
  return { changed: off, text: words.done };
}
