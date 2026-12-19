244. **Setup never shows twice** (`setup-never-shows-twice`). Setup's popup opens only when the host says setup is under
   way and nobody put it away, never while either is unknown: no host answer yet, or this device's saved Close still
   loading (`setupPopup` with `closed` undefined, `setupClosed` in `client/setup-ui.ts`; the phone's device document
   arrives after the first paint). Close is the host's (`close` in `applyOnboarding`, `onboarding.json` `closed`), so a
   Close on one device holds on every device. A finished or skipped setup goes back to under way only on an explicit
   restart (Set up Follow-up again, or an agent's confirmed `set_onboarding restart`), which records `reopenedAt`;
   `start`, `step` and `close` never reopen it, and closing a reopened setup without finishing it puts the host back as
   it was (`reopenedFrom`: done or skipped, no Finish setup line), so a Set up again closed half way never keeps
   popping on another device. Every status change is logged with the action that made it. A record a
   settled setup was put back to its welcome page in before `reopenedAt` existed is repaired once at worker start
   (`repairReopened`: settled, on intro, no recorded restart → done). The ⌘K "Follow-up: Set up again" row matches only
   words about setting up again, never "checks", "gh" or "welcome". 2026-12-03, the developer: on the phone "every time
   the plugin loads ... the follow-up setup, like, welcome to follow-up. It's really annoying"; the host record of a
   setup finished weeks before read active on its welcome page (exactly what Set up again writes, with nothing saying
   who asked; no agent called it, and Settings → General's first row is Set up again, right above the release notes,
   whose welcome page links What's new), the desktop had put the popup away on its own device only, and the phone's gate decided before its
   device document loaded. Guarded by `tests/setup-never-shows-twice.test.ts` and `tests/setup-popup.test.ts`.
