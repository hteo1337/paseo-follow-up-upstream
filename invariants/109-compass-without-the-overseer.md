109. **Compass works without the Overseer; the Overseer never reads a source** (`compass-without-the-overseer`). Every
   Compass read, extraction, match and suggestion runs as Follow-up's own job (the worker's loop, `AiJobs` on the
   Summaries role), with the Overseer off or never started; `server/compass.ts` takes no Overseer dependency. The
   Overseer sees Compass only through its digest block (`digestLines`: this week's plan and at most 12 live notes,
   `who · until · what · where · note id`, built from Compass's notes only when its digest is built and only while a
   note is live, about 300-400 tokens and nothing on any other turn) and the `compass_*` tools; it never gets a source,
   a reader or a read of its own. Setup through the Overseer writes the same config as Settings (`set_compass`, dry
   run then confirm). Design §15: running reads on the Overseer would cost a full turn every 2 h, grow its
   conversation and make Compass depend on it. Guarded by `tests/compass-overseer.test.ts`.
