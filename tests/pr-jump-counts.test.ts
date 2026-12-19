// The pane's jump line ("Description · Conversation N · Files N") counts what each section holds, so a section with
// reviews or resolved threads never reads "Conversation 0" (it matches the Conversation heading's own count).
import test from "node:test";
import assert from "node:assert/strict";
import type { PrDetail } from "../shared/pr-inbox";
import { act, colors, create, createElement } from "./support/render";

type Node = { type: unknown; props: Record<string, any>; children: unknown[] };
type Rendered = { root: Node & { findAll(f: (n: Node) => boolean): Node[] }; unmount(): void };
const { AnchorLine } = await import("../client/pr-detail");

// Invented: a fictional repository, people and words.
const AT = Date.parse("2026-01-01T09:00:00Z");
const thread = (id: string, resolved: boolean) => ({ id, path: "lib/queue.ts", line: 7, resolved, outdated: false, canReply: true, canResolve: !resolved, canUnresolve: resolved, more: 0,
  comments: [{ id: `${id}c`, author: "dana", name: "Dana Lee", body: "Rename this?", at: AT, url: `https://github.com/example/app/pull/9#${id}` }] });
const review = (id: string) => ({ id, author: "rin", name: "Rin Quill", state: "commented", body: "Ran it once.", at: AT, url: `https://github.com/example/app/pull/9#${id}` });
const detail = (threads: unknown[], reviews: unknown[], threadsTotal = threads.length) => ({
  key: "example/app#9", body: "Adds a queue.", images: {}, threads, threadsTotal, threadsCursor: null, reviews,
  files: [{ path: "lib/queue.ts", change: "modified", additions: 3, deletions: 1 }], filesTotal: 1, filesCursor: null,
  assignees: [], linked: [], checks: [], checksTotal: 0, mine: false,
}) as unknown as PrDetail;

async function labels(d: PrDetail): Promise<string[]> {
  let r!: Rendered;
  await act(async () => { r = create(createElement(AnchorLine, { ctx: { theme: { colors }, compact: false, now: AT, openLink() {} }, detail: d, onJump() {} })); });
  const out = r.root.findAll(n => n.props?.accessibilityRole === "tab").map(n => String(n.props.accessibilityLabel));
  r.unmount(); return [...new Set(out)];
}

test("a Conversation with only a review counts it, never 0", async () => {
  assert.deepEqual(await labels(detail([], [review("R1")])), ["Description", "Conversation, 1", "Files, 1"]);
});

test("resolved threads count too; the count matches what the section lists, plus threads not loaded yet", async () => {
  assert.deepEqual(await labels(detail([thread("T1", true), thread("T2", false)], [review("R1")])), ["Description", "Conversation, 3", "Files, 1"]);
  assert.deepEqual(await labels(detail([thread("T1", false)], [], 4)), ["Description", "Conversation, 4", "Files, 1"]);
});

test("the sections read as tabs: one tablist, the section in view picked (invariant 447)", async () => {
  let r!: Rendered;
  await act(async () => { r = create(createElement(AnchorLine, { ctx: { theme: { colors }, compact: false, now: AT, openLink() {} }, detail: detail([thread("T1", false)], []), active: "files", onJump() {} })); });
  assert.equal(r.root.findAll(n => n.props?.accessibilityRole === "tablist").length > 0, true, "a tablist");
  const tabs = r.root.findAll(n => n.props?.accessibilityRole === "tab" && typeof n.props.accessibilityLabel === "string");
  const picked = [...new Set(tabs.filter(n => n.props["aria-selected"] === true).map(n => n.props.accessibilityLabel))];
  assert.deepEqual(picked, ["Files, 1"]);
  r.unmount();
});
