160. **One link opener** (`one-link-opener`). Every link Follow-up opens goes through `client/open-link.ts`
   (`openLink`, `openLinkQuietly`, `useOpenLink`), and nothing else calls `openExternalUrl`, `Linking.openURL`,
   `window.open` or `openBrowser`. A loopback link (`localhost`, `*.localhost`, `127.0.0.0/8`, `[::1]`, `0.0.0.0`;
   `isLoopbackUrl`, `shared/link-open.ts`) opens in Paseo's own browser, in the workspace the link belongs to, when the
   host has one (Paseo 0.18's desktop app, `navigation.openBrowser`): only that browser reaches a page on the daemon
   host's loopback, by tunnelling through the daemon. Everything else, and every link on the phone, on the web app or
   without a workspace, opens in the system browser as before (`linkTarget`). Timeline items get no navigation, so
   every navigable surface registers its browser (`LinkBrowser`, mounted with the report host in index.client.tsx), and
   each surface that shows one workspace says which (`LinkWorkspaceProvider`: the brief card, the workspace view,
   `QuestionBody`, Needs you, Catch up's card). The pinned SDK predates `openBrowser`, so it is feature-checked at run
   time. 2026-11-28, the developer: a `http://localhost:8787` link in an Action's text opened the system browser, which
   can't reach the VM's loopback. Guarded by `tests/link-open.test.ts` (the rule, the opener, and a sweep for any
   other opener).
