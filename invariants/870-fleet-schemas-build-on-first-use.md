870. **Fleet schemas build on first use** (`fleet-schemas-build-on-first-use`): the zod objects of the fleet (one
   Assistant across hosts, invariant 478) are `lazySchema(() => ...)` (`shared/lazy-schema.ts`, built
   once on first use; since invariant 894 every top-level schema is): the schemas in `shared/assistant-host.ts` and `server/fleet.ts` and every fleet RPC
   contract's input and output in `shared/contracts.ts`. The worker imports every contract at start, so an eager
   schema of a feature only some setups use is built inside test:scale's cold-start peak on all of them. 2026-12-15:
   #802 added them eagerly (+1.03 MB of retained heap on import, measured locally; +0.27 MB lazy), main's judged peak
   read 341-342 MB after it against 337.5 for the tree before, and scale-drift went red. Guarded by
   `tests/fleet-schemas-lazy.test.ts` (importing the worker's modules builds none and the first parse does; every fleet
   contract is a lazySchema stand-in, `isLazySchema`; neither fleet module declares an eager top-level schema).
