// Finds zod schemas built at module load (invariant 894): a call at a module's top level, outside any function (so
// outside every lazySchema factory), that builds a schema. A call builds one when its member chain starts at `z`
// (imported from "zod") or at a schema binding: a top-level binding of this file or another one it imports
// relatively, whose initializer is itself a schema. So `base.extend({...})` and `a.merge(b)` on stand-ins count, and
// so do multi-line declarations and schemas passed inline to another call (`defineRpc({ input: z.object(...) })`).
// The repo's TypeScript (7) has no JS compiler API, so this reads the source with @babel/parser.
import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { parse } from "@babel/parser";

type Node = { type: string; start: number; end: number; loc?: { start: { line: number } }; [key: string]: any };
const Z_NOT_SCHEMA = new Set(["toJSONSchema", "config", "registry", "globalRegistry", "prettifyError", "treeifyError", "flattenError", "formatError", "util", "NEVER", "locales", "core", "regexes", "parse", "safeParse", "parseAsync", "safeParseAsync", "encode", "decode", "ZodError", "ZodType"]);
const NOT_SCHEMA = new Set(["parse", "safeParse", "parseAsync", "safeParseAsync", "spa", "encode", "decode", "safeEncode", "safeDecode", "isOptional", "isNullable", "toJSONSchema", "register"]);
const SKIP = new Set(["typeAnnotation", "typeParameters", "returnType", "typeArguments", "superTypeParameters", "implements", "loc", "extra", "leadingComments", "trailingComments", "innerComments"]);
const FN = /Function|ArrowFunction|ClassMethod|ClassPrivateMethod|ObjectMethod|ClassDeclaration|ClassExpression|TSModuleDeclaration|TSInterfaceDeclaration|TSTypeAliasDeclaration|TSDeclareFunction/;
const unwrap = (n: Node | null | undefined): Node | null | undefined => {
  while (n && /^(TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|ParenthesizedExpression|TSTypeAssertion)$/.test(n.type)) n = n.expression;
  return n;
};

type FileInfo = { ast: Node; zNames: Set<string>; imports: Map<string, { from: string; name: string }>; tops: Map<string, Node>; exported: Map<string, string>; schemas: Set<string> };

/** Every top-level schema construction outside a lazySchema factory in these files: `file:line: source`. */
export function eagerSchemas(root: string, files: readonly string[]): string[] {
  const info = new Map<string, FileInfo>();
  const sources = new Map<string, string>();
  for (const f of files) {
    const src = readFileSync(join(root, f), "utf8");
    sources.set(f, src);
    const ast = parse(src, { sourceType: "module", plugins: ["typescript", ...(f.endsWith(".tsx") ? ["jsx" as const] : [])] }) as unknown as Node;
    const i: FileInfo = { ast, zNames: new Set(), imports: new Map(), tops: new Map(), exported: new Map(), schemas: new Set() };
    for (const s of ast.program.body as Node[]) {
      if (s.type === "ImportDeclaration") for (const sp of s.specifiers as Node[]) {
        if (s.source.value === "zod") { if (sp.type === "ImportNamespaceSpecifier" || sp.imported?.name === "z") i.zNames.add(sp.local.name); }
        else if (s.source.value.startsWith(".") && sp.type === "ImportSpecifier") i.imports.set(sp.local.name, { from: s.source.value, name: sp.imported.name ?? sp.imported.value });
      }
      const decl = s.type === "ExportNamedDeclaration" ? s.declaration : s;
      if (decl?.type === "VariableDeclaration") for (const d of decl.declarations as Node[]) if (d.id.type === "Identifier" && d.init) {
        i.tops.set(d.id.name, d.init);
        if (s.type === "ExportNamedDeclaration") i.exported.set(d.id.name, d.id.name);
      }
      if (s.type === "ExportNamedDeclaration" && !s.declaration && !s.source) for (const sp of s.specifiers as Node[]) i.exported.set(sp.exported.name, sp.local.name);
    }
    info.set(f, i);
  }
  const resolve = (from: string, spec: string): string | null => {
    const base = normalize(join(dirname(from), spec)).replace(/\.(ts|tsx)$/, "");
    for (const c of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) if (info.has(c)) return c;
    return null;
  };
  const importedSchema = (f: string, local: string, depth = 0): boolean => {
    const im = info.get(f)!.imports.get(local); if (!im || depth > 20) return false;
    const g = resolve(f, im.from); if (!g) return false;
    const gi = info.get(g)!; const name = gi.exported.get(im.name);
    return name !== undefined && (gi.schemas.has(name) || importedSchema(g, name, depth + 1));
  };
  const rootIsSchema = (f: string, n: Node | null | undefined): boolean => {
    n = unwrap(n); if (!n) return false;
    if (n.type === "Identifier") return info.get(f)!.schemas.has(n.name) || importedSchema(f, n.name);
    return n.type === "CallExpression" && builds(f, n, true);
  };
  /** Whether this call returns a schema (lazySchema(...) included when `orLazy`). */
  const builds = (f: string, n: Node, orLazy = false): boolean => {
    const c = unwrap(n.callee)!;
    if (c.type === "Identifier") return orLazy && c.name === "lazySchema";
    if (c.type !== "MemberExpression" || c.computed) return false;
    const o = unwrap(c.object)!;
    if (o.type === "Identifier" && info.get(f)!.zNames.has(o.name)) return !Z_NOT_SCHEMA.has(c.property.name);
    return !NOT_SCHEMA.has(c.property.name) && rootIsSchema(f, o);
  };
  for (let changed = true, rounds = 0; changed && rounds < 30; rounds++) {
    changed = false;
    for (const [f, i] of info) for (const [name, init] of i.tops) {
      const u = unwrap(init)!;
      if (!i.schemas.has(name) && ((u.type === "CallExpression" && builds(f, u, true)) || (u.type === "Identifier" && rootIsSchema(f, u)))) { i.schemas.add(name); changed = true; }
    }
  }
  const found: string[] = [];
  for (const [f, i] of info) {
    const src = sources.get(f)!;
    (function walk(n: Node | null | undefined): void {
      if (!n || typeof n.type !== "string" || FN.test(n.type)) return;
      if (n.type === "CallExpression" && builds(f, n)) { found.push(`${f}:${n.loc!.start.line}: ${src.slice(n.start, n.end).replace(/\s+/g, " ").slice(0, 100)}`); return; }
      for (const k in n) {
        if (SKIP.has(k)) continue;
        const v = n[k];
        for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type === "string") walk(c);
      }
    })(i.ast.program);
  }
  return found;
}
