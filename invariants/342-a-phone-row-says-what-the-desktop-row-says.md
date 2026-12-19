342. **A phone row says what the desktop row says** (`a-phone-row-says-what-the-desktop-row-says`). A Home row's chips
   (its badges, "Conflict", "Approved", "Merge ready", "Budget reached", "Muted turn", and its PR chip with its checks)
   come from one list, `railChips` (`shared/home.ts`), on every layout: the desktop rail draws it as chips and a phone
   row draws it as text in its meta line through `metaChips(rail, "touch")`, in the same order. The sidebar view's
   one-line rows (`metaChips(rail, "dense")`) keep the PR alone, as Paseo's own rows do, on a phone too. A fact is never desktop-only,
   and nothing on a narrow row reads `s.pr` on its own. 2026-12-08 renders: a workspace whose PR conflicted read
   "Conflict #7311 ✓" on Home at 1440 and "#7311 ✓" at 390: the phone drew the PR summary alone, and Conflict is a
   row badge. Guarded by `tests/phone-row-says-the-rail.test.ts`.
