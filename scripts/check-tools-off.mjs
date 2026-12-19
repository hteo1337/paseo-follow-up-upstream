// A session without Follow-up's tools shows where the developer looks (tools-off-shows-where-you-look), end to end on a
// real Paseo 0.21 daemon. An isolated daemon (never the user's) with its agent MCP on and Enable tools off
// (`daemon.tools.enabled: false`), and one generic ACP provider, "Acme ACP" (scripts/fake-acp-agent.mjs). An agent on it
// opens: Paseo gives it no plugin tools, so Follow-up's worker records why (the host's Enable tools) and appends one card
// to its chat. Then Home's notice and the card, at 1440×900 (with Follow-up's panel beside the chat), and 390×844, light
// and dark; Got it on the card closes both (Display `notices_seen`). Writes PNGs and `tools-off.json` (each shot's
// notice or card box, for the red boxes) to `--out`. Invented names only.
//
//   PLAYWRIGHT_CORE=<dir> CHROMIUM=<bin> HARNESS_PASEO=system ~/paseo-harness/tools/harness-slot \
//     node scripts/check-tools-off.mjs --out <dir>
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { openSync } from "node:fs";
import * as fs from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { freePort } from "./free-port.mjs";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { createPaseoApi } from "@getpaseo/client";
import { harness, spawnDaemon, waitUntil } from "./harness.mjs";
import { harnessEnv, harnessConfig } from "./harness-env.mjs";
import { assertNoRealNames } from "./real-names.mjs";
import { launchBrowser } from "./harness-browser.mjs";
import { openHome } from "./ui-home.mjs";
import { linkRuntimeDeps } from "./plugin-deps.mjs";
await harness();

const exec = promisify(execFile);
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const out = resolve(arg("--out", "tools-off-shots"));
const PROVIDER = "acme-acp"; const LABEL = "Acme ACP";
const NOTICE = `Agents on ${LABEL} get none of Follow-up's tools`;
const CARD = "No Follow-up tools in this chat";
const root = await fs.mkdtemp(join(tmpdir(), "follow-tools-off-"));
const home = join(root, "home"); const plugin = join(root, "plugin"); const bin = join(root, "bin");
await Promise.all([home, plugin, bin, out].map(p => fs.mkdir(p, { recursive: true })));
const port = await freePort();
const url = `ws://127.0.0.1:${port}/ws`; const ORIGIN = `http://127.0.0.1:${port}`;
const log = (...a) => console.log("[tools-off]", ...a);
let daemon; let client; let browser;
const report = { paseo: null, why: null, cards: null, shots: [] };

