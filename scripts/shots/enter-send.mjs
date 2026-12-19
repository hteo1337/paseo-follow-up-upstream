// --only enter-send: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["enter-send"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot, call, home, out }) => enterSendShots({ shoot, call, home, out }),
};

/**
 * enter-send (docs/client.md#keyboard-send): Enter in Follow-up's message boxes behaves like Paseo's composer. On the
 * Overseer's reply box (a ReplyBox, as under Recent steps) and a question's Something else field: on desktop, Enter
 * sends and Shift+Enter adds a line; with Paseo's stored "Send with" set to ⌘↵ (`@paseo:app-settings` sendShortcut
 * "mod-enter", written into localStorage as Paseo 0.17+ does, read on the next press with no reload) Enter adds a line
 * and Ctrl+Enter sends; an unreadable value falls back to Enter; Enter with nothing typed and an IME composition's
 * Enter never send; on a phone Enter adds a line. Renders the reply box with a two-line message, light and dark.
 * Writes `enter-send.json`; a failed check fails the run.
 */
async function enterSendShots({ shoot, call, home, out }) {
  const { DESKTOP, PHONE, failures, log, openChat, openHome, pick } = kit;
  const checks = [];
  const check = (name, okay, detail = {}) => { checks.push({ name, ok: !!okay, ...detail }); if (!okay) failures.push(`enter-send: ${name}`); log(`enter-send check ${okay ? "ok" : "FAILED"}: ${name} ${JSON.stringify(detail)}`); };
  const visible = l => l.filter({ visible: true }).first();
  const settle = async (page, ok) => { for (let i = 0; i < 30; i++) { if (await ok()) return true; await page.waitForTimeout(150); } return false; };
  const KEY = "@paseo:app-settings";
  const setting = (page, value) => page.evaluate(([key, value]) => {
    if (value === undefined) { localStorage.removeItem(key); return; }
    if (value === "garbage") { localStorage.setItem(key, "{not json"); return; }
    let cur = {}; try { cur = JSON.parse(localStorage.getItem(key) ?? "{}") ?? {}; } catch { /* replaced below */ }
    localStorage.setItem(key, JSON.stringify({ ...cur, sendShortcut: value }));
  }, [KEY, value]);
  const started = await call("follow.overseer-start", {});
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8").catch(() => "{}"));
  scripts[`agent:${started.agentId}`] = [{ item: { type: "assistant_message", text: "Two workspaces wait on review. Billing retries needs a fix first; Onboarding email has a merge conflict." } }];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  let asked = false;
  const overseer = async (page, vp = DESKTOP) => {
    await openHome(page); await page.setViewportSize(vp);
    if (!asked) {
      const search = visible(page.getByPlaceholder(/^Search/));
      await search.click(); await search.fill("What's blocked on review?");
      await visible(page.getByRole("button", { name: "Ask the Assistant: What's blocked on review?" })).click();
      asked = true;
    } else await visible(page.getByRole("button", { name: /^Assistant\. / })).click();
    await visible(page.getByText(/^Two workspaces wait on review/)).waitFor({ timeout: 60000 });
    return visible(page.getByLabel(/^Reply to /));
  };
  // After a send, wait out SubmitScope's double-press guard (600 ms) so the next press is a new one.
  const sent = async (page, box) => { const ok = await settle(page, async () => await box.inputValue() === ""); await page.waitForTimeout(700); return ok; };
  const kept = async (page, box, want) => { await page.waitForTimeout(700); return await box.inputValue() === want; };
  await shoot("enter-send-check", DESKTOP, "dark", async page => {
    const box = await overseer(page);
    // Paseo's default (nothing stored): Enter sends, Shift+Enter adds a line.
    await setting(page, undefined);
    await box.click(); await box.fill("");
    await page.keyboard.press("Enter");
    check("empty box: Enter sends nothing and stays a new line", await kept(page, box, "\n"), { value: await box.inputValue() });
    await box.fill("Which one first?");
    await page.keyboard.press("Shift+Enter");
    check("Shift+Enter adds a line", await kept(page, box, "Which one first?\n"), { value: await box.inputValue() });
    await page.keyboard.type("Billing or onboarding?");
    await page.keyboard.press("Enter");
    check("setting missing: Enter sends", await sent(page, box), { value: await box.inputValue() });
    await visible(page.getByText("Billing or onboarding?")).waitFor({ timeout: 20000 }).then(() => true, () => false)
      .then(ok => check("the sent words reach the Assistant's chat, both lines", ok));
    // IME: a composition's Enter (isComposing, and Safari's keyCode 229) never sends.
    await box.fill("にほんご");
    await box.evaluate(el => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })); el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true })); });
    check("IME composition's Enter doesn't send", await kept(page, box, "にほんご"), { value: await box.inputValue() });
    // Paseo set to ⌘↵, read on the next press with no reload.
    await setting(page, "mod-enter");
    await box.fill("Second");
    await page.keyboard.press("Enter");
    check("setting mod-enter: Enter adds a line, no reload", await kept(page, box, "Second\n"), { value: await box.inputValue() });
    await page.keyboard.press("Control+Enter");
    check("setting mod-enter: Ctrl+Enter sends", await sent(page, box), { value: await box.inputValue() });
    // Back to Enter, then an unreadable blob: Enter (the default).
    await setting(page, "enter");
    await box.fill("Third"); await page.keyboard.press("Enter");
    check("setting enter: Enter sends", await sent(page, box), { value: await box.inputValue() });
    await setting(page, "garbage");
    await box.fill("Fourth"); await page.keyboard.press("Enter");
    check("setting unreadable: falls back to Enter sends", await sent(page, box), { value: await box.inputValue() });
    await setting(page, undefined);
    // A question's Something else answer (questions.tsx): Enter sends the answer.
    const lone = pick("ny-lone");
    await openChat(page, lone.title, lone.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await visible(page.getByText("Missing keys")).waitFor();
    await visible(page.getByRole("radio", { name: /^Something else/ })).click();
    const answer = visible(page.getByLabel("Your answer to Q1, required"));
    await answer.fill("Show the key itself");
    await page.keyboard.press("Shift+Enter"); await page.keyboard.type("and log it.");
    check("Something else: Shift+Enter adds a line", await answer.inputValue() === "Show the key itself\nand log it.", { value: await answer.inputValue() });
    await page.keyboard.press("Enter");
    const gone = await settle(page, async () => await page.getByLabel("Your answer to Q1, required").filter({ visible: true }).count() === 0);
    const q = gone ? null : await answer.inputValue().catch(() => null);
    check("Something else: Enter sends the answer", gone, { value: q });
  });
  // Phone: Enter is a new line whatever the setting.
  await shoot("enter-send-phone-check", PHONE, "light", async page => {
    const box = await overseer(page, PHONE);
    await setting(page, "enter");
    await box.click(); await box.fill("On a phone");
    await page.keyboard.press("Enter");
    check("phone: Enter adds a line", await kept(page, box, "On a phone\n"), { value: await box.inputValue() });
  });
  for (const theme of ["light", "dark"]) await shoot(`enter-send-reply-${theme}`, DESKTOP, theme, async page => {
    const box = await overseer(page);
    await box.click(); await box.fill("Which one should I review first?");
    await page.keyboard.press("Shift+Enter"); await page.keyboard.type("Billing or onboarding?");
  });
  await fs.writeFile(join(out, "enter-send.json"), JSON.stringify(checks, null, 2));
}
