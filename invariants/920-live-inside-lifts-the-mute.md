920. **Live inside lifts the mute** (`live-inside-lifts-the-mute`). An area drawn muted (an Off feature's settings,
   `FeatureBody` in `client/features.tsx`: opacity 0.5, still editable because they apply once it's on) shows at full
   strength while anything inside it is live, so a live control never looks disabled; it mutes again once that ends.
   A control raises it with `useLiveInside(live)` (`client/live-inside.ts`), counted per area; the dictation bar
   (`EngineBar`) raises it while it shows, and a focused field inside counts too (focus within, invariant 287's blur
   rule). 2026-12-16: a recording in Sources' "How to read your sources" with the feature off drew its stop button,
   bar and Done at half strength. Guarded by `tests/live-inside-lifts-mute.test.ts`.
