819. **Loading is never static text** (`loading-is-never-static-text`). A client loading state draws the content's
   shape with the shared loading set in `client/motion.tsx` (`Skeleton`, `SkeletonText`, `SkeletonRows`,
   `SettingsSkeleton`, `StatsSkeleton`, sized like what replaces them and held back by `AfterDelay`, 250 ms, so a fast
   read never flashes), or for a small inline wait a `Spinner` or a Button's `loading` with its title kept; never a
   static "Loading…" or "Reading…" line, a title swapped for "Sending…", or a bare `ActivityIndicator`. Light and dark
   through `skeletonColor`, still under reduced motion; a screen reader hears the set's label. 2026-12-15, the
   developer: "Also nicen up the loading indicators when stuff is loading, I don't want to see static text". Guarded
   by `tests/loading-indicators.test.ts` (every client file, none exempt)
   ([docs/client.md](docs/client.md#loading-states)).
