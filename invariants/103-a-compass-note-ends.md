103. **A Compass note ends** (`a-compass-note-ends`). Every note has an end: its date plus `graceDays`, `undatedDays`
   after it was last said, a retraction, or a newer note from the same source on the same subject. A note pinned by hand
   ends on its date, or when it is unpinned if it has none (the developer's unpin is its end). An ended note leaves
   AI priority at once. Notes from different people that disagree are all kept, attributed: Follow-up never picks
   between people. Guarded by `tests/compass-extract.test.ts`.
