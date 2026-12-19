341. **A sign-in callback is local and single-use** (`sign-in-callback-is-local-and-single-use`). A pasted sign-in
   address finishes only a login Follow-up started (`mcp login --no-browser`) in the last `LOGIN_TTL_MS`, and only as
   `http://localhost` or `http://127.0.0.1` on that login's own port and redirect path, with a `code` and no user info
   (`checkCallback`); the same address is refused the second time (only its hash is kept). Follow-up never fetches it:
   it goes to that login's own input, so nothing is requested on the developer's behalf from an address someone pasted.
   A claude.ai connector gets a link to claude.ai's connectors page and no paste field. Stop ends every login Follow-up
   started. Guarded by `tests/source-setup.test.ts` (another host, port or path, https, user info, no code, a lookalike
   host, reuse) and `tests/source-setup-service.test.ts`.
