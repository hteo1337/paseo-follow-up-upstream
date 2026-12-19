// The invariants live one per file in invariants/ (`<number>-<slug>.md`), so two PRs that add or edit different
// invariants never touch the same lines. The list in one file was the repo's worst merge magnet: on 2026-12-15, 18 of
// the day's 31 merged PRs touched AGENTS.md. This script owns the layout:
//
//   node scripts/invariants.mjs            writes invariants/INDEX.md (not committed: a committed sorted list is the
//                                          same magnet again), also run by scripts/build.mjs and so by npm install
//   node scripts/invariants.mjs --check    exits 1 on a misnamed file or a number used twice (tests/invariants.test.ts)
//   node scripts/invariants.mjs --rescue   during `git merge origin/main` on a branch that still edited the old
//                                          numbered list in AGENTS.md: writes each invariant the branch added or
//                                          changed into its own file (see AGENTS.md, "Invariants")
//   node scripts/invariants.mjs --split <file>   the one-time move: every invariant in <file> becomes a file
import { execFileSync } from "node:child_process";
import { writeFileAtomicSync } from "./atomic-write.mjs";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR = fileURLToPath(new URL("../invariants/", import.meta.url));
export const INDEX = "INDEX.md";
// `<number>-<slug>.md`; a PR's second and later invariants are `<PR>.2-<slug>.md`, `<PR>.3-...`.
export const FILE_NAME = /^(\d+(?:\.(?:[2-9]|[1-9]\d+))?)-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const LEAD = /^(\d+(?:\.\d+)?)\. \*\*/;
/** Sorts "99" < "100" < "852" < "852.2" < "852.10" < "1000". */
export const byId = (a, b) => { const [x, y] = [a, b].map(i => String(i.id).split(".").map(Number)); return x[0] - y[0] || (x[1] ?? 1) - (y[1] ?? 1); };

