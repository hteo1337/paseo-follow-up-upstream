// --only coordination-load: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["coordination-load"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, seeded, home }) => coordinationLoadShots({ shoot, seeded, home }),
};

/**
 * The main agent's load (`--only coordination-load`, invariant 886): 13 notes from its helper, each a turn the inbox
 * counts as an agent's, then the panel's main-agent line at 1440 and 390, light and dark.
 */
async function coordinationLoadShots({ shoot, seeded, home }) {
  const { CL_STATES, DESKTOP, PHONE, msg, openHome, sendAgentNote, until } = kit;
  const spec = CL_STATES[0];
  const w = seeded.workspaces.find(x => x.key === spec.key);
  const helper = w.helpers[0];
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8"));
  scripts[`agent:${w.agentId}`] = [msg("Noted; folding it into the plan.")];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  const notes = ["The card form validates on blur now.", "Saved cards load from the vault.", "3-D Secure redirect is wired.", "The retry banner reads the gateway's code.",
    "Wallet buttons sit above the card form.", "Tax lines come from the cart service.", "The receipt email has the new totals.", "Coupon errors say which rule failed.",
    "Address autocomplete is behind a flag.", "The order summary folds on phones.", "Gift cards apply before tax.", "The pay button shows the total.", "Express checkout skips the address step."];
  for (const [i, body] of notes.entries()) {
    const before = (await kit.client.fetchAgentTimeline(w.agentId, { projection: "canonical", limit: 200 })).entries.filter(e => e.item.type === "assistant_message").length;
    await sendAgentNote(kit.client, w.agentId, helper, body, `shots-cl-note-${i}`);
    await until(`${spec.title} answered note ${i + 1}`, async () => (await kit.client.fetchAgent(w.agentId)).agent?.status === "idle"
      && (await kit.client.fetchAgentTimeline(w.agentId, { projection: "canonical", limit: 200 })).entries.filter(e => e.item.type === "assistant_message").length > before, { tries: 240, every: 250 });
  }
  const phrase = /messages\sin\sthe\slast\shour\s·\s13\sfrom\sagents/; // \s: the phrase keeps its parts whole with no-break spaces
  const TALL = { width: DESKTOP.width, height: 1000 };
  for (const theme of ["light", "dark"]) {
    for (const [vp, suffix] of [[TALL, "desktop"], [PHONE, "phone"]]) {
      await shoot(`cl-view-${suffix}-${theme}`, vp, theme, async page => {
        // The workspace view from Home's row: the detail pane at 1440, the full view on a phone.
        await openHome(page); if (vp === PHONE) await page.setViewportSize(PHONE);
        await openHomeRow(page, spec.title);
        await page.getByText(phrase).filter({ visible: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(800);
        if (vp === PHONE && await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error("cl-view-phone scrolls sideways");
      });
    }
  }
}
