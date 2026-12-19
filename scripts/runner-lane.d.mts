export type Lane = "a" | "b" | "c" | "d";
export const LANES: Lane[];
export const LANE_WORKFLOWS: Record<string, RegExp>;
export const MARKER: RegExp;
export const LANE_JOB: string;
export const TYPICAL_MIN: { tests: number; quick: number; "scale-live": number };
export const OVERDUE_MIN: number;
export const MAX_RUNS: number;
export const RESERVE: number;
export interface LaneRun {
  run: { id: number; run_number: number; path?: string };
  jobs: Array<{ name: string; status: string; started_at?: string | null; steps?: Array<{ name: string }> }>;
}
export function digitLane(runNumber: number | string): Lane;
export function laneLoad(runs: LaneRun[], now: number): Record<Lane, number>;
export function pickLane(load: Record<Lane, number>, runNumber: number | string): Lane;
/** One pick: reads the active PR runs through the global fetch, writes lane=<x> to GITHUB_OUTPUT, never throws. */
export function main(opts?: { env?: Record<string, string | undefined>; now?: number; log?: (line: string) => void }): Promise<Lane>;
