// Types for shared/turn-checks.mjs (plain JS: scripts/build.mjs inlines it into the agent hook).
export type DueLine = { id: string; key: string; revision: number; dueAt: string; line: string };
export type NudgeReceipt = Record<string, { key: string; revision: number; count: number; at: string }>;
/** A tool that only reads or loads schemas: it never makes a turn "changed" (sync-only-after-a-changing-turn). */
export const READ_ONLY_TOOL: RegExp;
export function isAskInput(input: unknown): boolean;
export function readOnlyCommand(command: unknown): boolean;
export function readOnlyCall(tool: unknown, input: unknown): boolean;
/** The turn's tool calls, one per callId: the finished copy decides (a-turn-end-check-reads-only-its-turn). */
export function turnCalls(items: readonly unknown[] | null | undefined): unknown[];
export function pickNudges<E extends DueLine>(entries: readonly E[], receipt: NudgeReceipt, now: number): { lines: string[]; receipt: NudgeReceipt };
export type TurnEndFacts = {
  /** Who decides: the Stop hook (in the turn) or Paseo's turn-end event (a queued message). */
  trigger: "hook" | "event";
  /** The agent's role in a tracked workspace, or null outside one. */
  role: "main" | "contributor" | "recovery" | null;
  /** A root agent (launched with FOLLOW_UP_BRIEF; every tracked main is one). */
  root: boolean;
  /** The inbox and its nudge are on, and no permission prompt is showing. */
  nudgeOn: boolean;
  /** The turn changed something worth syncing. */
  changed: boolean;
  /** It called sync_workspace after the change. */
  synced: boolean;
  needsYouCalled: boolean;
  askedElsewhere: boolean;
  /** Only the outside run's file moved this turn (bookkeepingTurn): no sync reminder and no nudge. */
  bookkeeping?: boolean;
  /** The event trigger only: the developer started this turn. */
  developerTurn?: boolean | null;
  due?: readonly DueLine[];
  receipt?: NudgeReceipt;
  now: number;
  /** Invariant 280: questions the agent's card links, still open after the developer's free text this turn. */
  stillOpen?: readonly string[];
  /** coordination: tasks handed to this agent (scopes.json owners), the owned ones that came due, and their receipt. */
  ownerTasks?: readonly OwnedLine[];
  ownerDue?: readonly DueLine[];
  ownerReceipt?: OwnerReceipt;
  /** The turn told another agent where work stands (isAgentReport). */
  reported?: boolean;
  /** When the turn started (ms); 0 when the hook never saw it. */
  startedAt?: number;
  /** pr-events-go-to-the-pr-owner: the main agent's roll-up (scopes.json) and the key it last heard. */
  rollup?: { line: string; prs: Record<string, string> } | null;
  /** Each PR's state the agent last heard, by the roll-up or by its own watch. */
  rollupSaid?: Record<string, string> | null;
};
export type OwnedLine = { workspaceId: string; id: string; updatedAt: string | null; line: string };
export type OwnerLineReceipt = Record<string, { updatedAt: string | null; count: number; at: string }>;
export type OwnerReceipt = { lines?: OwnerLineReceipt; due?: NudgeReceipt };
export type OwnerDecision = { lines: string[]; due: string[]; receipt: { lines: OwnerLineReceipt; due: NudgeReceipt } | null };
export type TurnEndDecision = { sync: boolean; nudge: boolean; due: string[]; receipt: NudgeReceipt | null; stillOpen: readonly string[]; owner?: OwnerDecision; rollup?: string | null; any: boolean };
export function isAgentReport(tool: unknown, input: unknown): boolean;
export function pickOwnerLines(tasks: readonly OwnedLine[], receipt: OwnerLineReceipt, startedAt: number, now: number): { lines: string[]; receipt: OwnerLineReceipt };
export function ownerBlock(owner: OwnerDecision, native: boolean): string;
export function turnEndDecision(f: TurnEndFacts): TurnEndDecision;
export function dueBlock(lines: readonly string[], native: boolean): string;
export function turnEndMessage(d: TurnEndDecision, native?: boolean): string;
export function statusPaths(text: string | null | undefined): string[];
export type TurnPrint = { run: { size: number; mtimeMs: number } | null; tree: string | null };
export type TreeIo = { exists(path: string): Promise<boolean>; git(top: string): Promise<string | null>; stat(path: string): Promise<{ size: number; mtimeMs: number } | null>; hash(text: string): string; dirname(path: string): string; join(...parts: string[]): string };
export function treeFingerprint(cwd: string | null | undefined, io: TreeIo): Promise<string | null>;
export const TREE_GIT_TIMEOUT_MS: number;
export const RUN_ABSENT: { readonly size: -1; readonly mtimeMs: -1 };
export function runStat(file: string, stat: (file: string) => Promise<{ size: number; mtimeMs: number }>): Promise<{ size: number; mtimeMs: number } | null>;
export function bookkeepingTurn(before: TurnPrint | null | undefined, after: TurnPrint | null | undefined, followToolRan: boolean): boolean;
