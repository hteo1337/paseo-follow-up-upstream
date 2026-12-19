import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

let sequence = 0;

/** A temp name beside `path` no other write (this process or another) uses: pid, a counter and a random suffix. */
export function temporaryPath(path: string): string {
  return `${path}.${process.pid}.${++sequence}.${randomUUID().slice(0, 8)}.tmp`;
}

/**
 * The one writer of Follow-up's own files (its plugin data dir): write a unique temp file beside `path`, then rename it
 * over `path`, so a reader never sees half a file and the last write lands whole. A `<path>.<pid>.tmp` name was shared
 * by every write in one process: two concurrent writes renamed the same temp file and all but one rejected with
 * ENOENT. The temp file is removed when the write or rename fails. User-owned config files (often symlinks) go
 * through server/write-through.ts instead. Invariant 351 (`one-atomic-write-helper`).
 */
export type WriteStep = (path: string, data: string | Uint8Array, options: { mode: number }) => Promise<void>;

/** `write` fills the temp file (default `fs.writeFile`; a test passes a slow one to stand in for a stalled process). */
export async function writeFileAtomic(path: string, data: string | Uint8Array, options: { mode?: number; mkdir?: boolean; write?: WriteStep } = {}): Promise<void> {
  if (options.mkdir) await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = temporaryPath(path);
  try {
    await (options.write ?? writeFile)(temporary, data, { mode: options.mode ?? 0o600 });
    await rename(temporary, path);
  } catch (error) { await rm(temporary, { force: true }).catch(() => undefined); throw error; }
}
