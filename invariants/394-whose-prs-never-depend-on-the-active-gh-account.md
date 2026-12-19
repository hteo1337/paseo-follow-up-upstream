394. **Whose PRs never depend on the active gh account** (`whose-prs-never-depend-on-the-active-gh-account`). No
   GitHub read or write follows whichever account `gh auth switch` last made active. The Pull requests page (and the
   review requests that share its search) searches as every signed-in account; an account whose search fails keeps
   its rows and login from its last answer and the page says part of it is from the last read; a `gh auth status`
   that lists no account is not an answer (the last list stands, or the read fails keeping its rows), and the one
   ambient search (`[null]`) happens only with an explicit token. A repository owner the account map doesn't name,
   with several accounts signed in, is read as them in a fixed order (`ownerOrder`: the login equal to the owner, then
   by name), the first that can see it kept for that owner; a kept account that is denied heals (the owner is probed again in
   order, at most once per `PIN_REPROBE_MS`); gh CLI writes carry that same token (`tokenFor`,
   `ghWriteEnvironment`), and onboarding's GitHub check names every account. 2026-12-10, on 2.8.0-beta.0: the page
   showed another account's PRs from one read to the next; a failed account's rows vanished and an empty status fell
   back to the active account. Guarded by `tests/gh-account-independent.test.ts` (the active account flips under each
   reader). Not covered: `viewerDidAuthor` (a workspace PR's `mine`, a thread's `own`) is relative to the account that
   read the owner, so a PR by your other account reads as someone else's there.
