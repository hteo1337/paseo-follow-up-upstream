/**
 * The turn-end checks, decided once for every provider (one-turn-end-decision): the sync reminder after a turn that
 * changed something, the needs_you nudge after one too, and the due tasks. Two triggers run this one function: Claude Code's and
 * Codex's Stop hook (server/agent-hook.mjs, in the turn, free), and Paseo's turn-end event for every other provider
 * (server/turn-end.ts, one queued message). They differ only in what each can see, passed in as facts.
 *
 * Plain JS that imports only ./agent-text.mjs, so scripts/build.mjs can inline it into the hook (types:
 * turn-checks.d.mts). Internal helpers carry a `tc` prefix so the inlined copy can't collide with the file it lands in.
 */
import { dueHeader, named, restartToolsLine, ownerDueHeader, nudgeReasonFor, stillOpenLine, stopReason, syncBookkeeping, syncCall, turnEndPrefix } from "./agent-text.mjs";

const tcRecord = v => typeof v === "object" && v !== null && !Array.isArray(v);
const tcAsks = v => tcRecord(v) && typeof v.question === "string" && v.question.trim().length > 0 && Array.isArray(v.options) && v.options.length > 0;
/**
 * Another tool's ask to the developer (other-ask-tool-counts-as-asked): a question with choices, `{question, options[]}`
 * or `{questions: [{question, options[]}, …]}`, told by shape, never by tool name. A bare `question` with no choices is
 * a lookup (a docs or code search), not an ask.
 */
/**
 * A tool that only reads or loads tool schemas: calling it changes nothing, so it doesn't make a turn "changed"
 * (sync-only-after-a-changing-turn). A closed list: any other tool, Codex's code-mode exec included, counts as a change.
 */
export const READ_ONLY_TOOL = /^(ToolSearch|Read|Grep|Glob|LS|WebFetch|WebSearch|view_image)$/;
/**
 * Shell tools, by provider: Claude's Bash, Codex's shell and exec_command. Their call is judged by its command
 * (`readOnlyCommand`); typing into a running process (write_stdin) never is.
 */
const TC_SHELL = /^(bash|shell|exec_command|local_shell|shell_command)$/i;
/** Commands that only read, whatever their arguments, unless a flag below says otherwise. */
const TC_READERS = new Set(["cat", "head", "tail", "grep", "egrep", "fgrep", "rg", "ls", "wc", "find", "sed", "sort", "uniq", "cut", "tr", "jq", "diff", "stat", "file", "pwd", "echo", "printf", "which", "du", "df", "tree", "basename", "dirname", "realpath", "readlink", "date", "true", "nl", "column", "cd", "less", "more", "test", "["]);
/** Per command, what makes it write: find's actions, sed's in-place edit, sort's output file. */
const TC_WRITES = { find: /^-(?:exec|execdir|ok|okdir|delete|fprint\w*|fls)$/, sed: /^(?:-i\S*|--in-place\S*)$/, sort: /^(?:-o\S*|--output\S*)$/ };
const TC_GIT_READS = new Set(["log", "show", "diff", "status", "blame", "grep", "rev-parse", "ls-files", "ls-tree", "cat-file", "describe", "shortlog", "merge-base", "rev-list", "show-ref", "whatchanged"]);
const TC_GH_READS = /^(?:view|list|search|status|diff|checks)$/;
/** One segment of a command line (no pipes or chains left in it, quoted text removed): whether it only reads. */
function tcReads(segment) {
  const words = segment.trim().split(/\s+/).filter(Boolean);
  while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift();
  if (words[0] === "timeout" && /^\d+[smh]?$/.test(words[1] ?? "")) words.splice(0, 2);
  const [cmd, ...rest] = words;
  if (!cmd) return true;
  if (cmd === "git") {
    let i = 0; while (rest[i] === "-C" || rest[i] === "-c" || rest[i] === "--no-pager") i += rest[i] === "--no-pager" ? 1 : 2;
    const sub = rest[i]; const args = rest.slice(i + 1);
    if (TC_GIT_READS.has(sub)) return true;
    // `git branch` lists only with no name: a bare word creates one, -d/-m/-c change them.
    if (sub === "branch") return args.every(a => /^(?:-a|-r|-v|-vv|--all|--remotes|--list|--show-current|--merged|--no-merged|--contains|--sort=\S+|--format=\S+)$/.test(a));
    if (sub === "remote") return args.length === 0 || (args.length === 1 && args[0] === "-v");
    if (sub === "stash" || sub === "worktree" || sub === "tag") return args[0] === "list" || (sub === "tag" && args.length === 0);
    return false;
  }
  if (cmd === "gh") {
    const flagless = rest.filter(a => !a.startsWith("-"));
    if (flagless[0] === "search") return true;
    if (flagless[0] === "api") {
      // A GET only: no other method, and no field or input (either turns gh api into a POST).
      for (let i = 0; i < rest.length; i++) {
        const m = /^(?:-X|--method=?)(.*)$/.exec(rest[i]);
        if (m && (m[1] || rest[++i] || "").toUpperCase() !== "GET") return false;
        if (!m && /^(?:-f|-F|--field|--raw-field|--input)(?:=|$)/.test(rest[i])) return false;
      }
      return true;
    }
    return TC_GH_READS.test(flagless[1] ?? "");
  }
  if (cmd === "uniq") return rest.filter(a => !a.startsWith("-")).length <= 1;
  if (!TC_READERS.has(cmd)) return false;
  const writes = TC_WRITES[cmd];
  return !writes || !rest.some(a => writes.test(a));
}
/**
 * Whether a shell command only reads (a-read-only-shell-call-changes-nothing, invariant 420): every segment of its
 * pipes and chains is a known reader, and nothing in it writes or runs other code (a redirect to a file, a here-doc,
 * a command or process substitution). Anything not known for sure is a change.
 */
