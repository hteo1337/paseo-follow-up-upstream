267. **A moved workspace keeps its Follow-up state** (`a-moved-workspace-keeps-its-follow-up-state`). When another
   plugin moves a workspace to another host (Transfer's Move), its goal, tracking, tasks (timed ones keep their time),
   PRs, spec and linked items arrive with it, agent ids remapped from the mover's agent map; a copy carries the linked
   items only, so no task fires twice and no PR has two owners. The source's open tasks then say "Moved to <host>"
   (`movedTo`): finished here (`finishedTask`), so nothing fires, nudges or reads "Didn't go out · the workspace was
   archived" when the source is archived. Three server-to-server RPCs, `follow.workspace-export`,
   `follow.workspace-import` and `follow.workspace-moved`, carry a versioned bundle (`shared/workspace-transfer.ts`); a
   bundle of another version is refused in words, and an import never merges into tasks or PRs the destination
   already has. Follow-up never names the caller. 2026-12-05 (harness, two daemons): a Move left the destination with
   no tasks, links or PRs and the source's timed task read Didn't go out. Guarded by
   `tests/workspace-transfer.test.ts`, the status invariant of the same id and `scripts/check-transfer.mjs` (the Move
   end to end on two harness daemons).
