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
 *   the built schema's entry, so `z.toJSONSchema` reads a description or id through it.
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
    return schema;
  };
  const standIn = new Proxy({} as T, {
    get: (_, key) => Reflect.get(get(), key),
    set: (_, key, value) => Reflect.set(get(), key, value),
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
