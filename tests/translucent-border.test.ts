import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { alphaOf, withAlpha } from "../client/theme";

// Paseo 0.21's derived border ladder (packages/app/src/styles/derive-colors.ts): the host's `border` is the foreground
// at a low alpha, not an opaque hex. Dark: white at about 7%. Light: black at about 10%.
const darkBorder = "rgba(255, 255, 255, 0.07)";
const lightBorder = "rgba(0, 0, 0, 0.1)";

test("invariant 487: an alpha laid over a translucent host colour scales its opacity, never replaces it", () => {
  // The 12-15 bug: withAlpha(c.border, 0.7) read the rgb, dropped the 0.07 and drew every PR row's divider at 70% white.
  assert.equal(withAlpha(darkBorder, 0.7), "rgba(255, 255, 255, 0.049)");
  assert.equal(withAlpha(lightBorder, 0.6), "rgba(0, 0, 0, 0.06)");
  for (const border of [darkBorder, lightBorder, "#ffffff12", "#fff1", "rgb(255 255 255 / 7%)"]) {
    for (const a of [0.5, 0.6, 0.7, 0.8, 1]) assert.ok(alphaOf(withAlpha(border, a)) <= alphaOf(border) + 0.0005, `${border} at ${a}`);
  }
  // Opaque colours (older hosts' #252B2A border) keep today's result.
  assert.equal(withAlpha("#252B2A", 0.7), "rgba(37, 43, 42, 0.7)");
  assert.equal(withAlpha("#fff", 0.5), "rgba(255, 255, 255, 0.5)");
});

test("invariant 487: dividers and borders take the host border token, not a hand-picked white line", async () => {
  const dir = new URL("../client/", import.meta.url);
  // The image lightboxes draw on their own fixed black scrim, in every theme: their light lines are on purpose.
  const scrim = new Set(["card-viewer.tsx", "image-viewer.tsx"]);
  const offenders: string[] = [];
  for (const name of await readdir(dir)) {
    if (!/\.tsx?$/.test(name) || scrim.has(name)) continue;
    const text = await readFile(new URL(name, dir), "utf8");
    text.split("\n").forEach((line, i) => {
      // A border colour written as a literal light line ("#fff…", "rgba(255, 255, 255, …)") is what the token is for.
      if (/border(?:Top|Bottom|Left|Right)?Color:\s*(?:"#f{3,8}"|"rgba\(\s*255\s*,\s*255\s*,\s*255)|withAlpha\("#fff(?:fff)?"/i.test(line)) offenders.push(`${name}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], "use c.border (or withAlpha(c.border, …)) for dividers and borders");
});
