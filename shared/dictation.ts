import { english, type Tr } from "./i18n";
/**
 * Dictation in an answer field (dictated-text-lands-in-the-field): the host's usePaseoDictation (Paseo's
 * plugin API, when the host has it) turns speech into text, and the text goes into the same field the keyboard
 * writes to, at the caret, editable, never sent by itself. Pure, so the state machine is tested without a host.
 */

/** Paseo's PluginDictation, mirrored: the installed SDK may predate it. */
export type HostDictationStatus = "idle" | "listening" | "transcribing";
export type HostDictation = {
  readonly unavailable: { readonly reason: "disconnected" | "not_ready"; readonly message: string | null } | null;
  readonly status: HostDictationStatus;
  readonly volume: number;
  readonly error: string | null;
  start(): Promise<void>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
};
export type UseHostDictation = (options: { onText(text: string): void }) => HostDictation;

/** The host's hook, or null when this Paseo has none: then there is no mic, no hint and no space for one. */
export function hostDictationHook(client: unknown): UseHostDictation | null {
  const hook = client && typeof client === "object" ? (client as { usePaseoDictation?: unknown }).usePaseoDictation : undefined;
  return typeof hook === "function" ? hook as UseHostDictation : null;
}

export type MicState = "unavailable" | "idle" | "listening" | "transcribing";
export type MicView = {
  state: MicState;
  icon: string;
  /** The button's accessible name and desktop tooltip. */
  label: string;
  /** One line under the field, or null. `tone` colors it. */
  line: string | null;
  tone: "muted" | "live" | "danger";
  /** The button does nothing while the words are being written. */
  disabled: boolean;
};

export const DICTATE_KEY = "V";

/** What the mic shows. `explain`: the developer pressed an unavailable mic, so it says why (never silently nothing). */
export function micView(d: Pick<HostDictation, "unavailable" | "status" | "error">, o: { explain?: boolean; key?: boolean } = {}): MicView {
  const k = o.key ? ` (${DICTATE_KEY})` : "";
  if (d.unavailable && d.status === "idle") {
    const why = d.unavailable.reason === "disconnected" ? "the host is offline"
      : d.unavailable.message?.trim() || "set up speech-to-text in Paseo's settings";
    return { state: "unavailable", icon: "MicOff", label: "Dictation isn't available", line: o.explain ? `Can't dictate: ${lower(why)}` : null, tone: "muted", disabled: false };
  }
  if (d.status === "listening") return { state: "listening", icon: "Square", label: `Stop dictating${k}`, line: `Listening · Stop${o.key ? ` (${DICTATE_KEY})` : ""} adds it to your answer`, tone: "live", disabled: false };
  if (d.status === "transcribing") return { state: "transcribing", icon: "Mic", label: "Writing down what you said", line: "Writing it down…", tone: "muted", disabled: true };
  return { state: "idle", icon: "Mic", label: `Dictate${k}`, line: d.error ? `Couldn't dictate: ${denied(d.error) ? "microphone access is blocked. Allow it for Paseo in your settings" : lower(d.error)}` : null, tone: "danger", disabled: false };
}
const denied = (error: string) => /permission|denied|not ?allowed/i.test(error);
const lower = (s: string) => {
  const t = s.trim().replace(/[.\s]+$/, "");
  return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
};

/**
 * Put dictated text where the caret is (replacing a selection), with one space between it and the words around it,
 * within the field's length limit. Returns the new words and where the caret goes (after the inserted text).
 */
export function insertDictated(words: string, text: string, selection?: { start: number; end: number } | null, maxLength = 2000): { words: string; caret: number } {
  const said = text.replace(/\s+/g, " ").trim();
  const start = Math.max(0, Math.min(selection?.start ?? words.length, words.length));
  const end = Math.max(start, Math.min(selection?.end ?? start, words.length));
  if (!said) return { words, caret: end };
  const before = words.slice(0, start); const after = words.slice(end);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^[\s.,;:!?)]/.test(after) ? " " : "";
  const room = maxLength - before.length - after.length - lead.length - trail.length;
  if (room <= 0) return { words, caret: end };
  const fit = said.slice(0, room);
  return { words: before + lead + fit + trail + after, caret: before.length + lead.length + fit.length };
}

