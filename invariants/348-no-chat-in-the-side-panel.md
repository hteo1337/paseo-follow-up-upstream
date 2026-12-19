348. **No chat in the side panel** (`no-chat-in-the-side-panel`). The workspace view in the side panel sits beside the
   agent's own chat, so its board draws no chat at all: no Chat tile (empty or not), no send box, no last messages
   (`Board`: the main agent's tile only off the panel). An agent's own page, opened from the index, is a drill-down
   and keeps its steps. The developer, 2026-12-08: "the chat panel is not really needed, maybe just a small panel being
   able to send a message / ask a question the agent is ok (shown only when the workspace view is the main view, and
   not the sidebar to an agent tab)"; 2026-12-09, after round 4 still drew one: "don't show chat panel on the sidebar,
   I told you multiple times, it makes no sense". Guarded by `tests/view-r-tab.test.ts` (the panel at 440 px and on a
   phone draws the board with no Chat tile, header or send box).
