import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterFirstPaint, firstDrawRows, FIRST_DRAW_ROWS } from "../shared/first-paint";

/** A fake frame loop: frame callbacks and tasks run only when the test says so, in browser order. */
function frames() {
  const raf: (() => void)[] = []; const tasks: (() => void)[] = []; const log: string[] = [];
  return {
    log,
    g: {
      requestAnimationFrame(f: () => void) { raf.push(f); return raf.length; },
      cancelAnimationFrame(id: number) { raf[id - 1] = () => undefined; },
      setTimeout(f: () => void) { tasks.push(f); return tasks.length; },
      clearTimeout(id: unknown) { tasks[(id as number) - 1] = () => undefined; },
    },
    frame() { log.push("paint"); raf.splice(0).forEach(f => f()); },
    task() { tasks.splice(0).forEach(f => f()); },
  };
}

test("work moved out of the first frame runs after that frame painted, once", () => {
  const f = frames();
  afterFirstPaint(() => f.log.push("work"), f.g);
  f.task(); assert.deepEqual(f.log, [], "not in the task that drew the frame");
  f.frame(); assert.deepEqual(f.log, ["paint"], "not in the frame callback (that is before the paint)");
  f.task(); assert.deepEqual(f.log, ["paint", "work"]);
  f.frame(); f.task(); assert.deepEqual(f.log, ["paint", "work", "paint"], "once");
});

test("a stop before the first paint cancels the work; without frames it is the next task", () => {
  const f = frames();
  const cancel = afterFirstPaint(() => f.log.push("work"), f.g);
  cancel(); f.frame(); f.task(); assert.deepEqual(f.log, ["paint"]);
  const g = { ...f.g, requestAnimationFrame: undefined, cancelAnimationFrame: undefined };
  let ran = 0; afterFirstPaint(() => { ran++; }, g); assert.equal(ran, 0); f.task(); assert.equal(ran, 1);
});

test("a phone's first commit draws a screenful of rows, not the desktop's 30", () => {
  assert.equal(firstDrawRows(true), FIRST_DRAW_ROWS.touch);
  assert.equal(firstDrawRows(false), 30);
  assert.ok(FIRST_DRAW_ROWS.touch >= 8 && FIRST_DRAW_ROWS.touch < 30, "covers a phone screen (about five rows) with room to scroll");
  // The list and the client entry use them (a later edit can't put the 30 rows or the report back in the first frame).
  assert.match(readFileSync(new URL("../client/home-list.tsx", import.meta.url), "utf8"), /initialNumToRender=\{firstDrawRows\(touch\)\}/);
  const entry = readFileSync(new URL("../index.client.tsx", import.meta.url), "utf8");
  assert.match(entry, /afterFirstPaint\(\(\) => reportTimeZone\(\)\)/);
  assert.doesNotMatch(entry, /^\s*reportTimeZone\(\);/m);
});
