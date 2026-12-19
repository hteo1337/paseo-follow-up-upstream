930. **A secret value goes only to its file** (`a-secret-value-goes-only-to-its-file`). A secret an agent asks for with
   `request_secrets` (shared/secret-requests.ts, server/secret-requests.ts) exists in three places: the row's field, the
   one press's input (`follow.alert-act`'s `value`) and its file, written 0600 through the kit's secret core on the
   agent's host. Nothing Follow-up keeps, logs, queues, pushes, replies or draws holds it.
   - A request records the name, kind, label, why, who asked and, after Write, the path; never the value.
   - Errors name the secret and never quote the value (a failed check, a failed write, a double press); a row's
     failure text goes through `withoutValue`.
   - The agent's message carries the path and how to use it, never the value.
   - Follow-up's own rows are handled in the worker (`withSecretWrites`), never through the daemon; no other plugin may
     send the source `follow-up` (`follow.attention-set` refuses it), and `alert_action` refuses a value for a secret
     row, since a value an agent typed would have passed through its model.
   - Remove closes the request without a file and sends the agent nothing (invariant 59).
   2026-12-16, the developer: "add an option for follow-up requests to request secrets nicely" (inspired by the Blind
   Secrets plugin). Guarded by `tests/secret-requests.test.ts`: a random canary through Write, a failed check, a failed
   write, a double press and Remove is found only in its file.
