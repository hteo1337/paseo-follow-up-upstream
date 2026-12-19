// Invariant 490 (`every-comment-image-renders`): every image in a PR's conversation renders, the badges review bots
// put in their comments included, or falls back to its alt text, never a broken-image glyph. 2026-12-15, the
// developer: "also images in comments are still not loading". A bot's summary held a button image inside a link (its
// `<a>` was dropped, so the button read as an image glyph and its alt), and an inline comment held a shields-style
// severity badge, an SVG the daemon refused as "not an image". Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { createElement as ce } from "react";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { checkedApi } from "./support/checked-graphql";
import { PrInbox, type PrInboxDeps } from "../server/pr-inbox";
import { imageDataUrl, pairImages } from "../server/pr-images";
import { bodyMarkdown } from "../shared/pr-inbox";
import { dataImageSize, safeSvg } from "../shared/images";

const NOW = Date.parse("2026-04-02T09:00:00Z");
/** A PNG's header saying 240×64 (a button drawn at 2×): enough for the size and the type. */
const BUTTON_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 240, 0, 0, 0, 64, 8, 6, 0, 0, 0]);
const BADGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="88" height="20" role="img" aria-label="severity: high"><title>severity: high</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="88" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="51" height="20" fill="#555"/><rect x="51" width="37" height="20" fill="#d73a4a"/><rect width="88" height="20" fill="url(#s)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="110"><text x="265" y="140" transform="scale(.1)" textLength="410">severity</text><text x="685" y="140" transform="scale(.1)" textLength="270">high</text></g></svg>`;

const FIX = "https://assets.acme-bot.test/fix-with-acme.png";
const FIX_LINK = "https://review.acme-bot.test/fix?pr=318&run=7";
const FIX_CAMO = "https://camo.githubusercontent.com/aa11bb22/68747470733a2f2f617373657473";
const BADGE = "https://badges.acme-shields.test/badge/severity-high-d73a4a?style=flat&label=severity";
const BADGE_CAMO = "https://camo.githubusercontent.com/cc33dd44/68747470733a2f2f6261646765";
const SUMMARY = `### Acme Review found 1 potential issue\n\n<!-- acme-review:summary -->\n<a href="${FIX_LINK.replace(/&/g, "&amp;")}"><picture><source media="(prefers-color-scheme: dark)" srcset="https://assets.acme-bot.test/fix-with-acme-dark.png"><img alt="Fix with Acme" src="${FIX}"></picture></a>`;
const SUMMARY_HTML = `<h3>Acme Review found 1 potential issue</h3><p><a href="${FIX_LINK.replace(/&/g, "&amp;")}" rel="nofollow"><picture><source media="(prefers-color-scheme: dark)" srcset="https://camo.githubusercontent.com/ee55/dark"><img alt="Fix with Acme" src="${FIX_CAMO}" data-canonical-src="${FIX}"></picture></a></p>`;
const INLINE = `![High severity](${BADGE})\n\nThe retry loop never backs off.`;
const INLINE_HTML = `<p><a target="_blank" rel="noopener noreferrer nofollow" href="${BADGE_CAMO}"><img src="${BADGE_CAMO}" alt="High severity" data-canonical-src="${BADGE.replace(/&/g, "&amp;")}"></a></p><p>The retry loop never backs off.</p>`;

function pr() {
  return {
    body: "Adds retries.", bodyHTML: "<p>Adds retries.</p>", headRefOid: "c0ffee1", headRefName: "feat/retries", viewerDidAuthor: false,
    submitted: { nodes: [{ id: "R1", body: SUMMARY, bodyHTML: SUMMARY_HTML, state: "COMMENTED", url: "https://github.com/example/app/pull/318#r1", submittedAt: "2026-04-02T08:00:00Z", author: { login: "acme-review" } }] },
    reviewThreads: { totalCount: 1, pageInfo: { hasNextPage: false }, nodes: [{ id: "T1", isResolved: false, isOutdated: false, path: "src/retry.ts", line: 12, viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: false,
      comments: { totalCount: 1, nodes: [{ id: "C1", body: INLINE, bodyHTML: INLINE_HTML, createdAt: "2026-04-02T08:10:00Z", url: "https://github.com/example/app/pull/318#c1", author: { login: "acme-review" } }] } }] },
    files: { totalCount: 0, pageInfo: { hasNextPage: false }, nodes: [] },
  };
}

