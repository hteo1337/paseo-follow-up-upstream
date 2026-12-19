// --only coordination-lanes (coordination-lanes-follow-files): a workspace whose four open PRs all change one file and
// whose tasks declare the files they edit (touches). The opened Agent's tasks card names the hot files on one line.
// 1440 (the side panel beside the chat) and 390 (the larger view), light and dark. All data fictional.
let kit;
const rpc = (name, input) => ({ rpc: name, input });
const msg = text => ({ item: { type: "assistant_message", text } });
const ok = name => ({ name, status: "COMPLETED", conclusion: "SUCCESS" });
const TITLE = "Docs site rework";
const PROMPT = "ACME-742: rework the docs site by area: reference, quickstart, header.";
const PR = n => `example/app#${n}`;

export default {
  names: ["coordination-lanes"],
  review: true,
  init: k => { kit = k; },
  pulls: () => ({
    4701: { title: "Move the API pages under Reference", state: "OPEN", author: "dana", checks: [ok("test"), ok("lint")], files: ["docs/nav.json", "docs/reference/api.md", "docs/reference/errors.md"] },
    4702: { title: "Rewrite the quickstart", state: "OPEN", author: "dana", checks: [ok("test"), ok("lint")], files: ["docs/nav.json", "docs/quickstart.md"] },
    4703: { title: "Add a search box to the header", state: "OPEN", author: "dana", checks: [ok("test"), ok("lint")], files: ["docs/nav.json", "site/header.tsx", "site/search.tsx"] },
    4704: { title: "Darker code blocks", state: "OPEN", author: "dana", checks: [ok("test"), ok("lint")], files: ["docs/nav.json", "site/theme.css", "site/header.tsx"] },
  }),
  states: () => [{ key: "coordination-lanes", title: TITLE, minute: 196, prompt: PROMPT, flag: false,
    steps: [rpc("follow.enroll", { goal: "ACME-742 Docs site rework" }),
      ...[4701, 4702, 4703, 4704].map(n => rpc("follow.register-pr", { repo: "example/app", number: n, stack: `Docs ${n}` })),
      rpc("follow.obligation", { title: "Check the old API links redirect after the move", status: "waiting", afterPrs: [PR(4701)] }),
      rpc("follow.obligation", { title: "Add the new quickstart to the sidebar", status: "pending", touches: ["docs/nav.json"] }),
      rpc("follow.obligation", { title: "Keyboard shortcut for the search box", status: "pending", touches: ["site/header.tsx"] }),
      rpc("follow.obligation", { title: "Screenshot the dark code blocks for the changelog", status: "pending", touches: ["site/theme.css"] }),
      msg("Four PRs are open, one per area. The navigation file is in all of them, so I'll land those edits last.")] }],
  run: ({ shoot, call, seeded }) => shots({ shoot, call, seeded }),
};

async function shots({ shoot, call, seeded }) {
  const { DESKTOP, PHONE, openChat, until } = kit;
  const w = seeded.workspaces.find(x => x.key === "coordination-lanes");
  // The PRs' files come with Follow-up's full read of each PR: wait until all four carry them.
  await until(`${TITLE}: four PRs read with their files`, async () => {
    try { const r = await call("follow.get", { workspaceId: w.workspaceId }); return r.workspace.prs.filter(p => p.snapshot?.files?.length).length === 4; } catch { return false; }
  }, { tries: 600, every: 500 });
  const line = /docs\/nav\.json is in 4 open PRs and 1 task/;
  const TALL = { width: DESKTOP.width, height: 1100 };
  const fold = page => page.getByRole("button", { name: /^Agent's tasks, / }).filter({ visible: true }).last();
  const expand = async page => {
    await fold(page).waitFor({ timeout: 60_000 });
    if ((await fold(page).getAttribute("aria-expanded")) !== "true") await fold(page).click();
    await page.getByText(line).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
  };
  const sideways = async page => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error("coordination-lanes scrolls sideways"); };
  for (const theme of ["light", "dark"]) {
    await shoot(`lanes-panel-1440-${theme}`, TALL, theme, async page => {
      await page.setViewportSize(TALL); await openChat(page, TITLE, PROMPT);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await expand(page);
      await fold(page).evaluate(el => el.scrollIntoView({ block: "start" })); await page.waitForTimeout(600);
    });
    await shoot(`lanes-phone-390-${theme}`, PHONE, theme, async page => {
      await openChat(page, TITLE, PROMPT);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await page.setViewportSize(PHONE); await expand(page);
      await fold(page).evaluate(el => el.scrollIntoView({ block: "start" })); await page.waitForTimeout(600); await sideways(page);
    });
  }
}
