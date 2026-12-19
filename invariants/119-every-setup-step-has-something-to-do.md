119. **Every setup step has something to do** (`every-setup-step-has-something-to-do`). Since 2.9 setup is the welcome
   page, Connect and Choose (invariant 435), so no step can be empty; what stays is that setup never reads as broken: a
   provider Paseo is still loading is "still checking" (re-checked every 3 s for up to a minute), never "no provider
   ready", and with none at all there's one Agents note, not an alarm per provider; GitHub missing or signed out is an
   off row that says what needs it and how to turn it on, and GitLab's row (`glabCheck`) only says what glab adds. A
   step an older setup saved (2.7-2.8's `setup`; 2.6's checks, defaults, shipping, reviewers, updates, helpers, tour)
   resumes on Connect (`stepSchema`, `LEGACY_STEPS`). 2026-11-25, the developer: onboarding is the
   gate before sharing Follow-up; tried as a stranger (a packed tarball on a fresh PASEO_HOME with no gh, no mcpproxy,
   and Claude only, Codex only, another provider only or none), a host without GitHub walked two empty GitHub steps
   and a host with no provider saw red on every helper. Guarded by `tests/onboarding.test.ts` and
   `scripts/screenshots.mjs --only onboarding --variant <no-gh|claude|codex|other|none>` (both pages, desktop and
   390×844, light and dark; writes `onboarding-<variant>.json`).
