// The sync twin of server/atomic-write.ts's writeFileAtomic (invariant 351, `one-atomic-write-helper`), for the scripts
// that run under plain Node before tsx or the package's TypeScript exist (scripts/build.mjs and what it imports). Same
// rule: a temp file beside the target with a unique name (pid, a counter and a random suffix), then a rename, and the
// temp file removed when either fails. A reader in another process sees the old file or the new one, never a truncated
// half (`a-shared-file-is-written-whole`): tests/hermetic-env.mjs builds the generated sources while other test files
// may already import them.
import { randomUUID } from "node:crypto";
import { renameSync, rmSync, writeFileSync } from "node:fs";

let sequence = 0;

export function writeFileAtomicSync(path, data) {
  const temporary = `${path}.${process.pid}.${++sequence}.${randomUUID().slice(0, 8)}.tmp`;
  try { writeFileSync(temporary, data); renameSync(temporary, path); }
  catch (error) { rmSync(temporary, { force: true }); throw error; }
}
