// Every relative path a script names resolves (invariant scripts-paths-resolve). 2026-12-16: moving the scenes from
// scripts/ into scripts/shots/ (a85387158) left four of them with scripts/-relative paths (`../shared/daily-message.ts`,
// `../package.json` instead of `../../`), so brief-design, activity, prs-gitlab and restart failed only when someone
// rendered them. This reads every script's static imports, import(), require(), tsImport(...) and
// new URL(..., import.meta.url) and checks each relative target exists, so a moved file can't keep a stale path.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";

const require = createRequire(import.meta.url);
const babel = require("@babel/core");
const traverse = require("@babel/traverse").default;
const root = join(import.meta.dirname, "..");

/** Every .mjs/.cjs/.js script under scripts/, scenes included. */
const scripts = (readdirSync(join(root, "scripts"), { recursive: true }) as string[])
  .filter(f => /\.(mjs|cjs|js)$/.test(f) && !f.includes("node_modules"))
  .map(f => join(root, "scripts", f));

const isRelative = (s: string) => s.startsWith("./") || s.startsWith("../");
const isMetaUrl = (n: any) => n?.type === "MemberExpression" && n.object?.type === "MetaProperty" && n.property?.name === "url";
const isMetaDir = (n: any) => n?.type === "MemberExpression" && n.object?.type === "MetaProperty" && (n.property?.name === "dirname");
const literal = (n: any): string | null => n?.type === "StringLiteral" ? n.value : n?.type === "TemplateLiteral" && n.expressions.length === 0 ? n.quasis[0].value.cooked : null;

/** The relative paths a file names, with the line each is on. */
function relativePaths(file: string): { path: string; line: number }[] {
  const ast = babel.parseSync(readFileSync(file, "utf8"), { sourceType: "unambiguous", configFile: false, babelrc: false, filename: file });
  const out: { path: string; line: number }[] = [];
  const add = (n: any) => { const s = literal(n); if (s && isRelative(s)) out.push({ path: s, line: n.loc.start.line }); };
  traverse(ast, {
    ImportDeclaration(p: any) { add(p.node.source); },
    ExportNamedDeclaration(p: any) { if (p.node.source) add(p.node.source); },
    ExportAllDeclaration(p: any) { add(p.node.source); },
    ImportExpression(p: any) { add(p.node.source); },
    CallExpression(p: any) {
      const { callee, arguments: args } = p.node;
      if (callee.type === "Import") add(args[0]);
      else if (callee.type === "Identifier" && callee.name === "require") add(args[0]);
      else if (callee.type === "Identifier" && callee.name === "tsImport" && isMetaUrl(args[1])) add(args[0]);
      else if (callee.type === "MemberExpression" && ["join", "resolve"].includes(callee.property?.name) && isMetaDir(args[0])) {
        const parts = args.slice(1).map(literal);
        if (parts.length && parts.every((s: string | null) => s !== null)) out.push({ path: "./" + parts.join("/"), line: p.node.loc.start.line });
      }
    },
    NewExpression(p: any) { if (p.node.callee.name === "URL" && isMetaUrl(p.node.arguments[1])) add(p.node.arguments[0]); },
  });
  return out;
}

/** Node's own resolution for a relative specifier: the file, or the file with a script extension. */
const exists = (target: string) => existsSync(target) || [".mjs", ".js", ".cjs", ".ts", ".json"].some(ext => existsSync(target + ext));

test("scripts: every relative import, require, tsImport and import.meta.url path resolves", () => {
  assert.ok(scripts.some(f => f.includes(`${join("scripts", "shots")}/`)), "found the scenes");
  const broken: string[] = [];
  for (const file of scripts) for (const { path, line } of relativePaths(file)) {
    if (!exists(resolve(dirname(file), path))) broken.push(`${relative(root, file)}:${line} ${path}`);
  }
  assert.deepEqual(broken, [], `paths that don't exist:\n${broken.join("\n")}`);
});

test("scripts: the path reader sees every form a scene uses", () => {
  const forms = relativePaths(join(root, "scripts", "screenshots.mjs")).map(r => r.path);
  assert.ok(forms.includes("./real-names.mjs"), "static import");
  assert.ok(forms.includes("../shared/onboarding.ts"), "new URL(..., import.meta.url)");
  assert.ok(forms.includes("./shots/index.mjs"), "scene index");
});
