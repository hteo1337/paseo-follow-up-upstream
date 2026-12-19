361. **A rename's length limits are one setting** (`rename-limits-are-one-setting`). Rename title with AI's longest
   name, in words (4 to 10, linked issue keys not counted) and characters (20 to 120), is one pair saved on Summaries'
   role (`renameWords`, `renameChars` in `agents.json`; Settings → Agents → Summaries' More, agents through
   `set_agent_setting`). `nameLimits` (`shared/rename.ts`) reads it, holding a missing or out-of-range value to its
   bounds and defaults (8 words, 60 characters, so nothing changes until the developer picks), and every reader takes
   that one value: the prompt's rule, `normalizeSuggestion`'s cut, `checkName` on the model's reply and on the
   developer's edit, and the dialog's rule line and counter (`renameStatusSchema.limits`); the prompt's examples fit the
   smallest pair, so no example breaks the rule it sits under. 2026-12-10, an outside
   contributor: 8 words was too long for their workspace list. Guarded by `tests/rename.test.ts`.
