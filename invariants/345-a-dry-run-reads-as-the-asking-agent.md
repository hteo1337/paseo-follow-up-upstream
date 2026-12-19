345. **A dry run reads as the asking agent** (`a-dry-run-reads-as-the-asking-agent`). A planned tool's dry run reads its
   `before` (the read tool for the same RPC, `server/agent-actions.ts`) as the agent that asked, the same actor its
   confirm runs as, never as the developer or the worker. A read that refuses that agent leaves the dry run with no
   `before` (null), so a dry run never shows an agent something its own action couldn't read. 2026-12-09, from the
   Pull requests page's `pr_reply`: its dry run read the thread as the developer and showed no refusal where the
   confirm refused the agent. Guarded by `tests/dry-run-reads-as-agent.test.ts`.
