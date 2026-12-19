// End-to-end proof for invariants 468 and 469: a copy installed from Paseo's plugin list (the registry) gets updates,
// the Beta channel and rollback, and a copy that can't update itself says why.
//
// An isolated Paseo daemon (never the user's) with a fake npm registry and a fake Paseo plugin registry
// (PASEO_PLUGIN_REGISTRY) serving builds of this tree. In order:
//   1. `paseo plugin install acme/follow-up` installs the registry's reviewed pin (BASE) as a registry install, with
//      synthetic tracked workspaces and a plugin-settings marker. Settings → General shows the Beta channel.
//   2. Beta channel, a broken beta: Install now switches it to npm, probation fails, and it goes back to the registry
//      install at BASE (identity.registry again), data and settings intact.
//   3. Stable channel, a good stable: Install now switches it to npm at that version, data and settings intact.
//   4. Beta channel, a good beta: an ordinary npm update (the path an npm install always took), data intact.
//   5. The copy is replaced by a local folder install: the update controls show, disabled, with the command.
// Renders of Settings → General (1440, a 900 panel-width window, 390 phone; light and dark) go to --shots at the
// registry, switched and folder states. --renders-only stops after the registry and folder renders, and --tree <dir>
// packs another checkout (origin/main for the "before" renders).
//
//   PLAYWRIGHT_CORE=<playwright-core dir> CHROMIUM=<chrome> npx tsx scripts/check-registry-updates.mjs [--shots <dir>] [--tree <dir>] [--renders-only] [--keep]
//
// About 12 minutes (FOLLOW_UP_UPDATES_FAST: 60 s probation). Run it through harness-slot.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, writeFile, rm, cp } from "node:fs/promises";
import { existsSync, openSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fakeRegistry } from "./fake-registry.mjs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { createPaseoApi } from "@getpaseo/client";
import { freePort } from "./free-port.mjs";
import { harness, spawnDaemon } from "./harness.mjs";
import { harnessEnv, harnessConfig } from "./harness-env.mjs";
import { launchBrowser } from "./harness-browser.mjs";
await harness();

const exec = promisify(execFile);
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const keep = process.argv.includes("--keep");
const rendersOnly = process.argv.includes("--renders-only");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = line => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
const NAME = "paseo-follow-up", ID = "follow-up", REGISTRY_ID = "acme/follow-up";
const BASE = "9.0.0", BAD_BETA = "9.1.0-beta.0", STABLE = "9.0.1", GOOD_BETA = "9.1.0-beta.1";
const tree = resolve(arg("tree", "."));

const root = await mkdtemp(join(tmpdir(), "follow-registry-"));
const home = join(root, "home"), fixture = join(root, "fixture"), build = join(root, "build");
const shots = resolve(arg("shots", join(root, "shots")));
const dataDir = join(home, "plugin-data", ID);

