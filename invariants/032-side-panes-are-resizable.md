32. **Side panes are resizable** (`side-panes-are-resizable`). Every desktop layout that puts a pane beside a
   flexible one draws it through `ResizableSplit` (`client/split.tsx`): a divider the developer drags (or moves with
   the arrow keys; Enter or double-click resets), clamped so both sides stay usable, its width a fraction of the split
   so it carries across window sizes. Home's right pane is the Display field `home_detail_fraction`, so
   `display_settings` reads it and `set_display` sets it (agent parity). A drag updates the width locally and saves
   once, on release. Phones keep their stacked layout and draw no handle. A fixed layout stays only in
   `client/pane-allowlist.ts`, with why it isn't a pane (the wide workspace view's two columns scroll together).
   2026-11-16: Home's right pane was 42 % capped at 680 px, so it couldn't grow on a wide window and nothing let the
   developer drag it. Guarded by `tests/side-panes.test.ts`, `tests/agent-parity.test.ts` and
   `scripts/screenshots.mjs --only split` (a real drag in the harness, kept across a reload; writes `split.json`).
