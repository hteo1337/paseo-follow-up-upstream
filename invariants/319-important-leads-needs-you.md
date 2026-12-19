319. **Important leads Needs you** (`important-leads-needs-you`). The developer can mark any workspace Follow-up has a
   record of (followed or not, not archived) Important from its row menu (Mark important / Not important), and an
   agent can with `mark_important` (planned, confirmed, recorded as `agent:<id>`). Both run one mutator
   (`controlWorkspace` `important`, stored as `Workspace.important`). Every surface that lists Needs you (Home, the
   sidebar view's own sort, Catch up's deck) orders it through `compareFor` (`shared/sort.ts`). Priority: blocking
   asks first (tier 0), then the rows of Important workspaces, then the ranker's score and urgency, so the ranker
   orders only within each group; Recent, Oldest waiting and Name: Important rows first, the rest as before; outside
   Needs you the mark changes nothing. The row says why it moved: a quiet star after its
   title (`IMPORTANT_STAR`, muted, at the meta size) and "Important" in its label, and the workspace view's head wears the same star. Marking
   moves no activity time (Recent keeps its order), and a Transfer move carries it. It is not Paseo's pin. 2026-12-08,
   Q251 = B: "Important" on a workspace puts it first in Needs you, over the ranker, as its own toggle. Guarded by
   `tests/important-leads-needs-you.test.ts` and `tests/row-menu.test.ts`.
