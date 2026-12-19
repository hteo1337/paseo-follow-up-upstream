export const LIMIT_MIN: number;
export const LABEL: string;
export const ACTIVE_DAYS: number;
export interface WaitingJob { repo: string; name: string; url: string; minutes: number }
export function queuedTooLong(jobs: Array<{ repo: string; status: string; created_at: string | null; name: string; html_url: string }>, now: number, self: string, limitMin?: number): WaitingJob[];
export function alertBody(waiting: WaitingJob[], ownRunning: number, ownQueued: number, checkedAt: string): string;
/** One watch tick: reads GITHUB_TOKEN and GITHUB_REPOSITORY, calls the GitHub API through the global fetch. */
export function main(): Promise<void>;
