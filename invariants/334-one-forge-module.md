334. **One forge module** (`one-forge-module`, `gitlab-host-check-is-lazy`). What a repository and a PR key look like,
   and where a PR lives, is one module, `shared/forge.ts`: GitHub's `owner/name` and GitLab's `host/group/…/project`
   (a dotted host starting with a letter or digit, then a namespace at any depth), keys `<repo>#<number>` for both (GitLab's merge request iid is the
   number; a key splits at its last `#`), PR URLs (`/pull/N`, `/-/merge_requests/N`; read also without `/-/`), GitLab's URL-encoded project id,
   remotes and the link and text patterns. A GitLab host keeps its web port end to end (`host:8443`, from an http(s)
   remote, a URL or `GITLAB_HOST`; an ssh remote or Paseo's `remote:` key of the `GITLAB_HOST` host gets that port, an http(s) remote keeps its own), so a merge request has one key. Every other module parses and builds through it (`repoSchema`,
   `githubRepoSchema` for GitHub-only features, `parsePrKey`, `repoOfKey`, `numberOfKey`, `prRef`, `prUrl`,
   `prOfUrl`, `repoOfRemote`): no owner/name regex, no `"#"` split of a key and no hand-built PR URL anywhere else.
   GitHub keys, URLs and repositories read byte for byte as before, so nothing migrates. A project's repository
   (`gitProjectRepo`, `server/daemon.ts`) is GitHub's, or a GitLab's when its host is gitlab.com, `GITLAB_HOST`, or a
   host `glab auth status --hostname` knows (`server/gitlab-hosts.ts`): asked once per host (a no again after an hour),
   never for github.com, and only after the worker's first tick, so no cold start spawns glab or waits on it
   (`FOLLOW_UP_GLAB_BIN` names a fake in tests). Guarded by `tests/forge.test.ts`
   (a sweep of `server/`, `shared/`, `client/` and the entry files, with each exemption's reason) and
   `tests/dispatch-flow.test.ts`.
