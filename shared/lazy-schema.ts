import { z } from "zod";

/**
 * A schema built on first use, never when its module loads (`schemas-build-on-first-use`, invariants 870 and 894).
 *
 * Two places pay for every top-level schema at load:
 * - The worker imports every RPC contract at start, so a schema that only some setups use (the fleet: two hosts or
 *   more) would be built inside test:scale's cold-start peak.
 * - The phone app evaluates the client bundle from source with Hermes, which has no JIT. There, building the client's
 *   schemas and compiling the top-level code that builds them were most of the plugin's start-up.
 *
 * The value stands in for the schema itself: any property read, `in`, `instanceof` or key listing builds it once
 * and forwards. So `.shape`, `.extend()`, `.omit()`, discriminated-union options and parsing all behave as on the
 * built schema. Only identity differs: the stand-in is not `===` the schema it builds (`unwrapLazySchema` gives that one).
 * - `.describe()` / `.meta()` live in zod's registry, keyed by the schema object: when the stand-in builds, it gets
 *   the built schema's entry, so `z.toJSONSchema` reads a description or id through it, and a stand-in rooted in a
 *   wrapper (optional, nullable, default...) converts like its schema.
 * - A write on an object made from a stand-in (`Object.create(standIn)`) stays on that object.
 * - `Object.freeze` (or `Object.preventExtensions`) on a stand-in throws a TypeError: a Proxy over an empty target
 *   can't report the built schema's keys once the target is frozen. Freeze the built schema (`unwrapLazySchema`).
 * - The scan in tests/support/schema-scan.ts fails any top-level schema built outside a lazySchema factory.
 */
export function lazySchema<T extends z.ZodType>(build: () => T): T {
  let schema: T | undefined;
  const get = (): T => {
    if (schema) return schema;
    schemasBuilt++;
    schema = build();
    // zod keeps .describe()/.meta() in a registry keyed by the schema object, so the stand-in carries the same entry
    // and z.toJSONSchema sees a schema's description and id through it.
    const meta = z.globalRegistry.get(schema);
    if (meta) z.globalRegistry.add(standIn, meta);
    // z.toJSONSchema records each schema it walks in a map keyed by the object it met (here the stand-in), and a
    // wrapper's processor (optional, nullable, default, catch, readonly, lazy...) then looks itself up there by its own
    // object: the built schema. Give the built schema the stand-in's entry before it processes itself. Parsing never
    // calls processJSONSchema, so this costs nothing there.
    const zod = (schema as unknown as { _zod: { processJSONSchema?: (ctx: { seen: Map<object, unknown> }, json: unknown, params: unknown) => unknown } })._zod;
    const process = zod.processJSONSchema;
    if (process) {
      const built = schema;
      zod.processJSONSchema = (ctx, json, params) => {
        const entry = ctx.seen.get(standIn);
        // Only while it processes itself: a second key left in the map would read as a second schema with the same id.
        const alias = entry !== undefined && !ctx.seen.has(built);
        if (alias) ctx.seen.set(built, entry);
        try { return process(ctx, json, params); } finally { if (alias) ctx.seen.delete(built); }
      };
    }
    return schema;
  };
  const standIn: T = new Proxy({} as T, {
    get: (_, key) => Reflect.get(get(), key),
    // A write on the stand-in lands on the schema. A write on an object made from it (Object.create(standIn)) reaches
    // this trap too, with that object as the receiver: it gets its own property, as with any prototype, and the schema
    // every other user shares stays as it was.
    set: (_, key, value, receiver): boolean => receiver === standIn ? Reflect.set(get(), key, value)
      : Reflect.defineProperty(receiver, key, { value, writable: true, enumerable: true, configurable: true }),
    has: (_, key) => Reflect.has(get(), key),
    ownKeys: () => Reflect.ownKeys(get()),
    // The stand-in's own target is empty and extensible, so a forwarded property must be reported as configurable.
    getOwnPropertyDescriptor: (_, key) => {
      const d = Reflect.getOwnPropertyDescriptor(get(), key);
      return d && { ...d, configurable: true };
    },
    defineProperty: (_, key, d) => Reflect.defineProperty(get(), key, d),
    deleteProperty: (_, key) => Reflect.deleteProperty(get(), key),
    getPrototypeOf: () => Reflect.getPrototypeOf(get()),
  });
  standIns.set(standIn, get);
  return standIn;
}
const standIns = new WeakMap<object, () => z.ZodType>();
/** Whether a value is a lazySchema stand-in. Asking builds nothing. */
export const isLazySchema = (value: unknown): boolean => typeof value === "object" && value !== null && standIns.has(value);
/** The schema behind a stand-in (built if it wasn't), or the value itself: for code that compares schemas by identity. */
export const unwrapLazySchema = <T>(value: T): T => (typeof value === "object" && value !== null && standIns.get(value)?.() as T) || value;
let schemasBuilt = 0;
/** How many lazy schemas this process has built (tests: importing the worker's or the client's modules builds none). */
export const builtSchemas = (): number => schemasBuilt;
