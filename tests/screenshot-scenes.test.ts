// Screenshot scenes live one per file in scripts/shots/ (AGENTS.md, "Screenshots and the gallery"), loaded by file name,
// so two PRs that add scenes don't touch the same lines. 2026-12-15: 10 of the day's 31 merged PRs touched the one
// 21,000-line scripts/screenshots.mjs, nearly all through its shared lists (REVIEW_SHOTS, the dispatch block and the
// `only.includes(...) || ...` setup chains).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { loadScenes, traitsFor } from "../scripts/shots/index.mjs";

const require = createRequire(import.meta.url);
const babel = require("@babel/core");
const traverse = require("@babel/traverse").default;
const parse = (file: string) => babel.parseSync(readFileSync(file, "utf8"), { sourceType: "module", configFile: false, babelrc: false });
const script = parse("scripts/screenshots.mjs");
const sceneFiles = readdirSync("scripts/shots").filter(f => f.endsWith(".mjs") && f !== "index.mjs").map(f => `scripts/shots/${f}`);

/** Names a file reads but doesn't declare (globals, browser code inside page.evaluate, or a missing helper). */
const BROWSER_GLOBALS = ["window", "document", "localStorage", "sessionStorage", "navigator", "location", "history", "getComputedStyle",
  "requestAnimationFrame", "addEventListener", "removeEventListener", "dispatchEvent", "devicePixelRatio", "innerWidth", "innerHeight",
  "matchMedia", "MutationObserver", "ResizeObserver", "DataTransfer", "ClipboardEvent", "KeyboardEvent", "PointerEvent", "MouseEvent",
  "PopStateEvent", "Node", "Document", "HTMLElement", "Element", "Image", "File", "FileReader"];
// Code a scene hands to the browser (page.evaluate and the like) runs there, with the page's globals.
const BROWSER_CALLS = new Set(["evaluate", "evaluateAll", "evaluateHandle", "waitForFunction", "addInitScript", "$eval", "$$eval", "exposeFunction"]);
const inBrowser = (p: any) => !!p.findParent((q: any) => q.isFunction() && q.parentPath.isCallExpression() && q.parentPath.node.arguments.includes(q.node) && BROWSER_CALLS.has(q.parentPath.node.callee?.property?.name));
function unbound(ast: unknown): Set<string> {
  const out = new Set<string>();
  traverse(ast, { Identifier(p: any) { if (p.isReferencedIdentifier() && !p.scope.hasBinding(p.node.name, true) && !inBrowser(p)) out.add(p.node.name); } });
  return out;
}
function arrayLiteral(name: string): string[] {
  let out: string[] = [];
  traverse(script, { VariableDeclarator(p: any) { if (p.node.id.name === name && p.parentPath.parentPath.isProgram()) out = p.node.init.elements.filter((e: any) => e.type === "StringLiteral").map((e: any) => e.value); } });
  return out;
}

test("screenshot scenes: every file loads with its names, the first one its file name, and no name twice", async () => {
  const scenes = await loadScenes();
  assert.ok(scenes.length > 100, "found the scenes");
  assert.equal(scenes.length, sceneFiles.length);
  const inline = new Set([...arrayLiteral("SHOTS"), ...arrayLiteral("REVIEW_SHOTS")]);
  const clash = scenes.flatMap(s => s.names).filter(n => inline.has(n));
  assert.deepEqual(clash, [], "a scene file's name is also one scripts/screenshots.mjs shoots itself");
});

test("screenshot scenes: every trait a scene asks for is one scripts/screenshots.mjs sets up", async () => {
  const known = new Set([...readFileSync("scripts/screenshots.mjs", "utf8").matchAll(/\bwants\("([a-z0-9-]+)"\)/g)].map(m => m[1]));
  assert.ok(known.size >= 9);
  const unknown = (await loadScenes()).flatMap(s => s.names.flatMap(n => traitsFor(s, n)).filter(t => !known.has(t)).map(t => `${s.file}: ${t}`));
  assert.deepEqual(unknown, []);
});

test("screenshot scenes: what a scene takes from the kit is in the kit, and it reads nothing undeclared", () => {
  const kit = new Set<string>();
  traverse(script, { VariableDeclarator(p: any) { if (p.node.id.name === "kit" && p.parentPath.parentPath.isProgram()) for (const prop of p.node.init.properties) kit.add(prop.key.name); } });
  assert.ok(kit.size > 50, "found the kit");
  // Node's globals, and the page's for browser code handed over by name (const seed = () => localStorage...).
  const globals = new Set([...Object.getOwnPropertyNames(globalThis), ...BROWSER_GLOBALS]);
  const problems: string[] = [];
  for (const file of sceneFiles) {
    const ast = parse(file);
    traverse(ast, {
      VariableDeclarator(p: any) { if (p.node.init?.type === "Identifier" && p.node.init.name === "kit" && p.node.id.type === "ObjectPattern") for (const prop of p.node.id.properties) if (!kit.has(prop.key.name)) problems.push(`${file}: the kit has no ${prop.key.name} (add it to kit in scripts/screenshots.mjs)`); },
      MemberExpression(p: any) { if (p.node.object.type === "Identifier" && p.node.object.name === "kit" && !p.node.computed && !kit.has(p.node.property.name)) problems.push(`${file}: the kit has no ${p.node.property.name}`); },
    });
    for (const name of unbound(ast)) if (!globals.has(name)) problems.push(`${file}: ${name} is declared nowhere (take it from the kit, or import it)`);
  }
  assert.deepEqual(problems, []);
});

test("screenshot scenes: scripts/screenshots.mjs keeps no list a new scene has to join", () => {
  const text = readFileSync("scripts/screenshots.mjs", "utf8");
  // The dispatch block and the setup chains are gone: scenes run from SCENES and ask for setup with wants().
  assert.doesNotMatch(text, /^\s*if \(only\.includes\("[a-z0-9-]+"\)\) await \w+Shots\(\{[^(){}]*\}\);$/m, "a scene dispatched by hand: move it to scripts/shots/");
  const chains = [...text.matchAll(/(?:only\.includes\("[a-z0-9-]+"\) \|\| ){4,}only\.includes\("[a-z0-9-]+"\)/g)].map(m => m[0].slice(0, 80));
  assert.deepEqual(chains, [], "a long only.includes chain: give the scenes a trait and use wants()");
});
