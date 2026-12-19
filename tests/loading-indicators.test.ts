/**
 * Invariant 486 (`loading-is-never-static-text`): a client loading state draws the content's shape with the shared
 * loading set in client/motion.tsx (Skeleton, SkeletonText, SkeletonRows, held back by AfterDelay; or a Spinner / a
 * Button's `loading` for a small inline wait), never static "Loading…" text. This guard reads every client file and
 * fails on:
 * - a loading word ending in "…" or "..." rendered as text: JSX text, a string in JSX, or a text key (`tr("…")`) whose
 *   English is one (only screen-reader props may say it, since that's what a reader hears instead of the shape);
 * - a Button or Btn `title`/`label` (or a `title:` property) swapped for an "-ing…" word while in flight, instead of
 *   keeping its title and passing `loading`;
 * - React Native's bare ActivityIndicator anywhere but motion.tsx (Spinner wraps it, phase and reduced motion included).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript-5";
import { englishText } from "../shared/i18n";

const root = new URL("../", import.meta.url);

/** A loading word with a trailing ellipsis: "Loading…", "Reading the queue...", "Paseo is still checking…". */
export const LOADING_TEXT = /\b(loading|reading|checking|searching|fetching|counting|looking|syncing)\b[^]*?(…|\.\.\.)\s*$/i;
/** An in-flight word a button swaps its title for: "Sending…", "Starting recovery…". */
export const IN_FLIGHT_TITLE = /^\s*[A-Z][a-z]+ing\b[^]*(…|\.\.\.)\s*$/;
/** Props a screen reader reads in place of the shape: these may name the wait. */
const READER_PROPS = /^(accessibilityLabel|accessibilityHint|aria-label)$/;
/** The loading set's own `label`, also read by a screen reader only. */
const LOADING_SET = /^(Spinner|Skeleton|SkeletonText|SkeletonRows|SettingsSkeleton|StatsSkeleton)$/;

const enText = (key: string): string | undefined => {
  let at: unknown = englishText();
  for (const part of key.split(".")) at = at && typeof at === "object" ? (at as Record<string, unknown>)[part] : undefined;
  return typeof at === "string" ? at : undefined;
};

function clientFiles(): string[] {
  const walk = (dir: string): string[] => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(`${dir}${e.name}/`) : /\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name) ? [`${dir}${e.name}`] : []);
  return walk("client/").sort();
}

