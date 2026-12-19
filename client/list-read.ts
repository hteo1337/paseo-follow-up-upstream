import { listRpc, workspacesFeed } from "../shared/contracts";
import { keptListSchema, keptListShape, listReplyShape, trustingSchema } from "../shared/list-trust";

/**
 * The workspace list's contracts as the client reads them (invariant 908, shared/list-trust.ts): a reply or event this
 * build's own schemas made (shape check + fingerprint) skips the full parse; anything else is parsed in full. Nothing
 * builds here: a trusting schema forwards to its lazy schema only when it parses.
 */
export const listRead = { ...listRpc, output: trustingSchema(listRpc.output, listReplyShape, "follow.list") };
export const workspacesFeedRead = { ...workspacesFeed, event: trustingSchema(workspacesFeed.event, listReplyShape, "follow.workspaces-feed") };
export const keptListRead = trustingSchema(keptListSchema, keptListShape, "kept list");
