100. **Compass instructions only interpret** (`compass-instructions-only-interpret`). "How to read this" (at most 600
   characters a source, 1000 for all) is plain text, control characters stripped, given to the extraction model after
   the rules and before the fenced data. It can't add a place, a tool, an output field or a destination: places are
   config, the job has no tools, the reply is parsed into a fixed schema and every note still passes validation.
   Guarded by `tests/compass-extract.test.ts`.
