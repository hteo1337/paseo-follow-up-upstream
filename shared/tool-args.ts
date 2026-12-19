import type { ReadTool } from "./brief-sources";

/**
 * A read's arguments, shaped to the tool's own input schema (invariant 441, a-read-fits-its-tools-schema). Every
 * outside read goes through here (server/source-tools.ts: recipe reads, Ask's calls, setup's test read): only the
 * inputs the schema has, each in the type it asks for, and search operators in the field the schema keeps for them.
 * A value that still doesn't fit is refused before the call, with a plain reason that names the field.
 *
 * Why: a chat server changed its search input `keywords` from a string to an array of single words, with operators
 * (`to:me`, `from:…`, `after:…`) in `filters`. Every read that passed a string failed at the server, and the error
 * the developer saw was mcpproxy's command line.
 */

/** A search operator: `to:me`, `from:<@U1>`, `after:2026-01-01`, `-in:#x`. A quoted phrase or a URL is not one. */
export const OPERATOR = /^-?[a-z_]+:(?!\/\/)\S+$/i;
/** Inputs that hold search operators, when the schema has one as text. */
export const OPERATOR_FIELDS = ["filters", "filter", "modifiers"] as const;

const TYPE_OK: Record<string, (v: unknown) => boolean> = {
  string: v => typeof v === "string",
  number: v => typeof v === "number" && Number.isFinite(v),
  integer: v => typeof v === "number" && Number.isInteger(v),
  boolean: v => typeof v === "boolean",
  array: v => Array.isArray(v),
  object: v => !!v && typeof v === "object" && !Array.isArray(v),
};
const NOUN: Record<string, string> = { string: "text", number: "a number", integer: "a whole number", boolean: "true or false", array: "a list", object: "an object" };
const kind = (v: unknown) => v === null ? "nothing" : Array.isArray(v) ? "a list" : typeof v === "string" ? "text" : typeof v === "number" ? "a number" : typeof v === "boolean" ? "true or false" : "an object";

/** A read refused before it ran: its arguments don't fit the tool's schema. `field` is the input that doesn't. */
export class ToolArgsError extends Error {
  constructor(readonly tool: string, readonly field: string, message: string) { super(message); this.name = "ToolArgsError"; }
}

/** Words of a search string: quoted phrases stay whole (with their quotes), everything else splits on space. */
export function searchWords(text: string): string[] {
  return [...text.matchAll(/"[^"]*"|\S+/g)].map(m => m[0]).filter(w => w !== '""');
}

/** Why `v` doesn't fit the input `k` of `tool`, or null when it does. */
export function argProblem(tool: ReadTool, k: string, v: unknown): string | null {
  const p = tool.params?.[k];
  if (!p) return null;
  if (p.type && TYPE_OK[p.type] && !TYPE_OK[p.type](v)) return `${tool.name}'s ${k} takes ${NOUN[p.type] ?? p.type}, not ${kind(v)}`;
  if (p.type === "array" && p.items && TYPE_OK[p.items] && Array.isArray(v)) {
    const bad = v.find(x => !TYPE_OK[p.items!](x));
    if (bad !== undefined) return `${tool.name}'s ${k} takes a list of ${(NOUN[p.items] ?? p.items).replace(/^an? /, "")}, not ${kind(bad)} in it`;
  }
  if (p.enum?.length && !p.enum.some(e => e === v)) return `${tool.name}'s ${k} takes one of ${p.enum.join(", ")}, not ${JSON.stringify(v)}`;
  return null;
}

/** One value toward the type the schema asks for, when it plainly converts; otherwise as given (the check says why). */
function coerce(type: string | null | undefined, items: string | null | undefined, v: unknown, operators: string[] | null): unknown {
  if (type === "array") {
    const words = typeof v === "string" ? searchWords(v) : Array.isArray(v) ? v : null;
    if (!words) return v;
    // A list of words: an item with spaces splits (the schema's words are single), an operator moves out when the tool
    // has a field for it.
    const flat = items === "string" ? words.flatMap(w => typeof w === "string" && !/^".*"$/.test(w) ? searchWords(w) : [w]) : words;
    if (!operators) return flat;
    return flat.filter(w => { if (typeof w === "string" && OPERATOR.test(w)) { operators.push(w); return false; } return true; });
  }
  if (type === "string" && Array.isArray(v) && v.every(x => typeof x === "string")) return v.join(" ");
  if (type === "string" && (typeof v === "number" || typeof v === "boolean")) return String(v);
  if ((type === "integer" || type === "number") && typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  if (type === "boolean" && (v === "true" || v === "false")) return v === "true";
  return v;
}

/**
 * The arguments for one read of `tool`: only its inputs (`fit: false` keeps the caller's, for a caller that names a
 * tool's inputs itself), each converted to its schema's type where that is plain (text to a list of words, a list
 * to text, "20" to 20, 20 to "20"), search operators moved into the tool's operator field, then checked. Throws ToolArgsError
 * naming the first input that doesn't fit, or the first required one missing.
 */
export function shapeArgs(tool: ReadTool, args: Record<string, unknown>, opts: { fit?: boolean } = {}): Record<string, unknown> {
  const fit = opts.fit !== false;
  const opField = OPERATOR_FIELDS.find(f => tool.props.includes(f) && (tool.params?.[f]?.type ?? "string") === "string") ?? null;
  const moved: string[] = [];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined || (fit && !tool.props.includes(k))) continue;
    const p = tool.params?.[k];
    out[k] = coerce(p?.type, p?.items, v, opField && k !== opField ? moved : null);
  }
  if (opField && moved.length) {
    const have = typeof out[opField] === "string" ? searchWords(out[opField] as string) : [];
    out[opField] = [...have, ...moved.filter(m => !have.includes(m))].join(" ");
  }
  for (const [k, v] of Object.entries(out)) {
    const problem = argProblem(tool, k, v);
    if (problem) throw new ToolArgsError(tool.name, k, problem);
  }
  const missing = tool.required.find(r => !(r in out));
  if (missing) throw new ToolArgsError(tool.name, missing, `${tool.name} needs ${missing}`);
  return out;
}
