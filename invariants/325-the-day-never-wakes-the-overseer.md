325. **The day never wakes the Overseer** (`the-day-never-wakes-the-overseer`). The daily message is built by a job
   (`DailyMessages`, `server/daily-message.ts`; one fast-model call, `day-asks`, only when the chat read found
   messages), never by an Overseer turn, once each workday after the sweep time from the worker's one loop
   (`the-brief-has-one-timer`) and on Regenerate. Regenerate is rate-limited (`REGENERATE_MIN_MS`, never two at once)
   and answers at once; the build runs in the background. Zero sources on: no read and no model call. Its card never
   resumes the Overseer (invariant 1). Guarded by `tests/daily-message-service.test.ts` and
   `tests/off-means-fully-off.test.ts`.
