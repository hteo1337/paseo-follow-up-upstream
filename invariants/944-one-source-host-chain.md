944. **Every source read goes through the one host chain** (`one-source-host-chain`). The worker has one
   `SourceDirectory` (`sourceDirectory()` in server/source-tools.ts, which takes no run): its host chain is the MCP
   endpoint when one is set, then mcpproxy, then the agent reader, all set once by the worker. Every outside read
   (the ranker's chat, calendar and mail, the Morning brief's sweep and chat search, the Summary, Linked items,
   Compass, Ask, setup) reads through that chain, so it shares one discovery and one read count. `hosts.reads` counts
   every reader, so a read can't be missing from it. No reader builds its own directory or takes a run to build one.
   Readers take a `SourceDirectory`, and only tests hand them one over a fake run. 2026-12-16: with an endpoint set and
   Settings saying it served, mcpproxy's activity log still showed "Follow-up: rank today's workstreams" three times an
   hour. The ranker had its own per-run directory with no endpoint and no agent reader, and its reads never reached
   `hosts.reads`. The coordinator added: "read counts must be kept per host chain (one shared count across every
   reader), so hosts.reads can never hide a reader again." The same PR makes a list failure on a source row
   (`no longer list it`, not connected) give way to a read of that server that worked after the list, and makes a check
   read its list from the host its discovery chose. Guarded by `tests/one-source-host-chain.test.ts` (the ranker built
   as index.server.ts builds it reads through a loopback endpoint, never spawns mcpproxy, and shows in `hosts.reads`; so
   do the other readers' defaults; nothing in server/, shared/ or index.server.ts builds its own directory) and
   `tests/brief-sources.test.ts` ("a stale failure clears", on the rows and on Home's line).
