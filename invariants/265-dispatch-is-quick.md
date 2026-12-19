265. **Dispatch is quick** (`dispatch-is-quick`). Picking an action closes Dispatch as soon as `follow.dispatch`
   accepts it; nothing waits on Paseo with the sheet open, and there is no result screen (no step list, no Start
   another: reopening Dispatch is the same). One toast follows the dispatch, updated in place
   (`followDispatch`, `client/dispatch-toast.ts`; its words are `dispatchToast`, `shared/new-view.ts`): "Starting
   <short title>…", then "Started" with Open workspace and Undo (inside the Undo window), or "<short title> didn't
   start: <why>" with the failure's remedy (Change agent, Change base, else Try again), which reopens Dispatch on the
   source with that field open. A failure also stays on Home's dispatch row for the hour, so a missed toast loses
   nothing, and Home's row never toasts a dispatch the toast follows; on a Paseo without the home feed the row re-reads
   once when the toast's follow settles (it read on close, before the dispatch finished). Keys run actions from anywhere in the sheet:
   ⌘↵ (Ctrl+↵ off a Mac) the first, green action (Open it on a source with a workspace), ⌥↵ the second, ⌥⇧↵ the
   third; plain ↵ also runs the first, but only when no other control has focus: in the note or an edit field it types, and on a focused button (the second action, More, a row) it runs that button (`keyTarget`). Each button and More's list show their chord
   on desktop web. No digit chords: Paseo binds every Cmd/Ctrl/Alt digit at window capture. 2.7.0-beta.7, the
   developer: "I want the dispatch feature to be quick". Guarded by `tests/new-dialog.test.ts`,
   `tests/new-view.test.ts` and `tests/new-settings.test.ts`.
