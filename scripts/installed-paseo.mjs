// The installed Paseo CLI's own packages, for the real-agent checks (agent-check-harness.mjs, check-wait.mjs, ...): the
// daemon, the client and the Claude provider resolved from the `paseo` on PATH. Import it dynamically after a check's
// skip test, so a host without the CLI skips instead of throwing here.
import { createRequire } from "node:module";
import { realpath } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export let cli;
for (const directory of (process.env.PATH ?? "").split(delimiter)) { try { cli = await realpath(join(directory, "paseo")); break; } catch {} }
if (!cli) throw new Error("The installed Paseo CLI is required");
export const requireInstalled = createRequire(cli);
export const load = async name => import(pathToFileURL(requireInstalled.resolve(name)).href);
export const { createPaseoDaemon } = await load("@getpaseo/server");
export const { BUILTIN_PROVIDER_IDS } = await load("@getpaseo/protocol/provider-manifest");
export const { DaemonClient } = await load("@getpaseo/client/internal/daemon-client");
export const serverRoot = dirname(requireInstalled.resolve("@getpaseo/server"));
export const { ClaudeAgentClient } = await import(pathToFileURL(join(serverRoot, "agent/providers/claude/agent.js")).href);
export const { query } = await load("@anthropic-ai/claude-agent-sdk");
export const { default: pino } = await load("pino");
