173. **The reply draft is kept** (`a-reply-draft-is-kept`, `the-box-grows-with-the-words`). The reply box under Chat
   keeps a draft per agent through a fold, leaving, a remount and a reload; Send clears it on both sides. Its
   words are the agent's own composer draft through Paseo's public `useComposers` (`prompt`, `setPrompt`; 0.16+), so the
   box and the chat show one text, both ways, without a reload; where Paseo can't give that composer they are kept on
   the device instead (localStorage). A keystroke is never lost to the composer's late echo of an older write
   (`DraftSync`). Images stay in Follow-up's own draft (IndexedDB on the web): a plugin can't read or add the
   composer's images, and the box says so in one line when it shares the words. This is not Put in chat (invariant 20),
   which still never calls `setPrompt`. The box grows with the words up to a cap, then scrolls; on desktop it also drags
   taller. 2026-11-29, the developer: "The text is not remembered here. I would like the text here to be the same as in
   the composer". Guarded by `tests/reply-draft.test.ts`.
