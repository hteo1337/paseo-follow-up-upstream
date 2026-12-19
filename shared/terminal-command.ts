/**
 * A command the developer has to run themselves (`ask-to-run-shows-the-command`): an agent's Action ask (needs_you
 * kind=action, or a task blocked with need=action) carries it as its own field, `command`. Every surface that shows the
 * ask draws it verbatim on one monospace line with Copy and, where the host can open terminals, Open in terminal, which
 * types it into a new terminal tab in that workspace and focuses the tab. It never presses Enter: the developer reviews
 * and runs it. So a command is one line; a multi-line one is refused at the tool, never joined or cut.
 */

/** The longest command a card takes: long enough for a real one-liner, short enough to read before running it. */
export const COMMAND_MAX = 500;

/** The tool's refusal for a command it can't type as one line, telling the agent what to send instead. */
export const COMMAND_LINES_ERROR = "command must be one line: Open in terminal types it without pressing Enter, so a newline would run part of it. Join the steps with && or put them in a script and pass its path.";

/** Why a command can't be taken, or null when it can. */
export function commandError(command: string): string | null {
  if (/[\r\n]/.test(command.trim())) return COMMAND_LINES_ERROR;
  const t = command.trim();
  if (!t) return "command is empty: give the one line the developer runs, or leave command out.";
  if (t.length > COMMAND_MAX) return `Keep command to ${COMMAND_MAX} characters, or put the steps in a script and pass its path.`;
  // Other control characters (escape sequences, a bell, a tab) would act in the terminal instead of being read.
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(t)) return "command has control characters; give it as plain text.";
  return null;
}

/** A taken command as stored: trimmed. Throws the tool's refusal otherwise. */
export function checkedCommand(command: string): string {
  const why = commandError(command);
  if (why) throw new Error(why);
  return command.trim();
}

const SHELL_FENCE = /```[ \t]*(?:sh|bash|shell|zsh|console|shell-session)[ \t]*\r?\n([\s\S]*?)\r?\n?```/gi;

/**
 * Back-compat (before `command`, the instructions said "commands to run: a ```sh block in context"): a context holding
 * exactly one shell code block of one line gives that line as the command, and the context keeps the rest. A leading
 * "$ " prompt is dropped. Two blocks, or a block of several lines, give none: nothing is guessed.
 */
const LEAD_IN = /(^|[.!?])\s*(?:please\s+|then\s+|just\s+)?(?:run|execute|type|paste)(?:\s+(?:this|it|the following|the command|this command))?(?:\s+in\s+(?:a|your|the)\s+terminal)?\s*$/i;

export function commandFromContext(context: string | null | undefined): { command: string; context: string | null } | null {
  if (!context) return null;
  const blocks = [...context.matchAll(SHELL_FENCE)];
  if (blocks.length !== 1) return null;
  const lines = blocks[0][1].split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length !== 1) return null;
  const command = lines[0].replace(/^\$\s+/, "");
  if (commandError(command)) return null;
  const rest = context.replace(blocks[0][0], " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim().replace(/[:\s]+$/, "")
    // The lead-in that pointed at the block ("Run:", "Please run this:") goes with it: the card shows the command itself.
    .replace(LEAD_IN, "$1").trim();
  return { command, context: rest || null };
}

/** The slice of Paseo's plugin API Open in terminal uses (`paseo.terminals` on @getpaseo/plugin 0.21). */
export type TerminalRef = { kind: "terminal"; key: string; hostId: string; id: string };
export type TerminalApi = {
  create(options: { workspaceId: string; name?: string }): Promise<{ id: string; write(data: string): number; capture?(options?: { stripAnsi?: boolean }): Promise<{ lines?: readonly string[] }> }>;
  ref(terminal: TerminalRef): { focus?: () => void };
};

/**
 * Whether this host can open a terminal tab and focus it, so the card shows Open in terminal. Paseo before 0.21 has no
 * `terminals` on the plugin API, or a `ref` that can't focus; a read that throws counts as no. Copy shows either way.
 */
export function canOpenTerminal(terminals: unknown, hostId: string | null): terminals is TerminalApi {
  if (!hostId || !terminals || typeof terminals !== "object") return false;
  const t = terminals as Partial<TerminalApi>;
  if (typeof t.create !== "function" || typeof t.ref !== "function") return false;
  try { return typeof t.ref({ kind: "terminal", key: JSON.stringify([hostId, ""]), hostId, id: "" })?.focus === "function"; } catch { return false; }
}

/**
 * The app's own ref for a terminal, from its live list (`useTerminals()`, which gives the refs themselves), or null while the list hasn't heard of it. Paseo 0.21's app
 * finds a terminal to open by the ref's identity (its interned ref, never an equal object), so a ref built here would
 * be refused as "Terminal is no longer available".
 */
export function knownTerminal<R extends { hostId: string; id: string }>(list: readonly R[], hostId: string, id: string): R | null {
  return list.find(r => r.hostId === hostId && r.id === id) ?? null;
}

/**
 * The terminal tab's name: the command's leading words up to its first flag (`gh auth login --web` is "gh auth login"),
 * at most three words and 32 characters, env assignments skipped. Never a generic label.
 */
