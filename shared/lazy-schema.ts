import { z } from "zod";

/**
 * A schema built on its first parse, never when its module loads (`fleet-schemas-build-on-first-use`, invariant 870). The worker
 * imports every RPC contract at start, so a feature that only some setups use (the fleet: two hosts or more) pays for
 * its zod objects inside test:scale's cold-start peak unless they wait until a call needs them. zod's own `z.lazy`
 * resolves the builder once and keeps it.
 */
export function lazySchema<T extends z.ZodType>(build: () => T): z.ZodLazy<T> {
  return z.lazy(() => (schemasBuilt++, build()));
}
let schemasBuilt = 0;
/** How many lazy schemas this process has built (tests: importing the worker's modules builds none). */
export const builtSchemas = (): number => schemasBuilt;
