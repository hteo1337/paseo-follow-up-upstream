// --only one-ask (invariant 910, one-needs-you-item-per-ask): a question about the dictation engine and a different
// ask (add two app scopes, then sign in once more). Before the fix the agent bundles both into one needs_you that names
// the question, and the question's card carries the other ask as its context. After it, needs_you refuses that call,
// so the agent asks the question alone and makes the other ask its own task: two cards, each with its own move.
// `--one-ask-before` seeds the bundled call and names the shots `before-one-ask-*`. All data fictional.
import { openHomeRow } from "../ui-home.mjs";

let kit;
const rpc = (name, input) => ({ rpc: name, input });
const msg = text => ({ item: { type: "assistant_message", text } });
const QUESTION = "Which speech engine should dictation use?";
const OTHER = "Add the two chat app scopes, then sign in once more";

export default {
  names: ["one-ask"],
  review: true,
  init: k => { kit = k; },
  states: () => {
    const before = kit.argv.includes("--one-ask-before");
    return [{ key: "one-ask", title: "Voice notes", minute: 201, prompt: "ACME-930: add voice notes to the composer.",
      steps: [rpc("follow.enroll", { goal: "ACME-930 Voice notes" }),
        rpc("follow.ask-question", { title: QUESTION, question: QUESTION, background: "The local engine runs on the device; the hosted one is more accurate on long notes.", links: [],
          options: [{ letter: "A", label: "Local engine", consequence: "Works offline, no audio leaves the device" }, { letter: "B", label: "Hosted engine", consequence: "Better on long notes, needs a key" }], recommend: "A" }),
        msg("Voice notes are wired up. Two things wait on you."),
        ...(before
          ? [rpc("follow.needs-you", { kind: "decision", questions: ["Q1"], ask: "Pick the speech engine; add the app scopes",
            context: `${OTHER}: the bot can't read voice clips without them. Then A (local engine) or B (hosted engine) for Q1.` })]
          : [rpc("follow.obligation", { title: "Chat app scopes for voice clips", status: "blocked", need: "action", ask: `${OTHER}: the bot can't read voice clips without them.`, enable_follow_up: false }),
            rpc("follow.needs-you", { kind: "decision", questions: ["Q1"], ask: "Pick the speech engine" })])] }];
  },
  run: ({ shoot }) => shots({ shoot }),
};

async function shots({ shoot }) {
  const { PHONE, argv, openChat, openHome } = kit;
  const before = argv.includes("--one-ask-before");
  const name = n => `${before ? "before-" : ""}one-ask-${n}`;
  const spec = { title: "Voice notes", prompt: "ACME-930: add voice notes to the composer." };
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const sideways = async (page, n) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${n} scrolls sideways`); };
  for (const theme of ["light", "dark"]) {
    await shoot(name(`panel-${theme}`), { width: 1440, height: 1000 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await view(page, "panel").waitFor({ timeout: 60_000 }); await page.getByText(QUESTION).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.mouse.move(1200, 980); await page.waitForTimeout(1500); await sideways(page, "panel");
    });
    await shoot(name(`tab-1440-${theme}`), { width: 1440, height: 1000 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await view(page, "tab").waitFor({ timeout: 60_000 }); await page.getByText(QUESTION).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.mouse.move(1200, 980); await page.waitForTimeout(1500); await sideways(page, "tab");
    });
    await shoot(name(`phone-${theme}`), { ...PHONE, height: 1100 }, theme, async page => {
      await openHome(page); await page.setViewportSize({ ...PHONE, height: 1100 }); await openHomeRow(page, spec.title);
      await page.getByText(QUESTION).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1500); await sideways(page, "phone");
    });
  }
}
