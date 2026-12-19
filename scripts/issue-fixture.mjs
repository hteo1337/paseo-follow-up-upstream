// The Issues view's fake GitHub (docs/prs.md#issues, scripts/shots/issue-triage.mjs): example/app's open issues, every
// string invented. scripts/screenshots.mjs's prsHandle answers the view's search, its id reads and its writes from here.

const H = 3600_000;
const issue = (number, title, author, hoursAgo, o = {}) => ({ number, title, author, hoursAgo, comments: o.comments ?? 0, labels: o.labels ?? [], body: o.body ?? "" });
const BUG = { name: "bug", color: "d73a4a" }; const WEBHOOKS = { name: "webhooks", color: "1d76db" }; const UI = { name: "ui", color: "a2eeef" };
const DOCS = { name: "docs", color: "0075ca" }; const Q = { name: "question", color: "d876e3" }; const PERF = { name: "performance", color: "fbca04" };

export const ISSUES = [
  issue(7418, "Webhook retries hammer the endpoint after a 5xx", "rin-q", 3, { labels: [BUG, WEBHOOKS], comments: 2,
    body: "When an endpoint answers 503, deliveries are retried immediately, about 40 times a minute, until it comes back.\n\n**Steps**\n1. Point a webhook at an endpoint that returns 503\n2. Trigger an event\n3. Watch the delivery log\n\n**Expected:** retries back off.\n\n```\n09:12:01 POST /hooks 503\n09:12:02 POST /hooks 503\n09:12:02 POST /hooks 503\n```" }),
  issue(7417, "Export to CSV drops the last row", "milo-t", 7, { labels: [BUG], comments: 1,
    body: "Exporting the invoices table gives 49 rows when the table shows 50. Happens with any filter." }),
  issue(7416, "Retries on webhook 5xx don't back off", "dana", 20, { labels: [WEBHOOKS], comments: 0,
    body: "Our endpoint was down for a minute and got thousands of identical deliveries. Should use exponential backoff." }),
  issue(7415, "Dark mode: chart tooltips are unreadable", "ava-l", 26, { labels: [UI], comments: 3,
    body: "Tooltip text is near-black on the dark surface. Screenshot attached in the thread." }),
  issue(7414, "Support for Internet Explorer 11", "pat-o", 50, { labels: [Q], comments: 4,
    body: "Our customers still use IE11. Can the dashboard load there?" }),
  issue(7413, "Docs: the API key page links to a 404", "sam-k", 70, { labels: [DOCS],
    body: "The \"Rotate a key\" link on /docs/keys goes to a page that no longer exists." }),
  issue(7412, "Search is slow on accounts with 10k projects", "kai-d", 96, { labels: [PERF], comments: 2,
    body: "Typing in the project search takes ~2 s per keystroke on our biggest account." }),
  issue(7411, "Old v1 importer fails on new export files", "noor-a", 120, { labels: [BUG],
    body: "The v1 importer can't read files made by the current exporter. (v1 was removed in 4.0, so maybe this doesn't matter?)" }),
  issue(7410, "Typo on the billing settings page", "lee-m", 150, { labels: [UI, DOCS], body: "\"Recieve invoices by email\"" }),
  issue(7409, "Add a keyboard shortcut to archive a project", "ava-l", 190, { comments: 1, body: "Something like E on the project list." }),
];

const node = (i, now) => ({
  id: `I_${i.number}`, number: i.number, title: i.title, url: `https://github.com/example/app/issues/${i.number}`, body: i.body,
  createdAt: new Date(now - i.hoursAgo * H).toISOString(), updatedAt: new Date(now - i.hoursAgo * H / 2).toISOString(),
  author: { login: i.author }, labels: { nodes: i.labels }, comments: { totalCount: i.comments }, reactions: { totalCount: 0 },
});

/** Writes the fake took (close, reopen, assign), so a scene can check the decision reached GitHub. */
export const WRITES = [];
const closed = new Set(); const assigned = new Set();

/** prsHandle's hook: the view's GraphQL, or undefined for anything else. */
export function issueTriageReply(body, now = Date.now()) {
  const q = body?.query ?? ""; const vars = body?.variables ?? {};
  if (/query IssueTriage\b/.test(q)) {
    const open = ISSUES.filter(i => !closed.has(i.number) && !assigned.has(i.number));
    return { status: 200, body: { data: { viewer: { login: "fixture-kai" }, search: { issueCount: open.length, nodes: open.map(i => node(i, now)) } } } };
  }
  if (/query IssueId\b/.test(q)) {
    const i = ISSUES.find(x => x.number === Number(/issue\(number: (\d+)\)/.exec(q)?.[1]));
    return { status: 200, body: { data: { viewer: { id: "U_kai", login: "fixture-kai" }, repository: { issue: i ? { id: `I_${i.number}`, state: closed.has(i.number) ? "CLOSED" : "OPEN" } : null } } } };
  }
  const n = Number(String(vars.id ?? "").replace(/^I_/, ""));
  if (/mutation CloseIssue\b/.test(q)) { closed.add(n); WRITES.push({ close: n, reason: /stateReason: (\w+)/.exec(q)?.[1], dup: vars.dup ?? null }); return { status: 200, body: { data: { closeIssue: { issue: { number: n, state: "CLOSED" } } } } }; }
  if (/mutation ReopenIssue\b/.test(q)) { closed.delete(n); WRITES.push({ reopen: n }); return { status: 200, body: { data: { reopenIssue: { issue: { number: n, state: "OPEN" } } } } }; }
  if (/mutation Assign\b/.test(q)) { assigned.add(n); WRITES.push({ assign: n }); return { status: 200, body: { data: { addAssigneesToAssignable: { clientMutationId: null } } } }; }
  if (/mutation Unassign\b/.test(q)) { assigned.delete(n); WRITES.push({ unassign: n }); return { status: 200, body: { data: { removeAssigneesFromAssignable: { clientMutationId: null } } } }; }
  return undefined;
}