export function terminalName(command: string): string {
  const words = command.trim().split(/\s+/).filter(w => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
  const lead: string[] = [];
  for (const w of words) { if (w.startsWith("-") || lead.length >= 3) break; lead.push(w); }
  const name = (lead.length ? lead : words.slice(0, 1)).join(" ") || command.trim();
  return name.length > 32 ? `${name.slice(0, 31)}\u2026` : name;
}

/** Which terminal a command was typed into, by workspace and command: a second Open in terminal focuses it again. */
export const commandKey = (workspaceId: string, command: string) => JSON.stringify([workspaceId, command]);

/**
 * Open in terminal: a terminal tab in the workspace (on its host: `create` is that host's API), named after the command,
 * the command typed in as literal text, and the tab focused (`focus(id)`, which throws until the app's list has the
 * terminal; it is retried for a few seconds). Never a newline or Enter: the developer reads it and runs it. A command
 * that isn't one line is refused here as well as at the tool.
 *
 * `typed` remembers the terminal each command went into. A second press focuses that terminal and types nothing; only
 * when it is gone (`alive` says false, or it can't be focused) does a new terminal get the command. A new terminal's
 * focus retries for about 15 seconds; if it still gives up the command is typed all the same (`focused: false`).
 */
export async function openInTerminal(input: { create: TerminalApi["create"]; focus: (id: string) => void; workspaceId: string; command: string;
  typed: Map<string, string>; alive?: (id: string) => boolean | null; wait?: (ms: number) => Promise<void> }): Promise<{ id: string; reused: boolean; focused: boolean; tidied?: Promise<void> }> {
  const command = checkedCommand(input.command);
  const key = commandKey(input.workspaceId, command);
  const wait = input.wait ?? (ms => new Promise<void>(done => setTimeout(done, ms)));
  const focus = async (id: string) => {
    for (let tries = 1; ; tries++) {
      try { input.focus(id); return; } catch (error) { if (tries >= FOCUS_TRIES) throw error; await wait(FOCUS_RETRY_MS); }
    }
  };
  const known = input.typed.get(key);
  if (known && input.alive?.(known) !== false) {
    try { await focus(known); return { id: known, reused: true, focused: true }; } catch { /* closed since: type it into a new one */ }
  }
  input.typed.delete(key);
  const terminal = await input.create({ workspaceId: input.workspaceId, name: terminalName(command) });
  // Focus first: the tab's pane attaches and sizes the terminal, and the shell redraws its line on that resize. Input
  // typed before the resize would be drawn twice (the old line stays above the redrawn one).
  let focused = true;
  try { await focus(terminal.id); } catch { focused = false; }
  // A new shell also echoes input that arrives before its prompt. Wait (up to a few seconds) until the screen has the
  // prompt and holds still, then type.
  if (typeof terminal.capture === "function") {
    let last = "", still = 0;
    for (let tries = 0; tries < PROMPT_TRIES; tries++) {
      const screen = await terminal.capture({ stripAnsi: true }).then(r => (r.lines ?? []).join("\n").trim(), () => "");
      still = screen && screen === last ? still + 1 : 0;
      // Ready: past the settle window the focused tab's pane needs to mount and size the terminal (the resize redraw),
      // and the last line ends like a prompt and held for two reads, or the screen held still for half a second.
      if (tries + 1 >= (focused ? SETTLE_READS : 0) && (still >= 2 && PROMPT_END.test(screen) || still >= 5)) break;
      last = screen;
      await wait(PROMPT_POLL_MS);
    }
  }
  terminal.write(command);
  input.typed.set(key, terminal.id);
  // A pane that mounts late (the app loads it on first use) still resizes the terminal after the write, and the shell's
  // redraw leaves the old line above the new one. Watch for a few seconds; if the command shows twice, Ctrl+L has the
  // shell clear the screen and draw the prompt with the typed command once. Ctrl+L runs nothing.
  const tidied = typeof terminal.capture === "function" ? { tidied: tidy(terminal as Required<typeof terminal>, command, wait) } : {};
  // Typed either way: a focus that gave up (the app's list slow to hear of the tab) leaves the tab in the tab bar.
  return { id: terminal.id, reused: false, focused, ...tidied };
}

async function tidy(terminal: { write(data: string): number; capture(options?: { stripAnsi?: boolean }): Promise<{ lines?: readonly string[] }> }, command: string, wait: (ms: number) => Promise<void>) {
  let cleared = 0;
  for (let tries = 0; tries < TIDY_READS && cleared < 2; tries++) {
    await wait(TIDY_POLL_MS);
    const flat = await terminal.capture({ stripAnsi: true }).then(r => (r.lines ?? []).map(l => l.trimEnd()).join(""), () => "");
    if (flat.split(command).length > 2) { terminal.write(CLEAR_SCREEN); cleared++; }
  }
}
const CLEAR_SCREEN = "\u000c", TIDY_READS = 20, TIDY_POLL_MS = 500;
const PROMPT_END = /[$#%>❯»➜]\s*$/;
const FOCUS_TRIES = 100, FOCUS_RETRY_MS = 150, PROMPT_TRIES = 60, PROMPT_POLL_MS = 100, SETTLE_READS = 12;
