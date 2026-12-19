// Invariants 461 (`a-pr-link-previews-its-pr`) and 462 (`a-pr-link-opens-its-page`): what a PR link names and where a
// press on it goes. Invented repositories and numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browserTarget, fallbackShown, FALLBACK_MS, linkPressGoes, prLinkOf, previewPlace, PREVIEW_W } from "../shared/pr-link";

test("a link names a PR on GitHub, Graphite and GitLab, and nothing else", () => {
  assert.deepEqual(prLinkOf("https://github.com/acme/garden/pull/418"), { key: "acme/garden#418", repo: "acme/garden", number: 418, url: "https://github.com/acme/garden/pull/418" });
  assert.equal(prLinkOf("https://app.graphite.com/github/pr/acme/garden/418")?.key, "acme/garden#418");
  assert.equal(prLinkOf("https://github.com/acme/garden/issues/418"), null);
  assert.equal(prLinkOf("https://example.com/pull/1"), null);
  assert.equal(prLinkOf(null), null);
});

test("a plain press opens the page while the feature is on; modifiers, the middle button and off open the browser", () => {
  assert.equal(linkPressGoes({ button: 0 }, true), "page");
  assert.equal(linkPressGoes(null, true), "page", "a phone's tap");
  for (const p of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) assert.equal(linkPressGoes(p, true), "browser");
  assert.equal(linkPressGoes({ button: 0 }, false), "browser");
});

test("the fallback shows after the wait or at once on a failed read, never once loaded", () => {
  assert.equal(fallbackShown({ loaded: false, failed: false, waited: FALLBACK_MS - 1 }), false);
  assert.equal(fallbackShown({ loaded: false, failed: false, waited: FALLBACK_MS }), true);
  assert.equal(fallbackShown({ loaded: false, failed: true, waited: 0 }), true);
  assert.equal(fallbackShown({ loaded: true, failed: true, waited: 99_999 }), false);
});

test("Open on … follows the workspace's workflow, then the link pressed", () => {
  assert.deepEqual(browserTarget({ repo: "acme/garden", number: 4 }, "graphite"), { url: "https://app.graphite.com/github/pr/acme/garden/4", site: "Graphite" });
  assert.equal(browserTarget({ repo: "acme/garden", number: 4, url: "https://app.graphite.com/github/pr/acme/garden/4" }, null).site, "Graphite");
  assert.equal(browserTarget({ repo: "acme/garden", number: 4, url: "https://app.graphite.com/github/pr/acme/garden/4" }, "github").site, "GitHub");
  assert.equal(browserTarget({ repo: "gitlab.example.com/tools/app", number: 4 }, "graphite").site, "GitLab");
});

test("the preview opens beside the link's column when its whole width fits there, else beside the link, below or above", () => {
  const L = (left: number, top: number, w = 40) => ({ left, top, bottom: top + 18, right: left + w });
  // A chat card's link at 1440: the chat column ends at 760, so the preview opens to its right, at the link's top.
  const chat = previewPlace(L(400, 300), { width: 1440, height: 900 }, { left: 260, right: 760 });
  assert.equal(chat.side, "right"); assert.equal(chat.left, 766); assert.equal(chat.top, 900 - 8 - PREVIEW_W, "the link's top, moved up to fit its full height");
  assert.equal(previewPlace(L(400, 120), { width: 1440, height: 900 }, { left: 260, right: 760 }).top, 120, "at the link's top when it fits"); assert.equal(chat.maxHeight, PREVIEW_W);
  // The same at 2560.
  assert.equal(previewPlace(L(900, 300), { width: 2560, height: 1440 }, { left: 700, right: 1500 }).side, "right");
  // No room right of the column (it runs to the window's edge): its left, if the whole width fits there.
  const leftOf = previewPlace(L(1000, 200), { width: 1920, height: 1080 }, { left: 900, right: 1912 });
  assert.equal(leftOf.side, "left"); assert.equal(leftOf.left, 900 - 6 - PREVIEW_W);
  // Both sides fit: the one with more room (a chat column with the side panel on its right opens left).
  assert.equal(previewPlace(L(1300, 200), { width: 2560, height: 1440 }, { left: 1200, right: 1800 }).side, "left");
  assert.equal(previewPlace(L(1000, 200), { width: 2560, height: 1440 }, { left: 900, right: 1500 }).side, "right");
  // Near the bottom edge, beside: moved up to stay on screen, never past the top margin.
  const low = previewPlace(L(400, 860), { width: 1440, height: 900 }, { left: 260, right: 760 });
  assert.equal(low.side, "right"); assert.equal(low.top, 900 - 8 - PREVIEW_W);
  // A wide column with no room beside it and plenty below: below still wins, as before.
  const below = previewPlace(L(300, 100), { width: 1440, height: 900 }, { left: 0, right: 1440 });
  assert.equal(below.side, "below"); assert.equal(below.top, 124);
  // A narrow column but little room below: beside the link itself, which shows the preview at its full height.
  const tight = previewPlace(L(100, 600, 60), { width: 1440, height: 900 }, { left: 0, right: 1440 });
  assert.equal(tight.side, "right"); assert.ok(tight.left >= 100 + 60, "never over the link");
  // A phone-sized window: no side fits, the old rule (the phone draws its sheet anyway).
  assert.equal(previewPlace(L(10, 400), { width: 390, height: 844 }, { left: 0, right: 390 }).side, "below");
  // Every placement stays on screen and off the link.
  for (const w of [1280, 1440, 1920, 2560]) for (const x of [8, 300, w / 2, w - 60]) for (const y of [8, 300, 860]) for (const col of [null, { left: Math.max(0, x - 200), right: Math.min(w, x + 300) }]) {
    const view = { width: w, height: 900 }; const link = L(x, y);
    const p = previewPlace(link, view, col);
    assert.ok(p.left >= 8 && p.left + p.width <= w - 8, `inside the window at ${w}`);
    if (p.side === "right") assert.ok(p.left > link.right); if (p.side === "left") assert.ok(p.left + p.width < link.left);
    if (p.side === "below") assert.ok(p.top! > link.bottom); if (p.side === "above") assert.ok(p.bottom! > view.height - link.top);
  }
});

test("the preview fits the window: under the link, flipped above near the bottom edge, capped to its side's room", () => {

  const view = { width: 1440, height: 900 };
  const under = previewPlace({ left: 300, top: 100, bottom: 118 }, view);
  assert.equal(under.above, false); assert.equal(under.top, 124); assert.equal(under.width, PREVIEW_W); assert.equal(under.left, 300);
  const flip = previewPlace({ left: 1300, top: 820, bottom: 838 }, view);
  assert.equal(flip.above, true); assert.equal(flip.bottom, 900 - 820 + 6); assert.equal(flip.left, 1440 - PREVIEW_W - 8, "held inside the window");
  assert.ok(flip.maxHeight <= 820 - 14);
  const phoneish = previewPlace({ left: 10, top: 400, bottom: 418 }, { width: 390, height: 844 });
  assert.equal(phoneish.width, 374); assert.ok(phoneish.maxHeight <= 844 - 418 - 14);
});
