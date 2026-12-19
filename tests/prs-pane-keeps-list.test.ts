// Opening a PR's pane draws the list again inside the split (invariant 445). The cards' Show all and the pager's page
// belonged to each card, so the list folded back to its first rows under the reader, and J stopped at the fold.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement as ce } from "react";
import { act, create } from "./support/render";

type Renderer = { toJSON(): unknown; unmount(): void };
const colors = new Proxy({}, { get: () => "#888888" }) as never;
const theme = { colors, dark: true } as never;
const textOf = (j: unknown): string => typeof j === "string" ? j : Array.isArray(j) ? j.map(textOf).join("") : j && typeof j === "object" ? ((j as { children?: unknown[] }).children ?? []).map(textOf).join("|") : "";

test("a pager drawn again opens on the followed row's page, not the first", async () => {
  const { PagedRows } = await import("../client/paged-list");
  const { Text } = await import("react-native" as string) as { Text: never };
  const items = Array.from({ length: 60 }, (_, i) => `Change ${i + 1}`);
  let r!: Renderer;
  await act(async () => { r = create(ce(PagedRows as never, { items, row: (x: string) => ce(Text, { key: x }, x), open: true, onToggle: () => undefined, follow: 31, theme, compact: false } as never)); });
  const text = textOf(r.toJSON()); r.unmount();
  assert.match(text, /26–50 of 60/, "the followed row's page");
  assert.ok(text.includes("Change 32") && !text.startsWith("Change 1Change"), text.slice(0, 80));
});

test("no section card keeps Show all in its own state: the page holds it, so the pane opening keeps it", async () => {
  const src = await readFile(join(import.meta.dirname, "..", "client", "prs.tsx"), "utf8");
  for (const fn of ["SectionCard", "PhoneSection"]) {
    const body = src.slice(src.indexOf(`function ${fn}(`), src.indexOf("\n}\n", src.indexOf(`function ${fn}(`)));
    assert.ok(body.length > 100, fn);
    assert.doesNotMatch(body, /useState\(/, `${fn} holds no fold state of its own`);
    assert.match(body, /ctx\.shownAll\.has\(section\.id\)/, `${fn} reads the page's Show all`);
    assert.match(body, /follow=\{followed\(ctx, section\)\}/, `${fn}'s pager follows the open PR`);
  }
});
