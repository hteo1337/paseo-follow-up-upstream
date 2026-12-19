458. **A workspace Follow-up opens gets Paseo's own name** (`workspaces-get-paseo-s-name`). A workspace Follow-up
   creates for the developer's work is named as Paseo's New workspace button names one: Paseo's AI name from the words
   the work starts with (`firstAgentContext`, and no title, since Paseo replaces only its own provisional title). Every
   such create goes through `workspaceName` (`shared/workspace-name.ts`): Dispatch from the developer's words
   (`nameFrom` on the record, `paseoNamesFrom`) and the Assistant's start_workspace with no issue. Follow-up's own title
   stays where it is the right name: it carries an issue or PR key (Follow-up links a workspace to its issue by the key
   in its title, `workspaceRefs`, and the issue's title is its name) or the developer typed it. Follow-up's own
   workspaces keep their fixed names (the Assistant's home, the jobs workspace, Report an issue's). The class: a create
   that set a title, which turns Paseo's naming off. 2026-12-14, the developer: workspaces Dispatch created were named
   by the first sentence cut at 60 characters, not by AI as Paseo's New workspace names them. Guarded by
   `tests/workspace-names.test.ts` (Dispatch and start_workspace against a fake Paseo, a record saved before, and a scan
   of every create).
