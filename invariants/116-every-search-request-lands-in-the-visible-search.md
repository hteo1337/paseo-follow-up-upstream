116. **Every search request lands in the visible search** (`every-search-request-lands-in-the-visible-search`). Every
   way to ask for Home's search (the search key, ⌘K "Follow-up: Search", `/`) ends with the caret in the Home search
   field on screen, whatever was mounted, loading or focused before. One owner holds the request
   (`createSearchFocus`, `shared/search-focus.ts`; the web adapter `client/search-focus.ts`): a request is held until
   the developer acts (a key, pointer, click, wheel, touch or typed input, heard on the window before the request's own
   key), and only the developer's own act ends it, never the request's own key: a chord's auto-repeat and a modifier
   pressed alone are not acts, and a plain character (AltGr's too) or Backspace typed before the caret lands is the
   query, kept and typed into the field when it lands, with Enter held back (`typeAhead`, `keyActs`), so none reaches
   the screen being left; only for `TYPE_AHEAD_MS` after the request, read from the key's own time (no timer), so keys
   are never eaten when no search comes on screen. While it holds the newest search field that is on screen (`surfaceVisible`) takes the caret, selecting
   its query: at once, when a field mounts, when one lays out (a Home kept mounted behind comes forward, the field
   remounts when the Overseer's status arrives) and when focus moves without the developer (`focusMoved`). It never
   fights a dialog: under a menu or modal dialog (`overlayOver`) it waits, and goes on when the dialog hands focus back.
   Once the caret has landed a focus move away is taken back at most once, so a screen reader's cursor or voice control
   is never stuck in the search; a touch screen gets no unasked focus(), and on native the first field after a request
   ends it. No timer and no retry loop. The key and ⌘K
   open Home's list unless a Home search is on screen (`requestSearch`); the route never decides, since Catch up, PR
   stats, the queue and the log share Home's route and a phone's Home route can show a row's detail, none with the
   search drawn. `/` asks only while a Home search is on screen, so a Home kept behind neither takes the key nor
   focuses a hidden field. 2026-11-25, the developer:
   "sometimes cmd+shift+k goes to the follow up homepage but not the search bar, make sure it always goes to the
   search bar". Main kept one global flag the first mounted field took: Paseo keeps an earlier Home mounted behind a
   chat (Home opened again from the sidebar's Follow-up row), so that one took it and focused a hidden input while focus
   stayed on the row or button; on Catch up, the other views and a phone's row detail the key only set the flag.
   Guarded by `tests/search-focus.test.ts` and `scripts/screenshots.mjs --only search-focus` (the key from a chat with
   Home never opened and with Home in the history, a second press, on Home with a row, a button or a text box focused,
   Home loading, Catch up, PR stats, the queue, the log, Settings, ⌘K and `/`, desktop and 390×844, and with Home as
   the sidebar view; writes `search-focus.json`). 2026-11-26, the developer on 2.4.0-rc.0 (Mac): "it goes to the follow
   up home but not focuses the search box". 2.4.0-rc.0 ended a request on any keydown: a Mac repeats a held ⌘⇧K once
   its key-repeat delay passes and a query typed while a large Home mounted ends it on its first letter, both before
   the field was on screen, so Home opened with the caret nowhere. Guarded too by `tests/search-focus-keys.test.ts`
   and `--only search-focus`'s keys shots (the key held, a query typed at once, the panel, Dispatch open; ⌘ as a Mac
   and Ctrl).
