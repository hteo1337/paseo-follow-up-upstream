import test from "node:test";
import assert from "node:assert/strict";
import { submittedPrs } from "../server/submissions";
import { applyDiscovery, type DiscoveredWorkspace } from "../server/discovery";
import { registerPr } from "../server/register-pr";
import { samePrKey } from "../shared/forge";
import type { State } from "../shared/model";
import { pr, workspace } from "./fixtures";

// Invariant 418 one-pr-whatever-the-case: GitHub owner and repo names are case-insensitive, so `Example/App#14` and
// `example/app#14` are the same PR. Paseo reports a project's repository in lower case, while agents and links keep
// the repo's real case, so a submission receipt and register_pr named one PR two ways and the workspace showed it twice.

const shell = (command: string, output: string) => ({ type: "tool_call", name: "Bash", status: "completed", error: null, detail: { type: "shell", command, output } });
const state = (patch: Partial<State> = {}) => ({ workspaces: [], ...patch }) as unknown as State;
const row = (submissions: { repo: string; number: number; agentId: string; branch: string | null }[]): DiscoveredWorkspace =>
  ({ id: "workspace", title: "Migration rollout", mainAgentId: "main-agent", submissions }) as DiscoveredWorkspace;
const now = Date.parse("2026-10-04T08:00:00.000Z");

test("418: samePrKey ignores case and nothing else", () => {
  assert.ok(samePrKey("Example/App#14", "example/app#14"));
  assert.ok(!samePrKey("example/app#14", "example/app#140"));
  assert.ok(!samePrKey("example/app#14", "example/apps#14"));
});

test("418: a submission receipt keeps the repo's real case from the link, not the project's lower-cased name", () => {
  const found = submittedPrs([shell("gh pr create --title Change", "https://github.com/Example/App/pull/14")], "main-agent", "example/app");
  assert.deepEqual(found, [{ repo: "Example/App", number: 14, agentId: "main-agent", branch: null }]);
});

test("418: discovery doesn't add a receipt's PR that the workspace already has under another case", () => {
  const w = workspace({ prs: [pr({ key: "Example/App#14", repo: "Example/App", number: 14, registeredAgentId: "main-agent" })] });
  const s = state({ workspaces: [w] });
  applyDiscovery(s, [row([{ repo: "example/app", number: 14, agentId: "main-agent", branch: "feat/retry" }])], now);
  assert.deepEqual(s.workspaces[0].prs.map(p => p.key), ["Example/App#14"]);
});

test("418: discovery doesn't take a PR another workspace follows under another case", () => {
  const other = workspace({ id: "other", mainAgentId: "other-agent", prs: [pr({ key: "Example/App#14", repo: "Example/App", number: 14 })] });
  const w = workspace({ prs: [] });
  const s = state({ workspaces: [w, other] });
  applyDiscovery(s, [row([{ repo: "example/app", number: 14, agentId: "main-agent", branch: null }])], now);
  assert.deepEqual(s.workspaces[0].prs, []);
});

test("418: register_pr updates the PR discovery found under another case instead of adding a second one", () => {
  const w = workspace({ prs: [pr({ key: "example/app#14", repo: "example/app", number: 14, discoveredFromSubmission: true, stack: "feat/retry" })] });
  const { key } = registerPr(w, "main-agent", { repo: "Example/App", number: 14, stack: "Retry queue" });
  assert.equal(key, "example/app#14");
  assert.equal(w.prs.length, 1);
  assert.equal(w.prs[0].stack, "Retry queue");
  assert.equal(w.prs[0].discoveredFromSubmission, false);
});

test("418: register_pr finds the parent PR whatever its case", () => {
  const w = workspace({ prs: [pr({ key: "example/app#13", repo: "example/app", number: 13, stack: "Retry queue" })] });
  registerPr(w, "main-agent", { repo: "Example/App", number: 14, stack: "Retry queue", parentNumber: 13 });
  assert.equal(w.prs.find(p => p.number === 14)?.parent, "example/app#13");
});

test("418: register_pr refuses a PR excluded under another case", () => {
  const w = workspace({ prs: [], excludedStacks: [{ name: "Old", reason: "Out of scope", excludedAt: new Date(now).toISOString(), prs: [pr({ key: "example/app#14", repo: "example/app", number: 14 })], obligations: [] }] });
  assert.throws(() => registerPr(w, "main-agent", { repo: "Example/App", number: 14, stack: "Retry queue" }), /excluded/);
});

test("418: discovery folds a copy already saved twice into the registered one and moves what pointed at the copy", () => {
  const w = workspace({
    prs: [
      pr({ key: "Example/App#14", repo: "Example/App", number: 14, registeredAgentId: "main-agent", stack: "Retry queue" }),
      pr({ key: "example/app#14", repo: "example/app", number: 14, discoveredFromSubmission: true, stack: "feat/retry" }),
      pr({ key: "example/app#15", repo: "example/app", number: 15, parent: "example/app#14", stack: "Retry queue" }),
    ],
    obligations: [{ id: "ob-1", text: "Post the rollout note", afterPrs: ["example/app#14"] } as never],
  });
  const s = state({ workspaces: [w] });
  applyDiscovery(s, [row([{ repo: "example/app", number: 14, agentId: "main-agent", branch: "feat/retry" }])], now);
  const after = s.workspaces[0];
  assert.deepEqual(after.prs.map(p => p.key), ["Example/App#14", "example/app#15"]);
  assert.equal(after.prs[1].parent, "Example/App#14");
  assert.deepEqual(after.obligations[0].afterPrs, ["Example/App#14"]);
});
