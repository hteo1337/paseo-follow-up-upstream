import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import ts from "typescript-5";

// The harness scripts are plain .mjs: tsc never checks them, and most only run by hand or in a heavy CI job, so a
// renamed or dropped export breaks a script with nothing failing until someone runs it. 2026-12-16:
// scripts/measure-tokens.mjs imported `codexLog` from scripts/agent-check-harness.mjs, which had stopped exporting it
// (ac8430c7), and the script failed at load. This test resolves every named import between the scripts statically
// (loading them would start daemons). Invariant 942 (script-imports-resolve).

const SCRIPTS = resolve("scripts");

async function mjsFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await mjsFiles(p));
    else if (e.name.endsWith(".mjs")) out.push(p);
  }
  return out;
}

const parsed = new Map<string, ts.SourceFile>();
async function parse(file: string) {
  if (!parsed.has(file)) parsed.set(file, ts.createSourceFile(file, await readFile(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  return parsed.get(file)!;
}

const bindingNames = (name: ts.BindingName): string[] => ts.isIdentifier(name) ? [name.text]
  : name.elements.flatMap(el => ts.isOmittedExpression(el) ? [] : bindingNames(el.name));
const hasExport = (node: ts.Node) => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some(m => m.kind === ts.SyntaxKind.ExportKeyword);
const isDefault = (node: ts.Node) => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some(m => m.kind === ts.SyntaxKind.DefaultKeyword);

/** The names a module exports, following `export * from` into other local scripts. */
async function exportsOf(file: string, seen = new Set<string>()): Promise<Set<string>> {
  const names = new Set<string>();
  if (seen.has(file)) return names;
  seen.add(file);
  for (const s of (await parse(file)).statements) {
    if (ts.isVariableStatement(s) && hasExport(s)) s.declarationList.declarations.forEach(d => bindingNames(d.name).forEach(n => names.add(n)));
    else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && hasExport(s)) names.add(isDefault(s) ? "default" : s.name?.text ?? "default");
    else if (ts.isExportAssignment(s)) names.add("default");
    else if (ts.isExportDeclaration(s)) {
      const from = s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? s.moduleSpecifier.text : null;
      if (s.exportClause && ts.isNamedExports(s.exportClause)) s.exportClause.elements.forEach(e => names.add(e.name.text));
      else if (s.exportClause && ts.isNamespaceExport(s.exportClause)) names.add(s.exportClause.name.text);
      else if (from?.startsWith(".") && from.endsWith(".mjs")) (await exportsOf(resolve(dirname(file), from), seen)).forEach(n => n !== "default" && names.add(n));
    }
  }
  return names;
}

test("every named import between the harness scripts is exported by the script it names", async () => {
  const files = await mjsFiles(SCRIPTS);
  assert.ok(files.length > 50, `found only ${files.length} scripts under ${SCRIPTS}`);
  const missing: string[] = [];
  let checked = 0;
  for (const file of files) {
    for (const s of (await parse(file)).statements) {
      if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) continue;
      const from = s.moduleSpecifier.text;
      if (!from.startsWith(".") || !from.endsWith(".mjs")) continue;
      const target = resolve(dirname(file), from);
      const clause = s.importClause;
      if (!clause || clause.isTypeOnly) continue;
      const wanted = [
        ...(clause.name ? ["default"] : []),
        ...(clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements.filter(e => !e.isTypeOnly).map(e => (e.propertyName ?? e.name).text) : []),
      ];
      if (!wanted.length) continue;
      let have: Set<string>;
      try { have = await exportsOf(target); } catch { missing.push(`${file}: ${from} doesn't exist`); continue; }
      for (const name of wanted) { checked++; if (!have.has(name)) missing.push(`${file.slice(SCRIPTS.length + 1)}: "${name}" is not exported by ${from}`); }
    }
  }
  assert.ok(checked > 100, `checked only ${checked} imports`);
  assert.deepEqual(missing, []);
});

test("the check catches a dropped export", async () => {
  const dir = await import("node:fs/promises").then(fs => fs.mkdtemp(join((process.env.TMPDIR ?? "/tmp"), "script-imports-")));
  const { writeFile } = await import("node:fs/promises");
  await writeFile(join(dir, "lib.mjs"), "export const kept = 1; const dropped = 2; export { kept as alias };\nexport * from \"./more.mjs\";\n");
  await writeFile(join(dir, "more.mjs"), "export function viaStar() {}\nexport default 3;\n");
  const have = await exportsOf(join(dir, "lib.mjs"));
  assert.ok(have.has("kept") && have.has("alias") && have.has("viaStar"));
  assert.ok(!have.has("dropped") && !have.has("default"));
});
