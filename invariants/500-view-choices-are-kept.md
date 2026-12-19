500. **A view choice is kept** (`view-choices-are-kept`). A view choice the developer makes on Follow-up's pages (the
   Pull requests page's repository and List / Stats tab, PR stats' period and sort, Follow-up activity's period) is saved
   per developer on the host, in Display `view_choices` (`shared/view-choices.ts`), and survives a reload, an update and
   another device; a link's params apply to that visit only and never overwrite it, and a saved repository with no open
   PRs reads as all repositories. Every such control goes through one hook, `useViewChoice` (`client/view-choice.ts`),
   never `useState` or `useKept`, and an agent reads and sets them with display_settings and set_display (planned).
   2026-12-15, the developer: "save my preferences in the PRs page, sorting options, repo, stuff like that ... I'm
   changing it to the same stuff over and over": the repository was kept in memory only, and the periods and the sort
   reset on every open. Guarded by `tests/view-choices.test.ts`.
