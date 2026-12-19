494. **A quota stop waits** (`a-quota-stop-waits`). A turn a provider's renewable usage limit stopped is waiting, not
   an ask: a failed turn whose text is Claude's or Codex's own usage-limit stop (`quotaStop`, `shared/quota-stop.ts`)
   takes Session Guard's waiting path (no flag, no error brief) and Home lists it under Waiting on others ("Waiting for
   provider quota · resets <time>", or "reset time unknown" unless exactly one account of that provider reads 100% in
   Smart Session's usage read), never Needs you or Catch up; Follow-up's automatic hold from that turn waits with it
   (`quotaHold`). A permission, a question or a sign-in or billing ask in the same workspace still shows in Needs you;
   a generic rate limit, an empty credit balance or spent extra usage stays an ordinary error. The failed turn stays
   one click away, its recovery unchanged. While Session Guard doesn't protect that agent a quiet line points to Smart
   Session's Pause at the limit, once per group: on the group's first quota row of each kind (`quotaHintOnce`,
   `shared/list-entries.ts`), so two stopped rows never repeat the same two lines. 2026-12-15 (issue #743): several workspaces hitting one allowance filled Needs you
   and Catch up with error cards nobody could act on before the reset. Guarded by `tests/quota-stop.test.ts`
   ([docs/needs-you.md](docs/needs-you.md#home)).