function inbox(dir: string, fetched: string[]) {
  const deps: PrInboxDeps = {
    dir, now: () => NOW, on: () => true, workspaceOf: async () => null,
    repoApi: checkedApi({ graphql: async () => ({ data: { repository: { pullRequest: pr() } } }) }),
    api: checkedApi({ accounts: async () => ["kai-dev"], graphqlAs: async () => ({ data: { viewer: { login: "kai-dev" }, rateLimit: { remaining: 4990, limit: 5000, cost: 1, resetAt: "2026-04-02T10:00:00Z" }, open: { nodes: [] }, merged: { nodes: [] }, requested: { nodes: [] }, nodes: [] } }) }),
    act: async () => ({ state: "submitted", result: "ok" }),
    // The fake third-party hosts, as GitHub's camo proxy serves them: an SVG badge and a PNG button.
    fetchImage: (async (url: string) => { fetched.push(url); return new Response(url === BADGE_CAMO ? new TextEncoder().encode(BADGE_SVG) : url === FIX_CAMO ? BUTTON_PNG : new Uint8Array(), { headers: { "content-type": url === BADGE_CAMO ? "image/svg+xml" : "image/png" } }); }) as typeof fetch,
  };
  return trackPersistence(dir, new PrInbox(deps));
}

test("a bot's linked button and its SVG severity badge pair and load through the daemon", async t => {
  const dir = await tempDir(t, "comment-images-");
  const fetched: string[] = [];
  const p = inbox(dir, fetched);
  const d = await p.detail("example/app#318");
  assert.deepEqual(d.images, { [FIX]: FIX_CAMO, [BADGE]: BADGE_CAMO });
  assert.match((await p.image(FIX_CAMO)).dataUrl, /^data:image\/png;base64,/);
  const svg = (await p.image(BADGE_CAMO)).dataUrl;
  assert.match(svg, /^data:image\/svg\+xml;base64,/, "an SVG badge is an image the pane draws");
  assert.deepEqual(dataImageSize(svg), { width: 88, height: 20 });
  assert.deepEqual(dataImageSize((await p.image(FIX_CAMO)).dataUrl), { width: 240, height: 64 });
  await p.close();
});

test("the body keeps the link around an image, and HTML comments and entities pair as GitHub draws them", () => {
  const md = bodyMarkdown(SUMMARY);
  assert.match(md, /\[!\[Fix with Acme\]\(https:\/\/assets\.acme-bot\.test\/fix-with-acme\.png\)\]\(https:\/\/review\.acme-bot\.test\/fix\?pr=318&run=7\)/);
  assert.deepEqual(pairImages(`<!-- ![x](https://a.acme.test/hidden.png) -->${SUMMARY}`, SUMMARY_HTML), { [FIX]: FIX_CAMO }, "a commented-out image isn't counted");
  assert.deepEqual(pairImages(`<img src="${BADGE.replace(/&/g, "&amp;")}" alt="b">`, INLINE_HTML), { [BADGE]: BADGE_CAMO }, "&amp; in an <img> reads as GitHub's canonical address");
});

test("an SVG loads only when nothing in it can run or reach out", () => {
  assert.ok(safeSvg(BADGE_SVG));
  for (const bad of [
    `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><image href="https://tracker.acme.test/p.png" width="1" height="1"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://acme.test/x.css);</style></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://acme.test/x)" width="1" height="1"/></svg>`,
    `<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/hostname">]><svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><use xlink:href="https://acme.test/s.svg#a"/></svg>`,
  ]) {
    assert.equal(safeSvg(bad), false, bad);
    assert.throws(() => imageDataUrl(new TextEncoder().encode(bad)), /image/i, bad);
  }
});

