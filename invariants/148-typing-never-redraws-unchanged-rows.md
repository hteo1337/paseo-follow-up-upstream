148. **Typing never redraws unchanged rows** (`typing-never-redraws-unchanged-rows`). A key in Home's search redraws
   only the rows whose drawn content moved. `Row` (`client/home-list.tsx`) compares its search hit by value
   (`sameHit`, `shared/search.ts`), never by identity, since every key builds new hit objects; the result pick handed
   to rows is one stable callback; and a row's `ChipRail` and time are memoised on its `sig`, so a highlight that moves
   redraws the row's text, not its chips. The field takes each key at once and the results follow at low priority
   (`useDeferredValue` in `useOmnibox`, `client/home-chrome.tsx`), so a newer key drops a list render still running;
   Enter reads the typed query's own results (`enterItem`), never the list a key behind. 2026-11-27, the broad perf
   check on the live-sized seed: typing "ledger" took 2.0-2.4 s on a phone at 6x CPU (~350 ms a key) and drew 27,700
   components for six keys, every one of ~60 results with its chips and time on every key. Guarded by
   `tests/search-rows.test.ts` (the real `HomeList`: same query again draws nothing, a key that moves no highlight
   draws no row, a key that moves one draws that row and no rail).
