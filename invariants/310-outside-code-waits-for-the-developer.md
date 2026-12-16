310. **Outside code waits for the developer** (`outside-code-waits-for-the-developer`). Agent parity stays (an agent
   can ask for every action the developer can click), but an action that installs, updates, downloads or starts code
   from outside Follow-up runs only on the developer's Approve. The one list is `OUTSIDE_CODE` in `shared/approvals.ts`,
   keyed by RPC: `follow.set-up-send-to-paseo` (install and turn-on), `follow.install-update`, `follow.retry-move`, and
   `follow.set-updates` when it turns on mode auto or channel beta. A change to Paseo's own settings waits the same way: `follow.turn-on-tools` (Turn on Paseo's tools, invariant 918), whose row says it changes Paseo's settings. The agent tool's dry run says what and from where;
   its confirm files a request (`server/approvals.ts`) shown as a Home-level Needs-you row with Approve and Decline
   (`client/alert-rows.tsx`), and runs nothing. Approve runs it once as the asking agent; Decline drops it;
   `follow.approval-act` refuses any caller but the developer. The worker's RPC bridge (`server/rpc-bridge.ts`) refuses
   an agent's direct call to any listed RPC, so no other path skips the request. The developer's own buttons run
   directly, as before. A new RPC that installs or starts code joins `OUTSIDE_CODE`. 2026-12-07, Paseo's plugin review
   of 2.7.0: the agent that planned "install Send to Paseo" could confirm it itself, which installed and started the
   `send-to-paseo` npm package with no action by the developer. Guarded by `tests/agent-install-approval.test.ts`.
