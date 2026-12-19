917. **Works well with is optional and never nags** (`works-well-with-is-optional`). Setup's last step and Settings →
   General show one list (`WorksWellList`, `client/works-well.tsx`) of the Paseo plugins Follow-up recommends,
   Navigator and Smart Session (`WORKS_WELL`, `shared/works-well.ts`): one card per plugin that isn't installed, saying
   what it adds with Follow-up, a state line only when there is news (installing, installed, failed; an unreadable
   plugin list is `unknown`, never absent), and Install. Install is Paseo's own plugin install of the plugin's npm
   package (`installPluginSource`, the path Send to Paseo uses), or, only where this Paseo can't, the
   `paseo plugin install npm:<package>` command (one form for every plugin), and runs only on the developer's click or
   their Approve of an agent's `install_recommended` (invariant 310). A plugin already installed when the list opens
   never shows; the step is in setup only while one isn't installed (`setupSteps`), and Settings' section goes the
   same way. Follow-up works fully without them: the step is skippable, its intro says so once, and nothing about them is in Needs
   you, Home or a notice. The list is read only while on screen. 2026-12-16, the developer: "I recommend using follow
   up with Navigator because it helps navigate between the pages, pull requests ... maybe a setup page for that".
   Guarded by `tests/works-well.test.ts` and `scripts/screenshots.mjs --only works-well`.
