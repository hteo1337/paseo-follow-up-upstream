255. **A card reads back as show_card takes it** (`card-reads-back-as-input`). `show_card {id}` alone returns the shown
   card as `card`, in show_card's own input form (`cardAsInput`, `shared/cards.ts`): show it again unchanged and nothing
   changes, or change one block and send the card back. Media keep the workspace path they were shown from; a read
   writes nothing and moves nothing. `workspace_status` lists the card ids; `workspace_cards` gives blocks in the same
   form. 2026-12-05, the compaction report: to update one block an agent had to remember the whole card, and after a
   compaction the coordinator dug the card's JSON out of its own transcript. Guarded by `tests/cards.test.ts`.
