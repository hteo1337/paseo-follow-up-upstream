import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { TgMessage, TgUpdate, TgUser } from "../../server/telegram-api";

/**
 * A local fake of the Telegram Bot API (docs/channels.md#tests): `/bot<token>/<method>` on 127.0.0.1, enough of
 * getMe, getUpdates (a real long poll that answers early when an update is pushed) and sendMessage. Tests never call
 * the real API. Every string here is invented.
 */
export type FakeCall = { method: string; token: string; body: Record<string, unknown> };

export type FakeTelegram = {
  base: string;
  token: string;
  bot: TgUser;
  calls: FakeCall[];
  sent: (TgMessage & { text: string; options?: Record<string, unknown> })[];
  /** Every setMessageReaction, in order (`emoji` null when cleared). */
  reactions: { chatId: number; messageId: number; emoji: string | null }[];
  /** Queue an update; an open getUpdates answers at once. */
  push(update: Omit<TgUpdate, "update_id"> & { update_id?: number }): TgUpdate;
  /** The next `count` calls to `method` answer with this status and description. */
  fail(method: string, status: number, description: string, count?: number, extra?: Record<string, unknown>): void;
  /** Serve a file through getFile and /file/bot<token>/<path>, sent in `piece`-byte writes. Returns its file_id. */
  addFile(bytes: Uint8Array, piece?: number): string;
  /** Requests currently held open by getUpdates. */
  open(): number;
  close(): Promise<void>;
};

export async function fakeTelegram({ token = "4242:fake-token-for-the-tests-only-abcdef", bot = { id: 4242, is_bot: true, first_name: "Acme Assistant", username: "acme_assistant_bot" } as TgUser, alsoTokens = [] as string[] } = {}): Promise<FakeTelegram> {
  const calls: FakeCall[] = [];
  const sent: (TgMessage & { text: string; options?: Record<string, unknown> })[] = [];
  const updates: TgUpdate[] = [];
  const failures: { method: string; status: number; description: string; count: number; extra?: Record<string, unknown> }[] = [];
  const waiters = new Set<() => void>();
  let nextUpdate = 1000;
  let nextMessage = 1;
  let held = 0;
  const files = new Map<string, { bytes: Uint8Array; piece: number }>();
  const reactions: { chatId: number; messageId: number; emoji: string | null }[] = [];

  const body = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString("utf8");
    try { return text ? JSON.parse(text) : {}; } catch { return {}; }
  };

  const server: Server = createServer(async (req, res) => {
    const send = (status: number, payload: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(payload)); };
    const file = /^\/file\/bot([^/]+)\/(.+)$/.exec(req.url ?? "");
    if (file) {
      const served = files.get(decodeURIComponent(file[2]));
      calls.push({ method: "file", token: file[1], body: { path: file[2] } });
      if (file[1] !== token || !served) return send(404, { ok: false, error_code: 404, description: "Not Found" });
      res.writeHead(200, { "content-type": "application/octet-stream" });
      for (let i = 0; i < served.bytes.length; i += served.piece) {
        if (!res.write(served.bytes.subarray(i, i + served.piece))) await new Promise(r => res.once("drain", r));
      }
      return res.end();
    }
    const match = /^\/bot([^/]+)\/(\w+)$/.exec(req.url ?? "");
    if (!match) return send(404, { ok: false, error_code: 404, description: "Not Found" });
    const [, given, method] = match;
    const args = await body(req);
    calls.push({ method, token: given, body: args });
    if (given !== token && !alsoTokens.includes(given)) return send(401, { ok: false, error_code: 401, description: "Unauthorized" });
    const failure = failures.find(f => f.method === method && f.count > 0);
    if (failure) { failure.count--; return send(failure.status, { ok: false, error_code: failure.status, description: failure.description, ...(failure.extra ?? {}) }); }
    switch (method) {
      case "getMe": return send(200, { ok: true, result: bot });
      case "getUpdates": {
        const offset = typeof args.offset === "number" ? args.offset : 0;
        // Telegram forgets updates below the offset once a request confirms them.
        while (updates.length && updates[0].update_id < offset) updates.shift();
        if (!updates.length && Number(args.timeout) > 0) {
          held++;
          await new Promise<void>(resolve => {
            const done = () => { clearTimeout(timer); waiters.delete(done); resolve(); };
            const timer = setTimeout(done, Number(args.timeout) * 1000);
            waiters.add(done);
            req.on("close", done);
          });
          held--;
        }
        if (res.destroyed) return;
        return send(200, { ok: true, result: updates.filter(u => u.update_id >= offset) });
      }
      case "sendMessage": {
        const { chat_id, text, ...options } = args;
        // As strict as Telegram: an empty text or one over 4096 characters (after entities) is refused.
        if (!String(text ?? "").trim()) return send(400, { ok: false, error_code: 400, description: "Bad Request: message text is empty" });
        if (String(text).replace(/<[^>]*>/g, "").length > 4096) return send(400, { ok: false, error_code: 400, description: "Bad Request: message is too long" });
        const message = { message_id: nextMessage++, date: 1_700_000_000, chat: { id: Number(chat_id), type: "private" as const }, from: bot, text: String(text ?? ""), options };
        sent.push(message);
        return send(200, { ok: true, result: message });
      }
      case "setMessageReaction": {
        reactions.push({ chatId: Number(args.chat_id), messageId: Number(args.message_id), emoji: (args.reaction as { emoji?: string }[] | undefined)?.[0]?.emoji ?? null });
        return send(200, { ok: true, result: true });
      }
      case "answerCallbackQuery": return send(200, { ok: true, result: true });
      case "getFile": {
        const path = `voice/${String(args.file_id)}.oga`;
        const served = files.get(path);
        if (!served) return send(400, { ok: false, error_code: 400, description: "Bad Request: invalid file_id" });
        return send(200, { ok: true, result: { file_id: args.file_id, file_unique_id: `u${args.file_id}`, file_size: served.bytes.length, file_path: path } });
      }
      default: return send(404, { ok: false, error_code: 404, description: `Not Found: method ${method}` });
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    base: `http://127.0.0.1:${port}`, token, bot, calls, sent, reactions,
    push(update) {
      const full = { ...update, update_id: update.update_id ?? nextUpdate++ } as TgUpdate;
      updates.push(full);
      for (const wake of [...waiters]) wake();
      return full;
    },
    fail(method, status, description, count = 1, extra) { failures.push({ method, status, description, count, extra }); },
    addFile(bytes, piece = 4096) { const id = `file${files.size + 1}`; files.set(`voice/${id}.oga`, { bytes, piece }); return id; },
    open: () => held,
    async close() { for (const wake of [...waiters]) wake(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); },
  };
}
