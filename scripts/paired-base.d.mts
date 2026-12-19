/** Types for scripts/paired-base.mjs. */
export function resolvePairedBase(opts?: { env?: Record<string, string | undefined>; cwd?: string }): Promise<{ head: string; base: string | null; from: string; error: string | null }>;
export const ANCESTOR_WALK: number;
export function firstParentAncestors(base: string, opts?: { cwd?: string }): Promise<string[]>;
export function nearestBuildable(ancestors: readonly string[], buildError: (commit: string) => Promise<string | null>): Promise<{ commit: string; back: number } | null>;
export function pairedTrees(o: { tmp: string; base: string; head: string }): { tree: "base" | "head"; dir: string; commit: string }[];