/**
 * The paseo-dictation plugin's engine (dictation-boxes-use-the-local-engine, invariant 482). Follow-up's boxes dictate
 * through that plugin's local socket when it's installed: one speech model in memory, every recording on disk before
 * it's transcribed. The client records; the worker relays (server/dictation-engine.ts). Local only, never a cloud.
 */
/** The socket version that has what the boxes need: the caller's own recording id on `start`, and `warm`. */
export const ENGINE_SOCKET_VERSION = 2;
/** Shown in the dictation plugin's Settings next to each recording. */
export const ENGINE_SOURCE = "follow-up";
/** Recording ids are made by the client, so each part can be kept in the browser before the engine answers. */
export const ENGINE_RECORDING_ID = /^[A-Za-z0-9_-]{6,64}$/;

export type EngineRecordingState = "recording" | "transcribing" | "done" | "failed" | "cancelled";
export type EngineRecording = { id: string; state: EngineRecordingState; text: string; pending: number; error?: string };

/** The engine keeps a recording with its parts; the client needs only these. */
export function engineRecording(raw: unknown): EngineRecording | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { id?: unknown; state?: unknown; text?: unknown; chunks?: unknown; pending?: unknown; error?: unknown };
  if (typeof r.id !== "string" || typeof r.state !== "string") return null;
  const states: readonly string[] = ["recording", "transcribing", "done", "failed", "cancelled"];
  if (!states.includes(r.state)) return null;
  const pending = typeof r.pending === "number" ? r.pending
    : Array.isArray(r.chunks) ? r.chunks.filter(c => (c as { state?: unknown })?.state === "pending").length : 0;
  return { id: r.id, state: r.state as EngineRecordingState, text: typeof r.text === "string" ? r.text : "", pending,
    ...(typeof r.error === "string" && r.error ? { error: r.error } : {}) };
}

/** What the engine bar under a box says and offers, from the session's view (pure, so it's tested without a host). */
export type EngineBarView = { tone: "live" | "muted" | "warning" | "danger"; clock: string | null; words: string; actions: ("cancel" | "done" | "retry" | "download" | "dismiss")[] };
export function engineBar(v: { phase: string; text: string; seconds: number; pending: number; saved: boolean; message: string | null; ended?: string | null; offline?: boolean; unsaved?: boolean }, t: Tr = english): EngineBarView {
  // A part this device couldn't keep, with the host out of reach, is the one thing a reload can lose: that warning
  // outranks every other note (a mic that ended on its own says "What you said is kept"), and "Saved on this device"
  // shows only when every part was kept.
  const unsaved = !!(v.offline && v.unsaved) && (v.phase === "starting" || v.phase === "recording" || v.phase === "transcribing");
  const lost = t("app.dictation.unsaved");
  if (v.phase === "starting" || v.phase === "recording") {
    const words = unsaved ? lost : v.message ?? (v.offline ? t("app.dictation.offline") : v.text ? tail(v.text) : v.phase === "starting" ? t("app.dictation.startingMic") : t("app.dictation.listening"));
    return { tone: "live", clock: clock(v.seconds), words, actions: ["cancel", "done"] };
  }
  if (v.phase === "transcribing") {
    // Why the mic stopped on its own comes first (it already says what was said is kept); then a dropped connection.
    if (unsaved) return { tone: "warning", clock: null, words: lost, actions: [] };
    if (v.ended) return { tone: "warning", clock: null, words: v.ended, actions: [] };
    const words = v.offline ? t("app.dictation.offline") : !v.saved ? t("app.dictation.saving") : v.pending > 1 ? t("app.dictation.stillTranscribingParts", { parts: v.pending }) : t("app.dictation.stillTranscribing");
    return { tone: "muted", clock: null, words, actions: [] };
  }
  if (v.phase === "failed") return { tone: "warning", clock: null, words: t("app.dictation.failed"), actions: ["retry", "download", "dismiss"] };
  return { tone: "danger", clock: null, words: v.message ?? t("app.dictation.didntStart"), actions: ["dismiss"] };
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
/** The end of the live text, so the newest words show in one line. */
const tail = (s: string, max = 80) => { const t = s.replace(/\s+/g, " ").trim(); return t.length <= max ? t : `…${t.slice(t.length - max + 1).replace(/^\S*\s/, "")}`; };
