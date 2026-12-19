import type { EngineRecording } from "../../shared/dictation";
import type { Transcriber } from "../../server/telegram-voice";

/**
 * A fake dictation engine (docs/channels.md#tests): it keeps no audio, only each part's length, and "transcribes" a
 * recording as `words` (default: one word per part), so a test can count what arrived. `hold` keeps results back
 * until `release`.
 */
export function fakeEngine(o: { words?: (parts: number[], id: string) => string } = {}) {
  let next = 1;
  const recordings = new Map<string, { parts: number[]; finished: boolean; cancelled: boolean; failed?: string }>();
  let held = false;
  const engine: Transcriber & { recordings: typeof recordings; hold(): void; release(): void } = {
    recordings,
    async start() { const id = `rec-${next++}`; recordings.set(id, { parts: [], finished: false, cancelled: false }); return id; },
    async chunk(id, seq, pcm) {
      const r = recordings.get(id)!;
      if (seq !== r.parts.length) throw new Error(`part ${seq} out of order`);
      r.parts.push(pcm.byteLength / 2);
    },
    async finish(id, total) { const r = recordings.get(id)!; if (total !== r.parts.length) throw new Error("missing parts"); r.finished = true; },
    async result(id): Promise<EngineRecording | null> {
      const r = recordings.get(id);
      if (!r) return null;
      if (r.cancelled) return { id, state: "cancelled", text: "", pending: 0 };
      if (r.failed) return { id, state: "failed", text: "", pending: 0, error: r.failed };
      if (!r.finished || held) return { id, state: "transcribing", text: "", pending: 1 };
      return { id, state: "done", text: o.words ? o.words(r.parts, id) : r.parts.map((_, i) => `part${i + 1}`).join(" "), pending: 0 };
    },
    async cancel(id) { const r = recordings.get(id); if (r) r.cancelled = true; },
    hold() { held = true; },
    release() { held = false; },
  };
  return engine;
}
