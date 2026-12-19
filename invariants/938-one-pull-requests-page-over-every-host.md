938. **One Pull requests page over every host** (`one-pull-requests-page-over-every-host`). With Follow-up on two
   hosts or more, the Pull requests page reads every online host's copy (`useHostCopies`, `client/settings-host.tsx`)
   and merges them in the client (`mergeInboxViews`, `shared/prs-fleet.ts`): one row per PR key, the row whose host
   tracks the PR in a workspace first, read marks the latest any host holds, a host that doesn't answer leaving the
   others' rows. Each PR's actions (any batch: Send fix, Add to repairs, Merge, Approve) and its pane's reads
   (`usePrRpc`, `client/prs-fleet.tsx`) go to its owner: the host whose workspace tracks it, else the Assistant's host,
   whose sections the page shows and saves. Open workspace opens another host's workspace on that host. Read marks are
   written to every host. A batch split across hosts reads as one page batch, and any host's restart settles it as
   unconfirmed (invariant 871). No courier and no outbox. One host: `createPrsFleet` returns null and the page calls its
   own copy exactly as before. 2026-12-16, fleet stage 2 (fleet-design.md "one PR page"; the lead: "Merge each host's PR
   page in the client, dedupe by PR URL, and send each action ... to the host that owns that workspace"). Guarded by
   `tests/one-pull-requests-page-over-every-host.test.ts`.
