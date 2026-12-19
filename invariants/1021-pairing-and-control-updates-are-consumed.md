1021. **Pairing and control updates are consumed, never forwarded** (`pairing-and-control-updates-are-consumed`).
   An update the Telegram pairing step handles (a right, wrong, used-up, expired or unexpected code, `/start`, anything
   from someone not paired) never reaches `onMessage`, whatever came of it: `TelegramChannel.handle` saves its id as
   consumed in the same `pairing.json` write as its effect, and skips a consumed id, so the poller's replay or retry of
   it does nothing. A paired person sending the open code, or the one that paired them (kept an hour), is consumed too
   and hears "Already connected". In the inbound path a command (`/send`, `/to`, `/start`) or a button press is saved as
   handled before it runs: a replay never runs it twice, it's never delivered as a message, and one that throws is
   unmarked so the retry runs it. `save` writes the file before memory, so a failed write never leaves someone paired
   in memory only. 2026-12-17, beta.9: Tom tapped the `t.me/<bot>?start=<code>` link (Telegram shows only "/start"),
   was paired, then typed the code too; `handle` checked "paired?" before looking for a code, so the code went to the
   Assistant as his first message. Guarded by `tests/telegram-pairing.test.ts` (1021: the link then the typed code, a
   replayed pairing update, a replayed wrong code costs one try) and `tests/telegram-inbound.test.ts` (1021: a replayed
   `/send`, `/to` or press runs once; `/start` is never delivered).
