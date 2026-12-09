import { test } from "node:test";
import assert from "node:assert/strict";
import { resourceStrip, stripWidth } from "../shared/resource-strip";
import type { LinkedKind } from "../shared/linked";

// Invented data only.
const items = (counts: Partial<Record<LinkedKind, number>>, spec = true) => [
  ...(spec ? [{ key: "spec", kind: "doc" as const, spec: true }] : []),
  ...Object.entries(counts).flatMap(([kind, n]) => Array.from({ length: n! }, (_, i) => ({ key: `${kind}:${i}`, kind: kind as LinkedKind }))),
];

test("349: one chip per source kind, in the old strip's order, the spec on its own and never counted", () => {
  const s = resourceStrip(items({ link: 6, linear: 9, issue: 13, slack: 21 }), null);
  assert.equal(s.spec?.key, "spec");
  assert.deepEqual(s.kinds.map(k => [k.kind, k.items.length]), [["linear", 9], ["slack", 21], ["issue", 13], ["link", 6]]);
  assert.equal(s.more, 0);
});

test("349: the strip is one line at the side panel's width; kinds that don't fit fold into one +N", () => {
  const many = items({ linear: 9, slack: 21, artifact: 4, doc: 7, issue: 13, link: 6 });
  for (const width of [368, 300, 240, 160]) {
    const s = resourceStrip(many, width);
    assert.ok(stripWidth(s, false) <= width, `${width}: ${stripWidth(s, false)} px fits`);
    assert.equal(s.kinds.length + s.folded.length, 6, `${width}: every kind is shown or folded`);
    assert.equal(s.more, s.folded.reduce((n, k) => n + k.items.length, 0), `${width}: +N counts the folded items`);
    assert.deepEqual([...s.kinds, ...s.folded].map(k => k.kind), ["linear", "slack", "artifact", "doc", "issue", "link"], `${width}: the last kinds fold, in order`);
  }
  assert.equal(resourceStrip(items({ linear: 9, slack: 21, issue: 13, link: 6 }), 368).folded.length, 0, "a panel holds four kinds and the spec");
  assert.ok(resourceStrip(many, 368).folded.length >= 1, "six kinds with two-digit counts fold the last one at 368");
  assert.ok(resourceStrip(many, 240).folded.length > 0, "a narrow row folds");
});

test("349: the phone's bigger chips fold sooner; with no spec the kinds start at the edge", () => {
  const many = items({ linear: 9, slack: 21, artifact: 4, doc: 7, issue: 13, link: 6 });
  const phone = resourceStrip(many, 300, { phone: true });
  assert.ok(stripWidth(phone, true) <= 300);
  assert.ok(phone.kinds.length < resourceStrip(many, 300).kinds.length, "phone chips are larger (36 px targets)");
  assert.equal(resourceStrip(items({ link: 2 }, false), 368).spec, null);
});
