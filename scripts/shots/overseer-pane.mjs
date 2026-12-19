// --only overseer-pane: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["overseer-pane"],
  traits: ["overseer-provider"],
  init: k => { kit = k; },
  run: ({ shoot, call, home }) => overseerPaneShots({ shoot, call, home }),
};

/**
 * The Overseer's pane on Home (`--only overseer-pane`, invariant 1): Recent steps' read, never a Load button. Empty (just
 * started), running (a turn held at a fixture gate), loaded (its answer, live) and unloaded (after a daemon restart, its
 * saved transcript on disk), desktop and 390×844, light and dark. Fails if any state offers to load the conversation,
 * or if the unloaded pane isn't drawn from the saved transcript. Fictional names only.
 */
async function overseerPaneShots({ shoot, call, home }) {
  const { BASE, DESKTOP, PHONE, VIEW, bash, openHome } = kit;
  const visible = l => l.filter({ visible: true }).first();
  const ask = "What's blocked on review?";
  const answer = "Two workspaces wait on review. Billing retries needs a fix first; Onboarding email has a merge conflict.";
  const started = await call("follow.overseer-start", {});
  const id = started.agentId;
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8").catch(() => "{}"));
  scripts[`agent:${id}`] = [bash("gh pr list --search review-requested:@me", "#41 Billing retries\n#44 Onboarding email"), { gate: "overseer-pane" }, { item: { type: "assistant_message", text: answer } }];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  const open = (wait, size) => async page => {
    await openHome(page); if (size) await page.setViewportSize(size);
    await visible(page.getByRole("button", { name: /^Assistant\. / })).click();
    await visible(wait(page)).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(800);
    if (await page.getByText(/Load (recent steps|the conversation)/i).count()) throw new Error("the Assistant pane offers to load its conversation");
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error("the Assistant pane scrolls sideways");
  };
  const all = async (state, wait) => {
    for (const theme of ["light", "dark"]) {
      await shoot(`overseer-pane-${state}-${theme}`, DESKTOP, theme, open(wait));
      await shoot(`overseer-pane-${state}-phone-${theme}`, PHONE, theme, open(wait, PHONE));
    }
  };
  await all("empty", page => page.getByText(/^Nothing yet\. Ask it what needs you/));
  await call("follow.overseer-ask", { text: ask });
  for (let i = 0; !(await fs.stat(join(home, "fixture-gated-overseer-pane")).then(() => true, () => false)); i++) { if (i > 240) throw new Error("the Assistant's turn never reached its gate"); await new Promise(r => setTimeout(r, 250)); }
  await all("running", page => page.getByText("gh pr list --search review-requested:@me"));
  await fs.writeFile(join(home, "fixture-gate-overseer-pane"), "");
  await all("loaded", page => page.getByText(answer));
  // Unloaded: a daemon restart leaves the Overseer closed (not loaded). Its record points at a Claude transcript on disk,
  // which is what an unloaded Claude Overseer reads (server/transcript.ts); the pane must draw it, never load the agent.
  kit.daemon.kill("SIGTERM");
  for (let i = 0; i < 100 && kit.daemon.exitCode === null; i++) await new Promise(r => setTimeout(r, 100));
  if (kit.daemon.exitCode === null) kit.daemon.kill("SIGKILL");
  const agents = join(home, "agents");
  let record = null;
  for (const d of await fs.readdir(agents)) { const f = join(agents, d, `${id}.json`); if (await fs.stat(f).then(() => true, () => false)) record = f; }
  if (!record) throw new Error("no record for the Assistant");
  const raw = JSON.parse(await fs.readFile(record, "utf8"));
  const sessionId = "overseer-pane-saved";
  await fs.writeFile(record, JSON.stringify({ ...raw, provider: "claude", persistence: { ...(raw.persistence ?? {}), sessionId, nativeHandle: sessionId } }));
  const dir = join(home, ".claude", "projects", "overseer-pane");
  await fs.mkdir(dir, { recursive: true });
  const at = new Date(BASE + VIEW - 2 * 3600_000).toISOString();
  const lines = [
    { type: "user", timestamp: at, message: { role: "user", content: "Which PRs are waiting on me?" } },
    { type: "assistant", timestamp: at, message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "gh pr list --search review-requested:@me" } }] } },
    { type: "user", timestamp: at, message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "#41 Billing retries\n#44 Onboarding email" }] } },
    { type: "assistant", timestamp: at, message: { role: "assistant", content: [{ type: "text", text: "Two: Billing retries (#41) and Onboarding email (#44). Billing retries is smaller; review it first." }] } },
  ];
  await fs.writeFile(join(dir, `${sessionId}.jsonl`), lines.map(l => JSON.stringify(l)).join("\n") + "\n");
  await kit.respawnDaemon();
  for (let i = 0; ; i++) { try { await call("follow.inbox-list", {}); break; } catch { if (i > 240) throw new Error("the worker did not come back"); await new Promise(r => setTimeout(r, 250)); } }
  await all("unloaded", page => page.getByText(/^Saved chat/));
}
