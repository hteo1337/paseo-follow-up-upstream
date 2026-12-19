// --only assistant-forward (assistant-forwards-come-from-the-assistant, invariant 1016): the developer's words the
// Assistant passed to an agent, in that agent's own Paseo chat. "Before" is what main sent (a plain message, the same
// right-aligned bubble as the developer's typing); "after" goes through the real send_to_agent and the message queue,
// sent as the Assistant's own agent, so Paseo draws its "Sent by" bubble. 1440 and 390, light and dark. All invented.
// No version floor of its own: on a host that can't take agent senders (no agentMessageProvenance), "after" is the
// plain fallback, and the scene checks that instead of a header.
let kit;
const msg = text => ({ item: { type: "assistant_message", text } });
const rpc = (name, input) => ({ rpc: name, input });
const WORDS = "keep the old export format behind a flag until the next release";
const FORWARD = `From the developer via the Assistant: ${WORDS}`;
const REPLY = "Got it: the old format stays behind a flag until the next release.";
const BEFORE = { key: "fwd-before", title: "Export formats (before)", minute: 120, prompt: "ACME-911: add CSV and JSON export to the reports page.", flag: false,
  steps: [rpc("follow.enroll", { goal: "ACME-911 Report exports" }), msg("CSV export is in; JSON next.")] };
const AFTER = { ...BEFORE, key: "fwd-after", title: "Export formats (after)", minute: 110, prompt: "ACME-912: add CSV and JSON export to the billing page." };

export default {
  names: ["assistant-forward"],
  review: true,
  paseo: 16,
  traits: ["overseer-provider"],
  init: k => { kit = k; },
  states: () => [BEFORE, AFTER],
  run: ({ shoot, call, seeded, home }) => shots({ shoot, call, seeded, home }),
};

async function shots({ shoot, call, seeded, home }) {
  const { DESKTOP, PHONE, openChat, until } = kit;
  const fs = await import("node:fs/promises");
  const { join } = await import("node:path");
  const ws = key => seeded.workspaces.find(w => w.key === key);
  const answer = async agentId => {
    const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
    scripts[`agent:${agentId}`] = [msg(REPLY)];
    await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  };
  const answered = agentId => until(`${agentId} answered`, async () => (await kit.client.fetchAgentTimeline(agentId, { projection: "canonical", limit: 50 })).entries.some(e => e.item.type === "assistant_message" && e.item.text === REPLY), { tries: 240, every: 250 });
  // Before: main's send, a plain message with no sender.
  await answer(ws("fwd-before").agentId);
  await kit.client.sendMessage(ws("fwd-before").agentId, FORWARD, { messageId: (await import("node:crypto")).randomUUID(), activeTurnBehavior: "steer" });
  await answered(ws("fwd-before").agentId);
  // After: the real path, the Assistant's send_to_agent through Follow-up's queue.
  await call("follow.overseer-start", {});
  let assistant = null;
  await until("the Assistant's agent", async () => {
    const list = await kit.client.fetchAgents({});
    assistant = list.entries.map(e => e.agent).find(a => a.labels?.["follow-up.overseer"]) ?? null;
    return !!assistant;
  }, { tries: 240, every: 250 });
  await answer(ws("fwd-after").agentId);
  await call("follow.overseer-act", { agentId: assistant.id, tool: "send_to_agent", args: { agentId: ws("fwd-after").agentId, text: WORDS } });
  // The harness clock is pinned, so the queue's quiet window never ends on its own: press its Try now (retry), which
  // sends the same saved item at once through the same path.
  const queued = (await call("follow.queue-list", { agentId: ws("fwd-after").agentId })).items.find(i => i.id.startsWith(`message:${ws("fwd-after").agentId}:`));
  if (!queued) throw new Error("send_to_agent queued nothing");
  await call("follow.queue-action", { itemId: queued.id, action: "retry" });
  await answered(ws("fwd-after").agentId);
  const sentBy = page => page.getByText(/^Sent by /).filter({ visible: true });
  // The same check the host side makes before it names a sender (server/daemon.ts namedSender).
  const named = kit.client.getLastServerInfoMessage?.()?.features?.agentMessageProvenance === true;
  const TALL = { ...DESKTOP };
  for (const theme of ["light", "dark"]) for (const [vp, suffix] of [[TALL, "desktop"], [PHONE, "phone"]]) for (const spec of [BEFORE, AFTER]) {
    await shoot(`${spec.key}-${suffix}-${theme}`, vp, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, spec.title, spec.prompt);
      if (vp === PHONE) await page.setViewportSize(PHONE);
      await page.getByText(REPLY).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      const bubbles = await sentBy(page).count();
      if (spec === AFTER && named && !bubbles) throw new Error("the forward has no Sent by header");
      if (spec === AFTER && !named && bubbles) throw new Error("the plain fallback shows a Sent by header");
      if (spec === BEFORE && bubbles) throw new Error("main's plain send shows a Sent by header");
      await page.getByText(WORDS, { exact: false }).filter({ visible: true }).first().scrollIntoViewIfNeeded();
      await page.mouse.move(vp.width - 4, vp.height - 4); // no sidebar hover card over the chat
      await page.waitForTimeout(600);
    });
  }
}
