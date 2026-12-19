// The day line (docs/morning-brief.md#the-day-line): today's meetings on one line, which the daily message draws. Nothing here reads anything: the meetings are the ones the morning read
// already fetched (ranker.json `calendar`, the-brief-has-one-timer).
import { zoned } from "./linear-queue";

/** A meeting as the morning read kept it: an ISO start (or "HH:MM" from a text reply), maybe an end. */
export type BriefMeetingInput = { title: string; start: string | null; end?: string | null; url: string | null };

/** One meeting on the day line, in minutes from the developer's midnight. */
export type DayMeeting = { title: string; url: string | null; from: number; to: number; time: string };
export type DayLine = {
  /** The line's window, in minutes from midnight: 08:00 – 19:00, wider when a meeting falls outside. */
  from: number; to: number;
  /** Minutes from midnight right now, when now falls inside the window (where the line draws it). */
  now: number | null;
  meetings: DayMeeting[];
  /** Open stretches of an hour or more inside the window. */
  open: { from: number; to: number }[];
  /** The longest open stretch still ahead (from now on), the one the line marks; null: none left. */
  longest: { from: number; to: number } | null;
};

const DAY_FROM = 8 * 60, DAY_TO = 19 * 60;
/** A meeting with no end reads as half an hour. */
const DEFAULT_LENGTH = 30;
/** A gap this long or longer is an open stretch. */
const OPEN_MIN = 60;

export const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** A time as minutes from the developer's midnight on `today`; null when it's another day or all day. */
function minutesOf(value: string | null | undefined, today: string, timeZone: string): number | null {
  if (!value) return null;
  const hhmm = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (hhmm) return Number(hhmm[1]) * 60 + Number(hhmm[2]);
  if (!value.includes("T")) return null; // a date alone: an all-day event, not a meeting on the line
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  const z = zoned(ms, timeZone);
  return z.day === today ? z.hour * 60 + z.minute : null;
}

/** Today's meetings on one line, with its open stretches and three columns. Pure: `now` and the zone decide "today". */
export function dayLine(events: readonly BriefMeetingInput[], now: number, timeZone: string): DayLine {
  const z = zoned(now, timeZone);
  const meetings: DayMeeting[] = [];
  for (const e of events) {
    const from = minutesOf(e.start, z.day, timeZone);
    if (from === null) continue;
    const end = minutesOf(e.end ?? null, z.day, timeZone);
    const to = end !== null && end > from ? end : Math.min(from + DEFAULT_LENGTH, 24 * 60);
    meetings.push({ title: e.title, url: e.url, from, to, time: clock(from) });
  }
  meetings.sort((a, b) => a.from - b.from || a.to - b.to);
  const from = Math.min(DAY_FROM, ...meetings.map(m => Math.floor(m.from / 60) * 60));
  const to = Math.max(DAY_TO, ...meetings.map(m => Math.ceil(m.to / 60) * 60));
  // Busy time merged, so two overlapping meetings leave one gap, not a negative one.
  const busy: { from: number; to: number }[] = [];
  for (const m of meetings) {
    const last = busy.at(-1);
    if (last && m.from <= last.to) last.to = Math.max(last.to, m.to); else busy.push({ from: m.from, to: m.to });
  }
  const open: { from: number; to: number }[] = [];
  let cursor = from;
  for (const b of [...busy, { from: to, to }]) {
    if (b.from - cursor >= OPEN_MIN) open.push({ from: cursor, to: b.from });
    cursor = Math.max(cursor, b.to);
  }
  const nowMin = z.hour * 60 + z.minute;
  const ahead = open.map(o => ({ from: Math.max(o.from, nowMin), to: o.to })).filter(o => o.to - o.from >= OPEN_MIN);
  const longest = [...ahead].sort((a, b) => (b.to - b.from) - (a.to - a.from) || a.from - b.from)[0] ?? null;
  return { from, to, now: nowMin >= from && nowMin <= to ? nowMin : null, meetings, open, longest };
}
