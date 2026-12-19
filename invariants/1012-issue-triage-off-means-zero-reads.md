1012. **Issue triage off means zero issue reads** (`issue-triage-off-means-zero-reads`). Issue triage (feature `issues`,
   Display `enable_issues`) starts off. While it is off the Pull requests page has no Issues tab, agents are not offered
   `triage_issues` or `decide_issue` (a call by name is refused with the feature-off message), and Follow-up makes no
   GitHub request about issues: the read, every decision and every Undo ask the switch (`gate("issues:read")`) before
   any GitHub call, and the worker answers the off view without loading the module. Turning it on (Settings → Pull
   requests → Issue triage, or `set_feature issues`) brings everything back; its settings and past decisions are kept
   while off. Its settings (repositories, unassigned only or all open, label filters, which decision buttons show,
   look-alikes) are the developer's, kept server side and the same on every host.
   2026-12-17, Tom: "Sure, just make it all configurable and off by default, for example I have no need for the issues
   page". Guarded by `tests/issue-triage-off.test.ts` (written first: zero GitHub calls for read, decide and undo
   while off), `tests/off-means-fully-off.test.ts` and `tests/feature-switches.test.ts`.
