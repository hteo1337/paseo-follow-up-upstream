# Channels: outside chat lines into the Assistant

A channel is a chat line to the Assistant from outside Paseo. The developer writes there, the Assistant gets the
message marked with its channel, and it answers there through a tool. Telegram is the first channel. Everything
channel-neutral lives in `shared/channel.ts` (`CHANNELS`, `TransportStatus`, `backoffMs`). Each channel adds its own
transport files and nothing else, so another channel fits later without new concepts.

## Telegram

### Transport

- **Outbound only.** Follow-up calls the Bot API over HTTPS (`server/telegram-api.ts`: `getMe`, `getUpdates`,
  `sendMessage`). Messages come in through long polling. There is no webhook, no listening port and no tunnel.
- **One poller per worker** (`server/telegram-poller.ts`, `TelegramPoller`). At most one `getUpdates` request is open
  at a time, however many agents or windows there are. With no token nothing runs: no request and no timer, until
  `wake()`.
- **Nothing lost, nothing twice.** Each poll's updates are written first to a journal, `telegram/inbox.json`
  (atomic, deduped by `update_id`). Only then does the offset (`telegram/offset.json`) move past them. The journal
  drains in order: each update goes to the handler and is marked done once the handler returns. A throw or a crash
  leaves it pending, and it's tried again with backoff and on the next start. After `MAX_TRIES` failures it's set
  aside as failed (kept, counted and logged), so one bad message never blocks the rest. An update Telegram sends
  twice or late is recognised by its id (the last `DONE_KEPT` done ids are kept) and handled once. Stopping waits
  `STOP_WAIT_MS` at most for the update in hand. Both files key their content by a one-way hash of the token
  (`botKey`), because update ids are per bot.
- **Backoff.** A failed request waits 1 s, doubling up to 60 s with jitter. Telegram's 429 `retry_after` wins when
  it is longer. A 409 (another poller or a webhook holds the bot) is `conflict` and waits the maximum. A 401/404
  (the token is wrong or revoked) is `unauthorized`: polling stops until the token changes.
- **The token never leaves the API module.** It is part of every request URL (`/bot<token>/...`), so every error,
  log line and status goes through `redact`. A network failure, a timeout or an API error never carries it
  (tests/telegram-poller.test.ts forces each one).

### The token

The developer attaches the bot token with Attach Secrets (`TELEGRAM_BOT_TOKEN`), and Connect (`follow.telegram-act` `connect`) gets that file's path. Attach Secrets deletes its file after a day, so the worker reads it once:
only a regular, token-shaped file under `$PASEO_HOME/secrets`, never a link out of that folder. It checks the token
with Telegram (`getMe`, which must be a bot) and keeps its own copy at `telegram/token`, mode 0600
(`server/telegram.ts`, `TelegramChannel`).

- Only `server/telegram.ts` and the poller read the copy. No RPC, tool, status, log line or error carries it.
  Settings show only whether a bot is connected and its @username.
- The copy stays out of settings sync, workspace transfer bundles and Report an issue's diagnostics. None of them
  reads `telegram/` (tests/telegram-pairing.test.ts guards it).
- Disconnect (`follow.telegram-act` `disconnect`) deletes the copy, the offset, the journal and pairing. Connecting another
  bot replaces the copy and resets pairing (the same bot again keeps it).

### Pairing

Only paired people reach the Assistant. Pair (`follow.telegram-act` `pair`) makes a one-time code: 6 characters from an
alphabet without look-alikes, valid 10 minutes (`CODE_TTL_MS`), voided after 5 wrong tries over all senders
(`CODE_TRIES`), kept in `pairing.json` as a hash and on screen only while it's open. Pair's result carries `pairing.say`,
what to tell the developer word for word: tap `https://t.me/<bot>?start=<code>` then Start (Telegram shows only
"/start" in the chat but sends the code), or send the code itself. Whoever sends it in a private chat is paired.

