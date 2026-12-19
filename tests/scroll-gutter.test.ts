// Invariant 834, a-scrollbar-never-flips-a-layout. 2026-12-15, a teammate's screen recording (2.8.1-beta.0, the new
// workspace view): a card with 8 before/after screenshots switched its thumbnail grid between 2 columns and 1 column
// several times a second, untouched, with a vertical scrollbar in the 1-column frames only. Their scrollbars take
// space. The loop: the card's width comes from a ResizeObserver; laid out at the wide width the grid overflows the
// view, the scrollbar appears and narrows the card, the stale cells no longer fit two a row and wrap, the narrower
// re-layout fits without a bar, the bar goes, the card widens, and around again.
// Two guards, either one alone stops it: every vertical scroll view keeps its scrollbar's room (client/scroll-gutter.ts),
// and a measured width that flips straight back by a scrollbar's width settles on the narrower one (shared/steady-width.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { CARD_VIEW, cardMode, cellWidth, thumbBox } from "../shared/card-view";
import { FLIP, steadyStart, steadyWidth, type SteadyWidth } from "../shared/steady-width";

const root = join(import.meta.dirname, "..");
const BAR = 15; // a classic scrollbar (Windows, Linux, macOS with a mouse)

/**
 * The gallery card in a scroll view, frame by frame: the grid is laid out for `laid` (React's last width) but drawn in
 * the card's real width; cells that don't fit two a row wrap. The scroll view shows a bar when the content overflows.
 */
function simulate({ pane, viewport, gutter, steady }: { pane: number; viewport: number; gutter: boolean; steady: boolean }) {
  const items = 6; // 8 images, 6 shown and "2 more images"
  const chrome = 260; // the card's title, text block, "2 more images" and the rest of the reader above it
  const heightOf = (laid: number, real: number) => {
    const { inner, galleryCols } = cardMode(laid - 2, false);
    const w = cellWidth(inner, galleryCols);
    const realInner = cardMode(real - 2, false).inner;
    let cols = galleryCols; while (cols > 1 && cols * w + 8 * (cols - 1) > realInner) cols--;
    return chrome + Math.ceil(items / cols) * (thumbBox(w).height + 8 + 18);
  };
  let m: SteadyWidth = steadyStart(0); let laid = pane - (gutter ? BAR : 0); let t = 0;
  const cols: number[] = [];
  for (let frame = 0; frame < 60; frame++, t += 16) {
    // The browser draws React's last width: content that overflows without a bar gets one, and the card narrows
    // under the same layout (with the gutter, the room is always taken).
    const bar = gutter || heightOf(laid, pane) > viewport;
    const real = pane - (bar ? BAR : 0);
    const { inner, galleryCols } = cardMode(laid - 2, false);
    const w = cellWidth(inner, galleryCols); const realInner = cardMode(real - 2, false).inner;
    let c = galleryCols; while (c > 1 && c * w + 8 * (c - 1) > realInner) c--;
    cols.push(c);
    // The ResizeObserver reads the card's real width; React lays the next frame out at it (steady or raw).
    if (steady) { m = steadyWidth(m, real, t); laid = m.width; } else laid = real;
  }
  const flips = cols.slice(1).filter((c, i) => c !== cols[i]).length;
  return { flips, tail: cols.slice(-10) };
}

/** The pane and viewport heights where the raw loop flickers (the 2-up height is over the view, the narrower one under). */
function flickering() {
  const out: { pane: number; viewport: number }[] = [];
  for (let pane = 340; pane <= 440; pane += 4) for (let viewport = 500; viewport <= 1400; viewport += 6) {
    if (simulate({ pane, viewport, gutter: false, steady: false }).flips > 10) out.push({ pane, viewport });
  }
  return out;
}

test("a-scrollbar-never-flips-a-layout: the raw loop flickers, as recorded (the model reproduces the bug)", () => {
  const bad = flickering();
  assert.ok(bad.length > 0, "no pane/viewport makes the unguarded grid flicker: the model no longer reproduces the recording");
  // In the 1-column frames the bar is there: the grid flips between 2 and 1 columns.
  const { tail } = simulate({ ...bad[0]!, gutter: false, steady: false });
  assert.deepEqual([...new Set(tail)].sort(), [1, 2]);
});

test("a-scrollbar-never-flips-a-layout: a steady width settles every flickering case within a turn", () => {
  for (const at of flickering()) {
    const r = simulate({ ...at, gutter: false, steady: true });
    assert.ok(r.flips <= 4, `${JSON.stringify(at)}: still flips ${r.flips} times (${r.tail.join(",")})`);
    assert.equal(new Set(r.tail).size, 1, `${JSON.stringify(at)}: not settled: ${r.tail.join(",")}`);
  }
});

