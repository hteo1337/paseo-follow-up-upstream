import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * a-protocol-mismatch-fails-fast, the pair behind it. 2026-12-13: the harness pinned Paseo 0.15.4 with CI's claude 2.1.300,
 * which asks for MCP 2026-07-28; 0.15.4 serves through 2025-11-25, so check-wait never had a live result (it failed fast
 * with AgentMcpMismatch). Paseo 0.16+ advertises its own background work, where Wait steps aside by design, so the job
 * cases need a 0.15 host and a claude that speaks its protocol: 2.1.220 is the newest (2.1.221 asks for 2026-07-28).
 */
const pins = JSON.parse(readFileSync(new URL("../scripts/harness-pins.json", import.meta.url), "utf8"));
const parts = (v: string) => v.split(".").map(Number);
const atMost = (v: string, max: string) => { const [a, b] = [parts(v), parts(max)]; for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]; return true; };

test("the harness pins a live-agent pair that speaks one MCP protocol", () => {
  for (const key of ["paseo", "@anthropic-ai/claude-code", "@openai/codex"]) assert.match(pins[key], /^\d+\.\d+\.\d+$/, `${key} is an exact version`);
  assert.match(pins.paseo, /^0\.15\./, "a 0.15 host: 0.16+ runs background work itself and Wait's job cases never attach");
  assert.ok(atMost(pins["@anthropic-ai/claude-code"], "2.1.220"), "claude 2.1.221+ asks Paseo 0.15 for MCP 2026-07-28 and gets no Paseo tools");
});
