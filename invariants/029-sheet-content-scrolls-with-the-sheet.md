29. **Sheet content scrolls with the sheet** (`sheet-content-scrolls-with-the-sheet`). Every client ScrollView and
   FlatList comes from the kit (`@getpaseo/plugin/client/ui`), which hands the pan gesture to the list inside a Paseo
   bottom sheet or popover and is React Native's own everywhere else; a React Native one stays only in
   `client/scroll-allowlist.ts`, with why it never renders inside a sheet. A sheet coordinates one scrollable, so
   nothing nests a second scroll view in a sheet's body on phones (Report an issue's sheet has none since 2.7: no Send to). A field
   inside a Modal is the kit's TextInput, which keeps it above the keyboard. 2026-11-15: on a phone, Send to showed
   about six agents and nothing below them, "A new agent" included, could be reached. Guarded by
   `tests/sheet-scroll.test.ts` and `tests/report-send.test.ts`.
