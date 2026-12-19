// Syntax highlighting and word-level changes for a PR file's patch (invariant 434, `pr-files-tree-and-highlight`).
//
// This module runs in the worker only: `follow.pr-patch` tokenizes the patch it read and sends each drawn line's runs
// (`marks`) and changed ranges (`changed`) beside the patch, so the client draws colours from a short string and ships
// no grammar. `tests/pr-files-tree.test.ts` fails when a client file imports it.
//
// It is a small lexer, not a parser: per language a set of comment, string and keyword rules, read line by line with
// the state a line leaves (an open block comment, a multi-line string, an open tag) carried to the next line of the
// same side (old lines through removed and context lines, new lines through added and context ones), so a comment
// opened in context colours the lines under it on both sides.
import { patchLines, type PatchLine } from "./pr-inbox";

/**
 * What a run is: k keyword, s string, c comment, n number or literal, t type (a capitalised name), f a called name,
 * a a key or attribute (an object key, YAML or JSON key, a CSS property, an HTML attribute, a shell variable),
 * m markup or meta (a tag, a decorator, a heading), p punctuation and operators. Plain text is `_`.
 */
export const TOKEN_KINDS = ["k", "s", "c", "n", "t", "f", "a", "m", "p"] as const;
export type TokenKind = typeof TOKEN_KINDS[number];
export type Run = { kind: TokenKind | "_"; length: number };

/** A line longer than this is left plain: reading it costs more than its colours give. */
export const HIGHLIGHT_LINE_MAX = 1000;

type Family = "code" | "markup" | "css" | "yaml" | "json" | "markdown" | "shell" | "sql" | "toml";
type Lang = {
  family: Family;
  line?: string[]; block?: [string, string][]; quotes?: string; multi?: string[];
  keywords?: Set<string>; literals?: Set<string>; caseless?: boolean; decorators?: boolean; vars?: boolean;
};

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const JS_KW = words("abstract as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function get if implements import in infer instanceof interface is keyof let module namespace new of package private protected public readonly return satisfies set static super switch this throw try type typeof var void while with yield");
const LIT = words("true false null undefined NaN Infinity");
const PY_KW = words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield self cls print");
const GO_KW = words("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var");
const RS_KW = words("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while");
const JAVA_KW = words("abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static strictfp super switch synchronized this throw throws transient try void volatile while var val fun object when override open data sealed companion lateinit internal suspend is in out by init def trait extends with yield implicit lazy");
const C_KW = words("auto break case char const constexpr continue default do double else enum extern float for goto if inline int long namespace register return short signed sizeof static struct switch template typedef typename union unsigned using virtual void volatile while class public private protected new delete this throw try catch operator friend nullptr bool include define ifdef ifndef endif pragma");
const CS_KW = words("abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new object operator out override params private protected public readonly record ref return sbyte sealed short sizeof static string struct switch this throw try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await get set init");
const SWIFT_KW = words("associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as catch is super self Self throw throws try async await some any");
const RB_KW = words("alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require require_relative attr_reader attr_accessor private protected public");
const PHP_KW = words("abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include instanceof insteadof interface isset list match namespace new or print private protected public readonly require return static switch throw trait try unset use var while yield");
const LUA_KW = words("and break do else elseif end for function goto if in local not or repeat return then until while");
const SH_KW = words("if then else elif fi for while until do done case esac in function return local export readonly declare set unset shift exit source alias echo cd test");
const SQL_KW = words("select from where and or not insert into values update set delete create table alter drop index view join inner left right outer full on as group by order having limit offset union all distinct case when then else end is null primary key foreign references default unique check constraint begin commit rollback transaction with returning exists between like in asc desc cascade grant revoke if replace trigger function procedure language");
const DOCKER_KW = words("FROM RUN CMD LABEL EXPOSE ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD STOPSIGNAL HEALTHCHECK SHELL AS");

const cLike = (keywords: Set<string>, extra: Partial<Lang> = {}): Lang =>
  ({ family: "code", line: ["//"], block: [["/*", "*/"]], quotes: "\"'", keywords, literals: LIT, ...extra });

