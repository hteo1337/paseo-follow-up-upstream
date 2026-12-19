// Invariant 883 (`a-gesture-window-times-with-a-monotonic-clock`). 2026-12-16: the Pull requests page's row buttons and
// checkboxes did nothing in the harness, which freezes Date.now (Playwright's setFixedTime). Invariant 489's guard timed
// "moved within 500 ms" with Date.now, so a row that moved once stayed "just moved" for good and every press was
// refused. Its pointerdown check never ran either: react-native-web dropped the `onPointerDownCapture` prop.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, create, createElement } from "./support/render";
import type { Placed } from "../shared/steady-rows";

const root = join(import.meta.dirname, "..");
const placedAt = (order: number[]): Placed[] => order.map(n => ({ key: `acme/app#${n}`, section: "ready", action: "Merge" }));

test("a row that moved runs its press once MOVED_MS has passed, even when the wall clock stands still", async t => {
  const { useMoveGuard } = await import("../client/steady-rows");
  let mono = 10_000;
  t.mock.method(Date, "now", () => 1_772_625_600_000); // frozen, as under page.clock.setFixedTime
  t.mock.method(performance, "now", () => mono);
  let guard!: (key: string, run: () => void) => void; const refused: string[] = [];
  const Probe = ({ order }: { order: number[] }) => { guard = useMoveGuard(placedAt(order), why => refused.push(why)).guard; return null; };
  let r!: ReturnType<typeof create>;
  await act(() => { r = create(createElement(Probe, { order: [21, 22, 23] })); });
  await act(() => { r.update(createElement(Probe, { order: [23, 21, 22] })); }); // a fresh read re-places the rows
  let ran = 0;
  guard("acme/app#23", () => ran++);
  assert.equal(ran, 0, "refused right after it moved");
  mono += 600; // real time passes; Date.now doesn't
  guard("acme/app#23", () => ran++);
  assert.equal(ran, 1, "a stable list's click goes through once the window is over");
});

test("the pointerdown check is a DOM capture listener, so it runs on react-native-web", async () => {
  const { pointerDownRef } = await import("../client/steady-rows");
  assert.equal(typeof pointerDownRef, "function");
  const seen: (string | null)[] = []; const listeners = new Map<string, { f: (e: unknown) => void; capture: boolean }>();
  const node = { addEventListener: (t: string, f: (e: unknown) => void, capture: boolean) => listeners.set(t, { f, capture }), removeEventListener: (t: string) => listeners.delete(t) };
  const ref = pointerDownRef(k => seen.push(k));
  ref(node);
  assert.equal(listeners.get("pointerdown")?.capture, true, "listens in the capture phase, before any row re-renders");
  const target = (key: string | null) => ({ closest: () => key ? { getAttribute: () => key } : null });
  listeners.get("pointerdown")!.f({ target: target("acme/app#22") }); listeners.get("pointerdown")!.f({ target: target(null) });
  assert.deepEqual(seen, ["acme/app#22", null]);
  ref(null);
  assert.equal(listeners.size, 0, "detaches when the node goes");
});

const clientFiles = () => readdirSync(join(root, "client")).filter(f => /\.tsx?$/.test(f)).map(f => ({ f, src: readFileSync(join(root, "client", f), "utf8") }));

test("no client View takes a capture-phase DOM handler prop: react-native-web drops them (the responder system's are fine)", () => {
  const offenders = clientFiles().filter(({ src }) => /\bon(Pointer|Mouse|Click|Key|Wheel|Drag|ContextMenu)\w*Capture\s*[:=]/.test(src)).map(({ f }) => f);
  assert.deepEqual(offenders, [], "attach a DOM listener through a ref (pointerDownRef in client/steady-rows.ts)");
});

// The shared helpers a client passes "now" into for a gesture window (shared/steady-rows.ts, shared/row-menu.ts).
const GESTURE_HELPERS = ["sheetArmed(", "clickRefusal(", "movedRows("];

test("no sub-second gesture window is timed with Date.now", () => {
  const offenders: string[] = [];
  for (const { f, src } of clientFiles()) {
    const short = new Set([...src.matchAll(/const (\w+_MS) = ([\d_]+);/g)].filter(m => Number(m[2]!.replace(/_/g, "")) <= 1500).map(m => m[1]!));
    src.split("\n").forEach((line, i) => { if (/Date\.now\(\)/.test(line) && GESTURE_HELPERS.some(h => line.includes(h))) offenders.push(`client/${f}:${i + 1}`); });
    src.split("\n").forEach((line, i) => {
      if (!/Date\.now\(\)\s*-/.test(line)) return;
      const lit = [...line.matchAll(/<=?\s*([\d_]+)\b/g)].some(m => Number(m[1]!.replace(/_/g, "")) <= 1500);
      if (lit || [...short].some(n => line.includes(n))) offenders.push(`client/${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], "time it with gestureNow() (client/gesture-clock.ts)");
  assert.doesNotMatch(readFileSync(join(root, "client/steady-rows.ts"), "utf8"), /Date\.now\(\)/, "invariant 489's guard");
});

test("no test moves Date.now to get past a gesture window: those windows read gestureNow, so move performance.now", () => {
  // view-r-tab's lift() moved Date.now past the sheet's tail; once the tail read gestureNow, its sheet press timed out.
  const dir = join(root, "tests");
  const offenders = readdirSync(dir).filter(f => /\.tsx?$/.test(f) && f !== "gesture-clock.test.ts")
    .flatMap(f => readFileSync(join(dir, f), "utf8").split("\n").flatMap((line, i) => /\bDate\.now\s*=(?!=)/.test(line) && /lift|sheet|gesture|press|tail/i.test(line) ? [`tests/${f}:${i + 1}`] : []));
  assert.deepEqual(offenders, []);
});