type Node = { type: unknown; props: Record<string, any>; children?: unknown[] };
async function draw(markdown: string, shown: Record<string, string>) {
  register("./support/native/hooks.mjs", import.meta.url);
  const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => { root: { findAll(f: (n: Node) => boolean): Node[] }; toJSON(): unknown }; act: (f: () => Promise<void> | void) => Promise<void> };
  const { PrImagesContext } = await import("../client/text-image");
  const { RichText } = await import("../client/rich-text");
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let r!: ReturnType<typeof create>;
  await act(async () => { r = create(ce(PrImagesContext.Provider, { value: shown }, ce(RichText as never, { markdown: undefined, style: { fontSize: 13, lineHeight: 19 } } as never, markdown))); });
  return r;
}
const imageGlyphs = (r: { root: { findAll(f: (n: Node) => boolean): Node[] } }) => r.root.findAll(n => typeof n.type !== "string" && n.props?.name === "Image");
const pictures = (r: { root: { findAll(f: (n: Node) => boolean): Node[] } }) => r.root.findAll(n => typeof n.type === "string" && typeof n.props?.source?.uri === "string");
const words = (r: { toJSON(): unknown }) => JSON.stringify(r.toJSON());

test("in the pane a linked button and a badge draw inline (the badge at the text's height); the link still opens", async () => {
  const button = imageDataUrl(BUTTON_PNG); const badge = imageDataUrl(new TextEncoder().encode(BADGE_SVG));
  const r = await draw(`${bodyMarkdown(SUMMARY)}\n\n${INLINE}`, { [FIX]: button, [BADGE]: badge });
  const pics = pictures(r);
  assert.deepEqual(pics.map(n => n.props.source.uri), [button, badge]);
  const size = (n: Node) => [n.props.style].flat(5).reduce((a, b) => ({ ...a, ...(b ?? {}) }), {}) as { height: number; width: number };
  const [btn, bdg] = pics.map(size);
  assert.equal(btn!.height, 32, "a 2x button draws at half its pixels, so its words read");
  assert.equal(Math.round(btn!.width / btn!.height * 100), Math.round(240 / 64 * 100), "its shape kept");
  assert.ok(bdg!.height <= 20, `a badge sits at text height (${bdg!.height})`);
  assert.ok(r.root.findAll(n => n.props?.accessibilityRole === "link" && /Fix with Acme/.test(String(n.props.accessibilityLabel ?? ""))).length > 0, "the button is its link");
  assert.equal(imageGlyphs(r).length, 0, "no image glyph");
});

test("an image the daemon couldn't read is its alt text, a link when it sat in one, never a broken-image glyph", async () => {
  const r = await draw(`${bodyMarkdown(SUMMARY)}\n\n${INLINE}`, {});
  assert.equal(pictures(r).length, 0);
  assert.equal(imageGlyphs(r).length, 0, "no image glyph");
  assert.match(words(r), /Fix with Acme/);
  assert.match(words(r), /High severity/);
  assert.ok(r.root.findAll(n => n.props?.accessibilityRole === "link" && /Fix with Acme/.test(String(n.props.accessibilityLabel ?? ""))).length > 0, "the button's words open its link");
});

test("two size classes inline: a badge stays at the line, a button draws at half its pixels up to 32 px", async () => {
  register("./support/native/hooks.mjs", import.meta.url);
  const { inlineHeight, BADGE_H, BUTTON_MAX_H } = await import("../client/text-image");
  assert.equal(inlineHeight(20), BADGE_H, "a shields badge keeps its 20 px");
  assert.equal(inlineHeight(20, 18), 18, "within a shorter line");
  assert.equal(inlineHeight(14), 14, "never past its own pixels");
  assert.equal(inlineHeight(28), BADGE_H, "a tall badge (28 px) at half is under the line: the line's height");
  assert.equal(inlineHeight(48), 24);
  assert.equal(inlineHeight(64), BUTTON_MAX_H, "a 2x button (64 px) at half");
  assert.equal(inlineHeight(64, 18), BUTTON_MAX_H, "the line never shrinks a button");
  assert.equal(inlineHeight(200), BUTTON_MAX_H, "a big linked image stops at 32");
});
