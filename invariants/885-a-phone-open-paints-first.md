885. **The first frame after a load carries only what it shows** (`a-phone-open-paints-first`). On a phone the first
   frame after Follow-up loads is one long task (Paseo decodes and compiles the bundle, the client starts, the sidebar
   renders) with nothing painted in between, so it holds only what that frame draws: a touch layout's list draws
   `FIRST_DRAW_ROWS.touch` rows in its first commit (a phone shows about five; the rest come in the list's next
   batches, below the fold), and work the frame never reads, such as the timezone report, runs `afterFirstPaint`
   (`shared/first-paint.ts`). 2026-12-16, measured on about 170 workspaces at 4x CPU: the no-paint task was ~1.8 s; the
   developer's ask behind it: "I want the sidebar to load instantly". Guarded by `tests/first-paint.test.ts`.
