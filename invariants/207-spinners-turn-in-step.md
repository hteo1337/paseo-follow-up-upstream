207. **Spinners turn in step** (`spinners-turn-in-step`). Every spinner on a page shows the same angle at the same
   moment, wherever it is (Home's rows, the sidebar view, Agent's tasks, any other `Spinner`), and one that mounts
   later joins the shared phase instead of starting its own turn. On the web each `Spinner` (`client/motion.tsx`)
   sets its CSS animation's `startTime` to one origin, `spinStart` (`shared/spin.ts`), the document timeline's zero,
   so its angle depends on the page's clock alone. Native spinners are the platform's own and keep their own phase.
   Position and layout are unchanged. Under reduced motion every `Spinner` holds still: the same LoaderCircle mark in
   the same colour and size (`useReducedMotion`), for every caller. A working agent in the new workspace view (its
   Agents rows, a subagent, the reader's head, the overview's main agent) draws this `Spinner`, never a still
   LoaderCircle (2026-12-05, the developer: the Agents list's working icon didn't spin). 2026-12-02, the developer: "the \"working\" icon animation is not lined up …
   it's lined up, just the animation itself of the icon is at different times for each workspace": react-native-web's
   `ActivityIndicator` starts its spin when its element mounts, so rows that turned Working at different times spun at
   different angles. Guarded by `tests/spinner-phase.test.ts`, `INVARIANTS` and `scripts/screenshots.mjs --only
   spinner-phase` (spinners mounted half a turn apart within 4° of each other, no wobble; writes
   `spinner-phase-after.json`), and `tests/view-r-tab.test.ts` (the view's working agent row, reduced motion).
