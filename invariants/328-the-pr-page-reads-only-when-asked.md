328. **The Pull requests page reads only when asked** (`the-pr-page-reads-only-when-asked`). Superseded in part by
   invariant 398: with the feature on, the worker keeps the page's list warm before it is opened. Nothing at all is read
   while its feature switch (`prs`, invariant 242) is off. Open, it reads one search per GitHub account (`graphqlAs`) at most every 60 s while on screen
   (`refetchIntervalInBackground` off, so never while hidden), and stops under GitHub's reserve (invariant 60) with the
   time it reads again on the page. The sidebar row's count reads the worker's copy every 10 minutes. A description and its images load only when its pane opens, and only images
   GitHub signed (`SIGNED_HOSTS`, at most 5 MB, image bytes). Guarded by `tests/pr-inbox-server.test.ts`.
