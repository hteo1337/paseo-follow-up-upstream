123. **Setup is one popup** (`setup-is-one-popup`). A first install opens setup as one popup, a dialog on desktop and a
   sheet on a phone: a welcome page (the logo, what Follow-up is, what it adds to agents, chats and pull requests,
   how to undo it, Start; What's new one quiet link away, except on a first install), then the steps, then a done page. It opens on whichever Follow-up surface mounts first (Home, the
   workspace panel, the sidebar item), once per app session, like What's new (`SetupGate`, `client/setup-gate.tsx`;
   the rules are `setupPopup`, `finishSetupLine` and `setupOwner` in `shared/setup-popup.ts`). Close (X) puts it away on
   every device (the host's `close`, invariant 244; `follow-up.setup.closed` in the device's view state is the older
   per-device Close, still honoured and told to the host once): setup stays on its step, and Home shows one "Finish
   setup" line that opens the popup again on that step. Setup ending (finished, skipped, by the developer or an agent)
   and Set up again clear the Close. Agents' `onboarding_status`, `onboarding_checks` and `set_onboarding` (which
   gained `close`) keep their actions, and an older step name reads as Connect (invariant 435); existing installs and upgrades
   see no popup and keep What's new. The desktop dialog has one height for every page, so moving between steps never
   resizes it; its copy names no agent provider. 2026-11-26, the developer: a first install should get "a proper,
   professional welcome popup with the logo" instead of the plain release notes, and setup should live in that popup,
   not Home's panel. Before, a first install saw setup take Home's place, with nothing on the other surfaces. Guarded
   by `tests/setup-popup.test.ts` and `scripts/screenshots.mjs --only setup-popup` (welcome, Connect, Choose, done;
   desktop and 390×844, light and dark).
