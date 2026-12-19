306. **A popover pads and scrolls on every Paseo** (`popover-pads-and-scrolls-on-every-paseo`). Paseo 0.20 hands
   plugin popovers a raw canvas (getpaseo/paseo#12088): no 12px padding, no scroller, a desktop popover capped at
   440px, a phone sheet at 80% of the screen. Older Paseo still pads and scrolls the body. Every host popover (today
   the composer pill, `client/pill.tsx`) draws in the kit's `popover-canvas`, vendored at `client/popover-canvas` (never
   edited; the kit isn't installed, and CI's `vendored-kit-matches-its-tag` step checks the copy against the kit tag its
   header names). On 0.20+ it pads 12px, scrolls the body and
   pins the footer; on older Paseo it passes the body through, so the padding never doubles. 2026-12-07, Paseo 0.20:
   the pill's popover drew flush to its edges on desktop and phones. Paseo 0.20's New Tab launcher also lists every
   parameterless workspace panel by title (#12327), so the side panel is titled "Follow-up side panel", apart from the
   "Follow-up" tab. Guarded by `tests/popover-canvas.test.ts`.
