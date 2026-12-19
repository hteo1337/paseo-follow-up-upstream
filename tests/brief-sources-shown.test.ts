// Invariant 472 (`the-brief-shows-its-sources-and-evidence`): today's brief names the sources it was built from, each
// in the state its read ended in; the Assistant's header row says which sources are live now, on one line; and every
// item carries its evidence, opened in one click. Every string and number here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyMessage, type MessageInput } from "../shared/daily-message";
import { briefSources, GITHUB_SOURCE, PASEO_SOURCE, type BriefSource, type Upstream } from "../shared/brief-sources";
import { briefReads, connectInFooter, liveLine, liveState, sourceFace, stripFit, stripLabel } from "../shared/source-display";
import { parseSlackSearch } from "../server/ranker";
import type { SinceLine } from "../shared/brief-since";
import type { NobodyNeed } from "../shared/nobody";

const TZ = "UTC";
const NOW = Date.parse("2026-03-03T09:02:00Z");
const base = (patch: Partial<MessageInput> = {}): MessageInput => ({ now: NOW, timeZone: TZ, trigger: "morning", linear: [], merged: [], reviews: [], cleared: { line: null, titles: [] }, needs: [], others: [], nobody: [], meetings: null, asks: [], chatLabel: "Slack", sources: [], readAt: null, ...patch });
const nobody = (key: string): NobodyNeed => ({ key, title: "Webhook retries drop events", url: `https://linear.example/${key}`, due: null, raisedTo: 1, at: "2026-03-03T06:00:00Z", reasons: [] }) as NobodyNeed;
const up = (name: string, patch: Partial<Upstream> = {}): Upstream => ({ name, enabled: true, connected: true, quarantined: false, oauth: false, authenticated: false, action: null, summary: null, tools: 4, host: "mcpproxy", ...patch }) as Upstream;

// ---- the face: one look for a source wherever it is named ----

test("a known product is named by its server, never by a list of instances", () => {
  assert.deepEqual(sourceFace({ id: "mcp:team-slack", label: "Chat", server: "team-slack", recipe: "chat" }).brand, "slack");
  assert.deepEqual(sourceFace({ id: GITHUB_SOURCE, label: "GitHub", server: null, recipe: null }).brand, "github");
  const plain = sourceFace({ id: "mcp:acme-notes", label: "acme-notes", server: "acme-notes", recipe: "doc" });
  assert.equal(plain.brand, null);
  assert.equal(plain.icon, "FileText");
});

// ---- live: the server's own health, beside the brief's on ----

test("a source off in the brief whose server is fine is still live for the Assistant", () => {
  const rows = briefSources({ upstreams: [up("acme-tracker"), up("acme-chat", { connected: false, summary: "connection refused" }), up("acme-cal", { oauth: true, action: "login" })],
    matched: [{ server: "acme-tracker", recipe: "linear", readTools: 3 }, { server: "acme-chat", recipe: "chat", readTools: 2 }, { server: "acme-cal", recipe: "calendar", readTools: 1 }] as never,
    on: { "mcp:acme-tracker": false }, reads: {}, github: { accounts: 1 } });
  const by = (id: string) => rows.find(r => r.id === id)!;
  assert.equal(by("mcp:acme-tracker").health, "off");
  assert.equal(by("mcp:acme-tracker").live, "ok");
  assert.equal(liveState(by("mcp:acme-tracker")), "ok");
  assert.equal(liveState(by("mcp:acme-chat")), "failed");
  assert.equal(liveState(by("mcp:acme-cal")), "sign-in");
  assert.equal(liveState(by(GITHUB_SOURCE)), "ok");
});

test("a server mcpproxy turned off is off for the Assistant too", () => {
  const rows = briefSources({ upstreams: [up("acme-tracker", { enabled: false })], matched: [{ server: "acme-tracker", recipe: "linear", readTools: 3 }] as never, on: {}, reads: {}, github: { accounts: 1 } });
  assert.equal(liveState(rows.find(r => r.id === "mcp:acme-tracker")!), "off");
});

// ---- reads: what today's brief did with each source ----

