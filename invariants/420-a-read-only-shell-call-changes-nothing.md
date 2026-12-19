420. **A read-only shell call changes nothing** (`a-read-only-shell-call-changes-nothing`). A turn that only read is an
   answer, whatever tool it read with, so it gets no sync reminder. A shell call (Claude's Bash, Codex's shell and
   exec_command) is read-only when every segment of its command, across pipes and chains, is a known reader (grep,
   cat, ls, head, sed without -i, find without -exec or -delete, git log/show/diff/status, gh … view/list/search, gh api
   as a GET, …) and nothing in it writes or runs other code (a redirect to a file, a here-doc, `$(…)`, xargs, tee).
   Anything not known for sure counts as a change: a push, `gh pr create` or a deploy moves no file and still needs the
   sync. One rule, `readOnlyCall` (`shared/turn-checks.mjs`), read by the Stop hook's PostToolUse (`workAt`) and the
   turn-end check (`changedSomething`, from the shell item's command). Issue #744: every answer that investigated with
   Bash got the sync continuation, and the reply written after it replaced the answer as the turn's visible message.
   Guarded by `tests/read-only-shell.test.ts` and `tests/sync-changed-turn.test.ts`.
