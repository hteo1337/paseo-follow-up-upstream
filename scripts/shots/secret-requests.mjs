// --only secret-requests (invariants 930, 930.2): a tracked workspace's main agent asks for two secrets with
// request_secrets, so its Needs you holds one row each with a masked field and Write. Home (the workspace selected) at
// 1440 and 2560, the chat with the side panel and the composer bar's popover at 1440, and a 390x844 phone, light and
// dark, plus the field with an invented value typed (masked). Every name and value is invented.

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
import { openHomeRow } from "../ui-home.mjs";

let kit;

const TITLE = "acme-payments-tests";
const PROMPT = "EX-318: run the payment tests against the provider's test mode.";

export default {
  names: ["secret-requests"],
  review: true,
  init: k => { kit = k; },
  states: () => {
    const { rpc, msg } = kit;
    return [{ key: "sr-payments", project: "app", title: TITLE, minute: 140, prompt: PROMPT,
      steps: [rpc("follow.enroll", { goal: "EX-318 Payment tests in test mode" }), msg("The test suite is ready. It needs the test-mode key and the transcription key to run.")] }];
  },
  run: ({ shoot, call, seeded }) => shots({ shoot, call, seeded }),
};

async function shots({ shoot: shootAny, call, seeded }) {
  const { DESKTOP, PHONE, failures, log, openHome, openChat } = kit;
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  const ws = seeded.workspaces.find(w => w.key === "sr-payments");
  const reply = await call("follow.agent-act", { agentId: ws.agentId, tool: "request_secrets", args: {
    why: "Run the payment tests against the provider's test mode",
    secrets: [{ name: "STRIPE_SECRET_KEY", label: "Test-mode secret key" }, { name: "SONIOX_API_KEY", label: "Transcription key" }] } });
  log(`secret-requests: ${JSON.stringify(reply)}`);
  const row = page => page.getByText(/^STRIPE_SECRET_KEY/).filter({ visible: true }).first();
  const field = page => page.getByLabel("STRIPE_SECRET_KEY", { exact: true }).filter({ visible: true }).first();
  const settle = async (page, name) => {
    page.keepPointer = true; await page.mouse.move(Math.round(page.viewportSize().width / 2), 6); await page.waitForTimeout(800);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) failures.push(`secret-requests: ${name} scrolls sideways`);
    const masked = await page.evaluate(() => [...document.querySelectorAll("input")].filter(i => i.getClientRects().length && /^(STRIPE_SECRET_KEY|SONIOX_API_KEY)$/.test(i.getAttribute("aria-label") ?? "")).map(i => i.type));
    log(`${name}: fields ${JSON.stringify(masked)}`);
    if (masked.some(t => t !== "password")) failures.push(`secret-requests: ${name} has a field that isn't masked`);
  };
  const selectWorkspace = page => openHomeRow(page, TITLE);
  const sizes = [["1440", { width: 1440, height: 900 }], ["2560", { width: 2560, height: 1440 }]];
  for (const theme of ["light", "dark"]) {
    for (const [label, vp] of sizes) {
      const name = `sr-home-${label}-${theme}`;
      await shoot(name, vp, theme, async page => {
        await page.setViewportSize(vp); await openHome(page); await selectWorkspace(page); await row(page).waitFor({ timeout: 60_000 }); await settle(page, name);
      });
    }
    // The chat: the side panel's Needs you, and the composer bar's popover.
    const panel = `sr-panel-1440-${theme}`;
    await shoot(panel, { ...DESKTOP, height: 900 }, theme, async page => {
      await page.setViewportSize({ ...DESKTOP, height: 900 }); await openHome(page); await openChat(page, TITLE, PROMPT);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await row(page).waitFor({ timeout: 60_000 }); await settle(page, panel);
    });
    const pill = `sr-pill-1440-${theme}`;
    await shoot(pill, { ...DESKTOP, height: 900 }, theme, async page => {
      await page.setViewportSize({ ...DESKTOP, height: 900 }); await openHome(page); await openChat(page, TITLE, PROMPT);
      const button = page.getByRole("button", { name: /^Follow-up · / }).filter({ visible: true }).last();
      await button.click({ timeout: 30_000 }).catch(() => failures.push(`secret-requests: ${pill}: no composer pill to open`));
      await row(page).waitFor({ timeout: 30_000 }).catch(() => failures.push(`secret-requests: ${pill}: no row in the pill`)); await settle(page, pill);
    });
    const phone = `sr-phone-${theme}`;
    await shoot(phone, PHONE, theme, async page => {
      await openHome(page); await page.setViewportSize(PHONE); await selectWorkspace(page); await row(page).waitFor({ timeout: 60_000 }); await settle(page, phone);
    });
    const typed = `sr-typed-1440-${theme}`;
    await shoot(typed, { width: 1440, height: 900 }, theme, async page => {
      await page.setViewportSize({ width: 1440, height: 900 }); await openHome(page); await selectWorkspace(page); await row(page).waitFor({ timeout: 60_000 });
      await field(page).fill("sk_test_example123"); await settle(page, typed);
    });
  }
}
