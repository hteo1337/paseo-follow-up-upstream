/**
 * One subscription handler shape for every Follow-up feed (a-subscription-ends-once, invariant 477).
 *
 * Paseo 0.21 (getpaseo/paseo#12585) lets a handler return its cleanup and calls it once when the subscriber leaves.
 * Older hosts ignore the return value, so the same cleanup also runs on `signal`'s abort; whichever comes first wins
 * and the other does nothing. The handler is synchronous on purpose: an `async` handler that resolves to `undefined`
 * closes the subscription at once on every host, so `run` returns its cleanup directly, never a promise.
 */
export type Cleanup = () => void;
type Context<E> = { push: (event: E) => Promise<void>; signal: AbortSignal };

export function subscription<I, E>(run: (input: I, push: (event: E) => Promise<void>) => Cleanup) {
  return (input: I, context: Context<E>): Cleanup => {
    const { signal } = context;
    if (signal.aborted) return () => {};
    const stop = run(input, context.push);
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      signal.removeEventListener("abort", cleanup);
      stop();
    };
    signal.addEventListener("abort", cleanup, { once: true });
    return cleanup;
  };
}
