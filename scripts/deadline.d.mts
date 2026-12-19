export function timeoutLine(opts: { what: string; minutes: number; phase: string | null | undefined }): string;
export function deadline(opts: {
  minutes: number;
  what: string;
  phase?: () => string | null | undefined;
  onTimeout?: () => unknown;
  graceMs?: number;
  code?: number;
  exit?: (code: number) => void;
  log?: (line: string) => void;
  timers?: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
}): { clear(): void; readonly fired: boolean };
export function killGroup(child: import("node:child_process").ChildProcess, killAfterMs?: number): Promise<void>;