const row = (id: string, patch: Partial<BriefSource> = {}): BriefSource => ({ id, kind: "recipe", recipe: "chat", label: "Chat", server: id.replace(/^mcp:/, ""), via: "mcpproxy", adds: "Asks", cost: null, on: true, canToggle: true, health: "ok", detail: null, command: null, readAt: "2026-03-03T09:00:00Z", readTools: 2, ...patch });

test("the brief's reads are its sources that are on, each in the state its read ended in; Paseo is never one", () => {
  const reads = briefReads([
    row("mcp:acme-chat"),
    row("mcp:acme-cal", { recipe: "calendar", label: "Calendar", health: "sign-in", detail: "Needs a sign-in." }),
    row("mcp:acme-tracker", { recipe: "linear", label: "Linear", health: "failed", detail: "didn't answer (HTTP 504)" }),
    row("mcp:acme-docs", { recipe: "doc", label: "Docs", on: false, health: "off" }),
    row("mcp:acme-mail", { recipe: "mail", label: "Mail", readAt: null }),
    row(GITHUB_SOURCE, { kind: "builtin", recipe: null, label: "GitHub", server: null }),
    row(PASEO_SOURCE, { kind: "builtin", recipe: null, label: "Paseo", server: null }),
  ]);
  assert.deepEqual(reads.map(r => [r.id, r.state]), [["mcp:acme-chat", "read"], ["mcp:acme-cal", "sign-in"], ["mcp:acme-tracker", "failed"], ["mcp:acme-mail", "skipped"], [GITHUB_SOURCE, "read"]]);
  assert.equal(reads.find(r => r.id === "mcp:acme-tracker")!.detail, "didn't answer (HTTP 504)");
});

test("a read that failed in this build overrides the row's last state", () => {
  const reads = briefReads([row("mcp:acme-chat"), row(GITHUB_SOURCE, { kind: "builtin", recipe: null, label: "GitHub", server: null })], { [GITHUB_SOURCE]: "GitHub didn't answer (HTTP 502)" });
  assert.deepEqual(reads.map(r => r.state), ["read", "failed"]);
  assert.equal(reads[1].detail, "GitHub didn't answer (HTTP 502)");
});

test("a message carries its reads, and an old message without them still reads", () => {
  const reads = briefReads([row("mcp:acme-chat")]);
  assert.deepEqual(buildDailyMessage(base({ reads })).reads, reads);
  assert.equal(buildDailyMessage(base()).reads, undefined);
});

// ---- evidence: every item says what it's based on, one click away ----

const sinceLine = (id: string, url: string | null): SinceLine => ({ id, icon: "ArrowUp", warn: true, head: `${id} raised Low → High`, meta: null, sub: "Export fails", source: id, workspace: null, url });

test("every item that names an outside thing carries it as evidence: its source, its name, its link and when", () => {
  const m = buildDailyMessage(base({
    linear: [sinceLine("ACME-205", "https://linear.example/ACME-205")],
    merged: [{ title: "Retry webhooks", number: 41, repo: "example/api", url: "https://git.example/example/api/pull/41", at: "2026-03-02T17:40:00Z" }],
    reviews: [{ title: "Webhook signing", number: 219, repo: "example/api", url: "https://git.example/example/api/pull/219", author: "Lee" }],
    nobody: [nobody("ACME-431")],
    asks: [{ id: "chat:c1", kind: "chat", title: "Take the retry bug", who: "Dana asked you in DM", quote: "take the retry bug", url: "https://chat.example/c1", source: "https://chat.example/c1", workspace: null, at: "2026-03-03T08:12:00Z" }],
  }));
  const since = m.since.find(l => l.id === "linear:ACME-205")!;
  assert.deepEqual(since.evidence, [{ source: { label: "Linear", recipe: "linear" }, label: "ACME-205", url: "https://linear.example/ACME-205", at: null }]);
  const merged = m.since.find(l => l.id === "merged")!;
  assert.deepEqual(merged.evidence, [{ source: { label: "GitHub", recipe: null }, label: "example/api#41", url: "https://git.example/example/api/pull/41", at: "2026-03-02T17:40:00Z" }]);
  const review = m.tasks.find(t => t.id.startsWith("review:"))!;
  assert.equal(review.evidence![0].label, "example/api#219");
  assert.equal(review.evidence![0].url, "https://git.example/example/api/pull/219");
  const ask = m.actions!.find(a => a.kind === "chat")!;
  assert.deepEqual(ask.evidence, [{ source: { label: "Slack", recipe: "chat" }, label: "Dana in DM", url: "https://chat.example/c1", at: "2026-03-03T08:12:00Z" }]);
  const issue = m.actions!.find(a => a.kind === "issue")!;
  assert.deepEqual(issue.evidence, [{ source: { label: "Linear", recipe: "linear" }, label: "ACME-431", url: "https://linear.example/ACME-431", at: "2026-03-03T06:00:00Z" }]);
});

