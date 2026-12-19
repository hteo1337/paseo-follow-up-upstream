// --only person-part: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["person-part"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded, call, home }) => personPartShots({ shoot, seeded, call, home }),
};

async function personPartShots({ shoot, seeded, call, home }) {
  const { DESKTOP, PERSON_PART_STATES, PHONE, log, msg, openHome, until } = kit;
  const w = seeded.workspaces.find(x => x.key === "pp-ledger");
  const spec = PERSON_PART_STATES[0];
  const ws = async () => (await call("follow.list", {})).workspaces.find(x => x.id === w.workspaceId);
  const pendingBatch = async (test = () => true) => {
    let batch = null;
    await until("Ledger migrations queued batch", async () => { await call("follow.refresh", {}); batch = (await ws())?.batches.find(b => b.state === "pending" && test(b)); return !!batch; }, { tries: 240, every: 500 });
    return batch;
  };
  const scriptsFile = join(home, "fixture-scripts.json");
  const agentSays = async steps => { const scripts = JSON.parse(await fs.readFile(scriptsFile, "utf8")); scripts[`agent:${w.agentId}`] = steps; await fs.writeFile(scriptsFile, JSON.stringify(scripts)); };
  const sendAndWait = async batch => {
    await call("follow.send", { workspaceId: w.workspaceId, batchId: batch.id });
    await until("Ledger migrations sent", async () => ["sent", "sending"].includes((await ws())?.batches.find(b => b.id === batch.id)?.state), { tries: 120, every: 500 });
  };
  const fixture = join(home, "gh-fixture.json");
  const editPr = async (n, change) => { const d = JSON.parse(await fs.readFile(fixture, "utf8")); d[n] = { ...d[n], ...change }; await fs.writeFile(fixture, JSON.stringify(d)); };
  const conflicts = async want => until(`#280 conflict ${want}`, async () => { await call("follow.refresh", {}); const prs = (await ws())?.prs ?? []; return want.every(([n, c]) => prs.find(p => p.number === n)?.snapshot?.conflict === c); }, { tries: 240, every: 500 });
  const homeShot = phone => async page => {
    await openHome(page);
    if (phone) await page.setViewportSize(PHONE);
    await openHomeRow(page, spec.title);
    await page.getByText("Pull requests", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1500);
    if (phone && await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error("person-part Home scrolls sideways at 390");
  };
  const state = async name => {
    await shoot(`pp-${name}-home-light`, DESKTOP, "light", homeShot(false));
    await shoot(`pp-${name}-home-phone-dark`, PHONE, "dark", homeShot(true));
    const parts = (await ws())?.batches.filter(b => b.waitingOn).map(b => ({ id: b.id, waitingOn: b.waitingOn, partGone: b.partGone ?? [] }));
    log(`person-part ${name}: ${JSON.stringify(parts)}`);
  };

  // a. Both conflicts go out; the agent answers in_progress with a part for a person, then GitHub shows both resolved.
  const first = await pendingBatch(b => b.tasks.filter(t => t.kind === "conflict").length === 2);
  await agentSays([msg("Rebasing #280 and #281.")]);
  await sendAndWait(first);
  await call("follow.acknowledge", { agentId: w.agentId, batchId: first.id, outcome: "in_progress", result: "Rebasing #280 and #281 onto main.",
    waitingOn: "Kai picks which migration number wins on #280 and #281." });
  await editPr(280, { conflict: false }); await editPr(281, { conflict: false });
  await conflicts([[280, false], [281, false]]);
  await state("stale");

  // b. #280 conflicts again: new work. The agent names a part that isn't a person's (its own subagent's run).
  await call("follow.control", { workspaceId: w.workspaceId, enable_auto_sends: false });
  await editPr(280, { conflict: true, head: "5e1d7b280" });
  await conflicts([[280, true]]);
  const second = await pendingBatch(b => b.id !== first.id && b.tasks.some(t => t.kind === "conflict"));
  await agentSays([msg("Rebasing #280 again.")]);
  await sendAndWait(second);
  await call("follow.acknowledge", { agentId: w.agentId, batchId: second.id, outcome: "in_progress", result: "Rebasing #280 again.",
    waitingOn: "Waiting on my subagent's test run." });
  await state("mistake");

  // c. The agent takes it back while staying in progress.
  await call("follow.acknowledge", { agentId: w.agentId, batchId: second.id, outcome: "in_progress", result: "Rebasing #280 again; nothing waits on a person.", waitingOn: "" })
    .catch(error => log(`person-part: taking the part back was refused: ${String(error?.message ?? error).split("\n")[0]}`));
  await state("taken-back");
}
