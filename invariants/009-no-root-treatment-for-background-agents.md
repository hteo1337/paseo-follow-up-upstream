9. **No root treatment for background agents.** A Paseo 0.16 `background: true` agent is another plugin's helper.
   Follow-up gives it no tools, no Wait, no `needs_you` or Stop-hook nudge, no inbox rows and no directory row
   (`server/background-agents.ts`, `tests/background-agents.test.ts`). On 0.15 the field is absent.
