import { z } from "zod";
import { listEntrySchema, readStampsSchema } from "./list";
import { lazySchema } from "./lazy-schema";
import { LIST_FINGERPRINT } from "./list-fingerprint";

/**
 * The trust path for the workspace list (invariant 908, `list-trust-needs-shape-and-fingerprint`).
 *
 * The list reaches the client three ways: follow.list's reply, the workspaces feed's events and the kept list from the
 * last client (shared/last-known.ts). Each used to go through a full zod parse before the first row could draw. The
 * first parse also builds the schemas and, on Hermes, compiles zod's validators: about 150 ms on web at 4x CPU even for
 * a small list, and well over half a second on a phone. The worker builds these payloads from the same schemas, so a
 * payload this client can prove came from the same schemas needs no full parse.
 *
 * Trusted: a payload that passes the shape check below AND carries `fingerprint` equal to LIST_FINGERPRINT, a hash of
 * the schema definitions computed at build time (scripts/list-fingerprint.ts). It is returned as is. Anything else (an
 * older or newer Follow-up on another host, two builds of one version with different schemas, a kept record from before,
 * a payload that fails the shape) gets the full parse, exactly as before.
 *
 * Tests and dev builds (anything but the packed client, which scripts/build-client.mjs builds with
 * FOLLOW_UP_SHADOW_PARSE=false) run the full parse beside every trusted payload and throw on any difference.
 */
declare const FOLLOW_UP_SHADOW_PARSE: boolean | undefined;
export const SHADOW_PARSE: boolean = typeof FOLLOW_UP_SHADOW_PARSE === "undefined" ? true : FOLLOW_UP_SHADOW_PARSE;

/**
 * The kept list: the worker's copy at a revision (a-feed-resumes-from-its-revision), or, from a client before it, the
 * entries as drawn. Either draws the first frame; only the first resumes the feed. `fingerprint`: the list schemas the
 * client that kept it was built with (the trust path); a record without it gets the full parse.
 */
export const keptListSchema = lazySchema(() => z.union([z.array(listEntrySchema), z.object({ revision: z.number(), entries: z.array(listEntrySchema), stamps: readStampsSchema, fingerprint: z.string().optional() })]));
export type KeptList = z.infer<typeof keptListSchema>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const optional = (v: unknown, type: "number" | "boolean" | "string") => v === undefined || typeof v === type;
/** An entry as the list views read it: identity, title, when, tracking, PRs. Archived or not. */
const entryShape = (e: unknown): boolean => isObject(e) && typeof e.id === "string" && typeof e.title === "string" && typeof e.updatedAt === "string"
  && typeof e.enable_tracking === "boolean" && Array.isArray(e.prs) && (e.archived === true || e.archived === false || e.archived === undefined);
const entriesShape = (v: unknown): boolean => Array.isArray(v) && v.every(entryShape);

/** follow.list's reply and the workspaces feed's event. */
export function listReplyShape(v: unknown): boolean {
  return isObject(v) && entriesShape(v.workspaces) && optional(v.revision, "number") && optional(v.since, "number") && optional(v.full, "boolean")
    && (v.error === null || optional(v.error, "string")) && (v.patches === undefined || Array.isArray(v.patches))
    && (v.removed === undefined || (Array.isArray(v.removed) && v.removed.every(id => typeof id === "string"))) && (v.reads === undefined || isObject(v.reads));
}
/** The kept list's record form (the bare array is an older client's: never trusted). */
export const keptListShape = (v: unknown): boolean => isObject(v) && typeof v.revision === "number" && entriesShape(v.entries) && isObject(v.stamps);

/** Trusted: the shape holds and the fingerprint is this build's. The one rule; every trusting schema reads it. */
export const trustsList = (value: unknown, shape: (v: unknown) => boolean, fingerprint = LIST_FINGERPRINT): boolean =>
  shape(value) && (value as { fingerprint?: unknown }).fingerprint === fingerprint;

/** Plain-JSON equality, key order ignored (zod's output orders keys by the schema). */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameData(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && sameData(a[k], b[k]));
}

/**
 * `full` with its parse methods taking the trust path: a trusted value comes back as is, anything else is parsed by
 * `full`. With `shadow` on, a trusted value is also parsed by `full`, and a failure or any difference throws.
 */
export function trustingSchema<S extends z.ZodType>(full: S, shape: (v: unknown) => boolean, name: string, opts: { shadow?: boolean; fingerprint?: string } = {}): S {
  const shadow = opts.shadow ?? SHADOW_PARSE;
  const check = (value: unknown) => {
    const parsed = full.safeParse(value);
    if (!parsed.success) throw new Error(`${name}: a trusted payload fails the full parse (invariant 908): ${parsed.error.message.slice(0, 300)}`);
    if (!sameData(parsed.data, value)) throw new Error(`${name}: a trusted payload differs from its full parse (invariant 908)`);
  };
  const trusted = (value: unknown): boolean => {
    if (!trustsList(value, shape, opts.fingerprint)) return false;
    if (shadow) check(value);
    return true;
  };
  // defineProperties, never assignment: assigning through a lazy stand-in prototype would write onto the real schema.
  const own = (value: unknown) => ({ value, enumerable: false, configurable: true, writable: true });
  const schema = Object.create(full, {
    safeParse: own((value: unknown, params?: unknown) => trusted(value) ? { success: true, data: value } : full.safeParse(value, params as never)),
    parse: own((value: unknown, params?: unknown) => trusted(value) ? value : full.parse(value, params as never)),
    safeParseAsync: own(async (value: unknown, params?: unknown) => trusted(value) ? { success: true, data: value } : full.safeParseAsync(value, params as never)),
    parseAsync: own(async (value: unknown, params?: unknown) => trusted(value) ? value : full.parseAsync(value, params as never)),
  }) as S;
  return schema;
}