// ── Tarballs: this tree at each version; `broken` makes the worker report a load error ──
const tarballs = new Map();
const describe = bytes => ({ bytes, integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`, shasum: createHash("sha1").update(bytes).digest("hex") });
async function packTree() {
  const packed = JSON.parse((await exec("npm", ["pack", "--json", "--pack-destination", build], { cwd: tree, timeout: 180_000, maxBuffer: 8 << 20 })).stdout)[0];
  const out = join(build, "tree"); await mkdir(out, { recursive: true });
  await exec("tar", ["-xzf", join(build, packed.filename), "-C", out]);
  return join(out, "package");
}
async function variant(source, version, broken) {
  const dir = join(build, `${version}${broken ? "-broken" : ""}`); await cp(source, join(dir, "package"), { recursive: true });
  const pkg = JSON.parse(await readFile(join(dir, "package/package.json"), "utf8")); pkg.version = version;
  await writeFile(join(dir, "package/package.json"), JSON.stringify(pkg, null, 2));
  if (broken) {
    const entry = join(dir, "package/index.server.ts"); const text = await readFile(entry, "utf8");
    const patched = text.replace("let loadError: string | null = null;", "let loadError: string | null = \"Broken on purpose by scripts/check-registry-updates.mjs.\";");
    assert.notEqual(patched, text, "the broken build patches loadError");
    await writeFile(entry, patched);
  }
  const file = join(build, `${version}${broken ? "-broken" : ""}.tgz`);
  await exec("tar", ["-czf", file, "-C", dir, "package"]);
  return describe(await readFile(file));
}

// ── Fake npm registry and fake Paseo plugin registry ──
const tags = { latest: BASE };
const pin = { version: BASE };
let registryUrl = "";
const registry = fakeRegistry({ name: NAME, registryId: REGISTRY_ID, tarballs, tags, pin, base: () => registryUrl });

// ── Daemon ──
let daemon = null, client = null, browser = null;
const port = await freePort(); const url = `ws://127.0.0.1:${port}/ws`;
const regPort = await freePort(); registryUrl = `http://127.0.0.1:${regPort}/`;
const env = harnessEnv(root, { home, set: { PASEO_DAEMON_URL: url, PASEO_RELAY_ENABLED: "false", PASEO_WEB_UI_ENABLED: "true",
  npm_config_registry: registryUrl, npm_config_cache: join(root, "npm-cache"), npm_config_prefer_online: "true", npm_config_audit: "false", npm_config_fund: "false", npm_config_update_notifier: "false",
  PASEO_PLUGIN_REGISTRY: registryUrl.replace(/\/+$/, ""), FOLLOW_UP_UPDATES_FAST: "1", FOLLOW_UP_TOOL_PROVIDERS: "followup-fixture" }, strip: ["NPM_CONFIG_REGISTRY"] });
const cli = async (...args) => JSON.parse((await exec("paseo", ["--home", home, "--json", ...args], { env, timeout: 300_000, maxBuffer: 8 << 20 })).stdout);
const own = async () => (await client.listPlugins()).find(p => p.id === ID) ?? null;
const shape = row => row ? { status: row.status, version: row.installation?.currentRevision ?? null, registry: row.installation?.identity?.registry?.id ?? null, kind: row.installation?.identity?.kind ?? row.source ?? null } : null;
const events = () => { try { return readFileSync(join(dataDir, "updates.jsonl"), "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };
const call = (method, input = {}) => client.invokePluginRpc(ID, method, input);
async function until(label, test, ms) {
  say(`waiting: ${label}`);
  for (const end = Date.now() + ms; Date.now() < end; await sleep(2_000)) { const v = await test().catch(() => null); if (v) return v; }
  throw new Error(`timed out: ${label}\nevents: ${JSON.stringify(events())}\nplugin: ${JSON.stringify(shape(await own().catch(() => null)))}`);
}
async function connect() {
  await client?.close().catch(() => {});
  client = new DaemonClient({ url, clientId: "follow-registry-check", clientType: "cli", reconnect: { enabled: true }, suppressSendErrors: true }); await client.connect();
}

// ── Renders: Settings → General's Updates part ──
const VIEWPORTS = [["1440", { width: 1440, height: 1100 }], ["panel", { width: 900, height: 1100 }], ["phone", { width: 390, height: 844 }]];
async function renderGeneral(name) {
  if (!browser) return [];
  const serverId = (await readFile(join(home, "server-id"), "utf8")).trim();
  const out = [];
  for (const scheme of ["light", "dark"]) for (const [label, vp] of VIEWPORTS) {
    const phone = label === "phone";
    const context = await browser.newContext({ viewport: vp, colorScheme: scheme, deviceScaleFactor: 1, });
    const page = await context.newPage();
    try {
      // As scripts/check-move.mjs: the plugin list first (the app settles its host), then Follow-up's screen.
      await page.goto(`http://127.0.0.1:${port}/settings/hosts/${serverId}/plugins`);
      await page.getByText("Plugin source", { exact: true }).first().waitFor({ timeout: 60_000 }).catch(() => {});
      await page.goto(`http://127.0.0.1:${port}/settings/hosts/${serverId}/plugins/${ID}/projects`);
      // Desktop says "Back to plugins"; a phone shows only an arrow over Follow-up's category list.
      await page.getByText("Back to plugins", { exact: true }).filter({ visible: true }).or(page.getByRole("button", { name: "General", exact: true }).filter({ visible: true })).first().waitFor({ timeout: 60_000 });
      const updates = page.getByText("Show What's new after updates", { exact: true }).filter({ visible: true });
      // Phones open Follow-up's screen on its category list: General is its first row, after "Back to plugins".
      if (!(await updates.first().isVisible().catch(() => false))) {
        await page.waitForTimeout(2_000);
        // The General row's summary ("Follow-up 9.0.0 · …") opens it; try a few times while the list settles.
        for (let i = 0; i < 4 && !(await updates.first().isVisible().catch(() => false)); i++) {
          // As screenshots.mjs's openSettingsAt: the category row is a button named by its title.
          const row = page.getByRole("button", { name: "General", exact: true }).filter({ visible: true }).first();
          const how = i === 0 ? {} : i === 1 ? { force: true } : null;
          await (how ? row.click({ timeout: 10_000, ...how }) : row.evaluate(el => el.click())).catch(e => say(`General click ${i}: ${String(e.message).split("\n")[0]}`));
          say(`after click ${i}: ${page.url()} buttons ${JSON.stringify(await page.getByRole("button").filter({ visible: true }).allInnerTexts().catch(() => []))}`.slice(0, 600));
          await page.waitForTimeout(2_000);
        }
      }
      await updates.first().waitFor({ state: "visible", timeout: 60_000 });
      // The Updates section's title sits right above the status card: start the shot there.
      await page.getByText("Updates", { exact: true }).filter({ visible: true }).first().scrollIntoViewIfNeeded();
      await page.evaluate(() => { const el = [...document.querySelectorAll("div")].find(d => d.childElementCount === 0 && d.textContent === "Updates"); el?.scrollIntoView({ block: "start" }); });
      await page.mouse.move(0, 0); await page.waitForTimeout(1_200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      const file = join(shots, `${name}-${label}-${scheme}.png`);
      await page.screenshot({ path: file });
      out.push({ file, overflow });
      say(`render ${file}${overflow ? " (OVERFLOW)" : ""}`);
    } catch (e) {
      await page.screenshot({ path: join(shots, `${name}-${label}-${scheme}-FAILED.png`) }).catch(() => {});
      say(`page text: ${JSON.stringify((await page.evaluate(() => document.body.innerText).catch(() => "")).slice(0, 2000))}`);
      throw e;
    } finally { await context.close(); }
  }
  return out;
}

const result = { steps: [], renders: {} };
const step = (name, detail = {}) => { result.steps.push({ name, ...detail }); say(`ok: ${name} ${JSON.stringify(detail)}`); };
try {
  await Promise.all([home, fixture, build, shots].map(p => mkdir(p, { recursive: true })));
  await new Promise(r => registry.listen(regPort, "127.0.0.1", r));
  const source = await packTree();
  tarballs.set(BASE, await variant(source, BASE, false));
  if (!rendersOnly) {
    tarballs.set(BAD_BETA, await variant(source, BAD_BETA, true));
    tarballs.set(STABLE, await variant(source, STABLE, false));
    tarballs.set(GOOD_BETA, await variant(source, GOOD_BETA, false));
  }
  say(`registry ${registryUrl}: ${[...tarballs.keys()].join(", ")}`);

  await writeFile(join(home, "config.json"), JSON.stringify(harnessConfig({ port, mcp: true, webUi: true })));
  await writeFile(join(fixture, "paseo-plugin.json"), JSON.stringify({ id: "followup-fixture", requirements: { paseo: ">=0.11.0" } }));
  await writeFile(join(fixture, "index.server.ts"), await readFile("scripts/fixture-provider.ts", "utf8"));
  const log = openSync(join(root, "daemon.log"), "a");
  daemon = spawnDaemon(["daemon", "run", "--home", home], { env, stdio: ["ignore", log, log] });
  for (let i = 0; i < 160; i++) { try { await cli("workspace", "ls"); break; } catch { assert.equal(daemon.exitCode, null, "isolated daemon exited"); if (i === 159) throw new Error("isolated daemon did not start"); await sleep(250); } }
  await connect();
  await cli("plugin", "install", fixture);

  // 1. The registry install.
  await cli("plugin", "install", REGISTRY_ID);
  const installed = shape(await own());
  assert.deepEqual([installed.status, installed.version, installed.registry], ["running", BASE, REGISTRY_ID], "installed from the plugin registry");
  await until("the worker answers", async () => (await call("follow.updates")).version === BASE, 120_000);
  // Skip setup so Settings shows plainly; synthetic tracked work and a plugin-settings marker.
  await call("follow.set-onboarding", { action: "skip" }).catch(e => say(`setup skip: ${e.message}`));
  await call("follow.set-follow-settings", { enable_follow_every: false }).catch(() => undefined);
  const api = createPaseoApi(client);
  const spaces = [];
  for (const title of ["acme-checkout-rollout", "acme-billing-migration"]) {
    const dir = join(root, "projects", title); await mkdir(dir, { recursive: true });
    const w = await api.workspaces.create({ title, source: { kind: "directory", path: dir } });
    await w.agents.create({ config: { provider: "followup-fixture/fixture", model: "fixture", modeId: "default" }, title: `${title} agent` });
    spaces.push(w);
    await call("follow.activate", { workspaceId: w.id });
  }
  const tracked = async () => (await call("follow.list", {})).workspaces.map(w => w.id).sort();
  const before = await tracked();
  assert.equal(before.length, 2);
  await mkdir(join(home, "plugin-settings", ID), { recursive: true });
  await writeFile(join(home, "plugin-settings", ID, "harness-marker.json"), JSON.stringify({ from: "check-registry-updates" }));
  const intact = async label => {
    assert.deepEqual(await tracked(), before, `${label}: the same tracked workspaces`);
    assert.ok(existsSync(join(home, "plugin-settings", ID, "harness-marker.json")), `${label}: plugin settings kept`);
    const notes = await call("follow.release-notes");
    assert.ok(notes.version && Array.isArray(notes.notes), `${label}: What's new answers`);
    return { tracked: before.length, notes: notes.notes.length };
  };
  await call("follow.set-updates", { mode: "notify", channel: "stable" });
  let view = await call("follow.updates", { check: "manual" });
  assert.equal(view.installKind, "registry");
  step("registry install", { plugin: installed, channels: view.channels, phase: view.phase.kind, nextCheckAt: view.nextCheckAt != null });

  const { chromium } = createRequire(join(process.env.PLAYWRIGHT_CORE ?? "", "package.json"))("playwright-core");
  browser = process.env.CHROMIUM ? await launchBrowser(chromium, { executablePath: process.env.CHROMIUM, headless: true }) : null;
  if (!browser) say("no CHROMIUM: skipping renders");
  result.renders.registry = await renderGeneral("registry");

  if (!rendersOnly) {
    // 2. Beta channel, a broken beta: the switch rolls back to the registry install.
    tags.beta = BAD_BETA;
    await call("follow.set-updates", { channel: "beta" });
    view = await call("follow.updates", { check: "manual" });
    assert.deepEqual([view.phase.kind, view.phase.version], ["available", BAD_BETA], "the beta channel offers the beta");
    await call("follow.install-update", { version: BAD_BETA, anyway: true });
    await until("the broken beta rolls back", async () => events().some(e => e.to === BAD_BETA && e.event === "rolled-back"), 8 * 60_000);
    await until("the registry install runs again", async () => { const r = shape(await own()); return r?.status === "running" && r.version === BASE && r.registry === REGISTRY_ID; }, 3 * 60_000);
    await until("the worker answers again", async () => (await call("follow.updates")).installKind === "registry", 120_000);
    const back = await intact("after the rollback");
    view = await call("follow.updates");
    assert.equal(view.phase.kind, "rolled-back");
    step("broken beta rolled back to the registry install", { plugin: shape(await own()), reason: events().find(e => e.to === BAD_BETA && e.event === "rolled-back")?.reason, switch: events().find(e => e.to === BAD_BETA && e.event === "installing")?.switch, ...back });

    // 3. Stable channel, a good stable: switched to npm.
    tags.latest = STABLE;
    await call("follow.set-updates", { channel: "stable" });
    view = await call("follow.updates", { check: "manual" });
    assert.deepEqual([view.phase.kind, view.phase.version], ["available", STABLE]);
    await call("follow.install-update", { version: STABLE, anyway: true });
    await until("the stable sticks", async () => events().some(e => e.to === STABLE && e.event === "updated"), 8 * 60_000);
    const switched = shape(await own());
    assert.deepEqual([switched.status, switched.version, switched.registry, switched.kind], ["running", STABLE, null, "npm"], "now an npm install, same id");
    await until("the worker answers on npm", async () => (await call("follow.updates")).installKind === "npm", 120_000);
    const afterStable = await intact("after the switch");
    view = await call("follow.updates");
    step("stable installed, switched to npm", { plugin: switched, history: view.history[0], ...afterStable });
    result.renders.switched = await renderGeneral("switched");

    // 4. Beta channel, a good beta: the ordinary npm path.
    tags.beta = GOOD_BETA;
    await call("follow.set-updates", { channel: "beta" });
    view = await call("follow.updates", { check: "manual" });
    assert.deepEqual([view.phase.kind, view.phase.version], ["available", GOOD_BETA]);
    await call("follow.install-update", { version: GOOD_BETA, anyway: true });
    await until("the beta sticks", async () => events().some(e => e.to === GOOD_BETA && e.event === "updated"), 8 * 60_000);
    const beta = shape(await own());
    assert.deepEqual([beta.status, beta.version, beta.kind], ["running", GOOD_BETA, "npm"]);
    assert.equal(events().find(e => e.to === GOOD_BETA && e.event === "installing")?.switch, undefined, "an npm install updates in place, no switch");
    await until("the worker answers on the beta", async () => (await call("follow.updates")).version === GOOD_BETA, 120_000);
    step("beta installed on npm (unchanged path)", { plugin: beta, ...await intact("after the beta") });
  }

  // 5. A local folder install: the controls show, disabled, with the command.
  await cli("plugin", "remove", ID);
  await cli("plugin", "install", source);
  await until("the folder install answers", async () => (await call("follow.updates")).installKind === "directory", 180_000);
  view = await call("follow.updates");
  step("local folder install", { kind: view.installKind });
  result.renders.folder = await renderGeneral("folder");
  for (const r of Object.values(result.renders).flat()) assert.equal(r.overflow, false, `${r.file}: no horizontal overflow`);
  result.ok = true;
  result.shots = shots;
  console.log(JSON.stringify(result, null, 2));
} catch (error) { process.exitCode = 1; console.error(error); } finally {
  await browser?.close().catch(() => {});
  await client?.close().catch(() => {});
  if (daemon) { daemon.kill("SIGTERM"); await sleep(3_000); if (daemon.exitCode === null) daemon.kill("SIGKILL"); }
  registry.close();
  if (!keep) await rm(root, { recursive: true, force: true }).catch(() => {}); else say(`kept ${root}`);
}