export function readOnlyCommand(command) {
  if (typeof command !== "string" || !command.trim() || command.length > 4000) return false;
  if (/`|\$\(|<\(|>\(|<<|\bxargs\b|\btee\b/.test(command)) return false;
  // Quoted text is an argument (a pattern, a jq filter), never a separator or a redirect.
  const bare = command.replace(/\\./g, "_").replace(/'[^']*'|"[^"]*"/g, "_");
  if (/['"]/.test(bare)) return false;
  const cleaned = bare.replace(/\d?>&\d/g, " ").replace(/&>\s*\/dev\/null|\d?>{1,2}\s*\/dev\/null/g, " ");
  if (/[>]/.test(cleaned)) return false;
  return cleaned.split(/\|\||&&|[|;&\n]/).every(tcReads);
}
/** The command a shell tool call runs: Bash's `command`, Codex's `cmd`, or the script in `["bash", "-lc", script]`. */
function tcCommandOf(input) {
  if (!input || typeof input !== "object") return null;
  const c = input.command ?? input.cmd;
  if (typeof c === "string") return c;
  if (Array.isArray(c) && c.every(x => typeof x === "string")) return /^(?:\/\S*\/)?(?:ba|z)?sh$/.test(c[0] ?? "") && /^-l?c$/.test(c[1] ?? "") && c.length === 3 ? c[2] : c.join(" ");
  return null;
}
/**
 * Whether a tool call changes nothing (sync-only-after-a-changing-turn): a reader by name (`READ_ONLY_TOOL`), or a shell
 * call whose command only reads (`readOnlyCommand`). The one rule for the Stop hook and the turn-end check.
 */
export function readOnlyCall(tool, input) {
  const name = String(tool ?? "");
  if (READ_ONLY_TOOL.test(name)) return true;
  return TC_SHELL.test(name) && readOnlyCommand(tcCommandOf(input));
}
export function isAskInput(input) {
  if (tcAsks(input)) return true;
  return tcRecord(input) && Array.isArray(input.questions) && input.questions.length > 0 && input.questions.every(tcAsks);
}

const tcSettled = s => s === "completed" || s === "failed" || s === "canceled";
/**
 * The turn's tool calls, one per call (a-turn-end-check-reads-only-its-turn): a timeline can carry the same call twice,
 * an unfinished copy read mid-turn and its finished copy, under one `callId`. The finished copy decides (else the
 * later one), so an ask that finished is never also counted as an unfinished call that changed something. Items
 * without a `callId` are their own call.
 */
export function turnCalls(items) {
  const calls = [];
  const at = new Map();
  for (const i of items ?? []) {
    if (!tcRecord(i) || i.type !== "tool_call") continue;
    const id = typeof i.callId === "string" && i.callId ? i.callId : null;
    const seen = id === null ? undefined : at.get(id);
    if (seen === undefined) { if (id !== null) at.set(id, calls.length); calls.push(i); continue; }
    if (!tcSettled(calls[seen].status) || tcSettled(i.status)) calls[seen] = i;
  }
  return calls;
}

/**
 * The due tasks to name at this turn end (due-by-fact): due entries whose time passed, not yet named twice for this
 * fact and revision and not within a day, oldest first, at most 3; and the receipt counting them.
 */
export function pickNudges(entries, receipt, now) {
  const next = { ...receipt };
  const lines = [];
  for (const e of [...entries].sort((x, y) => String(x.dueAt).localeCompare(String(y.dueAt)))) {
    if (lines.length >= 3 || Date.parse(e.dueAt) > now) continue;
    const r = receipt[e.id];
    const same = r && r.key === e.key && r.revision === e.revision;
    if (same && (r.count >= 2 || now - Date.parse(r.at) < 86_400_000)) continue;
    next[e.id] = { key: e.key, revision: e.revision, count: same ? r.count + 1 : 1, at: new Date(now).toISOString() };
    lines.push(e.line);
  }
  return { lines, receipt: next };
}

/**
 * What a turn end says, from facts either trigger can give. Pure.
 * - sync: a tracked agent (main or contributor) whose turn changed something it didn't sync_workspace after.
 * - nudge: after a turn that changed something (the work, a question, an answer, a task or batch, or a card the
 *   developer replied to; needs-you-only-after-a-changing-turn), a root agent that isn't a contributor (a tracked main,
 *   or a root agent outside any tracked workspace), with the inbox and its nudge on and no permission prompt showing, that didn't call needs_you this turn and didn't ask
 *   the developer through another tool. The same for every provider: the provider never decides it. The event trigger
 *   costs the agent a whole turn, so there it also needs a turn the developer started (`developerTurn`).
 * - due: the tracked agent's due tasks (pickNudges).
 * - stillOpen: questions the agent's card links that are still open after the developer wrote free text this turn
 *   (invariant 280); only for the agent that owns the card (a main or root agent), and the line names them. "card"
 *   (the card itself, no stored question) is dropped once the turn called needs_you (invariant 432).
 */
/**
 * The paths `git status --porcelain=v2 --branch` names (changed, renamed, unmerged, untracked), so a fingerprint can
 * add each one's size and mtime: the status alone doesn't change when an already-changed file changes again.
 */
export function statusPaths(text) {
  const paths = [];
  for (const line of String(text ?? "").split("\n")) {
    const skip = line.startsWith("1 ") ? 8 : line.startsWith("2 ") ? 9 : line.startsWith("u ") ? 10 : line.startsWith("? ") ? 1 : -1;
    if (skip < 0) continue;
    const parts = line.split(" ");
    paths.push(parts.slice(skip).join(" ").split("\t")[0]);
  }
  return paths.slice(0, 200);
}
/**
 * The working tree's fingerprint for a bookkeeping turn: git status with the branch line (a commit or push changes it),
 * plus each changed path's size and mtime. One implementation for the hook and the worker, which pass their own IO
 * (`exists`, `git` running `git status --porcelain=v2 --branch` in a directory, `stat`, `hash`, `dirname`, `join`).
 * Null without a checkout or git.
 */
export async function treeFingerprint(cwd, io) {
  if (typeof cwd !== "string" || !cwd) return null;
  let top = cwd;
  for (;;) { if (await io.exists(io.join(top, ".git"))) break; const up = io.dirname(top); if (up === top) return null; top = up; }
  const out = await io.git(top);
  if (typeof out !== "string") return null;
  const parts = [out];
  for (const p of statusPaths(out)) { const s = await io.stat(io.join(top, p)); parts.push(`${p} ${s?.size ?? "-"} ${s?.mtimeMs ?? "-"}`); }
  return io.hash(parts.join("\n"));
}
/**
 * a-bookkeeping-turn-asks-nothing: a turn that moved only the outside run's file (its ticket moves, activity,
 * deliverables, finish) changed nothing Follow-up follows. Told by the run file moving while the working tree's
 * fingerprint (status, branch, each changed path's size and mtime) stayed the same and no Follow-up tool ran; never by
 * tool names. A run file that didn't exist at the turn's start reads as RUN_ABSENT (runStat), so the turn that starts
 * the run counts too; facts that couldn't be read (a stat error other than absence, git unavailable) never do.
 */
export const RUN_ABSENT = Object.freeze({ size: -1, mtimeMs: -1 });
/**
 * The tree print's git budget. A timeout or a git error is a fact unknown (tree null), so the turn is judged as it would
 * be without a run (the usual reminder), never as bookkeeping. Run with GIT_OPTIONAL_LOCKS=0: it never takes the index lock
 * in the developer's repo (git status's opportunistic index refresh), so it can't collide with the agent's own git.
 */
export const TREE_GIT_TIMEOUT_MS = 1000;
/** The run file's size and mtime; RUN_ABSENT when it doesn't exist; null when it couldn't be read. */
export async function runStat(file, stat) {
  try { const s = await stat(file); return { size: s.size, mtimeMs: s.mtimeMs }; }
  catch (error) { return error?.code === "ENOENT" ? RUN_ABSENT : null; }
}
export function bookkeepingTurn(before, after, followToolRan) {
  if (followToolRan || !before?.run || !after?.run || !before.tree || before.tree !== after.tree) return false;
  return before.run.size !== after.run.size || before.run.mtimeMs !== after.run.mtimeMs;
}
/**
 * coordination (docs/coordination.md): a tool call that tells another agent where work stands: update_obligation, or a
 * message to an agent (Paseo's send_agent_prompt, a `paseo send` shell call, Claude Code's SendMessage, send_to_agent).
 * A turn with one says nothing about the tasks it owns.
 */
export function isAgentReport(tool, input) {
  const name = String(tool ?? "");
  if (/update_obligation|send_agent_prompt|send_to_agent|^SendMessage$/i.test(name)) return true;
  const cmd = typeof input?.command === "string" ? input.command : typeof input?.cmd === "string" ? input.cmd : "";
  return /\bpaseo\s+(?:agent\s+)?send\b/.test(cmd) || /\bupdate_obligation\b/.test(cmd);
}

/**
 * The owner lines at a turn end (quiet-hand-offs-are-said-at-the-source): tasks handed to this agent that nobody
 * updated since the turn started, at most 3 a turn and each at most twice for the same last update. Pure.
 */
export function pickOwnerLines(tasks, receipt, startedAt, now) {
  const next = { ...receipt };
  const lines = [];
  for (const t of tasks) {
    if (lines.length >= 3) break;
    if (t.updatedAt && Date.parse(t.updatedAt) >= startedAt) continue;
    const key = `${t.workspaceId}:${t.id}`;
    const r = receipt[key];
    const same = r && r.updatedAt === (t.updatedAt ?? null);
    if (same && r.count >= 2) continue;
    next[key] = { updatedAt: t.updatedAt ?? null, count: same ? r.count + 1 : 1, at: new Date(now).toISOString() };
    lines.push(t.line);
  }
  return { lines, receipt: next };
}

/**
 * needs-you-only-after-a-changing-turn: a Follow-up call that changes what the developer's report says (an
 * ask_question, a record_answer, a task or batch update), under any spelling (native, bridge, run_action's action name),
 * told from the call's name and input text. One copy for the Stop hook and the turn-end event.
 */
export const REPORT_CALL = /(?<![a-z])(?:ask_question|record_answer|update_obligation|acknowledge_batch)(?![a-z])/;
export const reportCall = text => REPORT_CALL.test(String(text ?? ""));
/** A prompt that carries the developer's answer from a card ("Follow-up answer Q<n> …", alone or as an envelope's part): already recorded, so the card it answered is stale. */
export const answerPrompt = text => /(?:^|\n)Follow-up answer\b/.test(String(text ?? ""));

export function turnEndDecision(f) {
  const tracked = f.role === "main" || f.role === "contributor";
  // checks-ask-only-for-tools-the-session-has (invariant 921): each part is said only to a session that can call its tool.
  const can = part => hasPartTool(f.tools, part);
  const sync = tracked && f.changed && !f.synced && !f.bookkeeping && can("sync");
  // needs-you-only-after-a-changing-turn (Q235): the report follows sync's rule. A turn changed what the developer's
  // report says when it changed the work, asked or answered a question, updated a task or batch, or left the agent's
  // card stale (the developer replied to it this turn, invariant 280's "card"). A words-only turn keeps the last item.
  const reportable = f.changed || f.reportChanged === true || (Array.isArray(f.stillOpen) && f.stillOpen.includes("card"));
  const nudge = reportable && f.role !== "contributor" && f.role !== "recovery" && f.root && f.nudgeOn && !f.needsYouCalled && !f.askedElsewhere && !f.bookkeeping
    && (f.trigger === "hook" || f.developerTurn === true) && can("nudge");
  const picked = tracked && f.due?.length && can("due") ? pickNudges(f.due, f.receipt ?? {}, f.now) : { lines: [], receipt: null };
  // no-record-answer-loop (invariant 432): "card" is the card the developer wrote to; a turn that called needs_you
  // replaced it, so there is nothing left to record. Stored questions outlive the card and stay named (invariant 280).
  const stillOpen = f.role !== "contributor" && f.role !== "recovery" && (f.role === "main" || f.root) && can("stillOpen") && Array.isArray(f.stillOpen) ? f.stillOpen.filter(id => id !== "card" || !f.needsYouCalled) : [];
  // coordination: an agent that owns tasks handed to it, after a turn that did work and told nobody where they stand.
  const owns = (f.ownerTasks?.length || f.ownerDue?.length) && f.changed && !f.reported && !f.bookkeeping && f.startedAt > 0;
  const lines = owns && f.ownerTasks?.length ? pickOwnerLines(f.ownerTasks, f.ownerReceipt?.lines ?? {}, f.startedAt, f.now) : { lines: [], receipt: null };
  const ownerDue = owns && f.ownerDue?.length ? pickNudges(f.ownerDue, f.ownerReceipt?.due ?? {}, f.now) : { lines: [], receipt: null };
  const owner = { lines: lines.lines, due: ownerDue.lines, receipt: lines.lines.length || ownerDue.lines.length ? { lines: lines.receipt ?? f.ownerReceipt?.lines ?? {}, due: ownerDue.receipt ?? f.ownerReceipt?.due ?? {} } : null };
  const ownerAny = owner.lines.length > 0 || owner.due.length > 0;
  // pr-events-go-to-the-pr-owner: the main agent hears its coordinators' PRs once per change of what's green or failing.
  const said = f.rollupSaid && typeof f.rollupSaid === "object" ? f.rollupSaid : {};
  const rollup = f.role === "main" && f.rollup?.line && Object.entries(f.rollup.prs ?? {}).some(([k, v]) => said[k] !== v) ? f.rollup.line : null;
  // The nudge's update_obligation clause only for a session that has it (nudgeReasonFor).
  return { sync, nudge, nudgeTasks: can("due"), due: picked.lines, receipt: picked.lines.length ? picked.receipt : null, stillOpen, owner, rollup, any: sync || nudge || picked.lines.length > 0 || stillOpen.length > 0 || ownerAny || !!rollup };
}

/**
 * Invariant 921, checks-ask-only-for-tools-the-session-has: the Follow-up tool each turn-end part asks the agent to
 * call. A session's tools are fixed when it opens, while its role (and the inbox, and Display switches) can change
 * mid-session, so a part goes only to a session that has its tool (`tools`, from hook-state/tools-<agent>.json,
 * server/session-tools.ts). A part that names a Follow-up tool has an entry here (tests/checks-follow-session-tools.test.ts).
 */
export const PART_TOOLS = Object.freeze({ sync: "sync_workspace", nudge: "needs_you", due: "update_obligation", stillOpen: "record_answer" });
/** Whether a session with these tools can do this part; `tools` null or absent: not recorded (an older session), the role decides. */
export const hasPartTool = (tools, part) => !Array.isArray(tools) || tools.includes(PART_TOOLS[part]);
/**
 * The Follow-up tools a session can call now: its record's list for the role it has now (null: not recorded). `role`:
 * "main", "contributor", "recovery", or null for a root agent outside any tracked workspace ("untracked").
 */
/**
 * The once-per-role notice for tools the agent's role lists now that its session wasn't opened with (record.missing,
 * computed at open with Paseo's tool policy applied, so a blocked tool is never promised), or null. needs_you counts
 * only while the inbox is on. `told`: the record's roles with this one added, for the caller to save.
 */
export function restartNoticeFor(record, role, { inbox = true, native = true } = {}) {
  if (role === "recovery" || !record || typeof record !== "object") return null;
  const key = role ?? "untracked";
  const told = Array.isArray(record.told) ? record.told.filter(r => typeof r === "string") : [];
  if (told.includes(key)) return null;
  const list = record.missing && typeof record.missing === "object" ? record.missing[key] : null;
  const names = Array.isArray(list) ? list.filter(n => typeof n === "string" && (inbox || n !== "needs_you")) : [];
  return names.length ? { text: named(restartToolsLine(names), native), told: [...told, key] } : null;
}
export function sessionToolsFor(record, role) {
  const byRole = record && typeof record === "object" ? record.byRole : null;
  const list = byRole && typeof byRole === "object" ? byRole[role ?? "untracked"] : null;
  return Array.isArray(list) ? list.filter(n => typeof n === "string") : null;
}

/** The owner lines and the owned tasks that came due, as one block (coordination). */
export const ownerBlock = (owner, native) => [owner.lines.join("\n"), owner.due.length ? named(ownerDueHeader, native) + "\n" + owner.due.map(l => `- ${l}`).join("\n") : ""].filter(Boolean).join("\n");

/** The due tasks' block, named for the agent's tools. */
export const dueBlock = (lines, native) => named(dueHeader, native) + "\n" + lines.map(l => `- ${l}`).join("\n");

/** The turn-end message a provider without the hook gets (server/turn-end.ts): one message, its first line the prefix. */
export function turnEndMessage(d, native = true) {
  const parts = [
    d.due.length ? dueBlock(d.due, native) : null,
    d.sync ? `${stopReason} ${syncBookkeeping} ${named(syncCall, native)}` : null,
    d.nudge ? named(nudgeReasonFor(d.nudgeTasks !== false), native) : null,
    d.stillOpen?.length ? named(stillOpenLine(d.stillOpen), native) : null,
  ].filter(Boolean);
  return `${turnEndPrefix} your turn ended with this still open. Handle it, then stop without repeating your reply.\n\n${parts.join("\n\n")}`;
}

/**
 * a-hand-off-carries-its-task (shared/task-links.ts): the brief of a call that starts another agent, or null. Paseo's
 * create_agent (`initialPrompt`, any provider's spelling of the tool) and a shell `paseo run` (the whole command: the
 * brief is in it). Told by name and shape, read from the hook's own event; nothing is fetched.
 */
export function handoffBrief(tool, input) {
  const name = String(tool ?? "");
  if (/^(?:mcp__)?paseo(?:__|\.|\/|:)create_agent$/.test(name)) return typeof input?.initialPrompt === "string" ? input.initialPrompt : null;
  const cmd = typeof input?.command === "string" ? input.command : typeof input?.cmd === "string" ? input.cmd : "";
  return /\bpaseo\s+(?:agent\s+)?run\b/.test(cmd) ? cmd : null;
}
const TC_ID = /(?<![0-9a-z-])([0-9a-f]{8})(?:-([0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?(?![0-9a-z])/gi;
/** How many characters of a brief are searched for task ids (a brief names its task near the top). */
export const BRIEF_SCAN_CHARS = 20_000;
/** The id-shaped words of a text, in order, lowercased: a full id whole, any other as its 8-character head. */
export function idWords(text) {
  const out = [];
  for (const m of String(text ?? "").slice(0, BRIEF_SCAN_CHARS).matchAll(TC_ID)) out.push(m[2] ? `${m[1]}-${m[2]}`.toLowerCase() : m[1].toLowerCase());
  return out;
}
/** Whether a brief names any of these task ids (their first 8 characters, full or short in the brief). */
export function namesAnyTask(text, ids) {
  if (!ids?.length) return false;
  const heads = new Set(ids.map(id => String(id).slice(0, 8).toLowerCase()));
  return idWords(text).some(word => heads.has(word.slice(0, 8)));
}
/**
 * The hook's check (a-hand-off-carries-its-task): this call starts another agent, the caller has open tasks (its
 * workspace's from scopes.json `tasks`, and the tasks handed to it), and the brief names none of them. `tasks` absent
 * means Hand-offs link their task is off: nothing is said.
 */
export function unlinkedHandoff(tool, input, tasks, workspaceId, owned) {
  if (!tcRecord(tasks)) return false;
  const brief = handoffBrief(tool, input);
  if (brief === null) return false;
  const ids = [...(workspaceId && Array.isArray(tasks[workspaceId]) ? tasks[workspaceId] : []), ...(Array.isArray(owned) ? owned.map(t => String(t?.id ?? "")).filter(Boolean) : [])];
  return ids.length > 0 && !namesAnyTask(brief, ids);
}
