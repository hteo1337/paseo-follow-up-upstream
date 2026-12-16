// The two record shapes session.ts reads, as paseo-dictation's shared/contracts.ts has them (without zod, which
// the copy doesn't need). Part of the vendored copy in this folder: see README.md.
export type RecordingStateName = "recording" | "transcribing" | "done" | "failed" | "cancelled";

export interface RecordingSummary {
  id: string;
  createdAt: number;
  state: RecordingStateName;
  text: string;
  seconds: number;
  pending: number;
  error?: string;
  insertedAt?: number;
  source: string;
  deletesAt?: number;
}

export interface DictationEventInfo {
  id: string;
  state: RecordingStateName;
  text: string;
  pending: number;
  error?: string;
}
