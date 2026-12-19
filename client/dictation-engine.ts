// Dictation in Follow-up's boxes through the paseo-dictation plugin's engine (invariant 482,
// dictation-boxes-use-the-local-engine). The recorder is that plugin's own, copied unchanged into
// client/dictation-kit/ (README there): 16 kHz parts, each kept on this device until the host has it, the mic
// ending on its own (a phone locks, a call takes it), a dropped connection or a reload never losing a recording, and
// the phone app's own recorder where there's no web mic. This file is Follow-up's layer over it: which box owns the
// recording, reading it back from the host while it's live (the worker never pushes), Download, the toast when the
// box closed first, and the bar's words in your language. The worker relays each op to the engine's socket
// (server/dictation-engine.ts). Local only: no cloud speech, no network call with audio.
import { Platform } from "react-native";
import { base64ToBytes } from "./dictation-kit/audio";
import { DictationSession, MIC_TAKEN, MIC_WENT_QUIET, type Mic, type SessionDeps, type SessionView } from "./dictation-kit/session";
import type { RecordingSummary } from "./dictation-kit/contracts";
import { MIC_BACKGROUND } from "./dictation-kit/host-mic";
import { canRecord, detectHostRecorder, openMic } from "./dictation-kit/capture";
import { canSaveFiles, hasWebMic, mirror as webMirror, whenOnline, whenPageHides } from "./dictation-kit/web";
import type { EngineRecording } from "../shared/dictation";
import type { TextKey } from "../shared/i18n";
import { textNow } from "./i18n";

// The tsconfig has no DOM lib: the few browser APIs used here are typed at the call.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const g = globalThis as Any;

export type { Mic };
export type OpenMic = (onAudio: (samples: Float32Array, rate: number) => void, onLevel: (level: number) => void, onEnded: (problem: string | null) => void) => Promise<Mic>;
export type Mirror = SessionDeps["mirror"];
export { canRecord, canSaveFiles, detectHostRecorder, hasWebMic, openMic };

export function downloadWav(base64: string, name: string): boolean {
  if (Platform.OS !== "web" || !g.document) return false;
  const url = g.URL.createObjectURL(new g.Blob([base64ToBytes(base64)], { type: "audio/wav" }));
  const link = g.document.createElement("a");
  link.href = url;
  link.download = name;
  g.document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => g.URL.revokeObjectURL(url), 10_000);
  return true;
}

/** The worker's `follow.dictation`, one op at a time. */
export type EngineApi = (input:
  | { op: "start" | "cancel" | "retry" | "inserted" | "get" | "wav"; id: string }
  | { op: "chunk"; id: string; seq: number; pcm: string }
  | { op: "finish"; id: string; total: number }
  | { op: "warm" }) => Promise<{ recording?: EngineRecording | null; seq?: number; wav?: string; name?: string; problem?: string | null }>;

export type Phase = "idle" | "starting" | "recording" | "transcribing" | "failed" | "error";
export type EngineView = {
  phase: Phase;
  /** The box that started it (`owner` of `start`), so only that box draws the bar. */
  owner: string | null;
  id: string | null;
  /** The words so far: live while recording. */
  text: string;
  seconds: number;
  level: number;
  /** Parts not yet transcribed (uploads plus the engine's queue). */
  pending: number;
  /** True once every part is on the host's disk. */
  saved: boolean;
  /** Plain words for "failed" and "error", or a warning while recording (the model couldn't load). */
  message: string | null;
  /** Why the mic stopped on its own (the phone locked, a call took it), in your language; null when you stopped it. */
  ended: string | null;
  /** An upload to the host failed; the parts are kept on this device and go when it answers. */
  offline: boolean;
  /** Some of those parts this device couldn't keep either: keep the page open until the host answers. */
  unsaved: boolean;
};
const IDLE: EngineView = { phase: "idle", owner: null, id: null, text: "", seconds: 0, level: 0, pending: 0, saved: true, message: null, ended: null, offline: false, unsaved: false };

export type EngineDeps = {
  openMic?: OpenMic;
  mirror?: Mirror;
  newId?: () => string;
  /** How often to read the recording back while it's live (the worker never pushes it). */
  pollMs?: number;
  uploadBackoffMs?: (attempt: number) => number;
  /** No audio this long while recording means the mic went quiet for good (a page back from the lock screen). */
  silentAfterMs?: number;
  now?: () => number;
  /** The text is ready but its box is gone: say where it is. */
  orphaned?: (text: string) => void;
};

export function randomId(): string {
  const bytes = new Uint8Array(12);
  g.crypto.getRandomValues(bytes);
  return "fu" + Array.from(bytes, (b: number) => b.toString(16).padStart(2, "0")).join("");
}

