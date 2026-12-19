import test from "node:test";
import assert from "node:assert/strict";
import { stopReason } from "../shared/agent-text.mjs";
import { readOnlyCall, readOnlyCommand } from "../shared/turn-checks.mjs";
import { turnEndCheck } from "../server/turn-end";
import { fixture } from "./support/outside-hook";

// Invariant 420 a-read-only-shell-call-changes-nothing: a turn that only read is an answer, whatever tool read. A shell
// call is read-only when every part of its command is a known reader (grep, cat, ls, git log, gh … view, …) with
// nothing that writes (a redirect, a substitution, -exec, -i). Anything else, an unknown command included, is a change:
// a push, `gh pr create` or a deploy changes things without moving the tree. Fictional data.

test("420: plain reads are read-only, every segment of a pipeline or a chain included", () => {
  for (const command of [
    "grep -rn 'retry queue' src | head -20",
    "cd /work/app && git log --oneline -5 && git status --short",
    "cat notes.md; ls -la docs",
    "rg -n \"a|b\" shared/ 2>/dev/null | wc -l",
    "find . -name '*.ts' -not -path './node_modules/*' | sort | uniq -c",
    "sed -n 10,40p server/queue.ts",
    "git show HEAD~1 --stat && git diff main...HEAD -- server",
    "gh issue view 12 -R example/app --json title,body",
    "gh search issues 'upload retry' --repo example/app",
    "gh pr list --state open && gh pr checks 31",
    "gh api repos/example/app/pulls/31/comments --jq '.[].body'",
    "git -C /work/app branch --show-current",
    "jq '.items | length' report.json",
  ]) assert.ok(readOnlyCommand(command), command);
});

test("420: anything that writes, runs other code, or isn't known is a change", () => {
  for (const command of [
    "git push origin HEAD",
    "gh pr create --title Retry --body done",
    "gh api -X POST repos/example/app/issues/12/comments -f body=hi",
    "gh api repos/example/app/issues/12/labels -f labels[]=bug",
    "echo done > status.txt",
    "cat a.txt >> b.txt",
    "find . -name '*.tmp' -delete",
    "find . -name '*.ts' -exec rm {} \;",
    "sed -i 's/a/b/' app.ts",
    "grep -l retry src | xargs rm",
    "ls $(npm bin)",
    "cat `which deploy`",
    "npm run deploy",
    "./scripts/release.sh",
    "bash -c 'ls'",
    "git branch feature-x",
    "git checkout -b feature-x",
    "sort -o out.txt in.txt",
    "cat <<EOF > notes.md\nhello\nEOF",
    "",
  ]) assert.ok(!readOnlyCommand(command), JSON.stringify(command));
});

test("420: readOnlyCall reads each provider's shell input; other tools keep their list", () => {
  assert.ok(readOnlyCall("Bash", { command: "git log -3" }));
  assert.ok(readOnlyCall("exec_command", { cmd: "grep -rn retry src" }));
  assert.ok(readOnlyCall("shell", { command: ["bash", "-lc", "cat README.md | head"] }));
  assert.ok(!readOnlyCall("shell", { command: ["bash", "-lc", "git push"] }));
  assert.ok(!readOnlyCall("Bash", { command: "git commit -am wip" }));
  assert.ok(!readOnlyCall("write_stdin", { chars: "ls\n" }), "typing into a running process is never judged");
  assert.ok(readOnlyCall("Read", { file_path: "a.ts" }));
  assert.ok(!readOnlyCall("Edit", { file_path: "a.ts" }));
});

test("420: the Stop hook: a turn that only read through Bash gets no sync reminder", async t => {
  const f = await fixture(t);
  await f.scopes(null, null);
  await f.fire({ hook_event_name: "UserPromptSubmit", prompt: "where is the retry limit set?" });
  await f.fire({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "grep -rn 'retry' . | head" } });
  await f.fire({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "gh issue view 12 -R example/app" } });
  assert.ok(!(await f.fire({ hook_event_name: "Stop", stop_hook_active: false })).includes(stopReason));
});

test("420: the Stop hook: one writing Bash call in the turn still asks for the sync", async t => {
  const f = await fixture(t);
  await f.scopes(null, null);
  await f.fire({ hook_event_name: "UserPromptSubmit", prompt: "ship it" });
  await f.fire({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "git log -1" } });
  await f.fire({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "git push origin HEAD" } });
  assert.ok((await f.fire({ hook_event_name: "Stop", stop_hook_active: false })).includes(stopReason));
});

test("420: the turn-end check (no hook) reads the shell item's command the same way", () => {
  const turn = (command: string) => turnEndCheck({
    provider: "codex", entry: { role: "main", workspaceId: "w1" }, hooksRun: false,
    items: [{ type: "user_message", text: "Where is the retry limit set?" }, { type: "tool_call", name: "shell", callId: "c1", status: "completed", detail: { type: "shell", command, output: "" } }],
    startedAt: 1000, syncedAt: null, needsYouAt: null, nudge: true, receipt: {}, now: 10_000,
  }).text ?? "";
  assert.doesNotMatch(turn("grep -rn retry src | head"), /sync_workspace/);
  assert.match(turn("git push origin HEAD"), /sync_workspace/);
});

test("420: gh api reads only as a GET", () => {
  assert.ok(readOnlyCommand("gh api -X GET repos/example/app/issues"));
  assert.ok(readOnlyCommand("gh api --method=GET repos/example/app/issues"));
  assert.ok(!readOnlyCommand("gh api -XPATCH repos/example/app/issues/3"));
  assert.ok(!readOnlyCommand("gh api --method DELETE repos/example/app/labels/old"));
  assert.ok(!readOnlyCommand("gh api graphql --input query.json"));
});
