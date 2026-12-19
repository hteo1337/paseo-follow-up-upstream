// Part two of invariants 461/462: the rest of Follow-up meets the Pull requests tab. A PR link in an agent's card (its
// text and its ref chips) and a linked item that is a PR preview and open it like every other PR link; the workspace's
// PR sheet offers the PR's page in Pull requests (feature on).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (f: string) => readFileSync(f, "utf8");

test("a card's inline PR link goes through the wrapper (through the seam: card-blocks sits under the PR detail)", () => {
  const s = src("client/card-blocks.tsx");
  assert.match(s, /prLinkOf\(r\.url\) \? prLinkText\(\)/);
  assert.match(s, /function Ref[\s\S]{0,900}usePrLinkSeam\(url, node,/);
});

test("a linked item that is a PR previews and opens it", () => {
  assert.match(src("client/linked.tsx"), /function LinkedRow[\s\S]{0,1600}usePrLinkSeam\(url, rowRef,/);
});

test("the workspace PR sheet offers the PR's page in Pull requests while the feature is on", () => {
  const s = src("client/pr-sheet.tsx");
  assert.match(s, /useFeatureOn\("prs"\)/);
  assert.match(s, /title="Open in Pull requests"[\s\S]{0,300}openPrPage\(/);
});

import { waitingFor, type HomeModel, type Workstream } from "../shared/home.ts";

const ws = (key: string, workspaceId: string | null, word: string | null, line: string): Workstream => ({ key, workspaceId, word, line } as Workstream);
const model = (needs: Workstream[], running: Workstream[] = []): HomeModel => ({
  groups: [{ id: "needs", title: "Needs you", items: needs }, { id: "running", title: "Working", items: running }],
} as HomeModel);

test("a PR's workspace that waits on the developer names its Needs-you item; otherwise nothing", () => {
  const m = model([ws("agent:a1", "w-other", "Permission", "Run the migration"), ws("ws:w-7", "w-7", "Question", "Which date format for the export?")],
    [ws("agent:a9", "w-9", null, "Writing tests")]);
  assert.deepEqual(waitingFor(m, "w-7"), { key: "ws:w-7", word: "Question", line: "Which date format for the export?" });
  assert.equal(waitingFor(m, "w-9"), null, "working, not waiting: no line");
  assert.equal(waitingFor(m, "w-none"), null);
});

test("the Pull requests pane draws the waiting line beside Open workspace, opening the item on Home", () => {
  const s = src("client/prs.tsx");
  assert.match(s, /waitingFor\?: \(workspaceId: string, prKey\?: string\) =>/);
  assert.match(s, /function ActionsRow[\s\S]{0,3000}ctx\.waitingFor\?\.\(p\.workspace, row\.key\)[\s\S]{0,4000}<WaitingLine/);
  const i = src("index.client.tsx");
  assert.match(i, /waitingFor\(home, id, prKey\)[\s\S]{0,200}openItem\(/);
});