test("a-scrollbar-never-flips-a-layout: a stable gutter never flips at all", () => {
  for (const at of flickering()) for (const steady of [false, true]) {
    const r = simulate({ ...at, gutter: true, steady });
    assert.equal(r.flips, 0, `${JSON.stringify(at)} steady=${steady}: flips ${r.flips}`);
  }
});

test("steady-width: real resizes are taken as they come; only a quick flip back by a scrollbar settles narrow", () => {
  let m = steadyStart();
  m = steadyWidth(m, 400, 0); assert.equal(m.width, 400);
  m = steadyWidth(m, 385, 16); assert.equal(m.width, 385, "the bar appears: narrower at once");
  m = steadyWidth(m, 400, 32); assert.equal(m.width, 385, "the bar goes straight away: stays at the narrower width");
  assert.equal(steadyWidth(m, 400, 40), m, "the same reading again changes nothing");
  m = steadyWidth(m, 560, 60); assert.equal(m.width, 560, "a divider dragged wider is taken");
  m = steadyWidth(m, 520, 80); assert.equal(m.width, 520, "and narrower");
  m = steadyWidth(m, 560, 80 + FLIP.ms + 1); assert.equal(m.width, 560, "a slow return is a real resize");
  m = steadyWidth(m, 540, 3000); m = steadyWidth(m, 560, 3010);
  assert.equal(m.width, 540, "a flip by 20 px (a wide bar) settles too");
  m = steadyStart(); m = steadyWidth(m, 400, 0); m = steadyWidth(m, 300, 5); m = steadyWidth(m, 400, 10);
  assert.equal(m.width, 400, "a jump wider than any scrollbar is never held back");
  assert.equal(steadyWidth(m, 0, 20), m, "a hidden view (0 wide) keeps its last width");
  assert.ok(FLIP.px >= 17 && FLIP.px < CARD_VIEW.thumbMin / 2, "FLIP.px covers a classic scrollbar, never a real layout step");
});

test("a-scrollbar-never-flips-a-layout: every vertical ScrollView in client/ keeps its scrollbar's room", async () => {
  const bad: string[] = [];
  const files = (await readdir(join(root, "client"))).filter(f => /\.tsx$/.test(f));
  for (const f of files) {
    const src = await readFile(join(root, "client", f), "utf8");
    const own = /import\s*\{[^}]*\bScrollView\b[^}]*\}\s*from\s*"\.\/keyboard"/.test(src);
    for (const m of src.matchAll(/<ScrollView\b/g)) {
      // The opening tag, braces balanced.
      let i = m.index! + m[0].length, depth = 0;
      while (i < src.length && !(src[i] === ">" && depth === 0)) { if (src[i] === "{") depth++; else if (src[i] === "}") depth--; i++; }
      const tag = src.slice(m.index!, i);
      if (/\bhorizontal\b(?!=\{false\})/.test(tag) || own || tag.includes("STABLE_GUTTER")) continue;
      bad.push(`client/${f}:${src.slice(0, m.index!).split("\n").length}`);
    }
  }
  assert.deepEqual(bad, [], `vertical ScrollViews without STABLE_GUTTER (use ./keyboard's ScrollView or add it to the style): ${bad.join(", ")}`);
  const keyboard = await readFile(join(root, "client", "keyboard.tsx"), "utf8");
  assert.match(keyboard, /const shown = sideways \? style : \[STABLE_GUTTER, style\];/, "./keyboard's ScrollView adds the gutter to a vertical scroll view");
  assert.match(keyboard, /const sideways = props\.horizontal === true;/, "only a caller's sideways flag skips it");
  assert.match(keyboard, /<HostScrollView[^>]*style=\{shown\}/, "and the host scroll view draws with it");
  const gutter = await readFile(join(root, "client", "scroll-gutter.ts"), "utf8");
  assert.match(gutter, /scrollbarGutter: "stable"/);
});

test("a-scrollbar-never-flips-a-layout: widths that pick a layout inside a scroll view are steady", async () => {
  const cards = await readFile(join(root, "client", "shown-cards.tsx"), "utf8");
  assert.match(cards, /const \[width, setWidth\] = useSteadyWidth\(0\)/, "the card's width (its grid, pairs, tables)");
  const view = await readFile(join(root, "client", "view-r.tsx"), "utf8");
  assert.match(view, /const \[readerW, setReaderW\] = useSteadyWidth\(0\)/, "the reader's card-and-context row");
  assert.match(view, /const \[bw, setBw\] = useSteadyWidth\(0\)/, "the overview board's columns");
});
