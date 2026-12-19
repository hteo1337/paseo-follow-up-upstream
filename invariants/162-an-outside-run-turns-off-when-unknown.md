162. **An outside run turns off when unknown** (`an-outside-run-turns-off-when-unknown`). A run file of a line version
   or event type the reader doesn't know turns the reader off for the host until restart: no item, agent line or run
   line, and Settings → Agents says why. It never guesses. An `answers.json` of an unknown shape turns off only
   "Answered in Progress" and the pre-send re-check. A file that was replaced or rewritten rather than appended to (since
   Progress 1.19 compacts repeated reports by renaming a new file into place) is read again from the start, never from
   the old offset (`a-rewritten-run-file-reads-whole`: inode, device, size, mtime and the bytes before the offset). 
   Guarded by `tests/outside-run-reader.test.ts` and `tests/progress-run.test.ts`.
