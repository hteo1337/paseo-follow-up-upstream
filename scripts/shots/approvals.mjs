// --only approvals: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["approvals"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call, seeded }) => approvalShots({ shoot, call, seeded }),
};

async function approvalShots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, PHONE, actPlanned, failures, log, openHome } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = seeded.workspaces.find(w => w.key === "ap-checkout");
  // The agent's own plan and confirm: it files the request and installs nothing.
  const reply = await actPlanned(call, ws.agentId, "set_up_send_to_paseo", { action: "install" });
  log(`approvals: confirm answered ${JSON.stringify(reply)}`);
  if (reply?.ran !== false) failures.push("approvals: the agent's confirm didn't answer ran: false");
  const view = await call("follow.send-to-paseo", { fresh: true });
  if (view.state !== "absent") failures.push(`approvals: Send to Paseo reads ${view.state} after the agent's confirm; nothing should be installed`);
  const size = { ...DESKTOP, height: 900 };
  const row = page => page.getByText("Install and start Send to Paseo?", { exact: true }).filter({ visible: true }).first();
  const report = async (page, name) => {
    const seen = await page.evaluate(() => [...document.querySelectorAll("[aria-label]")].filter(el => el.getClientRects().length)
      .map(el => el.getAttribute("aria-label")).filter(l => /needs you|approve|decline|send to paseo/i.test(l)).slice(0, 20));
    log(`${name}: ${[...new Set(seen)].join(" | ") || "nothing labelled"}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) failures.push(`approvals: ${name} scrolls sideways`);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`approval-home-1440-${theme}`, size, theme, async page => {
      await page.setViewportSize(size); await openHome(page); await row(page).waitFor({ timeout: 60_000 });
      page.keepPointer = true; await page.mouse.move(720, 6); await page.waitForTimeout(600); await report(page, `approval-home-1440-${theme}`);
    });
    await shoot(`approval-phone-390-${theme}`, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await row(page).waitFor({ timeout: 60_000 }); await page.waitForTimeout(600); await report(page, `approval-phone-390-${theme}`);
    });
  }
  // Decline drops it: the row goes and nothing was installed.
  await shoot("approval-declined-1440-light", size, "light", async page => {
    await page.setViewportSize(size); await openHome(page);
    // The wide copy re-runs this drive after the row is already gone: then it only shoots Needs you as it is.
    if (await row(page).waitFor({ timeout: 20_000 }).then(() => true, () => false)) {
      await page.getByRole("button", { name: /^Decline/ }).filter({ visible: true }).first().click();
      await row(page).waitFor({ state: "detached", timeout: 30_000 }).catch(() => failures.push("approvals: the row stayed after Decline"));
    } else await page.getByText("Nothing needs you", { exact: false }).first().waitFor({ timeout: 30_000 });
    page.keepPointer = true; await page.mouse.move(720, 6); await page.waitForTimeout(600); await report(page, "approval-declined-1440-light");
  });
  const after = await call("follow.send-to-paseo", { fresh: true });
  if (after.state !== "absent") failures.push(`approvals: Send to Paseo reads ${after.state} after Decline`);
}
