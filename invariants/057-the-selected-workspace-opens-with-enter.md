57. **On Home, the selected workspace opens with Enter** (`the-selected-workspace-opens-with-enter`). However a
   workspace was selected (a click, the arrow walk, a search pick, a ⌘K pick, coming back to Home), Enter opens its
   chat, as Open full does; O does the same, as in Catch up. A focused row opens itself; with nothing focused the
   selection opens (`enterTarget`, `shared/list-keys.ts`). In the search, the first Enter shows the result in the pane
   and Enter again on the result already showing opens it; with the query cleared, Enter opens the selection
   (`searchEnter`). Enter on any other control (a button, a chip, a field, a menu, a dialog, the composer) stays that
   control's. S shows Home's keys from one list (`HOME_KEYS`, `shared/home-keys.ts`), the same letter as Catch up's.
   Esc keeps its meaning: in the search it clears, then leaves the field; elsewhere it is Paseo's. 2026-11-18, Tom on
   2.2.0: "I press cmd+/ to go to search, search a workspace, press enter and it open the panel, I want to press enter
   again to go to the workspace itself"; Enter opened only a focused row, and the search field blurred on submit (a
   single-line TextInput's default) while its results stayed up, with Home's list keys off during a search, so the
   second Enter reached nothing. The search keeps its cursor after a pick (`blurOnSubmit={false}`), and Home's keys
   stay on while results show. Guarded by
   `tests/home-keys.test.ts` and `scripts/screenshots.mjs --only home-keys` (each way of selecting, then Enter, lands
   in the chat; writes `home-keys.json`).
