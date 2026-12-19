1038. **A CI measurement ends at its own deadline and says where it stuck** (`measurement-steps-say-where-they-stuck`).

A measurement CI runs (`scale-check.mjs`: test:scale, scale-live, the probes and planted runs; `scale-paired.mjs`:
the same-runner round) ends at a deadline of its own, before the step's `timeout-minutes`, with one line:
`::error::<what> timed out after N min while <phase>`. It stops what it started first (its daemon; a child's whole
process group, `killGroup`). Each deadline is about twice the slowest real duration: scale-check 25 min a read plus the
windows its arguments add, scale-paired 10 min for the base's npm ci, 28 a read (above scale-check's, so the read names
its own phase first) and 105 the round. ci.yml's step timeouts (verify 45, the round 110, test:install 10, from 170
verify jobs) are the backstop and sit at or under the job's. A read that reached a deadline fails the round with that
line, never as a missing reading. 2026-12-17: #1024's round read more (npm ci and eight reads, ~80 min) and was
cancelled by hand at 73 min, held one of the five PR runner slots meanwhile (the round now runs in a slot of its own, invariant 1038.2), and its log could not say whether a read
was stuck; it was still reading. The brief: "an in-script deadline that prints a clear 'timed out after N min while
<phase>' line, so the failure is loud and says where it stuck". A round reading more also stops after its third pair once the fourth can't change any leg's verdict (`moreSettled`, the same verdict as all four in every case; invariant 919). Guarded by `tests/deadline.test.ts` (a fake hang ends
at its deadline naming its phase, its cleanup runs and a hung cleanup is cut off, a stuck child ends with its
grandchild, the steps carry timeouts and the deadlines nest) and `tests/scale-paired.test.ts` (#1024's reads settle at six; on the fixture's resampled rounds a settled round's verdict is all eight reads').
