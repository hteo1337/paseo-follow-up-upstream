481. **Your settings are the same on every host** (`your-settings-are-the-same-on-every-host`). With Follow-up on two
   hosts or more, the developer's settings are the same on every host, automatically: no Sync button. Every stored
   settings field has a kind in one table (`SETTING_SCOPE`, `shared/settings-sync.ts`): yours (the same everywhere),
   per project (the same everywhere, keyed by the repository, so `example/app` cloned on two hosts is one choice),
   per workspace or the machine's (never copied), one-host (runs with the Assistant, invariant 478) or a record; a
   store that gains a field with no kind fails the test. Each worker stamps a field when its value changes (a hash per
   field in `settings-sync.json`, `server/settings-sync.ts`: every way a setting changes counts, the screen, an agent's
   tool, a hand edit), at once after an RPC that may change one and within a minute otherwise while two hosts share
   Follow-up. Workers never reach each other, so the app, whenever Settings or the merged Home is on screen, reads every
   copy's fields with their stamps (`follow.settings-feed`, pushed on change, so an idle app polls nothing) and writes
   each field's newest value to the copies that differ (`planCatchUp`, `client/settings-sync.ts`,
   `follow.settings-sync-apply`): per field, so a sort changed on laptop and a model changed on dev-box both survive;
   the written field keeps its stamp, and equal stamps on different values are left alone, so nothing ping-pongs. A
   host still on the default takes yours silently. Fields set differently before stamps existed wait for one choice
   (the first meeting): Settings and Home show one card, "dev-box and laptop have N settings set differently", each
   host's value (open by default for three or fewer, else See what differs), and Keep dev-box's settings · Keep
   laptop's settings, the host that follows the most workspaces first and said so; nothing is copied until a host is picked (by the card or an agent's `use_host_settings`; `settings_hosts`
   reads what differs). A copy without the sync (an older Follow-up) is never written and keeps its own link; an
   offline host catches up when it is back; a project another host lacks stays on the host that has it. Settings' top
   line says "Follow-up on dev-box and laptop. Settings are the same on both." (during the first meeting, the title only:
   the card says the rest, and no line says each host has its own).
   2026-12-14, the developer: a teammate with Follow-up on a laptop and a VM had separate settings on each and asked
   for a sync option; Q287 = A, settings sync on their own. Guarded by
   `tests/your-settings-are-the-same-on-every-host.test.ts` and `scripts/check-multi-host.mjs --settings`.
