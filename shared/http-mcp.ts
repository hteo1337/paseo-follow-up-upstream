import { z } from "zod";
import { lazySchema } from "./lazy-schema";

/**
 * The MCP endpoint setting (server/http-mcp.ts): one Streamable HTTP MCP endpoint Follow-up reads its sources from,
 * tried before every other host. `keyFile` is a path to a file holding the key, never the key itself; `header` is
 * the header the key goes in (`Authorization` sends `Bearer <key>`, any other header the key as it is).
 */
export const mcpEndpointSchema = lazySchema(() => z.strictObject({
  url: z.string().trim().min(1).max(500),
  keyFile: z.string().trim().min(1).max(500),
  header: z.string().trim().min(1).max(64).default("Authorization"),
}));
export type McpEndpoint = z.infer<typeof mcpEndpointSchema>;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/** Why an endpoint can't be used, or null. http:// only on this machine (the key would cross the network in clear). */
export function mcpEndpointProblem(e: McpEndpoint): string | null {
  let u: URL;
  try { u = new URL(e.url); } catch { return "The endpoint isn't a URL."; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "The endpoint must be an http or https URL.";
  if (u.protocol === "http:" && !LOOPBACK.has(u.hostname)) return "An http:// endpoint must be on this machine (127.0.0.1 or localhost); use https:// for another host.";
  if (u.username || u.password) return "Put the key in the key file, not in the URL.";
  if (!e.keyFile.startsWith("/")) return "The key file must be an absolute path.";
  if (!/^[A-Za-z0-9-]+$/.test(e.header)) return "The header name may hold only letters, digits and dashes.";
  return null;
}

/** What Settings and agents see of the endpoint: the setting (a path, never the key) and how its reads went. */
export type EndpointView = {
  endpoint: McpEndpoint | null;
  /** Why the endpoint couldn't be used at the last discovery (null when it served, or isn't set). */
  error: string | null;
};
