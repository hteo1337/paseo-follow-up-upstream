// --only now-line: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["now-line"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => nowLineShots({ shoot }),
};

/**
 * What each agent is working on (`--only now-line`, the-line-takes-its-first-source): the panel's agent lines and Home's
 * rows for the four states (stated with its steps, stated without, Follow-up's repair, nothing stated), desktop and
 * phone, light and dark. Phones reach the panel through the larger view; nothing may scroll sideways.
 */
async function nowLineShots({ shoot }) {
  const { DESKTOP, NOW_LINE_STATES, PHONE, WORKSPACES, openChat, openHome } = kit;
  const TALL = { width: DESKTOP.width, height: 1000 };
  const states = [
    { name: "steps", spec: NOW_LINE_STATES[0], line: "Capping the retry gap" },
    { name: "plain", spec: NOW_LINE_STATES[1], line: "Releasing the beta" },
    { name: "follow-up", spec: WORKSPACES.find(w => w.key === "invoices"), line: /^(Fixing CI on|Repairing|Answering review on|Resolving conflicts on|Restacking) #/ },
    { name: "nothing", spec: WORKSPACES.find(w => w.key === "audit"), line: /^Main agent · working \S+$/ },
  ];
  const noSideways = name => async page => { if (await page.evaluate(() => document.documentElement.scrollWidth) > PHONE.width) throw new Error(`${name} scrolls sideways`); };
  const visible = (page, line) => page.getByText(line).filter({ visible: true }).first();
  for (const theme of ["light", "dark"]) {
    for (const st of states) {
      await shoot(`nl-panel-${st.name}-${theme}`, TALL, theme, async page => {
        await openChat(page, st.spec.title, st.spec.prompt);
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await visible(page, st.line).waitFor({ timeout: 60_000 });
      });
      await shoot(`nl-panel-${st.name}-phone-${theme}`, PHONE, theme, async page => {
        await openChat(page, st.spec.title, st.spec.prompt);
        await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
        await page.setViewportSize(PHONE);
        await visible(page, st.line).waitFor({ timeout: 60_000 });
        await noSideways(`nl-panel-${st.name}-phone`)(page);
      });
    }
    await shoot(`nl-home-${theme}`, DESKTOP, theme, async page => { await openHome(page); await visible(page, "Capping the retry gap").waitFor({ timeout: 60_000 }); });
    await shoot(`nl-home-phone-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE);
      const line = page.getByText("Capping the retry gap").first(); await line.waitFor({ state: "attached", timeout: 60_000 });
      await line.evaluate(el => el.scrollIntoView({ block: "center" })); await noSideways("nl-home-phone")(page);
    });
  }
}
