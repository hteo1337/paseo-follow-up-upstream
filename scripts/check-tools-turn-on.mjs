// Turn on Paseo's tools, by a person only (tools-turn-on-waits-for-a-person, invariant 918), end to end on a real Paseo
// 0.21 daemon. The same isolated setup as check-tools-off.mjs: agent MCP on, Enable tools off, one fake ACP provider
// "Acme ACP". The agent's session opens without tools; Home's notice, the chat card (also beside Follow-up's panel) and
// Settings → Agents show Turn on, at 1440×900 and 390×844, light and dark. Then the host-wide confirm line, and the
// result after the press: Paseo's own config now reads Enable tools on (read back through Paseo's config API), and the
// line says to start a new agent. Writes PNGs and `turn-on.json` (each shot's box, for the red boxes). Invented names.
//
//   PLAYWRIGHT_CORE=<dir> CHROMIUM=<bin> HARNESS_PASEO=system ~/paseo-harness/tools/harness-slot \
//     node scripts/check-tools-turn-on.mjs --out <dir>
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
await harness();

const exec = promisify(execFile);
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const out = resolve(arg("--out", "turn-on-shots"));
const PROVIDER = "acme-acp"; const LABEL = "Acme ACP";
const NOTICE = `Agents on ${LABEL} get none of Follow-up's tools`;
const CARD = `This ${LABEL} agent has none of Follow-up's tools`;
const root = await fs.mkdtemp(join(tmpdir(), "follow-turn-on-"));
const home = join(root, "home"); const plugin = join(root, "plugin"); const bin = join(root, "bin");
await Promise.all([home, plugin, bin, out].map(p => fs.mkdir(p, { recursive: true })));
const port = await freePort();
const url = `ws://127.0.0.1:${port}/ws`; const ORIGIN = `http://127.0.0.1:${port}`;
const log = (...a) => console.log("[turn-on]", ...a);
let daemon; let client; let browser;
const report = { paseo: null, why: null, turnOn: null, after: null, shots: [] };