const LANGS: Record<string, Lang> = {
  js: cLike(JS_KW, { quotes: "\"'", multi: ["`"], decorators: true }),
  py: { family: "code", line: ["#"], quotes: "\"'", multi: ['"""', "'''"], keywords: PY_KW, literals: words("True False None"), decorators: true },
  go: cLike(GO_KW, { multi: ["`"], literals: words("true false nil iota") }),
  rs: cLike(RS_KW, { literals: words("true false None Some Ok Err") }),
  java: cLike(JAVA_KW, { multi: ['"""'], decorators: true, literals: words("true false null") }),
  c: cLike(C_KW, { literals: words("true false NULL nullptr") }),
  cs: cLike(CS_KW, { decorators: false, literals: words("true false null") }),
  swift: cLike(SWIFT_KW, { multi: ['"""'], decorators: true, literals: words("true false nil") }),
  dart: cLike(JAVA_KW, { multi: ['"""', "'''"], decorators: true, literals: words("true false null") }),
  php: cLike(PHP_KW, { line: ["//", "#"], vars: true, literals: words("true false null TRUE FALSE NULL") }),
  rb: { family: "code", line: ["#"], quotes: "\"'", keywords: RB_KW, literals: words("true false nil"), vars: false },
  lua: { family: "code", line: ["--"], block: [["--[[", "]]"]], quotes: "\"'", keywords: LUA_KW, literals: words("true false nil") },
  sh: { family: "shell", line: ["#"], quotes: "\"'", keywords: SH_KW, vars: true },
  docker: { family: "shell", line: ["#"], quotes: "\"'", keywords: DOCKER_KW, vars: true },
  sql: { family: "sql", line: ["--"], block: [["/*", "*/"]], quotes: "'\"", keywords: SQL_KW, caseless: true, literals: words("true false null") },
  css: { family: "css", block: [["/*", "*/"]], line: [], quotes: "\"'" },
  scss: { family: "css", block: [["/*", "*/"]], line: ["//"], quotes: "\"'" },
  html: { family: "markup", block: [["<!--", "-->"]], quotes: "\"'" },
  yaml: { family: "yaml", line: ["#"], quotes: "\"'", literals: words("true false null yes no on off ~") },
  toml: { family: "toml", line: ["#"], quotes: "\"'", multi: ['"""', "'''"], literals: words("true false") },
  json: { family: "json", quotes: "\"", literals: words("true false null") },
  md: { family: "markdown" },
};

const BY_EXT: Record<string, string> = {
  js: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", tsx: "js", mts: "js", cts: "js", vue: "html", svelte: "html",
  py: "py", pyi: "py", go: "go", rs: "rs", java: "java", kt: "java", kts: "java", scala: "java", groovy: "java", gradle: "java",
  c: "c", h: "c", cc: "c", cpp: "c", cxx: "c", hpp: "c", hh: "c", m: "c", mm: "c", cs: "cs", swift: "swift", dart: "dart",
  php: "php", rb: "rb", rake: "rb", lua: "lua", sh: "sh", bash: "sh", zsh: "sh", fish: "sh", sql: "sql",
  css: "css", scss: "scss", sass: "scss", less: "scss", html: "html", htm: "html", xml: "html", svg: "html", xhtml: "html",
  yml: "yaml", yaml: "yaml", toml: "toml", ini: "toml", cfg: "toml", conf: "toml", properties: "toml", env: "sh",
  json: "json", jsonc: "js", json5: "js", md: "md", mdx: "md", markdown: "md", tf: "toml", hcl: "toml", proto: "c", graphql: "js", gql: "js",
};
const BY_NAME: Record<string, string> = { dockerfile: "docker", makefile: "sh", gemfile: "rb", rakefile: "rb", ".bashrc": "sh", ".zshrc": "sh", ".env": "sh", ".gitignore": "sh" };

/** The language a path's patch is read as, by its file name or extension; null leaves it plain. */
export function languageOf(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (BY_NAME[name]) return BY_NAME[name]!;
  if (name.startsWith("dockerfile")) return "docker";
  if (name.startsWith(".env")) return "sh";
  const dot = name.lastIndexOf(".");
  return dot < 0 ? null : BY_EXT[name.slice(dot + 1)] ?? null;
}

/** What a line leaves open for the next one on its side. */
type State = { block?: string; str?: string; tag?: boolean };

