262. **Another plugin's ask is one Needs-you row** (`another-plugin-s-ask-is-one-needs-you-row`). What another plugin
   needs the developer for comes in through one RPC, `follow.attention-set { source, ttlMs?, items }` (shared/alerts.ts,
   server/alerts.ts), and Follow-up never names a caller: a plugin is its id, and a row says only what the plugin wrote.
   - **Each call replaces the source's set**, `[]` clears it, and source plus key dedupes. Every item expires `ttlMs`
     after the call (default 15 minutes) unless the source sends it again, so a plugin that stops can't leave a row
     behind; every reader drops an expired item (`alertLive`) and the inbox's 15 s tick prunes them, no timer of its own.
   - **One row, ranked with the rest.** An item about a workspace Follow-up tracks is that workspace's Needs-you item
     (`Workspace.alerts`, kind `alert`): counted, ranked (critical right after a question that stopped the agent, a
     warning after an outside run's stuck items), headlined and removed like every other, on Home, the sidebar view,
     the workspace view, the pill and Catch up. An item with only an `agentId` goes to the tracked workspace that
     agent works in by Follow-up's own data, never a read from Paseo (it could wake a dormant agent). Any other item
     (no workspace, one Follow-up doesn't track, or an agent it doesn't know) is a
     Home-level row at the head of Needs you on Home and in the sidebar view (`AlertRows`, the home feed's `alerts`),
     counted in Needs you, never under a made-up workspace.
   - **The owning plugin's word wins.** While a live item names an agent, Follow-up's own run-state inference for that
     agent steps aside: the `paused` flag and open paused card it reads from a guard's state (`besideAlert`,
     `shared/inbox.ts`; `Alerts.agents`, the Inbox's `alerted`), so the row, the card and the chat say it once, in the
     item's words. Read-time only: when the item clears, the native read applies again; a pause with no item (a plain
     plan-limit wait) is as before. 2026-12-05 (the adopters render): acme-billing read Follow-up's "Paused · Hit the
     usage limit. Pick an account" beside the guard's own "Paused session needs a look". Guarded by
     `tests/alert-steps-aside.test.ts`.
   - **One button, the plugin's own.** The row's button calls `action.rpc` on `action.plugin` with `action.input` from
     Follow-up's server through the kit's `callPlugin`, and only when that plugin is the source (`attentionSetInput`
     refuses anything else). "Couldn't ask" is never "done": a failure (`absent`, `unknown`) stays on the row in the
     plugin's name until it sends the item again with something new or clears it. Agents press it with `alert_action`
     (planned, `follow.alerts` lists every live item) and remove one with `dismiss_item`.
   - **A link, one input, a told Remove.** `opens: "link"`: the RPC answers `{ url }`, only `https` opens (in a
     browser tab, a tab opened in the click follows the link when it comes), and `alert_action` returns the url as
     text; a missing or non-https link fails on the row like any button. `field`: one input on the row, its value
     merged into the input under `field.name` for that one press. The button says what it does: empty, the action
     (`action.label`, the link icon, opens the link); with text, `field.submitLabel` (else "Submit"), no link icon,
     submits the field, and Enter submits too (`pressShape`, `tests/alert-press.test.ts`). Every field value is a secret, masked or not:
     never kept (the item, `attention.json`, inbox, history, timeline, push, Catch up), never logged, never in a
     result, an error or a failure text (`withoutValue`, `(hidden)` in the dry run). `dismissRpc`: Remove (the row's or
     `dismiss_item`) calls it on the source; without it, Remove says it only hides the row. 2026-12-16, after a
     sign-in was approved through a text item: "Can we actually integrate the plugin with follow-up somehow so it
     shows up in needs you nicely?" Guarded by `tests/attention-link-field.test.ts`.
   2026-12-05, the attention-inbox proposal (idea 1): five plugins flagged must-act items five ways (a pill on every
   composer, a chat card, a list row, a red dot, a toast); Tom: "everything the plugins need the user for, it makes
   sense will go through follow-up". Guarded by `tests/attention-set.test.ts` and the status invariant of the same id.
