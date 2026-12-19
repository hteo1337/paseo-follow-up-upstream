110. **Follow-up works without GitHub** (`works-without-github`). GitHub is an optional integration. On a host with no
   GitHub CLI, or with it signed out, everything that isn't about GitHub works as with it (workspaces, Needs you,
   questions, briefs, Catch up, the Overseer, tasks, Compass), and setup lists GitHub as optional (an `off` row with
   the install link and `gh auth login`), never a failure. Every GitHub surface and agent tool (PR status, repairs,
   Merge, reviewers, `wait_for_checks`, PR stats, deploy checks, the brief's review requests) says in one line what's
   missing and how to turn it on (`githubOffText`, `shared/github-setup.ts`), never an error that points at Refresh,
   and never a promise it can't keep (a check watch that can never answer). While GitHub is off nothing runs `gh`,
   requests GitHub, retries or logs on a timer: one `GithubSetup` (`server/github-setup.ts`) answers every path, looks
   again only with stat calls, and checks again only when gh, its `hosts.yml` or a token variable changed, so turning
   it on is picked up without a restart. 2026-11-25, the developer: "it shouldn't be a requirement for the plugin, it
   should be part of the plugin onboarding to check for that and prompt the user to install if he wants that
   integration". Harness runs without gh found setup's GitHub row red, PRs reading "check gh authentication", Merge
   and Add reviewers asking for a Refresh that couldn't help, `wait_for_checks` promising a message it could never
   send, and, signed out, `gh auth token` spawned 8 times in 90 s. Guarded by `tests/works-without-github.test.ts`,
   `tests/works-without-github-worker.test.ts` (the real worker, no gh on the host) and `npm run test:no-gh`
   ([docs/prs.md](docs/prs.md#without-github-optional-integration)).
