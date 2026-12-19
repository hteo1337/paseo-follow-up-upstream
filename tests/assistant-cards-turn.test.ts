import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { rm } from "./support/store-temp-dir";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BriefTimeline } from "../server/brief-timeline";
import { availableTools } from "../server/native-tools";
import { Overseer } from "../server/overseer";
import { briefSchema, type Brief } from "../shared/brief";
import { clickLine, type CardClick } from "../shared/card-prs";
import { assistantBlockRefusal } from "../shared/cards";
import { digestFile } from "../shared/overseer";
import type { State } from "../shared/model";

// docs/assistant-cards.md, round 2: the Assistant's own cards (chat only), the press record and its next-turn line.

const press = (over: Partial<CardClick> = {}): CardClick => ({
  card: "ready", at: "2026-11-23T09:00:00.000Z", action: "add_reviewers", keys: ["acme/api#12", "acme/web#7"], reviewers: ["ana-park", "ben-ito"],
  results: [{ key: "acme/api#12", state: "done", result: "Asked ana-park, ben-ito" }, { key: "acme/web#7", state: "refused", result: "You can't add reviewers here." }], ...over,
});

test("a press reads back as one line from the press and its replies", () => {
  assert.equal(clickLine(press()), "card ready: the developer pressed Add ana-park, ben-ito on acme/api#12 (done), acme/web#7 (refused: You can't add reviewers here.)");
  assert.match(clickLine(press({ keys: Array.from({ length: 10 }, (_, i) => `acme/api#${i + 1}`), results: [] })), /acme\/api#8 \(no reply\) and 2 more$/);
});

test("the digest carries the presses and its hash moves with them", () => {
  const plain = digestFile("a1", [], 0);
  const pressed = digestFile("a1", [], 0, [], null, [clickLine(press())]);
  assert.equal(plain.cards, undefined);
  assert.deepEqual(pressed.cards, [clickLine(press())]);
  assert.notEqual(plain.hash, pressed.hash);
});

test("the Assistant's card holds only prs blocks, and says why with an example", () => {
  assert.equal(assistantBlockRefusal({ id: "x", blocks: [{ type: "prs", keys: ["acme/api#1"] }] }), null);
  assert.equal(assistantBlockRefusal({ id: "x" }), null, "a read-back has no blocks");
  const why = assistantBlockRefusal({ id: "x", blocks: [{ type: "media" }, { type: "text" }, { type: "prs" }] });
  assert.match(why!, /not media, text/);
  assert.match(why!, /Example: \{id: "ready"/);
});

test("the Assistant lists show_card in any role; a Display switch still takes it away", () => {
  const names = (off: string[] = []) => availableTools({ recovery: false, brief: true, root: true, overseer: true }, { role: null, inbox: true, off }).map(t => t[0]);
  assert.ok(names().includes("show_card"), "the Assistant's workspace is untracked, yet it shows cards");
  assert.equal(names().filter(n => n === "show_card").length, 1);
  assert.ok(!names(["show_card"]).includes("show_card"));
  const other = availableTools({ recovery: false, brief: true, root: true, overseer: false }, { role: null, inbox: true }).map(t => t[0]);
  assert.ok(!other.includes("show_card"), "an untracked root agent still has none");
});

test("a press waits for the Assistant's next turn, which reads it once", async () => {
  const dir = await mkdtemp(join(tmpdir(), "fu-ac-"));
  try {
    const overseer = new Overseer({ directory: dir, store: { snapshot: async () => ({ version: 1, workspaces: [] }) as unknown as State }, inbox: { async list() { return { rows: [] }; }, async brief() { return null; }, async noteDelivery() {} },
      priorities: { read: async () => [] }, enabled: async () => true, provider: "demo/claude", now: () => Date.parse("2026-11-23T09:00:00.000Z"), tight: async () => false, workspaces: async () => [] } as never);
    // The Assistant already runs (its start is overseer.start's business, tested elsewhere).
    await writeFile(join(dir, "overseer.json"), JSON.stringify({ version: 1, agentId: "ov-1", workspaceId: "ws-ov", startedAt: "2026-11-23T08:00:00.000Z", generation: 1, error: null }));
    const id = (await overseer.state()).agentId!;
    await overseer.recordCardClick(press());
    const read = async () => JSON.parse(await readFile(overseer.digestPath, "utf8")) as { cards?: string[] };
    assert.deepEqual((await read()).cards, [clickLine(press())], "the digest holds it before the turn");
    await overseer.turnStarted(id);
    assert.deepEqual((await read()).cards, [clickLine(press())], "the turn's digest carries it");
    // CodeRabbit on #868: a press B before the hook reads rebuilds the digest; it must still carry A.
    const later = press({ card: "later", keys: ["acme/api#13"], results: [{ key: "acme/api#13", state: "done", result: "done" }] });
    await overseer.recordCardClick(later);
    assert.deepEqual((await read()).cards, [clickLine(press()), clickLine(later)], "a rebuild before the hook reads keeps the turn's press");
    await overseer.turnStarted(id);
    assert.deepEqual((await read()).cards, [clickLine(later)], "the next turn drops what the last one carried");
    await overseer.turnStarted(id);
    assert.equal((await read()).cards, undefined, "and never repeats it");
    assert.deepEqual(await overseer.cardClicks(), [], "both read: nothing kept");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("a press carried into two turns is shown to the Assistant once", async () => {
  // The repeat the keep-to-next-turn rule allows: the hook reads A and B mid-turn, then the next turn's digest carries B again.
  process.env.FOLLOW_UP_HOOK_IMPORT = "1";
  // @ts-expect-error plain JS hook, generated into hook-source.ts
  const { overseerDigest } = await (import("../server/agent-hook.mjs") as Promise<{ overseerDigest: (file: unknown, seen: unknown, now?: number) => { text: string; seen: unknown } }>);
  const a = clickLine(press()); const b = clickLine(press({ card: "later" }));
  const first = overseerDigest(digestFile("a1", [], 0, [], null, [a, b], ["p-a", "p-b"]), null, 0);
  assert.match(first.text, /card later:/);
  const again = overseerDigest(digestFile("a1", [], 0, [], null, [b], ["p-b"]), first.seen, 0);
  assert.doesNotMatch(again.text, /On your cards/, "the same press delivered twice acts once");
  const next = overseerDigest(digestFile("a1", [], 0, [], null, [b, a.replace("ready", "other")], ["p-b", "p-c"]), again.seen, 0);
  assert.deepEqual(next.text.split("\n").filter(l => l.startsWith("- card")), [`- ${a.replace("ready", "other")}`], "a new press still shows");
  // The worker gives every kept press an id, so the hook can tell them apart.
  assert.equal(digestFile("a1", [], 0, [], null, [a], ["p-a"]).cardIds?.[0], "p-a");
});

test("a finish that asks nothing draws no card in a quiet chat; an ask still does", async () => {
  const brief = (id: string, kind: string) => briefSchema.parse({ id, kind, source: kind === "unknown" ? "none" : "agent", ask: "It", at: "2026-01-01T00:00:00Z", sourceLine: null });
  const sent: Brief[] = [];
  let current: Brief | null = null;
  const t = new BriefTimeline({ loaded: async () => ({ status: "idle", activeTurn: null }), current: async () => current, append: async (_id, b) => { sent.push(b); }, quiet: async id => id === "assistant" });
  for (const kind of ["unknown", "done"]) { current = brief(`b:${kind}`, kind); await t.sink("assistant", current); }
  assert.deepEqual(sent, []);
  current = brief("b:decision", "decision"); await t.sink("assistant", current);
  assert.deepEqual((sent as Brief[]).map(b => b.id), ["b:decision"]);
  current = brief("b:other", "unknown"); await t.sink("main", current);
  assert.deepEqual((sent as Brief[]).map(b => b.id), ["b:decision", "b:other"], "other chats keep the card");
});
