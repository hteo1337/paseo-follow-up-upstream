209. **A settled Done check is not queued again** (`a-settled-done-check-is-not-queued-again`). A sent Done check
   that settles without a declaration stays delivered for the same completion condition. Its row reads “Done not
   declared” and includes any recorded acknowledgment. Ask to finish again in the row menu sends a new check in that one
   click (refused while another message is queued or awaits acknowledgment) and leaves earlier delivery evidence in place. An older acknowledgment with no send timestamp
   carries no reason or Ask again action. Only a main agent’s declaration can record Done. Guarded by
   `tests/done-check.test.ts` and
   `INVARIANTS` ([docs/workspaces.md](docs/workspaces.md)).
