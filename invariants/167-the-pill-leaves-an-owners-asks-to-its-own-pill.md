167. **The pill leaves an owner's asks to its own pill** (`the-pill-leaves-an-owners-asks-to-its-own-pill`). While
   another plugin that keeps a run is installed and enabled on the host (Paseo's plugin list, read at most once a minute
   on the tick: `OutsideRuns.refreshOwner`, `OutsideRun.ownerOn`), its own pill lists the run's asks and stuck items in
   each chat, so Follow-up's pill (its label, count, stepper and rows) leaves them out (`withoutOwnerItems`,
   `ownerPillShows`, `shared/outside-run.ts`); with the owner disabled it lists them, since nothing else in the chat
   would, and an uninstalled owner's runs show nowhere. Unknown owner state reads as on. Every other surface (Home,
   Needs you, Catch up, the phone) lists them as "Progress Q1". Guarded by `tests/outside-run-ui.test.ts`.