/** The JSX attribute (and its element's tag) a node feeds, looking up through ternaries, `??`, `||`, parentheses. */
function owner(node: ts.Node): { attr?: string; tag?: string; prop?: string } {
  let at: ts.Node = node.parent;
  while (at && (ts.isConditionalExpression(at) || ts.isBinaryExpression(at) || ts.isParenthesizedExpression(at) || ts.isJsxExpression(at) || ts.isAsExpression(at) || ts.isCallExpression(at) && at.expression.getText() === "tr")) at = at.parent;
  if (at && ts.isJsxAttribute(at)) {
    const el = at.parent.parent as ts.JsxOpeningLikeElement;
    return { attr: at.name.getText(), tag: el.tagName.getText() };
  }
  if (at && ts.isPropertyAssignment(at)) return { prop: at.name.getText().replace(/^["']|["']$/g, "") };
  return {};
}

const readerOnly = (o: ReturnType<typeof owner>) => !!o.attr && (READER_PROPS.test(o.attr) || o.attr === "label" && !!o.tag && LOADING_SET.test(o.tag));

/** Every way a client file renders a wait as static text, as "file:line what". */
export function staticLoading(file: string, code: string, english: (key: string) => string | undefined = enText): string[] {
  const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: string[] = [];
  const at = (n: ts.Node, what: string) => hits.push(`${file}:${src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1} ${what}`);
  const visit = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && n.text === "ActivityIndicator" && !file.endsWith("client/motion.tsx")) at(n, "bare ActivityIndicator: use motion.tsx's Spinner, or a skeleton shaped like the content");
    if (ts.isJsxText(n) && LOADING_TEXT.test(n.text.trim())) at(n, `static loading text ${JSON.stringify(n.text.trim())}`);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) {
      const text = ts.isTemplateExpression(n) ? `${n.head.text}${n.templateSpans.map(s => `{}${s.literal.text}`).join("")}` : n.text;
      const call = ts.isCallExpression(n.parent) && n.parent.expression.getText() === "tr" && n.parent.arguments[0] === n;
      const shown = call ? english(text) ?? "" : text;
      const o = owner(call ? n.parent : n);
      const inJsx = !!o.attr || jsxChild(n);
      if (LOADING_TEXT.test(shown) && !readerOnly(o) && (inJsx || call || o.prop)) at(n, `static loading text ${JSON.stringify(shown)}`);
      if (IN_FLIGHT_TITLE.test(shown) && swapped(n) && (o.attr && /^(title|label|shortTitle)$/.test(o.attr) || o.prop === "title")) at(n, `title swapped for ${JSON.stringify(shown)}: keep the title and pass loading`);
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
  return hits;
}

/** A string that is one branch of a ternary: the title changes while something runs. */
function swapped(n: ts.Node): boolean {
  for (let at = n.parent; at && !ts.isJsxAttribute(at) && !ts.isPropertyAssignment(at); at = at.parent) if (ts.isConditionalExpression(at)) return true;
  return false;
}

/** A string rendered as a JSX child (`{cond && "Loading…"}`, `{x ? "Reading…" : y}`), not passed to a function. */
function jsxChild(n: ts.Node): boolean {
  for (let at: ts.Node | undefined = n.parent; at && !ts.isSourceFile(at); at = at.parent) {
    if (ts.isJsxExpression(at)) return !!at.parent && (ts.isJsxElement(at.parent) || ts.isJsxFragment(at.parent));
    if (ts.isFunctionLike(at) || ts.isBlock(at) || ts.isCallExpression(at) && !(at.expression.getText() === "tr")) return false;
  }
  return false;
}

test("loading-is-never-static-text: no client loading state renders plain text instead of the shared set", () => {
  const hits = clientFiles().flatMap(f => staticLoading(f, readFileSync(new URL(f, root), "utf8")));
  assert.deepEqual(hits, [], "Draw the content's shape with Skeleton / SkeletonText / SkeletonRows in AfterDelay, or a Spinner / Button loading for a small inline wait (client/motion.tsx, docs/client.md#loading-states).");
});

test("loading-is-never-static-text: the guard catches each way a wait shows as text", () => {
  // A stand-in key, so the self-test never depends on a real key keeping its "…" (none does: see the test below).
  const fake = (key: string) => key === "x.counting" ? "Counting PRs changed in the last 90 days…" : enText(key);
  const found = (code: string) => staticLoading("client/x.tsx", code, fake).map(h => h.replace(/^client\/x\.tsx:\d+ /, ""));
  assert.equal(found(`const a = <Text>Loading…</Text>;`).length, 1, "JSX text");
  assert.equal(found(`const a = <View>{busy && <Text style={t.meta}>{"Checking your MCP servers…"}</Text>}</View>;`).length, 1, "a string child");
  assert.equal(found(`const a = <Text>{q.isPending ? "Reading the queue..." : rows}</Text>;`).length, 1, "a ternary child, three dots");
  assert.equal(found(`const line = { text: "Searching…" };`).length, 1, "a text property a view renders");
  assert.equal(found(`const a = <Text>{tr("x.counting")}</Text>;`).length, 1, "a text key whose English is one");
  assert.match(found(`const a = <Button title={busy ? "Sending…" : "Send"} />;`).join(), /title swapped/);
  assert.match(found(`const p = { title: busy ? "Starting recovery…" : "Run recovery" };`).join(), /title swapped/);
  assert.match(found(`import { ActivityIndicator } from "react-native";`).join(), /bare ActivityIndicator/);
  // What a screen reader hears may name the wait; the shapes stand in on screen.
  assert.deepEqual(found(`const a = <Spinner label="Loading…" />;`), []);
  assert.deepEqual(found(`const a = <View accessibilityLabel="Loading workspaces…" />;`), []);
  assert.deepEqual(found(`const a = <SkeletonText lines={1} lineHeight={17} color={x} label={tr("x.counting")} />;`), []);
  assert.deepEqual(found(`const a = <Button title="Check again" loading={busy} />;`), []);
  assert.deepEqual(found(`const a = <Text>Read 09:02</Text>;`), []);
});

test("loading-is-never-static-text: no text key's English is a loading line", () => {
  // A key is text on screen somewhere; a loading set's label names the wait without the "…" (Tom, 2026-12-15: "no
  // static text" anywhere, so the guard exempts no file and no key).
  const lines: string[] = [];
  const walk = (o: unknown, at: string): void => {
    if (typeof o === "string") { if (LOADING_TEXT.test(o)) lines.push(`${at}: ${JSON.stringify(o)}`); return; }
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) walk(v, at ? `${at}.${k}` : k);
  };
  walk(englishText(), "");
  assert.deepEqual(lines, [], "Name the wait without the trailing ellipsis and draw the loading set (client/motion.tsx).");
});
