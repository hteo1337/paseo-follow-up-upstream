243. **Setup asks only what must be chosen** (`setup-asks-only-what-must-be-chosen`). Setup asks only what changes
   what Follow-up does on its own: Choose's two groups (invariant 435), each row one switch or choice with its cost.
   Every choice writes what Settings writes (`CHOICE_WRITES`: follow-settings, the display and questions documents,
   set-updates). Everything else stays in Settings with its default: models, AI priority, Dispatch, the Assistant,
   Sources, cards and the pill; the done page lists the ones worth turning on, each opening its Settings spot. The
   sidebar rows and Send to Paseo have setup pages of their own (invariant 451). Auto-send still holds until setup ends, and acts only on what appears after it's on
   (invariant 203). AI priority (`rankerEnabled`) and, since 2.9, trust bypass (`trustBypassEnabled`) start off on a
   fresh install and keep their value on an upgrade: unset reads the install kind, a saved value always wins.
   2026-12-03, the developer: "think what's also needed to be added in the setup of the plugin"; setup had seven
   steps, five of them for things a new user doesn't need to choose before using it. Guarded by
   `tests/onboarding.test.ts`, `tests/setup-popup.test.ts` and `tests/fresh-install-defaults.test.ts`.