/** The recorder's English words, in your language. Anything else (the engine's own error) passes through. */
const WORDS: [string, TextKey][] = [
  [MIC_WENT_QUIET, "app.dictation.micWentQuiet"],
  [MIC_WENT_QUIET.replace(" What you said is kept.", ""), "app.dictation.micWentQuietNothing"],
  [MIC_TAKEN, "app.dictation.micTaken"],
  [MIC_BACKGROUND, "app.dictation.micBackground"],
  ["The engine couldn't transcribe it.", "app.dictation.engineFailed"],
  ["Paseo isn't allowed to use the microphone. Allow it in your system or browser settings, then try again.", "app.dictation.micNotAllowed"],
  ["Paseo isn't allowed to use the microphone. Allow it in Settings, then try again.", "app.dictation.micNotAllowedPhone"],
  ["No microphone was found.", "app.dictation.micNotFound"],
  ["The microphone is busy in another app.", "app.dictation.micBusy"],
  ["Paseo's own dictation is using the microphone. Stop it, then try again.", "app.dictation.micPaseoBusy"],
  ["The microphone didn't start. Another app may be using it.", "app.dictation.micDidntStart"],
  ["This app doesn't give plugins the microphone yet.", "app.dictation.noPluginMic"],
  ["This browser can't use the microphone here. Open Paseo over https, then try again.", "app.dictation.micNeedsHttps"],
  ["The microphone didn't start. Try again, or check that no other app is using it.", "app.dictation.micDidntStartTry"],
];
/** The text key for one of the recorder's English sentences, or null for words it passes through. */
export const engineWordKey = (said: string): TextKey | null => WORDS.find(([english]) => english === said)?.[1] ?? null;
export function engineWords(said: string | null): string | null {
  if (said === null) return null;
  const key = engineWordKey(said);
  return key ? textNow()(key) : said;
}

/** The engine's record as the recorder's summary (the fields it reads; it never looks at the rest). */
function summary(r: EngineRecording | null | undefined, id: string): RecordingSummary {
  if (!r) throw new Error(textNow()("app.dictation.didntStart"));
  return { id: r.id ?? id, createdAt: 0, state: r.state, text: r.text, seconds: 0, pending: r.pending, source: "follow-up", ...(r.error ? { error: r.error } : {}) };
}

/**
 * One dictation at a time for the whole app (there's one mic): the box that starts it owns it. Never loses audio:
 * every part is on this device before it's sent and on the host's disk before it's transcribed; leaving a box
 * mid-recording stops (keeps) rather than cancels; a mic that ends on its own keeps what was said; nothing times out.
 */
export class EngineSession {
  private readonly kit: DictationSession;
  private view: EngineView = IDLE;
  private owner: string | null = null;
  private readonly listeners = new Set<() => void>();
  private poll: ReturnType<typeof setInterval> | null = null;
  /** Recordings whose box was gone when the text came: never marked inserted, so they stay in the plugin's Settings. */
  private readonly orphans = new Set<string>();
  /** Recordings an earlier page left on this device, sent after a reload: announced when their text is ready. */
  private readonly recovered = new Set<string>();
  private recoveredPoll: ReturnType<typeof setInterval> | null = null;
  private hooked = false;
  /** Set by the owning box each render; null once it's gone. */
  api: EngineApi | null = null;
  insert: ((text: string) => void) | null = null;
  /** Any box's way to the host, for what an earlier page left (no box owns those). */
  private hostApi: EngineApi | null = null;

  constructor(private readonly deps: EngineDeps = {}) {
    this.kit = new DictationSession({
      api: {
        start: async ({ id }) => summary((await this.call({ op: "start", id })).recording, id),
        chunk: async ({ id, seq, pcm }) => ({ seq: (await this.call({ op: "chunk", id, seq, pcm })).seq ?? seq }),
        // The live recording's Done, or (any other id) one an earlier page left, sent from this device after a reload.
        finish: async ({ id, total }) => {
          const done = summary((await this.call({ op: "finish", id, total })).recording, id);
          if (id !== this.kit.state.id) this.followRecovered(id);
          return done;
        },
        cancel: async ({ id }) => summary((await this.call({ op: "cancel", id })).recording, id),
        retry: async ({ id }) => summary((await this.call({ op: "retry", id })).recording, id),
        // Only text that reached a box starts the engine's 24 h clock; an orphan stays in the dictation plugin's Settings.
        inserted: async ({ id }) => {
          if (this.orphans.delete(id)) return summary({ id, state: "done", text: "", pending: 0 }, id);
          return summary((await this.call({ op: "inserted", id })).recording, id);
        },
        warm: async () => { const r = await this.call({ op: "warm" }); return { ok: !r.problem, problem: r.problem ?? null }; },
      },
      openMic: (onAudio, onLevel, onEnded) => (this.deps.openMic ?? openMic)(onAudio, onLevel, onEnded),
      mirror: deps.mirror ?? webMirror,
      host: "follow-up",
      insert: text => {
        const insert = this.insert;
        if (insert) { insert(text); return true; }
        const id = this.kit.state.id;
        if (id) this.orphans.add(id);
        this.deps.orphaned?.(text);
        return true;
      },
      newId: deps.newId ?? randomId,
      ...(deps.uploadBackoffMs ? { uploadBackoffMs: deps.uploadBackoffMs } : {}),
      ...(deps.silentAfterMs ? { silentAfterMs: deps.silentAfterMs } : {}),
      ...(deps.now ? { now: deps.now } : {}),
    });
    this.kit.subscribe(() => this.sync());
  }

