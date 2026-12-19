/**
 * A streaming Ogg demuxer for Opus voice notes (RFC 3533 pages, RFC 7845 Opus mapping), so Follow-up's one audio
 * dependency is the MIT `opus-decoder` alone (docs/channels.md#voice-notes). Bytes go in as they download; whole Opus
 * packets come out. It holds at most one page (under 64 KB) of unparsed bytes, checks each page's CRC, follows the
 * first logical stream only, and reads the OpusHead (channels, pre-skip, mapping family) before any audio.
 */

export type OpusHead = { channels: number; preSkip: number; inputRate: number; mappingFamily: number };

/** Bytes that aren't a readable Ogg/Opus stream. */
export class OggError extends Error {
  constructor(message: string) { super(message); this.name = "OggError"; }
}

const TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) { let r = i << 24; for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; TABLE[i] = r >>> 0; }
function crc(page: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < page.length; i++) c = ((c << 8) ^ TABLE[((c >>> 24) ^ (i >= 22 && i < 26 ? 0 : page[i])) & 0xff]) >>> 0;
  return c;
}
const MAX_PAGE = 27 + 255 + 255 * 255;
/** A packet longer than this isn't a voice note's (Opus caps a packet at 120 ms of audio, a few KB). */
const MAX_PACKET = 64 * 1024;

export class OggOpusDemuxer {
  private buffer: Uint8Array = new Uint8Array(0);
  private serial: number | null = null;
  private partial: Uint8Array[] = [];
  private packets = 0;
  head: OpusHead | null = null;

  /** Feed bytes; get the audio packets they complete (OpusHead and OpusTags are consumed here). */
  *push(bytes: Uint8Array): Generator<Uint8Array> {
    this.buffer = this.buffer.length ? concat(this.buffer, bytes) : bytes;
    for (;;) {
      const page = this.nextPage();
      if (!page) return;
      yield* this.packetsOf(page);
    }
  }

  /** The end of the file: what's left must be nothing. */
  end(): void {
    if (this.buffer.length) throw new OggError("the file ends in the middle of a page");
    if (!this.head) throw new OggError("no Opus header");
  }

  private nextPage(): Uint8Array | null {
    const b = this.buffer;
    if (b.length < 27) return null;
    if (b[0] !== 0x4f || b[1] !== 0x67 || b[2] !== 0x67 || b[3] !== 0x53) throw new OggError("not an Ogg file");
    if (b[4] !== 0) throw new OggError("an unknown Ogg version");
    const segments = b[26];
    if (b.length < 27 + segments) return null;
    let size = 27 + segments;
    for (let i = 0; i < segments; i++) size += b[27 + i];
    if (size > MAX_PAGE) throw new OggError("a page too large");
    if (b.length < size) return null;
    const page = b.subarray(0, size);
    const view = new DataView(page.buffer, page.byteOffset, page.byteLength);
    if (crc(page) !== view.getUint32(22, true)) throw new OggError("a damaged page");
    this.buffer = b.subarray(size);
    return page;
  }

  private *packetsOf(page: Uint8Array): Generator<Uint8Array> {
    const view = new DataView(page.buffer, page.byteOffset, page.byteLength);
    const serial = view.getUint32(14, true);
    if (this.serial === null) {
      if (!(page[5] & 2)) throw new OggError("the stream doesn't start with a first page");
      this.serial = serial;
    }
    if (serial !== this.serial) return; // another logical stream: not a voice note's
    const segments = page[26];
    let at = 27 + segments;
    for (let i = 0; i < segments; i++) {
      const lace = page[27 + i];
      this.partial.push(page.subarray(at, at + lace));
      at += lace;
      if (this.partial.reduce((n, p) => n + p.length, 0) > MAX_PACKET) throw new OggError("a packet too large");
      if (lace === 255) continue; // the packet goes on (on this page or the next)
      const packet = this.partial.length === 1 ? this.partial[0] : concat(...this.partial);
      this.partial = [];
      const n = this.packets++;
      if (n === 0) { this.head = opusHead(packet); continue; }
      if (n === 1) { if (!startsWith(packet, "OpusTags")) throw new OggError("no OpusTags"); continue; }
      yield packet.slice(); // its own copy: the page buffer is let go
    }
  }
}

function opusHead(packet: Uint8Array): OpusHead {
  if (packet.length < 19 || !startsWith(packet, "OpusHead")) throw new OggError("not an Opus stream");
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  if ((packet[8] & 0xf0) !== 0) throw new OggError("an unknown Opus version");
  const head = { channels: packet[9], preSkip: view.getUint16(10, true), inputRate: view.getUint32(12, true), mappingFamily: packet[18] };
  if (!head.channels) throw new OggError("no channels");
  return head;
}

const startsWith = (b: Uint8Array, text: string) => b.length >= text.length && [...text].every((c, i) => b[i] === c.charCodeAt(0));

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
