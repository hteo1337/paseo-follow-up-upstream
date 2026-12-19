293. **Alike rows say which** (`alike-rows-say-which`). Two Needs-you rows in the new view's index never read the same:
   another plugin's row always shows its detail as its second line (the plugin wrote it to be read beside its title),
   and any row whose title another row shares shows its own detail (`needSubs`, `shared/view-r.ts`). 2026-12-06
   (2.7.0-beta.19 live, then the stale-rows renders): two "Deferred message not sent" rows with nothing else on them,
   so which was which, and which one Dismiss acted on, took opening each. Guarded by `tests/alike-rows.test.ts`.
