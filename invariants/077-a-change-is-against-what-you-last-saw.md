77. **A change is against what you last saw** (`a-change-is-against-what-you-last-saw`). "Since" in the brief is a
   stored point: when the developer last read it before this viewing session (`seen.prior`, moved only by the
   developer's own open, `markSeen`), else the last workday's sweep (`workdaySince`), never a rolling window, and an
   agent's read never moves it. Changes fold per issue over every sweep since (`changesSince`), so a raise taken back
   says nothing. Guarded by `tests/linear-queue.test.ts`.