try {
  await fs.copyFile("scripts/fake-acp-agent.mjs", join(bin, "fake-acp-agent.mjs"));
  const acme = { extends: "acp", label: LABEL, description: "A fictional ACP agent (harness only)", command: [process.execPath, join(bin, "fake-acp-agent.mjs")], env: { FAKE_ACP_RECORD: join(root, "acp-record.jsonl") } };
  // The host's Enable tools off, as Paseo's Settings → host → Agent tools writes it (daemon.tools.enabled: false).
  await fs.writeFile(join(home, "config.json"), JSON.stringify(harnessConfig({ port, mcp: true, webUi: true, providers: { [PROVIDER]: acme }, tools: { enabled: false } })));
  const packed = JSON.parse((await exec("npm", ["pack", "--json", "--pack-destination", root], { timeout: 120_000 })).stdout)[0];
  await exec("tar", ["-xzf", join(root, packed.filename), "--strip-components=1", "-C", plugin]);
  await linkRuntimeDeps(plugin);
  const env = harnessEnv(root, { home, set: { PASEO_DAEMON_URL: url, PASEO_RELAY_ENABLED: "false", PASEO_WEB_UI_ENABLED: "true" } });
  // The plugin install compiles the plugin first (over 100 s on a busy host); the CLI waiting less cancels the start.
  const cli = async (...args) => JSON.parse((await exec("paseo", ["--home", home, "--json", ...args], { env, timeout: args[0] === "plugin" ? 600_000 : 120_000, maxBuffer: 1 << 22 })).stdout);
  report.paseo = (await exec("paseo", ["--version"], { env })).stdout.trim();
  daemon = spawnDaemon(["daemon", "run", "--home", home], { env, stdio: ["ignore", openSync(join(root, "daemon.log"), "a"), openSync(join(root, "daemon.log"), "a")] });
  await waitUntil("the isolated daemon", async () => { assert.equal(daemon.exitCode, null, "isolated daemon exited"); try { await cli("workspace", "ls"); return true; } catch { return false; } }, { baseMs: 30_000 });
  await cli("plugin", "install", plugin);
  client = new DaemonClient({ url, clientId: "follow-tools-off", clientType: "cli", reconnect: { enabled: false }, suppressSendErrors: true }); await client.connect();
  const call = (method, input) => client.invokePluginRpc("follow-up", method, input);
  await waitUntil("Follow-up's worker", async () => { try { await call("follow.set-onboarding", { action: "finish" }); return true; } catch { return false; } }, { baseMs: 30_000 });
  await waitUntil("Acme ACP in Follow-up's catalog", async () => (await call("follow.agent-settings", { catalog: true, fresh: true })).catalog?.providers.find(p => p.id === PROVIDER)?.available || null, { baseMs: 60_000 });

  const api = createPaseoApi(client);
  const dir = join(root, "projects", "acme-app"); await fs.mkdir(dir, { recursive: true });
  const w = await api.workspaces.create({ title: "Acme checkout fixes", source: { kind: "directory", path: dir } });
  const agent = await w.agents.create({ config: { provider: `${PROVIDER}/acme-1`, modeId: "default" }, title: "Checkout agent" });
  await waitUntil("tracking the workspace", async () => { try { await call("follow.activate", { workspaceId: w.id }); return true; } catch { return false; } }, { baseMs: 30_000 });
  await client.sendAgentMessage(agent.id, "Say hello.");
  // The worker recorded why and put the card in the agent's chat (tools-off-cards.json lists the agents it carded).
  const row = await waitUntil("the worker's toolsOff row", async () => (await call("follow.agent-settings", {})).toolsOff?.find(r => r.provider === PROVIDER) ?? null, { baseMs: 60_000 });
  report.why = row.why;
  assert.deepEqual(row.why, { reasons: ["host"], sure: true }, "Enable tools off is the reason, and Follow-up is sure");
  const cardsFile = join(home, "plugin-data", "follow-up", "tools-off-cards.json");
  await waitUntil("the card in the agent's chat", async () => { await client.sendAgentMessage(agent.id, "Again.").catch(() => {}); return JSON.parse(await fs.readFile(cardsFile, "utf8").catch(() => "{}")).carded?.includes(agent.id) || null; }, { baseMs: 90_000 });

  const SERVER_ID = (await fs.readFile(join(home, "server-id"), "utf8")).trim();
  const chatUrl = `${ORIGIN}/h/${SERVER_ID}/workspace/${encodeURIComponent(w.id)}?open=${encodeURIComponent(`agent:${agent.id}`)}`;
  const { chromium } = createRequire(join(process.env.PLAYWRIGHT_CORE, "package.json"))("playwright-core");
  browser = await launchBrowser(chromium, { executablePath: process.env.CHROMIUM, headless: true });
  const DESKTOP = { width: 1440, height: 900 }; const PHONE = { width: 390, height: 844 };
  const box = async locator => { const b = await locator.boundingBox(); return b && { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; };
  const shoot = async (name, viewport, scheme, go) => {
    const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 2, reducedMotion: "reduce", timezoneId: "UTC", locale: "en-US" });
    const page = await context.newPage(); page.setDefaultTimeout(45_000);
    try {
      await page.goto(ORIGIN);
      const target = await go(page);
      await target.scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
      const facts = await page.evaluate(() => ({ scrolls: document.scrollingElement.scrollWidth > document.documentElement.clientWidth + 1, text: `${document.title}\n${document.body.innerText}` }));
      assertNoRealNames(facts.text, name);
      assert.equal(facts.scrolls, false, `${name}: the page scrolls sideways`);
      const path = join(out, `${name}.png`);
      await page.screenshot({ path, animations: "disabled", caret: "hide" });
      report.shots.push({ name, path, scale: 2, box: await box(target) });
      log(name, path);
    } catch (error) {
      await page.screenshot({ path: join(out, `${name}-failed.png`) }).catch(() => {});
      throw new Error(`shot ${name}: ${error.message}`);
    } finally { await context.close(); }
  };
  // The notice's frame: the deepest element holding its title and its Read button.
  const notice = page => page.locator("div").filter({ has: page.getByText(NOTICE, { exact: true }) }).filter({ has: page.getByRole("button", { name: /^Read: / }) }).last();
  const card = page => page.getByTestId("follow-up-tools-off-card").filter({ visible: true }).first();
  // A deep link opened before the app connected to the host lands elsewhere: wait for the app, then retry the address.
  const openChat = async page => {
    await page.getByText("Follow-up", { exact: true }).first().waitFor({ state: "attached" }).catch(() => {});
    for (let i = 0; i < 3; i++) { await page.goto(chatUrl); if (await card(page).waitFor({ timeout: 15_000 }).then(() => true, () => false)) return card(page); }
    await card(page).waitFor(); return card(page);
  };
  const homeNotice = async page => { await openHome(page, { origin: ORIGIN, serverId: SERVER_ID }); await notice(page).waitFor(); return notice(page); };
  // The panel shot: Follow-up's header button opens the side panel beside the chat (the default opens the workspace tab).
  const display = async values => { const act = input => call("follow.agent-act", { agentId: agent.id, tool: "set_display", args: { values, ...input } }); const plan = await act({}); if (plan.planId) await act({ confirm: true, planId: plan.planId }); };
  await display({ header_button_opens: "side" });
  for (const scheme of ["light", "dark"]) {
    await shoot(`home-1440-${scheme}`, DESKTOP, scheme, homeNotice);
    await shoot(`home-phone-${scheme}`, PHONE, scheme, homeNotice);
    await shoot(`chat-1440-${scheme}`, DESKTOP, scheme, openChat);
    // Follow-up's panel beside the chat: its header button (the default opens the side panel).
    await shoot(`chat-panel-${scheme}`, DESKTOP, scheme, async page => {
      const c = await openChat(page);
      // The header's button is the rightmost visible "Follow-up" (the sidebar entry opens Home); it opens the side panel.
      const buttons = page.getByRole("button", { name: "Follow-up", exact: true }).filter({ visible: true });
      let best = null, bestX = -1;
      for (const b of await buttons.all()) { const box = await b.boundingBox(); if (box && box.x > bestX) { best = b; bestX = box.x; } }
      if (!best) throw new Error("no Follow-up header button");
      await best.click();
      if (await page.getByRole("toolbar", { name: "Status", exact: true }).filter({ visible: true }).count()) throw new Error("the header button opened Home, not the panel");
      if (!(await card(page).count())) throw new Error("the header button replaced the chat; the card is gone");
      await page.locator('[data-testid="follow-up-view-panel"]').filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      return c;
    });
    await shoot(`chat-phone-${scheme}`, PHONE, scheme, openChat);
  }
  // Got it on the card closes both, and the card is never added again for this agent.
  const context = await browser.newContext({ viewport: DESKTOP, colorScheme: "light" });
  const page = await context.newPage(); page.setDefaultTimeout(45_000);
  await page.goto(ORIGIN); await openChat(page);
  // The tools-off cards in this agent's timeline (not the carded list, which keeps each agent once).
  const timelineCards = async () => (await client.fetchAgentTimeline(agent.id, { projection: "canonical", limit: 200 })).entries.filter(e => JSON.stringify(e.item).includes("follow-tools-off")).length;
  const before = await timelineCards();
  await card(page).getByRole("button", { name: /^Read: / }).click();
  await card(page).waitFor({ state: "detached" }).catch(() => card(page).waitFor({ state: "hidden" }));
  // Home's reads done: the server still lists the provider (so only Read keeps the notice away), and Home has drawn
  // its Updates row (the same screen state the notice renders in), then it stays without the notice for a while.
  assert.ok((await call("follow.agent-settings", {})).toolsOff?.some(r => r.provider === PROVIDER), "the provider is still listed");
  await openHome(page, { origin: ORIGIN, serverId: SERVER_ID });
  await page.getByText("Acme checkout fixes", { exact: true }).filter({ visible: true }).first().waitFor();
  for (let i = 0; i < 6; i++) { assert.equal(await notice(page).count(), 0, "Got it on the card closed Home's notice too"); await page.waitForTimeout(500); }
  await context.close();
  // Another turn after Read: still one card.
  await client.sendAgentMessage(agent.id, "Once more.").catch(() => {});
  await new Promise(r => setTimeout(r, 3000));
  report.cards = { before, after: await timelineCards() };
  assert.equal(before, 1, "one card for the agent");
  assert.equal(report.cards.after, 1, "still one card after the session went on");
  await fs.writeFile(join(out, "tools-off.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(error?.stack ?? error);
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await client?.close().catch(() => {});
  // Still running (neither an exit code nor a signal yet): listen first, then stop it.
  if (daemon && daemon.exitCode === null && daemon.signalCode === null) { const exited = new Promise(r => daemon.once("exit", r)); daemon.kill("SIGTERM"); await exited; }
  if (process.exitCode) console.error(`kept ${root} (daemon.log)`); else await fs.rm(root, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