test("evidence without a link is never drawn as a dead link: a line with nothing to open carries none", () => {
  const m = buildDailyMessage(base({ linear: [sinceLine("ACME-206", null)], cleared: { line: "2 cleared on their own", titles: ["a", "b"] } }));
  assert.deepEqual(m.since.find(l => l.id === "linear:ACME-206")!.evidence, []);
  assert.deepEqual(m.since.find(l => l.id === "cleared")!.evidence, []);
});

test("a chat search result's permalink becomes the ask's link, and leaves its text", () => {
  const text = "1. DM, acme - Dana: can you take the retry bug before Thu? https://acme.slack.example/archives/D01/p1700000000000100 2026-03-03 08:12";
  const [m] = parseSlackSearch(text, null);
  assert.equal(m.url, "https://acme.slack.example/archives/D01/p1700000000000100");
  assert.equal(m.text, "can you take the retry bug before Thu?");
  assert.equal(parseSlackSearch("1. DM, acme - Dana: just text 2026-03-03 08:12", null)[0].url ?? null, null);
});

// ---- the header row: one line, its label, and Connect once ----

test("the header row stays on one line: names while they fit, logos only when they don't, then a count", () => {
  const names = ["Linear", "Slack", "Google Calendar", "GitHub", "Notion", "acme-notes"];
  assert.deepEqual(stripFit({ names, width: 1400, compact: false, label: "The Assistant reads" }), { names: true, shown: 6 });
  assert.deepEqual(stripFit({ names, width: 560, compact: false, label: "The Assistant reads" }), { names: false, shown: 6 });
  // Phones: the label moves to the status line, so the row is marks only and six fit.
  assert.deepEqual(stripFit({ names, width: 358, compact: true, label: null }), { names: false, shown: 6 });
  const ten = stripFit({ names: [...names, "a", "b", "c", "d"], width: 358, compact: true, label: null });
  assert.ok(ten.shown >= 5 && ten.shown < 10, `phone shows ${ten.shown} of 10`);
  // Every width keeps at least one chip and the count.
  assert.deepEqual(stripFit({ names, width: 120, compact: true, label: "Sources" }), { names: false, shown: 1 });
  assert.deepEqual(stripFit({ names: [], width: 400, compact: false, label: "Sources" }), { names: true, shown: 0 });
});

test("the label says the Assistant only while it is on", () => {
  assert.equal(stripLabel(true), "The Assistant reads");
  assert.equal(stripLabel(false), "Sources");
});

test("Connect shows once: in the header row while it shows, in the brief's footer only without it", () => {
  assert.equal(connectInFooter({ rowShown: true, connected: 0 }), false);
  assert.equal(connectInFooter({ rowShown: false, connected: 0 }), true);
  assert.equal(connectInFooter({ rowShown: false, connected: 3 }), false);
});

test("the status line says what isn't live, once per source", () => {
  assert.deepEqual(liveLine([{ name: "Linear", state: "ok" }, { name: "Slack", state: "ok" }]), { tone: "muted", text: "All 2 live" });
  assert.deepEqual(liveLine([{ name: "Linear", state: "ok" }, { name: "Slack", state: "failed" }, { name: "Google Calendar", state: "sign-in" }]), { tone: "danger", text: "Slack isn't answering · Google Calendar needs a sign-in" });
  assert.deepEqual(liveLine([]), { tone: "muted", text: "Nothing connected" });
});
