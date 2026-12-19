// --only note-turns: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["note-turns"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded, home }) => noteTurnShots({ shoot, seeded, home }),
};

/**
 * A note from another agent is its own turn (`--only note-turns`, invariant 892): three notes from the helper, each
 * answered, then the workspace view's Chat section (from Home's row) at 1440 and 390, light and dark.
 */
async function noteTurnShots({ shoot, seeded, home }) {
  const { DESKTOP, NT_STATES, PHONE, msg, openHome, sendAgentNote, until } = kit;
  const spec = NT_STATES[0];
  const w = seeded.workspaces.find(x => x.key === spec.key);
  const helper = w.helpers[0];
  const notes = [["Boosted exact title matches; the top-3 hit rate is up.", "Good, keep the boost behind the flag."], ["Synonyms load from the catalog now.", "Thanks, I'll fold synonyms into the plan."], ["Typo tolerance is on for queries over 4 letters.", "Noted; that closes the ranking list."]];
  for (const [i, [body, answer]] of notes.entries()) {
    const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
    scripts[`agent:${w.agentId}`] = [msg(answer)];
    await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
    await sendAgentNote(kit.client, w.agentId, helper, body, `shots-nt-note-${i}`);
    await until(`${spec.title} answered note ${i + 1}`, async () => (await kit.client.fetchAgent(w.agentId)).agent?.status === "idle"
      && (await kit.client.fetchAgentTimeline(w.agentId, { projection: "canonical", limit: 50 })).entries.some(e => e.item.type === "assistant_message" && e.item.text === answer), { tries: 240, every: 250 });
  }
  const TALL = { width: DESKTOP.width, height: 1000 };
  for (const theme of ["light", "dark"]) {
    for (const [vp, suffix] of [[TALL, "desktop"], [PHONE, "phone"]]) {
      await shoot(`nt-chat-${suffix}-${theme}`, vp, theme, async page => {
        await openHome(page); if (vp === PHONE) await page.setViewportSize(PHONE);
        await openHomeRow(page, spec.title);
        await page.getByText(/that closes the ranking list/).filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
      });
    }
  }
}