try {
  await fs.copyFile("scripts/fake-acp-agent.mjs", join(bin, "fake-acp-agent.mjs"));
  const acme = { extends: "acp", label: LABEL, description: "A fictional ACP agent (harness only)", command: [process.execPath, join(bin, "fake-acp-agent.mjs")], env: { FAKE_ACP_RECORD: join(root, "acp-record.jsonl") } };
  await fs.writeFile(join(home, "config.json"), JSON.stringify(harnessConfig({ port, mcp: true, webUi: true, providers: { [PROVIDER]: acme }, tools: { enabled: false } })));
  const packed = JSON.parse((await exec("npm", ["pack", "--json", "--pack-destination", root], { timeout: 120_000 })).stdout)[0];
  await exec("tar", ["-xzf", join(root, packed.filename), "--strip-components=1", "-C", plugin]);
  const env = harnessEnv(root, { home, set: { PASEO_DAEMON_URL: url, PASEO_RELAY_ENABLED: "false", PASEO_WEB_UI_ENABLED: "true" } });
  const cli = async (...args) => JSON.parse((await exec("paseo", ["--home", home, "--json", ...args], { env, timeout: 120_000, maxBuffer: 1 << 22 })).stdout);
  report.paseo = (await exec("paseo", ["--version"], { env })).stdout.trim();
  daemon = spawnDaemon(["daemon", "run", "--home", home], { env, stdio: ["ignore", openSync(join(root, "daemon.log"), "a"), openSync(join(root, "daemon.log"), "a")] });
  await waitUntil("the isolated daemon", async () => { assert.equal(daemon.exitCode, null, "isolated daemon exited"); try { await cli("workspace", "ls"); return true; } catch { return false; } }, { baseMs: 30_000 });
  await cli("plugin", "install", plugin);
  client = new DaemonClient({ url, clientId: "follow-turn-on", clientType: "cli", reconnect: { enabled: false }, suppressSendErrors: true }); await client.connect();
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
  report.why = row.why; report.turnOn = row.turnOn;
  assert.deepEqual(row.turnOn, ["host"], "Turn on is offered for the host's Enable tools");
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
  // The notice's own box (not the Updates header above it).
  const notice = page => page.getByTestId("follow-up-tools-off-notice").filter({ visible: true }).filter({ has: page.getByText(NOTICE, { exact: true }) }).first();
  const card = page => page.getByTestId("follow-up-tools-off-card").filter({ visible: true }).first();
  // A deep link opened before the app connected to the host lands elsewhere: wait for the app, then retry the address.
  const openChat = async page => {
    await page.getByText("Follow-up", { exact: true }).first().waitFor({ state: "attached" }).catch(() => {});
    for (let i = 0; i < 3; i++) { await page.goto(chatUrl); if (await card(page).waitFor({ timeout: 15_000 }).then(() => true, () => false)) return card(page); }
    await card(page).waitFor(); return card(page);
  };
  const homeNotice = async page => { await openHome(page, { origin: ORIGIN, serverId: SERVER_ID }); await notice(page).waitFor(); return notice(page); };
  const turnOn = page => page.getByTestId("follow-up-turn-on").filter({ visible: true }).first();
  const inNotice = async page => { const n = await homeNotice(page); await turnOn(page).waitFor(); return n; };
  const inCard = async page => { const c = await openChat(page); await c.getByTestId("follow-up-turn-on").waitFor(); return c; };
  const settingsUrl = `${ORIGIN}/settings/hosts/${SERVER_ID}/plugins/follow-up/agents`;
  const inSettings = async page => {
    await page.getByText("Follow-up", { exact: true }).first().waitFor({ state: "attached" }).catch(() => {});
    for (let i = 0; i < 3; i++) { await page.goto(settingsUrl); if (await turnOn(page).waitFor({ timeout: 15_000 }).then(() => true, () => false)) break; }
    const b = turnOn(page); await b.waitFor();
    return b.locator("xpath=..");
  };
  // The header button docks Follow-up's side panel beside the chat (Display header_button_opens: side), so the panel
  // shot shows the card next to it.
  const display = await call("settings.display.read", {});
  await call("settings.display.write", { revision: display.revision, values: { ...display.values, header_button_opens: "side" } });
  for (const scheme of ["light", "dark"]) {
    await shoot(`home-1440-${scheme}`, DESKTOP, scheme, inNotice);
    await shoot(`home-phone-${scheme}`, PHONE, scheme, inNotice);
    await shoot(`chat-1440-${scheme}`, DESKTOP, scheme, inCard);
    await shoot(`chat-panel-${scheme}`, DESKTOP, scheme, async page => {
      const c = await inCard(page);
      // The header's Follow-up button, not the sidebar's Follow-up row of the same name: the one furthest right.
      const named = page.getByRole("button", { name: "Follow-up", exact: true }).filter({ visible: true });
      const xs = await Promise.all((await named.all()).map(async b => (await b.boundingBox())?.x ?? -1));
      await named.nth(xs.indexOf(Math.max(...xs))).click();
      await page.waitForTimeout(1500);
      return c;
    });
    await shoot(`chat-phone-${scheme}`, PHONE, scheme, inCard);
    await shoot(`settings-1440-${scheme}`, DESKTOP, scheme, inSettings);
    // The host-wide switch asks first, in a line that says it reaches every provider.
    for (const [name, viewport] of [["1440", DESKTOP], ["phone", PHONE]]) await shoot(`confirm-${name}-${scheme}`, viewport, scheme, async page => {
      const n = await inNotice(page); await turnOn(page).click();
      await page.getByTestId("follow-up-turn-on-confirm").filter({ visible: true }).first().waitFor();
      assert.match(await n.innerText(), /every provider on this host/);
      // While it asks, the row holds only the answer: Turn on for every provider and Cancel.
      assert.equal(await n.getByRole("button", { name: /^Read: / }).count(), 0, "Read hidden while the confirm is open");
      assert.equal(await n.getByRole("button", { name: /^Open Settings/ }).count(), 0, "Settings hidden while the confirm is open");
      return n;
    });
  }
  // The press: Paseo's config reads Enable tools on, and the line says to start a new agent.
  for (const scheme of ["light", "dark"]) {
    if (scheme === "dark") await api.config.patch({ tools: { enabled: false } });
    await shoot(`done-1440-${scheme}`, DESKTOP, scheme, async page => {
      const n = await inNotice(page); await turnOn(page).click();
      await page.getByTestId("follow-up-turn-on-yes").filter({ visible: true }).first().click();
      await n.getByText(/^Turned on in Paseo/).waitFor();
      // The result takes the reason's place: the card never says off and on at once.
      assert.doesNotMatch(await n.innerText(), /is off on this host/);
      assert.equal(await n.getByTestId("follow-up-turn-on").count(), 0, "no Turn on after it's on");
      return n;
    });
    const after = await api.config.get();
    assert.equal(after.config?.tools?.enabled, true, "Paseo's config reads Enable tools on after the press");
    report.after = after.config?.tools;
  }
  const file = JSON.parse(await fs.readFile(join(home, "config.json"), "utf8"));
  assert.equal(file.daemon?.tools?.enabled, true, "Paseo wrote it to its own config.json");
  await fs.writeFile(join(out, "turn-on.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(error?.stack ?? error);
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await client?.close().catch(() => {});
  if (daemon && daemon.exitCode === null) { daemon.kill("SIGTERM"); await new Promise(r => daemon.once("exit", r)); }
  if (process.exitCode) console.error(`kept ${root} (daemon.log)`); else await fs.rm(root, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
