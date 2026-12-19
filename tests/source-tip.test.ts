import test from "node:test";
import assert from "node:assert/strict";
import { sourceFace, sourceTip } from "../shared/source-display";
import { applyTitle } from "../shared/hover-title";
import type { BriefSource } from "../shared/brief-sources";

// an-icon-says-what-it-is: each icon in the Assistant's row of sources says what it is and what the Assistant reads
// there. 2026-12-17: four servers no product matched all wore the same database icon with nothing on hover.
type Row = Pick<BriefSource, "id" | "kind" | "label" | "server" | "adds" | "recipe">;
const ask = (server: string): Row => ({ id: `mcp:${server}`, kind: "ask", recipe: null, label: server, server, adds: "Asked each workday morning · a fast model picks the reads" });

test("servers no product matches never share one mark", () => {
  const faces = ["orbit-store", "kestrel", "plum-ops", "tidepool"].map(s => sourceFace(ask(s)));
  const marks = faces.map(f => f.brand ?? f.letter ?? f.icon);
  assert.equal(new Set(marks).size, marks.length, JSON.stringify(faces));
});

test("a server's name picks a fitting icon when one fits", () => {
  assert.equal(sourceFace(ask("acme-wiki")).icon, "FileText");
  assert.equal(sourceFace(ask("acme-calendar")).icon, "Calendar");
  assert.equal(sourceFace(ask("acme-wiki")).letter, undefined);
});

test("the tip names the source, its server when different, and what the Assistant reads there", () => {
  const recipe: Row = { id: "mcp:acme-cal", kind: "recipe", recipe: "calendar", label: "Calendar", server: "acme-cal", adds: "Your meetings" };
  assert.equal(sourceTip(recipe), "Calendar (acme-cal): reads your meetings.");
  assert.equal(sourceTip(recipe, "sign-in"), "Calendar (acme-cal): reads your meetings. Needs a sign-in.");
  assert.equal(sourceTip(ask("kestrel")), "Kestrel: asked each workday morning · a fast model picks the reads.");
  const known: Row = { id: "mcp:linear", kind: "recipe", recipe: "linear", label: "Linear", server: "linear", adds: "Your issue queue, swept each workday morning" };
  assert.equal(sourceTip(known, "failed"), "Linear: reads your issue queue, swept each workday morning. Isn't answering.");
});

test("a hover title is set on the node, and taken away with its text", () => {
  const attrs = new Map<string, string>();
  const node = { setAttribute: (k: string, v: string) => void attrs.set(k, v), removeAttribute: (k: string) => void attrs.delete(k), getAttribute: (k: string) => attrs.get(k) ?? null };
  applyTitle(node, "Close");
  assert.equal(attrs.get("title"), "Close");
  applyTitle(node, null);
  assert.equal(attrs.has("title"), false);
  applyTitle(null, "x");
});

test("the fallback letter is a whole code point, not half of a surrogate pair", () => {
  assert.equal(sourceFace(ask("𐐨zorbel")).letter, "𐐀");
  assert.equal(sourceFace(ask("quillmoor")).letter, "Q");
});

test("the tip leads with the source's name as a title, in its own casing", () => {
  const fresh: Row = { ...ask("warehouse"), adds: "Not read yet. Preview to see what it would add." };
  assert.equal(sourceTip(fresh), "Warehouse: not read yet. Preview to see what it would add.");
  const cased: Row = { ...ask("mossbank"), label: "mossBank CRM", adds: "Reads accounts." };
  assert.equal(sourceTip(cased), "mossBank CRM (mossbank): reads accounts.");
});
