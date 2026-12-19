427. **A gear lands on its settings** (`a-gear-lands-on-its-settings`). A page's gear opens the settings that page
   reads, revealed as a settings search pick does (`openSettingAt`, `client/settings-reveal.ts`), never the top of a
   category: the Pull requests page's gear opens Settings → Pull requests' Pull requests section, and in its Stats
   view its PR statistics section (`PRS_SETTINGS`, `shared/settings-nav.ts`, each an id in the settings index). 2026-12-12, the live
   review: the page's gear landed on Following's top. Guarded by `tests/prs-design.test.ts`.
