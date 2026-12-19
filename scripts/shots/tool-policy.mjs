// --only tool-policy: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["tool-policy"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, cli, home }) => toolPolicyShots({ shoot, call, cli, home }),
};

/**
 * A Paseo tool policy that blocks Follow-up's tools (`--only tool-policy`, invariant 484): what the last session on the
 * fixture provider said (two Follow-up tools in its `disabledTools`) is seeded in provider-capabilities.json, the
 * worker reloads to read it, and Settings → Agents shows the note under the rows. Desktop 1440 and 390, light and dark;
 * writes tool-policy-boxes.json (the note's box per shot) for the red boxes.
 */
async function toolPolicyShots({ shoot, call, cli, home }) {
  const { DESKTOP, PHONE, openSettingsAt, out, until } = kit;
  const file = join(home, "plugin-data", "follow-up", "provider-capabilities.json");
  await fs.writeFile(file, JSON.stringify({ providers: { "followup-fixture": { appendSystemPrompt: true, blockedTools: ["follow_needs_you", "follow_show_card"], at: Date.now() } } }));
  await cli("plugin", "reload", "follow-up");
  const NOTE = /^Paseo's tool policy for .* blocks 2 Follow-up tools/;
  await until(() => "the reloaded worker's tool-policy note", async () => ((await call("follow.agent-settings", { catalog: true }).catch(() => null))?.notes ?? []).some(l => NOTE.test(l)), { tries: 120, every: 500 });
  const boxes = {};
  for (const theme of ["light", "dark"]) for (const [device, size] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    const name = `tool-policy-settings-agents-${device}-${theme}`;
    await shoot(name, size, theme, async page => {
      await page.setViewportSize(size); await openSettingsAt(page, "agents", size);
      const note = page.getByText(NOTE).filter({ visible: true }).first();
      await note.waitFor({ timeout: 60_000 });
      await note.evaluate(el => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(600);
      if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`);
      const b = await note.boundingBox();
      boxes[`${name}@${page.viewportSize().width}`] = b ? [Math.round(b.x - 6), Math.round(b.y - 6), Math.round(b.width + 12), Math.round(b.height + 12)] : null;
    });
  }
  await fs.writeFile(join(out, "tool-policy-boxes.json"), JSON.stringify(boxes, null, 2));
}
