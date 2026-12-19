// The open PR the Pull requests page tests build their inboxes from: invented data (example/app, kai-dev), every
// field a plain default a test overrides. NOW and H are the clock those tests read.
import type { InboxPr } from "../../shared/pr-inbox";

export const NOW = Date.parse("2026-03-10T12:00:00Z");
export const H = 3_600_000;

export function pr(o: Partial<InboxPr> & { number: number }): InboxPr {
  const repo = o.repo ?? "example/app";
  return {
    repo, title: `Change ${o.number}`, url: `https://github.com/${repo}/pull/${o.number}`,
    author: { login: "kai-dev", name: "Kai Doe" }, state: "OPEN", draft: false,
    baseRef: "main", headRef: `branch-${o.number}`, headSha: `sha${o.number}`,
    pushedAt: NOW - 5 * H, updatedAt: NOW - 3 * H, additions: 10, deletions: 2, files: 1,
    threads: { resolved: 0, total: 0, fromOthers: false }, reviewers: [], requested: null, yourReview: null,
    decision: "required", checks: { state: "passed", passed: 3, failed: 0, running: 0, failedNames: [] },
    mergeable: "clean", canMerge: true, autoMerge: false, inQueue: false,
    ...o,
  };
}
