import test from "node:test";
import assert from "node:assert/strict";
import { capRows, indexSections, CAP } from "../shared/view-r";

/**
 * The new view's side panel and phone (invariant 225, the-panel-is-needs-you-and-a-dock): tiles under the header that
 * never move, Needs you filling what is left, a short list never a blank box, and a 5-row cap on every index section
 * of the tab view. Invented data only.
 */

test("225: every tab section shows at most 5 rows; past that the 4 first and \"N more\"", () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => `r${i}`);
  assert.deepEqual(capRows(rows(5)), { shown: rows(5), more: 0 });
  assert.deepEqual(capRows(rows(6)), { shown: rows(4), more: 2 });
  assert.deepEqual(capRows(rows(20)), { shown: rows(4), more: 16 });
  assert.deepEqual(capRows([]), { shown: [], more: 0 });
  assert.equal(CAP, 5);
});

