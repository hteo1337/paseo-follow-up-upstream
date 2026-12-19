417. **An approval covers what was proposed** (`an-approval-covers-what-was-proposed`). The start gate (invariant 105)
   knows both kinds of work a workspace starts from: a Linear key, and a GitHub issue or PR (`owner/repo#N` in lower
   case, from a link, `owner/repo#N` or a bare `#N`; `githubRefsIn`, `shared/forge.ts`). A request or "yes" approves the
   keys of either kind the developer's message names, or else the ones the Assistant proposed; "not" declines either;
   `approvalCovers` compares them case-blind (`startKeyOf`), a bare `#N` covering that number. The gate gets the
   source's own key for Linear, GitHub issue and PR sources (`server/dispatch.ts`), never null for an issue. A sentence
   ends at punctuation before a space, so a link's dots never split a request (`clauses`, `developerNote`). A key of
   either kind approves only as the verb's object (`requests`, one object word for both): "start the tests for
   https://github.com/example/app/pull/12" approves nothing, as "start the tests for ACME-12" doesn't. Issue #731:
   with no Linear source, "start them" after a list of GitHub issues approved only key-shaped words in the Assistant's
   own prose (a quoted refusal's example), and every GitHub-issue dispatch was refused. Guarded by
   `tests/start-approval-github.test.ts` and `tests/dispatch-flow.test.ts`.
