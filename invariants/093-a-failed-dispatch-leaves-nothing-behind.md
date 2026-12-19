93. **A failed dispatch leaves nothing behind** (`a-failed-dispatch-leaves-nothing-behind`). A workspace Paseo refused
   is not retried; an agent that can't start archives the workspace just created, and the record says what was left (or
   where to look if the archive failed too). A worker restarted mid-create marks the dispatch failed and never creates
   again blind. Guarded by `tests/dispatch-flow.test.ts`.
