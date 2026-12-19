/**
 * A small evaluator for GitHub Actions expressions (`${{ ... }}`), enough for the workflow files' concurrency keys:
 * literals, context paths, `!`, `==`, `!=`, `&&`, `||`, parentheses and format/endsWith/startsWith/contains. `&&` and
 * `||` return an operand, as GitHub's do, so `cond && 'a' || 'b'` picks a value. Tests read the expressions from the
 * workflow file and evaluate them here, so they judge the text CI runs, not a copy.
 */
type Value = string | number | boolean | null | Value[] | { [k: string]: Value };
type Context = Record<string, unknown>;

const truthy = (v: Value) => !(v === false || v === null || v === 0 || v === "");
const text = (v: Value): string => v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
const loose = (v: Value) => typeof v === "string" ? v.toLowerCase() : v;

const FUNCTIONS: Record<string, (...args: Value[]) => Value> = {
  format: (fmt, ...args) => text(fmt).replace(/\{(\d+)\}/g, (_, i) => text(args[Number(i)] ?? null)),
  endsWith: (s, x) => text(s).toLowerCase().endsWith(text(x).toLowerCase()),
  startsWith: (s, x) => text(s).toLowerCase().startsWith(text(x).toLowerCase()),
  contains: (s, x) => Array.isArray(s) ? s.some(e => loose(e) === loose(x)) : text(s).toLowerCase().includes(text(x).toLowerCase()),
};

function tokens(src: string): string[] {
  const out: string[] = [];
  const re = /\s*('(?:[^']|'')*'|==|!=|&&|\|\||[!(),]|[A-Za-z_][\w.*-]*|\d+(?:\.\d+)?)/y;
  let at = 0;
  while (src.slice(at).trim()) {
    re.lastIndex = at;
    const m = re.exec(src);
    if (!m) throw new Error(`can't read the expression at: ${src.slice(at)}`);
    out.push(m[1]!);
    at = re.lastIndex;
  }
  return out;
}

/** Evaluates one expression (without the `${{ }}`) against `ctx`. */
export function evaluate(src: string, ctx: Context): Value {
  const t = tokens(src);
  let i = 0;
  const peek = () => t[i];
  const take = (want?: string) => {
    const tok = t[i++];
    if (tok === undefined || (want !== undefined && tok !== want)) throw new Error(`expected ${want ?? "a token"}, got ${tok}`);
    return tok;
  };
  const lookup = (path: string): Value => {
    let v: unknown = ctx;
    for (const key of path.split(".")) {
      if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
      v = (v as Record<string, unknown>)[key] ?? null;
    }
    return v as Value;
  };
  const primary = (): Value => {
    const tok = take();
    if (tok === "!") return !truthy(primary());
    if (tok === "(") { const v = or(); take(")"); return v; }
    if (tok.startsWith("'")) return tok.slice(1, -1).replace(/''/g, "'");
    if (/^\d/.test(tok)) return Number(tok);
    if (tok === "true" || tok === "false") return tok === "true";
    if (tok === "null") return null;
    if (peek() === "(") {
      const fn = FUNCTIONS[tok];
      if (!fn) throw new Error(`unknown function ${tok}`);
      take("(");
      const args: Value[] = [];
      while (peek() !== ")") { args.push(or()); if (peek() === ",") take(","); }
      take(")");
      return fn(...args);
    }
    return lookup(tok);
  };
  const eq = (): Value => {
    let v = primary();
    while (peek() === "==" || peek() === "!=") {
      const op = take();
      const r = primary();
      v = (loose(v) === loose(r)) === (op === "==");
    }
    return v;
  };
  const and = (): Value => { let v = eq(); while (peek() === "&&") { take(); const r = eq(); v = truthy(v) ? r : v; } return v; };
  const or = (): Value => { let v = and(); while (peek() === "||") { take(); const r = and(); v = truthy(v) ? v : r; } return v; };
  const v = or();
  if (i !== t.length) throw new Error(`unread tokens: ${t.slice(i).join(" ")}`);
  return v;
}

/** Fills every `${{ ... }}` in `template` (a whole value that is one expression keeps its type). */
export function interpolate(template: string, ctx: Context): Value {
  const whole = template.match(/^\$\{\{(.*)\}\}$/s);
  if (whole && !whole[1]!.includes("}}")) return evaluate(whole[1]!, ctx);
  return template.replace(/\$\{\{(.*?)\}\}/gs, (_, e: string) => text(evaluate(e, ctx)));
}