const ID = /^[A-Za-z_$][\w$]*/;
const NUM = /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|\.\d[\d_]*(?:[eE][+-]?\d+)?)[a-zA-Z%]*/;
const PUNCT = /^[{}()[\];,.<>+\-*/%=&|^!?:~@#\\]+/;

class Out {
  runs: Run[] = [];
  push(kind: Run["kind"], length: number) {
    if (length <= 0) return;
    const last = this.runs[this.runs.length - 1];
    if (last && last.kind === kind) last.length += length; else this.runs.push({ kind, length });
  }
}

/** One line's runs, from the state the side's last line left; returns the state it leaves. */
export function tokenizeLine(text: string, lang: Lang, state: State): { runs: Run[]; state: State } {
  const out = new Out();
  let i = 0; const n = text.length;
  let st: State = { ...state };
  if (n > HIGHLIGHT_LINE_MAX) return { runs: [{ kind: "_", length: n }], state: {} };
  const at = (s: string) => text.startsWith(s, i);
  const until = (end: string, kind: TokenKind, from: number): boolean => {
    const j = text.indexOf(end, from);
    if (j < 0) { out.push(kind, n - i); i = n; return false; }
    out.push(kind, j + end.length - i); i = j + end.length; return true;
  };
  const quoted = (q: string, kind: TokenKind = "s") => {
    let j = i + q.length;
    while (j < n) { if (text[j] === "\\") { j += 2; continue; } if (text.startsWith(q, j)) { j += q.length; break; } j++; }
    out.push(kind, Math.min(j, n) - i); i = Math.min(j, n);
  };
  const prevIsWord = () => i > 0 && /[\w$]/.test(text[i - 1]!);
  const nextNonSpace = (from: number) => { let j = from; while (j < n && (text[j] === " " || text[j] === "\t")) j++; return text[j]; };
  const fam = lang.family;

  if (fam === "markdown") {
    if (/^\s{0,3}#{1,6}\s/.test(text)) return { runs: [{ kind: "m", length: n }], state: {} };
    if (/^\s*(```|~~~)/.test(text)) return { runs: [{ kind: "s", length: n }], state: {} };
    while (i < n) {
      if (text[i] === "`") { const j = text.indexOf("`", i + 1); if (j > 0) { out.push("s", j + 1 - i); i = j + 1; continue; } }
      if (/^\s*([-*+]|\d+\.)\s/.test(text) && i === 0) { const m = /^\s*([-*+]|\d+\.)/.exec(text)!; out.push("p", m[0].length); i = m[0].length; continue; }
      out.push("_", 1); i++;
    }
    return { runs: out.runs, state: {} };
  }

  // A key at the line's start: YAML `key:`, TOML/INI `key =` and `[section]`.
  if (fam === "yaml" && !st.str) {
    const m = /^(\s*(?:-\s+)?)([\w.\-/"' ]+?)(\s*:)(?=\s|$)/.exec(text);
    if (m && !m[2]!.trim().startsWith("#")) { out.push("_", m[1]!.length); out.push("a", m[2]!.length); out.push("p", m[3]!.length); i = m[0].length; }
  }
  if (fam === "toml" && !st.str) {
    const sec = /^\s*\[[^\]]*\]/.exec(text);
    if (sec) { out.push("m", sec[0].length); i = sec[0].length; }
    else { const m = /^(\s*)([\w.\-"]+)(\s*=)/.exec(text); if (m) { out.push("_", m[1]!.length); out.push("a", m[2]!.length); out.push("p", m[3]!.length); i = m[0].length; } }
  }

  while (i < n) {
    if (st.block) { if (until(st.block, "c", i)) st = { ...st, block: undefined }; continue; }
    if (st.str) { if (until(st.str, "s", i)) st = { ...st, str: undefined }; continue; }
    const ch = text[i]!;
    if (ch === " " || ch === "\t") { let j = i; while (j < n && (text[j] === " " || text[j] === "\t")) j++; out.push("_", j - i); i = j; continue; }

    if (fam === "markup") {
      if (at("<!--")) { i += 0; if (!until("-->", "c", i + 4)) st = { ...st, block: "-->" }; continue; }
      if (st.tag) {
        if (at("/>") || ch === ">") { const l = at("/>") ? 2 : 1; out.push("m", l); i += l; st = { ...st, tag: false }; continue; }
        if (ch === "\"" || ch === "'") { quoted(ch); continue; }
        const attr = /^[^\s=>"'/]+/.exec(text.slice(i));
        if (attr) { out.push("a", attr[0].length); i += attr[0].length; continue; }
        out.push("p", 1); i++; continue;
      }
      const open = /^<\/?[A-Za-z][\w:.-]*/.exec(text.slice(i));
      if (open) { out.push("m", open[0].length); i += open[0].length; st = { ...st, tag: true }; continue; }
      if (at("<!") || at("<?")) { out.push("m", n - i); i = n; continue; }
      if (ch === "&") { const ent = /^&#?\w+;/.exec(text.slice(i)); if (ent) { out.push("n", ent[0].length); i += ent[0].length; continue; } }
      out.push("_", 1); i++; continue;
    }

    const lineC = lang.line?.find(at);
    if (lineC && (fam !== "shell" || i === 0 || /\s/.test(text[i - 1]!))) { out.push("c", n - i); i = n; continue; }
    const blockC = lang.block?.find(([s]) => at(s));
    if (blockC) { if (!until(blockC[1], "c", i + blockC[0].length)) st = { ...st, block: blockC[1] }; continue; }
    const multi = lang.multi?.find(at);
    if (multi) { if (!until(multi, "s", i + multi.length)) st = { ...st, str: multi }; continue; }
    if (lang.quotes?.includes(ch)) {
      quoted(ch);
      // A JSON key: a string followed by a colon.
      if (fam === "json" && nextNonSpace(i) === ":") out.runs[out.runs.length - 1]!.kind = "a";
      continue;
    }
    if (lang.vars && ch === "$") {
      const v = /^\$(?:\{[^}]*\}|[\w@#?*!$-]+)/.exec(text.slice(i));
      if (v) { out.push("a", v[0].length); i += v[0].length; continue; }
    }
    if (lang.decorators && ch === "@") { const d = /^@[\w.]+/.exec(text.slice(i)); if (d) { out.push("m", d[0].length); i += d[0].length; continue; } }
    if (fam === "css") {
      if (ch === "#" ) { const hex = /^#[\da-fA-F]{3,8}\b/.exec(text.slice(i)); if (hex) { out.push("n", hex[0].length); i += hex[0].length; continue; } }
      if (ch === "@") { const r = /^@[\w-]+/.exec(text.slice(i)); if (r) { out.push("k", r[0].length); i += r[0].length; continue; } }
      if (ch === "$" || (ch === "-" && at("--"))) { const v = /^(?:\$|--)[\w-]+/.exec(text.slice(i)); if (v) { out.push("a", v[0].length); i += v[0].length; continue; } }
      const prop = /^[a-zA-Z-]+(?=\s*:\s*[^:]*;?\s*$)/.exec(text.slice(i));
      if (prop && /^\s*$/.test(text.slice(0, i))) { out.push("a", prop[0].length); i += prop[0].length; continue; }
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(text[i + 1] ?? ""))) {
      if (!prevIsWord()) { const m = NUM.exec(text.slice(i)); if (m) { out.push("n", m[0].length); i += m[0].length; continue; } }
    }
    const id = (fam === "css" ? /^[A-Za-z_-][\w-]*/ : ID).exec(text.slice(i));
    if (id) {
      const w = id[0]; const end = i + w.length;
      const key = lang.caseless ? w.toLowerCase() : w;
      const afterDot = i > 0 && text[i - 1] === ".";
      let kind: Run["kind"] = "_";
      if (lang.literals?.has(key) || lang.literals?.has(w)) kind = "n";
      else if (!afterDot && lang.keywords?.has(key)) kind = "k";
      else if (fam === "code" && nextNonSpace(end) === "(") kind = "f";
      else if (fam === "code" && /^[A-Z][a-z0-9]/.test(w)) kind = "t";
      else if (fam === "code" && lang.keywords === JS_KW && nextNonSpace(end) === ":" && /(^\s*|\{\s*)$/.test(text.slice(0, i))) kind = "a";
      out.push(kind, w.length); i = end; continue;
    }
    const p = PUNCT.exec(text.slice(i));
    if (p) { out.push("p", p[0].length); i += p[0].length; continue; }
    out.push("_", 1); i++;
  }
  return { runs: out.runs, state: st };
}

/** Runs as the wire carries them: `k6_1f4` (a kind letter, then its length, per run). */
export const encodeRuns = (runs: Run[]): string => runs.map(r => `${r.kind}${r.length}`).join("");

/**
 * Each drawn line's runs (`patchLines`' lines, in order): hunk and note lines are empty. Old and new sides keep their
 * own state; a hunk header resets both, since what lies between hunks is unknown.
 */
export function highlightPatch(path: string, patch: string, lines: PatchLine[] = patchLines(patch)): string[] | null {
  const name = languageOf(path);
  if (!name) return null;
  const lang = LANGS[name]!;
  let old: State = {}, now: State = {};
  return lines.map(l => {
    if (l.kind === "hunk" || l.kind === "note") { old = {}; now = {}; return ""; }
    const from = l.kind === "del" ? old : now;
    const r = tokenizeLine(l.text, lang, from);
    if (l.kind === "del") old = r.state;
    else if (l.kind === "add") now = r.state;
    else { old = r.state; now = r.state; }
    return encodeRuns(r.runs);
  });
}

/** Pairs past this many tokens a side mark nothing (the table is tokens × tokens). */
const WORD_DIFF_TOKENS = 240;
const tokensOf = (t: string) => t.match(/\w+|\s+|[^\w\s]/g) ?? [];

/**
 * The changed parts of each removed line and the added line paired with it, as GitHub and Graphite mark them: in a
 * run of removed lines followed by a run of added ones, the i-th of each pair up, and the words one has and the other
 * doesn't (a longest common run of words, whitespace and punctuation) are marked on both. A pair that shares too
 * little (under half the longer line) marks nothing: the whole line changed, and its tint says so. Ranges are
 * `start,length` separated by spaces per line, else "".
 */
export function changedRanges(lines: PatchLine[]): string[] {
  const out = lines.map(() => "");
  let i = 0;
  while (i < lines.length) {
    if (lines[i]!.kind !== "del") { i++; continue; }
    const dels: number[] = []; while (i < lines.length && lines[i]!.kind === "del") dels.push(i++);
    const adds: number[] = []; while (i < lines.length && lines[i]!.kind === "add") adds.push(i++);
    for (let k = 0; k < Math.min(dels.length, adds.length); k++) {
      const pair = wordChanges(lines[dels[k]!]!.text, lines[adds[k]!]!.text);
      if (!pair) continue;
      out[dels[k]!] = pair[0]; out[adds[k]!] = pair[1];
    }
  }
  return out;
}

/** The two lines' changed ranges, or null when nothing (or everything) is worth marking. */
export function wordChanges(a: string, b: string): [string, string] | null {
  if (a === b || a.trim() === b.trim()) return null;
  const x = tokensOf(a), y = tokensOf(b);
  if (x.length > WORD_DIFF_TOKENS || y.length > WORD_DIFF_TOKENS) return null;
  // lcs[i][j]: the longest common run of x[i..] and y[j..], in characters, so long shared words weigh more.
  const w = y.length + 1;
  const lcs = new Uint32Array((x.length + 1) * w);
  for (let p = x.length - 1; p >= 0; p--) for (let q = y.length - 1; q >= 0; q--)
    lcs[p * w + q] = x[p] === y[q] ? lcs[(p + 1) * w + q + 1]! + x[p]!.length : Math.max(lcs[(p + 1) * w + q]!, lcs[p * w + q + 1]!);
  const shared = lcs[0]!;
  if (shared < Math.max(a.length, b.length) / 2) return null;
  const ra: [number, number][] = [], rb: [number, number][] = [];
  const mark = (r: [number, number][], at: number, len: number) => {
    const last = r[r.length - 1];
    if (last && last[0] + last[1] === at) last[1] += len; else r.push([at, len]);
  };
  let p = 0, q = 0, ca = 0, cb = 0;
  while (p < x.length || q < y.length) {
    if (p < x.length && q < y.length && x[p] === y[q]) { ca += x[p]!.length; cb += y[q]!.length; p++; q++; }
    else if (q >= y.length || (p < x.length && lcs[(p + 1) * w + q]! >= lcs[p * w + q + 1]!)) { mark(ra, ca, x[p]!.length); ca += x[p]!.length; p++; }
    else { mark(rb, cb, y[q]!.length); cb += y[q]!.length; q++; }
  }
  // A changed run that is only whitespace isn't worth a mark.
  // Ranges a space apart read as one change; a range's own edge spaces aren't part of it.
  const keep = (r: [number, number][], t: string) => {
    const merged: [number, number][] = [];
    for (const [s, l] of r) {
      const last = merged[merged.length - 1];
      if (last && !t.slice(last[0] + last[1], s).trim()) last[1] = s + l - last[0]; else merged.push([s, l]);
    }
    return merged.map(([s, l]) => { const part = t.slice(s, s + l); const lead = part.length - part.trimStart().length; return [s + lead, part.trim().length] as const; })
      .filter(([, l]) => l > 0).map(([s, l]) => `${s},${l}`).join(" ");
  };
  const out: [string, string] = [keep(ra, a), keep(rb, b)];
  return out[0] || out[1] ? out : null;
}
