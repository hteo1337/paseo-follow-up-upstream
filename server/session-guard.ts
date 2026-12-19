import { readSharedJson } from "./shared-file";
import { join } from "node:path";
import { z } from "zod";

const pauseSchema = z.object({
  id: z.string(), agentId: z.string(), workspaceId: z.string().optional(),
  phase: z.enum(["pausing", "waiting", "resuming", "attention", "resumed", "cancelled"]),
  turnId: z.string().nullable().optional(), pausedAt: z.string().optional(), settledAt: z.string().nullable().optional(),
  stoppedByUser: z.boolean().optional(), dismissed: z.boolean().optional(),
  // Smart Session marks a pause it took while the agent held no turn (an idle session it keeps from new messages).
  idle: z.boolean().optional(),
  suspension: z.unknown().optional(),
});
const stateSchema = z.object({ version: z.literal(1), pauses: z.array(pauseSchema) });
export type GuardPause = z.infer<typeof pauseSchema>;
/**
 * The agents whose own pauses count. A pause holds only the agent it names (`a-guard-pause-holds-its-own-agent`, invariant 923): no
 * workspace-wide match, so one paused child never holds delivery to a main agent that isn't paused.
 */
export type GuardScope = { agentIds: string[]; workingOnly?: boolean };
const pending = (p: GuardPause) => ["pausing", "waiting", "resuming", "attention"].includes(p.phase);

export class SessionGuard {
  constructor(private directory: string, private now = Date.now) {}
  async read(): Promise<GuardPause[] | null> {
    // Read again only when the file changed (observe-reads-shared-files-once-per-tick); the pauses are shared, read-only.
    try { return (await readSharedJson(join(this.directory, "state.json"), raw => stateSchema.parse(raw)))?.pauses ?? null; }
    catch { throw new Error("Session Guard state is unavailable; follow-up will wait and retry."); }
  }
  waiting(pauses: GuardPause[] | null, scope: GuardScope): GuardPause | undefined {
    // `workingOnly`: only a pause that stopped work in progress (a turn or background work), never an idle session's.
    return pauses?.find(p => scope.agentIds.includes(p.agentId) && !(scope.workingOnly && p.idle) &&
      (pending(p) || p.phase === "resumed" && (!p.settledAt || !Number.isFinite(Date.parse(p.settledAt)) || this.now() - Date.parse(p.settledAt) < 5_000)));
  }
  ownsInterruption(pauses: GuardPause[] | null, agentId: string, interruption?: { turnId: string | null; at: string; kind?: "canceled" | "failed" }): GuardPause | undefined {
    if (!interruption?.turnId) return;
    return pauses?.find(p => p.agentId === agentId && p.turnId === interruption.turnId && !p.stoppedByUser && !p.dismissed &&
      !(interruption.kind === "canceled" && (p.suspension || p.phase === "resumed")) &&
      (pending(p) || p.phase === "resumed") && !!p.pausedAt && Math.abs(Date.parse(p.pausedAt) - Date.parse(interruption.at)) <= 60_000);
  }
}
