891. **The pill registers only for composers on screen** (`pill-registers-only-agents-on-screen`). On a host with
   declarative pill items (`addComposerPillItem`, Paseo 0.20+) the composer pill opens no work per followed agent at app
   open: one pill item, drawing nothing, reports each agent composer the host shows (`client/visible-agents.ts`), and
   `contributeFollowUpPill` registers its descriptor pill only for agents both on screen and with something to show,
   and removes it when the composer leaves. The descriptor stays (same label, title, popover) because its title is the
   phone sheet's title and follows the ask live, while a pill item's is fixed. Older hosts register one per wanted
   agent. 2026-12-16, the mobile speed work: the pill registered one pill per inbox row and tracked main agent at every
   app open, dozens to hundreds on a busy host. Guarded by `tests/pill-on-screen.test.ts` (no pill at mount with pill
   items; one per composer on screen; an older host keeps one per wanted agent).
