// The client entry the npm package ships (`hermes-sees-what-v8-sees`, AGENTS.md invariant 299).
//
// Paseo compiles a plugin's client from source (esbuild, es2020) and the phone app evaluates that bundle with Hermes
// from source, without Metro, whose Babel step lowers block scoping for app code. Hermes compiles plugin source without
// block scoping, so `let` and `const` behave as `var`: a closure made in a loop sees the loop variable's last value (on
// an index loop, one past the end: undefined), on phones only. Paseo's own compiler patches that for esbuild's interop
// getters (makeHermesInteropEager); nothing patches the plugin's code.
//
// So the package ships `index.client.ts`, which Paseo prefers over `index.client.tsx` (CLIENT_ENTRY_FILENAMES): the
// client bundled once here with the same externals Paseo gives it, then lowered by Babel's block-scoping transform, so
// every loop binding a closure keeps is its own and no `let` or `const` is left for Hermes to read as `var`. Written
// by `prepack` and removed by `postpack`, so a working tree never holds a stale copy that would shadow the source
// (a directory install, as the harness does, compiles index.client.tsx as before).
import { writeFileSync, rmSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * What Paseo's client compile leaves external (its runtime injects them), exactly: a module missing here would be
 * bundled twice (a second React), one extra would be imported from a host that never supplies it. Mirrors Paseo's
 * `compileTarget` in packages/server/src/server/plugins/compiler.ts (dist: compiler-build.js), whose client list is
 * `PLUGIN_SDK_SPECIFIERS` (plugin-sdk-specifiers.ts) plus five names. tests/hermes-sees-what-v8-sees.test.ts reads that
 * list from the installed Paseo and fails when the two differ.
 */
export const CLIENT_EXTERNALS = [
  "@getpaseo/plugin", "@getpaseo/plugin/server", "@getpaseo/plugin/server/provider", "@getpaseo/plugin/server/usage",
  "@getpaseo/plugin/server/acp", "@getpaseo/plugin/client", "@getpaseo/plugin/client/ui", "@getpaseo/plugin/client/react-native",
  "@tanstack/react-query", "react", "react/jsx-runtime", "react-native", "zod",
];
export const SHIPPED_ENTRY = "index.client.ts";
const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * Paseo's compile turns each `import { a as X } from "react"` into `import_react12 = require("react")` and every use of
 * X into `(0, import_react12.a)`, and doesn't minify those names: ~300 KB of the bundle once our own names are short.
 * So each external is read once, into one short namespace (`import * as _e from "react"`, a name no other binding has), and every
 * named or default import becomes a short local (`var X = _e.a`). Externals are the host's finished modules (no cycle with ours), so
 * reading them at start is what the live binding would read.
 */
function readExternalsOnce({ types: t }) {
  return {
    visitor: {
      Program(path) {
        const spaces = new Map(); const locals = []; const keep = [];
        for (const stmt of path.get("body")) {
          if (!stmt.isImportDeclaration() || !CLIENT_EXTERNALS.includes(stmt.node.source.value)) { keep.push(stmt.node); continue; }
          const from = stmt.node.source.value;
          for (const s of stmt.node.specifiers) {
            if (t.isImportNamespaceSpecifier(s)) { locals.push(t.variableDeclarator(s.local, spaceOf(from))); continue; }
            const name = t.isImportDefaultSpecifier(s) ? "default" : t.isIdentifier(s.imported) ? s.imported.name : s.imported.value;
            locals.push(t.variableDeclarator(s.local, t.memberExpression(spaceOf(from), t.identifier(name))));
          }
          if (!stmt.node.specifiers.length) spaceOf(from);
        }
        function spaceOf(from) { if (!spaces.has(from)) spaces.set(from, path.scope.generateUidIdentifier("e")); return t.cloneNode(spaces.get(from)); }
        const imports = [...spaces].map(([from, id]) => t.importDeclaration([t.importNamespaceSpecifier(id)], t.stringLiteral(from)));
        path.node.body = [...imports, ...(locals.length ? [t.variableDeclaration("var", locals)] : []), ...keep];
      },
    },
  };
}

/** The shipped client entry's source text: index.client.tsx bundled (ESM, externals kept), then block-scoping lowered. */
export async function buildClientEntry() {
  const { build } = await import("esbuild");
  const babel = await import("@babel/core");
  const bundled = await build({
    entryPoints: [`${root}index.client.tsx`], absWorkingDir: root, bundle: true, format: "esm", jsx: "automatic", platform: "neutral",
    target: "es2020", mainFields: ["module", "main"], external: CLIENT_EXTERNALS, write: false, logLevel: "silent", legalComments: "none",
    minifyIdentifiers: true,
  });
  const lowered = await babel.transformAsync(bundled.outputFiles[0].text, {
    babelrc: false, configFile: false, sourceType: "module", compact: false, comments: false,
    plugins: [readExternalsOnce, ["@babel/plugin-transform-block-scoping", { tdz: false, throwIfClosureRequired: false }]],
  });
  if (!lowered?.code) throw new Error("scripts/build-client.mjs: Babel produced no output");
  return `// @ts-nocheck\n// Generated at pack time by scripts/build-client.mjs from index.client.tsx (invariant 299). Edit the source.\n${lowered.code}\n`;
}

// Resolved on both sides: import.meta.url is the real path, argv[1] the path as typed (a symlinked folder differs).
if ((() => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } })()) {
  const path = `${root}${SHIPPED_ENTRY}`;
  if (process.argv.includes("--clean")) rmSync(path, { force: true });
  else {
    const started = Date.now();
    const text = await buildClientEntry();
    writeFileSync(path, text);
    process.stderr.write(`scripts/build-client.mjs: ${SHIPPED_ENTRY} ${Math.round(text.length / 1024)} KB in ${Date.now() - started} ms\n`);
  }
}
