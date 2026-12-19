435. **Setup pages have one job each** (`setup-pages-one-job-each`). Setup is four pages: Welcome (what Follow-up is,
   what it adds to agents, chats and pull requests, how to undo it), Connect (what it needs: GitHub, GitLab, the agent
   providers, tools only when something is wrong), Choose (what it may do on its own: "With your agents" and "In the
   background"), In your sidebar and Send to Paseo (invariant 451), Works well with (only while a recommended plugin isn't
   installed, invariant 917), and Done (what is now true, Try next, More you can
   turn on). The steps are `intro`, `connect`, `choose`, `sidebar`, `send` and `works` (`ONBOARDING_STEPS`); a step an older version saved (2.7-2.8's `setup`, every `LEGACY_STEPS` name) resumes
   on Connect. No setup page shows a model picker or a big-feature switch: those live in Settings, one tap from Done.
   Skip is on every screen size, phone included, and means "use the defaults"; Close (X) means "come back later".
   2026-12-13, the setup audit: one step mixed checks, chat switches, jobs with model pickers and four feature
   switches, and the welcome page named no hooks, tools or cards. Guarded by `tests/onboarding.test.ts`,
   `tests/setup-popup.test.ts`, `tests/job-rows.test.ts` and `scripts/screenshots.mjs --only setup-popup`.
