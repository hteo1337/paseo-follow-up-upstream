import { z } from "zod";
import { lazySchema } from "./lazy-schema";

/**
 * the-hosts-card-updates-every-host-to-one-version (invariant 493): the summary the Hosts card hands every host's copy
 * (`follow.hosts-seen`), kept apart from shared/hosts-card.ts so shared/updates.ts can carry it without a cycle.
 */

/** Hosts the card and the summary carry (the same bound as the fleet's). */
export const HOSTS_CARD_MAX = 32;

/** What the app hands every copy, for `updates_status`'s `hosts` (and an offline host's last-seen version). */
export const hostsSeenSchema = lazySchema(() => z.object({
  at: z.number(),
  target: z.string().max(64).nullable(),
  hosts: z.array(z.object({
    id: z.string().max(200),
    label: z.string().max(200),
    here: z.boolean(),
    online: z.boolean(),
    assistant: z.boolean(),
    followUp: z.boolean(),
    version: z.string().max(64).nullable(),
    /** When `version` was read (now for an online host; carried over for an offline one). */
    seenAt: z.number().nullable(),
    state: z.string().max(400),
    behind: z.boolean(),
  })).max(HOSTS_CARD_MAX),
}));
export type HostsSeen = z.infer<typeof hostsSeenSchema>;

/** The summary without its times: what decides whether a copy needs it again (an idle page sends nothing). */
export const seenKey = (s: HostsSeen) => JSON.stringify({ ...s, at: 0, hosts: s.hosts.map(h => ({ ...h, seenAt: h.online ? 0 : h.seenAt })) });

