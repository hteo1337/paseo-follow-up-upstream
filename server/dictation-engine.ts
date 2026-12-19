// The paseo-dictation plugin's engine socket, seen from Follow-up's worker (invariant 482,
// dictation-boxes-use-the-local-engine). Follow-up's boxes record in the app; this relays each part to the one engine
// on this host, so there's one speech model in memory and every part is on disk before it's transcribed. The contract
// is that plugin's docs/socket.md. Local only: a unix socket under PASEO_HOME, never a network call.
import { connect, type Socket } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ENGINE_SOCKET_VERSION, ENGINE_SOURCE, engineRecording, type EngineRecording } from "../shared/dictation";

export const engineSocketPath = (paseoHome: string) => join(paseoHome, "dictation", "engine.sock");

/** The kit's call-plugin answer: "ok" shows a mic; "absent" (not installed, not running, too old) and "unknown" don't. */
export type EngineCheck = { state: "ok" | "absent" | "unknown"; version: number | null };

/** How long `hello` may take before the answer is "unknown". Only the check has a limit: the engine's rule is no timeouts. */
const HELLO_MS = 2_000;
/** A check is cached this long, so every box on screen asks once. An "unknown" is asked again sooner. */
const CHECK_TTL_MS = 60_000;
const UNKNOWN_TTL_MS = 10_000;
/** A connection with nothing in flight closes after this long: no idle socket held for days. */
const IDLE_CLOSE_MS = 5 * 60_000;

/** Errors that mean nobody serves the socket: the plugin isn't installed, is disabled, or its worker is gone. */
const ABSENT_CODES = new Set(["ENOENT", "ECONNREFUSED", "ENOTSOCK", "EACCES"]);

type Pending = { resolve(value: unknown): void; reject(error: Error): void; timer?: ReturnType<typeof setTimeout> };

export class EngineLink {
  private socket: Socket | null = null;
  private opening: Promise<Socket> | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private idle: ReturnType<typeof setTimeout> | null = null;
  private cached: { at: number; check: EngineCheck } | null = null;

  constructor(private readonly path: string, private readonly now: () => number = Date.now) {}

  private open(): Promise<Socket> {
    if (this.socket && !this.socket.destroyed) return Promise.resolve(this.socket);
    this.opening ??= new Promise<Socket>((resolve, reject) => {
      const socket = connect(this.path);
      socket.once("connect", () => {
        this.socket = socket;
        this.opening = null;
        createInterface({ input: socket, crlfDelay: Infinity }).on("line", line => this.onLine(line));
        resolve(socket);
      });
      socket.once("error", error => {
        if (this.socket !== socket) { this.opening = null; reject(error); return; }
        this.drop(error);
      });
      socket.once("close", () => { if (this.socket === socket) this.drop(new Error("The dictation engine closed the connection.")); });
    });
    return this.opening;
  }

  private drop(error: Error) {
    this.socket?.destroy();
    this.socket = null;
    for (const [id, p] of this.pending) { if (p.timer) clearTimeout(p.timer); p.reject(error); this.pending.delete(id); }
  }

  private onLine(line: string) {
    let reply: { id?: unknown; ok?: unknown; result?: unknown; error?: unknown };
    try { reply = JSON.parse(line) as typeof reply; } catch { return; }
    // Event lines (no id) are for `watch`, which this link never asks for: the app polls `get`.
    if (typeof reply.id !== "number") return;
    const p = this.pending.get(reply.id);
    if (!p) return;
    this.pending.delete(reply.id);
    if (p.timer) clearTimeout(p.timer);
    if (reply.ok === true) p.resolve(reply.result);
    else p.reject(new Error(typeof reply.error === "string" ? reply.error : "The dictation engine refused the request."));
    this.armIdle();
  }

  private armIdle() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (this.pending.size === 0) this.close(); }, IDLE_CLOSE_MS);
    (this.idle as { unref?: () => void }).unref?.();
  }

  /** One request. `timeoutMs` only for `hello`; everything else waits as long as the engine takes. */
  async call(op: string, args: Record<string, unknown> = {}, timeoutMs?: number): Promise<unknown> {
    const socket = await this.open();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const p: Pending = { resolve, reject };
      if (timeoutMs) p.timer = setTimeout(() => { this.pending.delete(id); reject(Object.assign(new Error("The dictation engine didn't answer."), { code: "ETIMEDOUT" })); }, timeoutMs);
      this.pending.set(id, p);
      socket.write(`${JSON.stringify({ ...args, id, op })}\n`);
    });
  }

  /** Is the engine there, and new enough? Cached briefly; never throws. */
  async check(fresh = false): Promise<EngineCheck> {
    const at = this.now();
    if (!fresh && this.cached && at - this.cached.at < (this.cached.check.state === "unknown" ? UNKNOWN_TTL_MS : CHECK_TTL_MS)) return this.cached.check;
    let check: EngineCheck;
    try {
      const hello = await this.call("hello", {}, HELLO_MS) as { version?: unknown } | null;
      const version = typeof hello?.version === "number" ? hello.version : null;
      check = { state: version !== null && version >= ENGINE_SOCKET_VERSION ? "ok" : "absent", version };
    } catch (error) {
      const code = (error as { code?: string }).code;
      check = { state: code && ABSENT_CODES.has(code) ? "absent" : "unknown", version: null };
    }
    this.cached = { at, check };
    return check;
  }

  close() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    this.drop(new Error("Follow-up closed its connection to the dictation engine."));
  }
}

export type DictationOp =
  | { op: "start"; id: string }
  | { op: "chunk"; id: string; seq: number; pcm: string }
  | { op: "finish"; id: string; total: number }
  | { op: "cancel" | "retry" | "inserted" | "get" | "wav"; id: string }
  | { op: "warm" };

export type DictationReply = { recording?: EngineRecording | null; seq?: number; wav?: string; name?: string; problem?: string | null };

/** One box op, relayed to the engine socket. */
export async function relayDictation(link: EngineLink, input: DictationOp): Promise<DictationReply> {
  switch (input.op) {
    case "warm": {
      const warm = await link.call("warm") as { problem?: unknown } | null;
      return { problem: typeof warm?.problem === "string" ? warm.problem : null };
    }
    case "start":
      return { recording: engineRecording(await link.call("start", { recording: input.id, source: ENGINE_SOURCE })) };
    case "chunk": {
      const done = await link.call("chunk", { recording: input.id, seq: input.seq, pcm: input.pcm }) as { seq?: unknown } | null;
      return { seq: typeof done?.seq === "number" ? done.seq : input.seq };
    }
    case "finish":
      return { recording: engineRecording(await link.call("finish", { recording: input.id, total: input.total })) };
    case "wav": {
      const file = await link.call("wav", { recording: input.id }) as { wav?: unknown } | null;
      return { wav: typeof file?.wav === "string" ? file.wav : "", name: `dictation-${input.id}.wav` };
    }
    default:
      return { recording: engineRecording(await link.call(input.op, { recording: input.id })) };
  }
}
