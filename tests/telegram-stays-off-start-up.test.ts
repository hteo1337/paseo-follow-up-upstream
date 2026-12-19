// telegram-stays-off-start-up (#965's memory step: +5.5 MB on the same runner with no bot connected): the worker's
// cold start is its tightest budget, and most developers never connect Telegram. So the worker's static module graph
// reaches neither inbound nor voice (they load on a paired bot's first update, or for saved inbound work at start), and
// with no bot and no saved work nothing of them is built or read.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const LAZY = ["server/telegram-inbound.ts", "server/telegram-voice.ts", "server/ogg-demux.ts", "server/dictation-audio.ts"];

/** Value imports only: `import type`, all-`type` braces and dynamic import() are erased or lazy. */
function valueImports(source: string): string[] {
  const src = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
  const out: string[] = [];
  for (const m of src.matchAll(/(?:^|[;\n])[ \t]*(?:import|export)[ \t]+(type[ \t]+)?([\w$\s{},*]*?)\s*from\s*["']([^"']+)["']/g)) {
    if (m[1]) continue;
    const braces = m[2]!.match(/\{([^}]*)\}/);
    const outside = m[2]!.replace(/\{[^}]*\}/, "").replace(/,/g, "").trim();
    if (braces && !outside && braces[1]!.split(",").map(s => s.trim()).filter(Boolean).every(s => /^type\s/.test(s))) continue;
    out.push(m[3]!);
  }
  for (const m of src.matchAll(/(?:^|[;\n])[ \t]*import[ \t]*["']([^"']+)["']/g)) out.push(m[1]!);
  return out;
}

function resolve(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = join(dirname(from), spec);
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, join(base, "index.ts")]) if (/\.(tsx?|mjs|js)$/.test(c) && existsSync(c)) return c;
  return null;
}

test("telegram-stays-off-start-up: the worker's static imports never reach Telegram inbound or voice", async () => {
  const seen = new Set<string>();
  const parents = new Map<string, string>();
  const queue = [join(root, "index.server.ts")];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of valueImports(await readFile(file, "utf8"))) {
      const next = resolve(file, spec);
      if (next && !seen.has(next)) { if (!parents.has(next)) parents.set(next, file); queue.push(next); }
    }
  }
  for (const lazy of LAZY) {
    const hit = join(root, lazy);
    if (!seen.has(hit)) continue;
    const chain: string[] = [];
    for (let at: string | undefined = hit; at; at = parents.get(at)) chain.unshift(relative(root, at));
    assert.fail(`${lazy} loads at worker start (${chain.join(" → ")}): import it with import() where a bot is connected`);
  }
});

test("telegram-stays-off-start-up: at start the worker builds inbound only for saved work, else on a bot's first update or a send", async () => {
  const src = await readFile(join(root, "index.server.ts"), "utf8");
  const calls = [...src.matchAll(/telegramInbound\(\)/g)].map(m => src.slice(src.lastIndexOf("\n", m.index) + 1, src.indexOf("\n", m.index)).trim());
  assert.ok(calls.length >= 4, "start-up, a message, a press and telegram_send build it");
  for (const line of calls) assert.match(line, /existsSync\(inboundFile\)|onMessage|onPress|someone is paired/, `only saved work, an update or a send to a paired person builds inbound: ${line.slice(0, 140)}`);
});
