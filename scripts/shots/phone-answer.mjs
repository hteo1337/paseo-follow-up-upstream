// --only phone-answer: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["phone-answer"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => phoneAnswerShots({ shoot, call, seeded }),
};

/**
 * Phone answer (`--only phone-answer`, invariant 266): PA_STATES' question answered with A on a 390x844 phone, from the
 * workspace's Follow-up tab and from Home's view, with the new workspace view on and off; then the tab after the answer.
 * Fails when the page shows Paseo's "Plugin failed" (the plugin's surface blanked) or scrolls sideways.
 */
async function phoneAnswerShots({ shoot: shootAny, call, seeded }) {
  const { PA_STATES, PHONE, actPlanned, openHome } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const spec = PA_STATES[0];
  const ws = seeded.workspaces.find(w => w.key === spec.key);
  const get = async () => (await call("follow.get", { workspaceId: ws.workspaceId }))?.workspace;
  let task = null;
  for (let i = 0; i < 60 && !task; i++) { task = (await get())?.obligations?.find(o => o.title.startsWith("Backfill")) ?? null; if (!task) await new Promise(r => setTimeout(r, 1000)); }
  if (!task) throw new Error("phone-answer: the task never landed");
  const ask = async n => call("follow.ask-question", { agentId: ws.agentId, title: `Resume from the cursor ${n}?`, question: `Should a failed export resume from its last cursor (run ${n}), or start over?`,
    options: [{ letter: "A", label: "Resume from the cursor", consequence: "Faster; trusts the cursor table." }, { letter: "B", label: "Start over", consequence: "Slower; never skips a row." }],
    recommend: "A", pr: "example/app#731", task: task.id, links: [{ url: "https://docs.acme.dev/ledger/export", label: "Export design" }] });
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const failed = async (page, name) => { const t = await page.evaluate(() => document.body.innerText); const m = t.match(/Plugin failed[^\n]*/); if (m) throw new Error(`${name}: ${m[0]}`); };
  const sideways = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${name} scrolls sideways`); };
  const openWs = async page => { await page.getByText(spec.title, { exact: true }).first().click({ timeout: 30000 }); await page.waitForTimeout(1500); };
  const openTab = async page => { await page.setViewportSize({ width: 1440, height: 900 }); await openWs(page); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await view(page, "tab").waitFor({ timeout: 60_000 }); await page.setViewportSize(PHONE); await page.waitForTimeout(2500); };
  const answer = async (page, n) => {
    const title = new RegExp(`Resume from the cursor ${n}\\?`);
    const row = page.getByRole("button", { name: title }).filter({ visible: true }).first();
    if (await row.count()) { await row.click({ position: { x: 60, y: 12 } }).catch(() => undefined); await page.waitForTimeout(1500); }
    await page.getByRole("radio", { name: /^A\. / }).filter({ visible: true }).first().click({ timeout: 20_000 }); await page.waitForTimeout(400);
    await page.getByRole("button", { name: /^Send/ }).filter({ visible: true }).first().click({ timeout: 20_000 });
    await page.waitForTimeout(4000);
  };
  let n = 0;
  for (const nv of [true, false]) {
    await actPlanned(call, ws.agentId, "set_display", { values: { enable_workspace_view_beta: nv } });
    const tag = nv ? "new" : "old";
    for (const theme of ["light", "dark"]) {
      const k = ++n; await ask(k);
      await shoot(`pa-${tag}-tab-before-${theme}`, PHONE, theme, async page => { await openTab(page); await failed(page, `pa-${tag}-tab-before`); await sideways(page, "pa"); });
      await shoot(`pa-${tag}-tab-answered-${theme}`, PHONE, theme, async page => { await openTab(page); await answer(page, k); await failed(page, `pa-${tag}-tab-answered`); });
      await shoot(`pa-${tag}-tab-after-${theme}`, PHONE, theme, async page => { await openTab(page); await failed(page, `pa-${tag}-tab-after`); await sideways(page, "pa"); });
    }
    const k = ++n; await ask(k);
    await shoot(`pa-${tag}-home-answered-light`, PHONE, "light", async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await page.waitForTimeout(2000); await answer(page, k); await failed(page, `pa-${tag}-home-answered`); });
    await shoot(`pa-${tag}-tab-after-home-light`, PHONE, "light", async page => { await openTab(page); await failed(page, `pa-${tag}-tab-after-home`); });
  }
}
