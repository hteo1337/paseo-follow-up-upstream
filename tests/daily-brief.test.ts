// The day line (shared/daily-brief.ts): today's meetings on a line, which the daily message draws.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dayLine, type BriefMeetingInput } from "../shared/daily-brief";
import { parseEvents } from "../shared/brief-sources";
import * as contracts from "../shared/contracts";

const TZ = "UTC";
// Tuesday 2026-12-01, 08:42 UTC.
const NOW = Date.parse("2026-12-01T08:42:00Z");
const at = (hhmm: string, day = "2026-12-01") => `${day}T${hhmm}:00Z`;
const meeting = (title: string, from: string, to?: string): BriefMeetingInput => ({ title, start: at(from), end: to ? at(to) : null, url: null });

test("the day line places today's meetings, merges overlaps and finds the open stretches", () => {
  const d = dayLine([meeting("Standup", "09:00", "09:15"), meeting("Pricing review", "10:30", "12:00"), meeting("Pairing", "11:30", "12:30"),
    meeting("Demo", "16:00"), { title: "Tomorrow's sync", start: at("09:00", "2026-12-02"), end: null, url: null }, { title: "Holiday", start: "2026-12-01", url: null }], NOW, TZ);
  assert.deepEqual(d.meetings.map(m => [m.title, m.time]), [["Standup", "09:00"], ["Pricing review", "10:30"], ["Pairing", "11:30"], ["Demo", "16:00"]],
    "another day's meeting and an all-day event are not on today's line");
  assert.equal(d.meetings.at(-1)!.to - d.meetings.at(-1)!.from, 30, "a meeting with no end reads as half an hour");
  assert.deepEqual([d.from, d.to], [8 * 60, 19 * 60]);
  assert.equal(d.now, 8 * 60 + 42);
  assert.deepEqual(d.open, [{ from: 8 * 60, to: 9 * 60 }, { from: 9 * 60 + 15, to: 10 * 60 + 30 }, { from: 12 * 60 + 30, to: 16 * 60 }, { from: 16 * 60 + 30, to: 19 * 60 }],
    "overlapping meetings leave one gap; a gap under an hour isn't open");
  assert.deepEqual(d.longest, { from: 12 * 60 + 30, to: 16 * 60 }, "the line marks the longest stretch still ahead");
  const late = dayLine([meeting("Standup", "09:00", "09:15"), meeting("Review", "14:00", "15:00")], Date.parse("2026-12-01T12:30:00Z"), TZ);
  assert.deepEqual(late.longest, { from: 15 * 60, to: 19 * 60 }, "a stretch already half gone counts from now");
});

test("the window widens for an early or late meeting", () => {
  const d = dayLine([meeting("Early call", "06:30", "07:00"), meeting("Late call", "20:00", "20:45")], NOW, TZ);
  assert.deepEqual([d.from, d.to], [6 * 60, 21 * 60]);
});

test("a calendar reply keeps each meeting's end (JSON and text replies)", () => {
  const json = JSON.stringify({ events: [{ summary: "Standup", start: { dateTime: "2026-12-01T09:00:00Z" }, end: { dateTime: "2026-12-01T09:15:00Z" } }, { summary: "Open", start: { dateTime: "2026-12-01T10:00:00Z" } }] });
  assert.deepEqual(parseEvents(json).map(e => [e.title, e.end ?? null]), [["Standup", "2026-12-01T09:15:00Z"], ["Open", null]]);
  assert.deepEqual(parseEvents("- 10:00–10:30 Standup\n- 14:00 Review").map(e => [e.title, e.start, e.end ?? null]), [["Standup", "10:00", "10:30"], ["Review", "14:00", null]]);
  const d = dayLine(parseEvents("- 10:00–10:30 Standup"), NOW, TZ);
  assert.deepEqual(d.meetings.map(m => [m.from, m.to]), [[600, 630]], "a text reply's times are the developer's own clock");
});

test("the day line reads no source of its own, and follow.daily-brief is gone (daily_brief is daily_message's alias)", async () => {
  const src = await readFile(new URL("../shared/daily-brief.ts", import.meta.url), "utf8");
  assert.ok(!/from "\.\.\/server|mcpproxy|fetch\(|callTool|tools\.call/.test(src), "shared/daily-brief.ts is pure");
  assert.ok(!Object.values(contracts).some(c => (c as { name?: string })?.name === "follow.daily-brief"), "no follow.daily-brief contract");
  const worker = await readFile(new URL("../index.server.ts", import.meta.url), "utf8");
  assert.ok(!worker.includes("dailyBriefRpc"), "no follow.daily-brief handler");
});
