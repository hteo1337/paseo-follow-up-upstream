import { Session } from "node:inspector/promises";

/**
 * KB a call of `work` allocates, by V8's sampling heap profiler (garbage included): `rounds` rounds of `n` calls after
 * a warm-up round, each read alone. The profiler counts the whole process, so anything else that runs inside a round
 * adds to it and nothing takes from it: a timer (tests/hermetic-env.mjs's 1 s orphan check, ~10 KB a tick), code not
 * yet optimized (a starved background compiler), state other tests left behind. A loaded machine stretches every round
 * and more of them catch it. The reading is therefore the round with the least noise in it, not the median.
 */
export async function kbPerCall(work: (i: number) => Promise<unknown>, n: number, rounds = DEFAULT_ROUNDS): Promise<Reading> {
  const session = new Session(); session.connect();
  try {
    for (let i = 0; i < n; i++) await work(i);
    const all: number[] = [];
    for (let r = 0; r < rounds; r++) {
      await session.post("HeapProfiler.startSampling", { samplingInterval: 256, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      for (let i = 0; i < n; i++) await work((r + 1) * n + i);
      const { profile } = await session.post("HeapProfiler.stopSampling");
      const { samples } = profile as unknown as { samples: { size: number }[] };
      all.push(samples.reduce((sum, s) => sum + s.size, 0) / n / 1024);
    }
    return reading(all);
  } finally { session.disconnect(); }
}
export const DEFAULT_ROUNDS = 7;
export interface Reading { kb: number; rounds: number[]; toString(): string }
/** The least-noisy round, with every round kept for the failure message. */
export function reading(rounds: number[]): Reading {
  const kb = Math.min(...rounds);
  return { kb, rounds, toString: () => `${kb.toFixed(0)} KB (rounds ${rounds.map(r => r.toFixed(0)).join(", ")})` };
}