/** The numbered items of a markdown list such as AGENTS.md's old "## Invariants" section: each runs to the next item. */
export function parseItems(markdown) {
  const start = markdown.search(/^## Invariants$/m);
  let text = markdown;
  if (start >= 0) {
    const rest = markdown.slice(start);
    const end = rest.slice(1).search(/^## /m);
    text = end >= 0 ? rest.slice(0, end + 1) : rest;
  }
  const items = [];
  let current = null;
  for (const line of text.split("\n")) {
    const m = /^(\d+)\. /.exec(line) ?? /^(\d+\.\d+)\. \*\*/.exec(line);
    if (m) {
      current = { number: Number(m[1]), lines: [line] };
      items.push(current);
    } else if (current && (line === "" || /^\s/.test(line))) current.lines.push(line);
    else current = null;
  }
  return items.map(({ number, lines }) => {
    const body = lines.join("\n").replace(/\s+$/, "") + "\n";
    return { id: String(number), number, title: titleOf(body), slug: slugOf(body), body };
  });
}

export function titleOf(body) {
  const m = /^\d+(?:\.\d+)?\. \*\*(.+?)\*\*/.exec(body);
  return m ? m[1].replace(/[.:]$/, "") : body.split("\n")[0].replace(/^\d+(?:\.\d+)?\. /, "").slice(0, 80);
}

/** The invariant's own slug when it names one (`(\`a-slug\`)` after the title), else one made from the title. */
export function slugOf(body) {
  const named = /^\d+(?:\.\d+)?\. \*\*.+?\*\*\s*\(`([a-z0-9]+(?:-[a-z0-9]+)*)`/.exec(body);
  if (named) return named[1];
  return titleOf(body).toLowerCase().replace(/`/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 8).join("-") || "invariant";
}

export const fileName = item => `${String(item.id ?? item.number).padStart(3, "0")}-${item.slug}.md`;

/** Every invariant file, sorted by number. */
export function readInvariants(dir = DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f !== INDEX && f !== "README.md" && f.endsWith(".md")).map(file => {
    const body = readFileSync(join(dir, file), "utf8");
    const m = FILE_NAME.exec(file);
    const id = m ? String(Number(m[1].split(".")[0])) + (m[1].includes(".") ? "." + m[1].split(".")[1] : "") : "";
    return { file, id, number: m ? Number(m[1]) : NaN, slug: m?.[2] ?? "", title: titleOf(body), body };
  }).sort((a, b) => byId(a, b) || a.file.localeCompare(b.file));
}

/** What's wrong with the folder: misnamed files, a body whose number isn't its file's, a number used twice. */
export function problems(items = readInvariants()) {
  const out = [];
  const seen = new Map();
  for (const it of items) {
    if (!FILE_NAME.test(it.file)) { out.push(`${it.file}: name it <number>-<slug>.md, or <PR>.2-<slug>.md for a PR's second (lowercase, dashes)`); continue; }
    const lead = LEAD.exec(it.body);
    if (!lead) out.push(`${it.file}: start with "${it.id}. **Title.**"`);
    else if (lead[1] !== it.id) out.push(`${it.file}: the text says ${lead[1]}, the file name ${it.id}`);
    if (seen.has(it.id)) out.push(`${it.file}: number ${it.id} is taken by ${seen.get(it.id)}; use your PR's number (then <PR>.2, <PR>.3)`);
    else seen.set(it.id, it.file);
  }
  return out;
}

export function renderIndex(items = readInvariants()) {
  // A bullet per invariant, not an ordered list: Markdown renumbers one from its first item, and the numbers have gaps.
  const rows = items.map(it => `- **${it.id}** [${it.title}](${it.file})`);
  return `<!-- Generated by scripts/invariants.mjs from the files in this folder; not committed. -->\n# Invariants\n\n${rows.join("\n")}\n`;
}

export function writeIndex(dir = DIR) {
  if (!existsSync(dir)) return false;
  writeFileAtomicSync(join(dir, INDEX), renderIndex(readInvariants(dir)));
  return true;
}

/** Writes each item as its own file, replacing any file that already holds that number. Returns the files written. */
export function writeItems(items, dir = DIR) {
  mkdirSync(dir, { recursive: true });
  const existing = readInvariants(dir);
  const written = [];
  for (const item of items) {
    for (const old of existing.filter(e => e.id === String(item.id ?? item.number) && e.file !== fileName(item))) rmSync(join(dir, old.file));
    writeFileSync(join(dir, fileName(item)), item.body);
    written.push(fileName(item));
  }
  return written;
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const show = (rev, path) => { try { return git("show", `${rev}:${path}`); } catch { return ""; } };

/** The invariants the branch added or changed in the old AGENTS.md list since it left main. */
export function rescued(mine, base) {
  const before = new Map(parseItems(base).map(i => [i.id, i.body]));
  return parseItems(mine).filter(i => before.get(i.id) !== i.body);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
if (isMain) {
  const [flag, arg] = process.argv.slice(2);
  if (flag === "--check") {
    const found = problems();
    for (const p of found) console.error(`invariants/${p}`);
    process.exit(found.length ? 1 : 0);
  } else if (flag === "--split") {
    const items = parseItems(readFileSync(arg, "utf8"));
    console.log(`wrote ${writeItems(items).length} invariant files`);
    writeIndex();
  } else if (flag === "--rescue") {
    const other = arg ?? (existsSync(join(git("rev-parse", "--git-dir").trim(), "MERGE_HEAD")) ? "MERGE_HEAD" : "origin/main");
    const base = git("merge-base", "HEAD", other).trim();
    // Usually your side (HEAD) still has the old list. Merging main into a branch that made the move, it's main's side.
    const side = parseItems(show("HEAD", "AGENTS.md")).length ? "HEAD" : other;
    const items = rescued(show(side, "AGENTS.md"), show(base, "AGENTS.md"));
    const written = writeItems(items);
    for (const f of written) console.log(`invariants/${f}`);
    const next = side === "HEAD"
      ? `Moved ${written.length} invariant(s) from your AGENTS.md. Now take main's AGENTS.md (git checkout ${other} -- AGENTS.md), redo any edit outside the list, and give a new invariant your PR's number.`
      : `Moved ${written.length} invariant(s) main added to the old list. Keep your AGENTS.md (git checkout --ours AGENTS.md) and redo main's edits outside the list.`;
    console.log(written.length ? next : "No numbered invariant changed in the old list.");
    writeIndex();
  } else {
    writeIndex();
  }
}
