import type { Workspace } from "../shared/model";
import { findPr, prKeyOf, samePrKey } from "../shared/forge";

export type RegisterPrInput = { repo: string; number: number; stack: string; parentNumber?: number | null; disposition?: Workspace["prs"][number]["disposition"]; state?: "open" | "merged" | "closed"; agentMerges?: boolean };

/** register_pr's write to one workspace. `state` is recorded as given (OPEN, MERGED, CLOSED) and read only while no complete
 * read of the PR exists (`prState`, invariant 442): on a host Follow-up can't read, it is how the PR settles.  A PR already tracked under another case of its repo's name is that PR: it is
 * updated under the key it has, never added again, and its parent is found the same way (invariant 418). */
export function registerPr(w: Workspace, agentId: string, { repo, number, stack, parentNumber, disposition, state, agentMerges }: RegisterPrInput): { key: string; altered: boolean } {
  const existing = findPr(w.prs, prKeyOf(repo, number));
  const key = existing?.key ?? prKeyOf(repo, number);
  const excluded = w.excludedStacks.find(s => s.name === stack || s.prs.some(p => samePrKey(p.key, key)));
  if (excluded) throw new Error(`This PR or stack was excluded from workspace scope: ${excluded.reason}. Read workspace_status and preserve the exclusion.`);
  const parentKey = parentNumber === undefined || parentNumber === null ? null : prKeyOf(repo, parentNumber);
  const parent = parentNumber === undefined ? existing?.parent ?? null : parentKey && (findPr(w.prs, parentKey)?.key ?? parentKey);
  if (parent && samePrKey(parent, key)) throw new Error("A PR cannot be its own parent.");
  if (parent && !w.prs.some(p => p.key === parent)) throw new Error("Register the parent PR first.");
  let ancestor = parent;
  const seen = new Set([key]);
  while (ancestor) {
    if (seen.has(ancestor)) throw new Error("PR parent relationships cannot form a cycle.");
    seen.add(ancestor); ancestor = w.prs.find(p => p.key === ancestor)?.parent ?? null;
  }
  const recordedState = state && (state.toUpperCase() as "OPEN" | "MERGED" | "CLOSED");
  const altered = !existing || existing.stack !== stack || existing.parent !== parent || disposition !== undefined && existing.disposition !== disposition || agentMerges !== undefined && existing.agentMerges !== agentMerges || !!recordedState && existing.recordedState !== recordedState;
  if (existing) { existing.registeredAgentId = agentId; existing.discoveredFromSubmission = false; existing.stack = stack; existing.parent = parent; if (disposition !== undefined) existing.disposition = disposition; if (agentMerges !== undefined) existing.agentMerges = agentMerges; if (recordedState) existing.recordedState = recordedState; }
  else w.prs.push({ registeredAgentId: agentId, key, repo, number, stack, parent, disposition: disposition ?? null, snapshot: null, error: null, ...(agentMerges !== undefined ? { agentMerges } : {}), ...(recordedState ? { recordedState } : {}) });
  return { key, altered };
}