The bot guides whoever is pairing (`botText` in `server/telegram-text.ts`, worker-only, so never in the client bundle): "Paired." with what works
now (and what 👀 and 👍 mean, while reactions are on); a wrong code with the tries left; a code used up, expired or not
expected, each with how to get a new one; and to someone not paired who wrote without a code, what to send. It answers
someone not paired only while a code is open or nobody is paired yet: a bot in use never explains itself to strangers.
Its hints (what to send, a code used up, expired or not expected) go at most once per chat every 5 minutes
(`HINT_EVERY_MS`). A wrong code's answer isn't throttled, so the tries left always show: it can only come while a code
is open, at most 5 times per code. These answers go through the redaction rules like every text the line sends, and
only through the bot that got the message. A paired person who sends `/start` or the code again
hears "Already connected". Groups and other bots are never answered. Everything that didn't pair is counted. Unpair
(`unpair`) removes one person or everyone.

**Consumed (invariant 1021).** An update the pairing step handles, whatever came of it, never reaches the Assistant: its
id is saved as consumed in the same write as its effect (`pairing.json`), so the poller's replay or retry of it does
nothing. The code that just paired someone stays known for an hour: the link paired them, and the code they typed
after it is consumed too (beta.9 forwarded it to the Assistant).

### Settings and tools