  get state(): EngineView { return this.view; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  get busy(): boolean { return this.kit.busy; }

  private call: EngineApi = input => {
    const api = this.api ?? this.hostApi;
    return api ? api(input) : Promise.reject(new Error(textNow()("app.dictation.notConnected")));
  };

  /** The recorder's view as the bar reads it; the owner stays until the bar is gone. */
  private sync() {
    const k: SessionView = this.kit.state;
    const phase: Phase = k.phase === "done" ? "idle" : k.phase;
    if (phase === "idle") this.owner = null;
    this.view = {
      phase, owner: this.owner, id: phase === "idle" ? null : k.id, text: k.text, seconds: k.seconds, level: k.level,
      pending: k.pending, saved: k.saved, message: engineWords(k.message), ended: engineWords(k.ended), offline: k.offline, unsaved: k.unsaved,
    };
    if (this.kit.busy && k.id) this.startPolling(k.id); else this.stopPolling();
    for (const listener of this.listeners) listener();
  }

  /** The worker never pushes: read the recording back while it's live and hand it to the recorder. */
  private startPolling(id: string) {
    if (this.poll) return;
    this.poll = setInterval(() => {
      if (this.kit.state.id !== id || !this.kit.busy) { this.stopPolling(); return; }
      void this.call({ op: "get", id }).then(r => { if (r.recording) this.kit.apply(r.recording); }).catch(() => undefined);
    }, this.deps.pollMs ?? 1_000);
  }
  private stopPolling() { if (this.poll) clearInterval(this.poll); this.poll = null; }

  /**
   * A box can reach the host: send whatever an earlier page left on this device (a reload, a crash, a dropped
   * connection), once per page and again whenever the browser is back online. Also hooks the page hiding (a phone's
   * lock screen freezes it), so a live recording is never only in memory.
   */
  connect(api: EngineApi): void {
    const first = !this.hostApi;
    this.hostApi = api;
    if (!this.hooked) {
      this.hooked = true;
      whenPageHides(() => this.kit.persist());
      whenOnline(() => void this.kit.recover());
    }
    if (first) void this.kit.recover();
  }

  /** Sent after a reload: its box is long gone, so its text waits in the dictation plugin's Settings; say so when ready. */
  private followRecovered(id: string) {
    this.recovered.add(id);
    if (this.recoveredPoll) return;
    this.recoveredPoll = setInterval(() => {
      if (!this.recovered.size) { clearInterval(this.recoveredPoll!); this.recoveredPoll = null; return; }
      for (const rid of [...this.recovered]) {
        void this.call({ op: "get", id: rid }).then(r => {
          const rec = r.recording;
          if (rec && rec.state !== "done" && rec.state !== "failed" && rec.state !== "cancelled") return;
          if (!this.recovered.delete(rid)) return;
          // A failed one stays in the plugin's Settings with Retry and Download.
          if (rec?.state === "done" && rec.text.trim()) this.deps.orphaned?.(rec.text.trim());
        }).catch(() => undefined);
      }
    }, (this.deps.pollMs ?? 1_000) * 3);
  }

  async start(owner: string): Promise<void> {
    if (this.busy) return;
    this.owner = owner;
    await this.kit.start();
  }

  /** Done: stop recording; the text goes in the box when the last part is transcribed. Offline, it keeps asking. */
  async stop(): Promise<void> { await this.kit.stop(); }

  /** Esc or ×: drop this one, here and on this device (the engine keeps its audio 24 h). */
  async cancel(): Promise<void> { await this.kit.cancel(); }

  async retry(): Promise<void> { await this.kit.retry(); }

  async download(): Promise<void> {
    const id = this.view.id;
    if (!id) return;
    const file = await this.call({ op: "wav", id });
    if (file.wav) downloadWav(file.wav, file.name ?? `dictation-${id}.wav`);
  }

  /** Close the failed or error bar. A failed recording stays in the dictation plugin's Settings. */
  dismiss(): void { this.kit.dismiss(); }

  /** The owning box went away. Mid-recording that stops (keeps it), never cancels. */
  release(owner: string): void {
    if (this.view.owner !== owner) return;
    this.insert = null;
    if (this.view.phase === "recording") void this.stop();
    else if (this.view.phase === "starting") void this.cancel();
    else if (!this.busy) this.dismiss();
  }

  /** The recording as the engine has it now. */
  apply(r: EngineRecording): void { this.kit.apply(r); }
}