`follow.telegram-status` (`telegram_status`) reads the channel. `follow.telegram-act` (`telegram_act`, planned) runs the
same handler as each button: `connect` (it takes the secret's path, and the agent never reads the file), `pair`,
`unpair`, `disconnect`, `redaction` and `reactions` (`enable_reactions`: the bot's 👀 ✍ 👍 on messages, on by default).

### Voice notes

A voice note becomes text through the same engine as Follow-up's dictation boxes: the paseo-dictation plugin's engine
socket (`server/dictation-engine.ts`, invariant 482). The developer's model, cloud key and saved vocabulary apply,
and a part the cloud returns empty falls back to the local model there (`server/telegram-voice.ts`,
`transcribeVoice`, `engineTranscriber`; the recording's source is `follow-up-telegram`).

- **Decoding.** Telegram sends OGG/Opus, and the engine takes 16 kHz PCM16 parts. Follow-up demuxes the Ogg itself
  (`server/ogg-demux.ts`: streaming, CRC-checked, first logical stream only, OpusHead read first) and decodes with
  `opus-decoder` (libopus in WASM, MIT), straight to 16 kHz. It's Follow-up's one runtime dependency
  (THIRD_PARTY_NOTICES.md). `ogg-opus-decoder` was turned down because its Ogg parser, `codec-parser`, is LGPL.
- **Streamed.** The note downloads (`getFile`, then the file's path) and decodes packet by packet as bytes arrive.
  Samples go into the dictation kit's `ChunkCutter` half a second at a time and leave as 6-10 s parts cut at pauses.
  A note of any length holds about one part in memory, never its whole PCM or its whole file (a 20-minute note
  stays under 25 MB in tests/telegram-voice.test.ts). Telegram serves files up to 20 MB (`VOICE_MAX_BYTES`), about
  80 minutes of voice.
- **Resident only while used.** The `opus-decoder` module is imported on the first voice note. One decoder
  (`DecoderPool`) serves note after note, one at a time and reset between notes, and is freed after
  `DECODER_IDLE_MS` (60 s) with nothing to decode, so no WASM memory sits between notes.
- **Unreadable notes.** A file that isn't OGG/Opus, is damaged, or holds no audio raises `UnreadableVoice`
  ("Couldn't read that voice note"). Its engine recording is cancelled. It's an answer, not a retry: the developer
  is told, and the update leaves the journal.

### The decoder dependency

`opus-decoder` is Follow-up's first runtime dependency. Paseo installs a plugin from npm by writing an installation
`package.json` that names the plugin as a dependency and running `npm install --omit=dev --ignore-scripts`
(`acquireNpm` in Paseo's server), so the decoder is installed next to the package and resolves from it.
`paseo plugin install <folder>` runs no npm install, so the checks that install the unpacked tarball link the runtime
dependencies in first (`scripts/plugin-deps.mjs`). `scripts/check-voice-install.mjs` (in `npm run test:install`)
installs the packed tarball with Paseo's exact npm flags and decodes a fake voice note with the installed copy.
### Inbound

A paired developer's messages go through `server/telegram-inbound.ts` (`TelegramInbound`): the channel hands it each
message and button press from the poller's journal.

- **Nothing at start without a bot.** The worker loads inbound and voice (`server/telegram-inbound.ts`,
  `server/telegram-voice.ts` and what they import) with `import()` on a paired bot's first update, or at start when
  `telegram/inbound.json` holds saved work. With no bot connected, neither loads and nothing is read
  (tests/telegram-stays-off-start-up.test.ts).

- **A lone message goes soon; a stream of thoughts is one input.** A message with none in the 30 s before it goes after
  `FIRST_MS` (3 s; it waited 30 s before). One that follows another within `QUIET_MS` (30 s) makes a stream: messages,
  text and voice mixed, collect per chat until it's been quiet for `QUIET_MS` and no voice note is still being
  transcribed. Then they go as ONE message
  (`channelInput` in `shared/channel.ts`: a "Telegram, from <name> (N messages, M voice notes):" line, then each
  message in order, a voice note as `[voice m:ss] <transcript>`, and a last line, `channelReplyInstruction` in
  `shared/agent-text.mjs`, saying to answer with `telegram_send`), so the receiver answers once. `/send` sends now.
- **Acks.** Each message gets a reaction as soon as it's saved: 👀, or ✍ for a voice note while it's transcribed.
  It gets 👍 once its batch is delivered, never before (a failed delivery keeps the 👀). A reaction that fails on the
  network goes again with backoff, and only the latest one for a message is sent, so a late 👀 never replaces a 👍.
  The reactions setting (`telegram_act` `reactions`) turns them all off. A voice note's transcript comes back as a reply under it, in an expandable
  quote. An unreadable note gets "Couldn't read that voice note" and stays out of the batch.
- **Routing.** To the Assistant by default. `/to` shows buttons (the Assistant and the tracked workspaces' main
  agents), and `/to <words>` matches a workspace by name (`shared/search.ts`). Both set where messages go from then
  on, and `/to assistant` goes back. A reply to a bot message that's about a workspace (each is remembered with its
  target) goes to that workspace's agent. Only a paired person's button press counts.
- **Delivery.** Through the message queue: saved before it's sent, and taken once per id, which is the batch's key
  (`telegram:<chat>:<first update>-<last update>`). The Assistant gets it as a message from the developer, and so
  does an agent; when the Assistant isn't running, `overseer.ask` starts it. A failed delivery goes again with the
  same key, from 5 s doubling to a minute, without another quiet wait.
- **Nothing lost or twice.** Everything is saved to `telegram/inbound.json` before the update leaves the poller's
  journal, and an update counts as handled only once that save landed (a failed save leaves nothing in memory, so
  the poller's retry runs it again). A command (`/send`, `/to`, `/start`) or a button is saved as handled before it
  runs (invariant 1021): a replay never runs it twice, and one that throws is unmarked so the retry runs it. A batch is frozen and saved
  before its first try: a retry sends the same items under the same key (`telegram:<bot>:<chat>:<first>-<last>`) on
  its own timer, and later messages make the next batch. It counts as delivered once the message queue has the key on
  disk; a key the queue has, live or settled, is never enqueued again. The state is per bot: another bot's update ids
  start clean. Inbound starts only once the worker is ready (never two workers on one file), and stops writing when it
  stops. A restart resumes transcriptions, timers and frozen batches.
- **Outgoing words pass one hook.** Every text the inbound path sends to Telegram (acks are reactions, so they
  carry none) goes through `filter`, a neutral hook that can change or drop it. That includes the `/to` picker's button
  labels (workspace names): a label the hook drops isn't offered. What it allows is the data-scope
  decision (docs/data-access.md), so nothing is set here.

### Outbound

An agent answers the developer with `telegram_send` (`follow.telegram-send`, `TelegramInbound.reply`). It's an
action every acting agent can run (`run_action`), and the Assistant lists it directly (`OVERSEER_ACTIONS` in
`server/mcp.mjs`). The reply hint rides each delivered message rather than the session prompt, so it costs nothing
until a message arrives and reaches whichever agent the developer routed to.

- **HTML.** The text is Telegram HTML, sent with `parse_mode: "HTML"` and link previews off. When Telegram refuses
  the markup ("can't parse entities"), the same words go as plain text and the result says `plain`.
- **Once per key.** The agent passes its own `key`; the worker keys it by sender (`agent:<id>:<key>`) and keeps the
  last 500 sends in `inbound.json`. The same key again returns the first send (`duplicate`) and sends nothing. A
  failed send throws and records nothing, so the agent can call again with the same key.
- **Who gets it.** `to` is a paired person's name; without it, whoever wrote last, else the only paired person.
- **Replies come back.** The sent message is remembered with its sender as the target, so the developer's reply to
  it goes to that agent (the Assistant's to the Assistant).
- **Audited and the same hook.** It's a `write` tool, so every send is in the agent's activity, and the text goes
  through the same `filter` hook as everything else the line sends.

### Redaction

The developer chose (Q315, 2026-12-16): the Assistant's words go to Telegram everywhere, work workspaces included,
"we use whatsapp for work, so what's the difference?". So there are no per-host or per-workspace exclusions and no
"never send" list. The `filter` hook is a setting instead, so a rule can be added without code:

- **Off by default.** `telegram/settings.json` keeps `{ enable_redaction, rules }`, kept through disconnect and a bot
  change. Each rule is a JavaScript regular expression (always global; `ignoreCase` optional, checked when it's set)
  and its `replace` (default `[redacted]`), at most 20 rules, each pattern at most 200 characters.
- **A pattern can't stall the worker.** Setting a rule refuses a pattern that doesn't compile, is too long, or can
  backtrack exponentially: a quantified group that repeats inside or has alternatives (`(a+)+`, `(a|aa)*`), or a
  backreference (`riskyPattern` in `shared/channel.ts`). No static check catches everything, so each rule also runs
  in its own `vm` context with a 50 ms limit (`redactWithin` in `server/telegram.ts`). A rule that runs out of time,
  or throws, drops that message (fail closed) and logs which way it failed, never the words.
- **The token is cut out always**, whether redaction is on or not (`TelegramChannel.outgoing`). The worker reads no
  other secret.
- **Agent parity.** `telegram_status` shows the setting. `telegram_act` action `redaction` (planned, audited) turns
  it on or off and replaces the rules; it's the only control (there's no Settings screen for Telegram yet). Changes go
  one at a time (`changeSettings`), so two at once both land.
- **What it is, in plain words.** The status carries `privacy` (`settings.telegram.cloud`): Telegram bot chats are
  cloud chats, not end-to-end encrypted, and only the bot token is always cut out. The README says the same.

### Tests

`tests/support/fake-telegram.ts` is a local fake of the Bot API on 127.0.0.1. It serves `getMe`, a real long-polling
`getUpdates` that answers early when a test pushes an update, and `sendMessage`. It can also fail calls on purpose and serve files (`addFile`) for `getFile` and the download. `tests/support/ogg.ts` builds real OGG/Opus notes of any length without an encoder (each packet a 20 ms frame of silence). `tests/support/fake-dictation.ts` is a fake engine that counts the parts it gets.
Tests and CI never call the real API. Every name and number in them is invented.
