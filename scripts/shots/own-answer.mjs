// --only own-answer: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["own-answer"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot }) => ownAnswerShots({ shoot }),
};

/**
 * own-answer (one-answer-flow-for-every-question): writing your own answer, and a note on a picked option, in the
 * panel and Home's Needs you (desktop and phone) and the dialog; plus the two-question card. Light and dark.
 * `--own-answer-before` drives the old form (a note field shown before any pick: type into it with nothing picked)
 * and prefixes each shot `before-`, for the PR's before and after.
 */
async function ownAnswerShots({ shoot }) {
  const { DESKTOP, PHONE, argv, openChat, openHome, pick } = kit;
  const before = argv.includes("--own-answer-before");
  const name = n => `${before ? "before-" : ""}oa-${n}`;
  const OWN = "Show the key itself, and log it so we add the translation.";
  const NOTE = "Only in production; staging should show the key.";
  const TALL = { width: DESKTOP.width, height: 1000 };
  const lone = pick("ny-lone"), two = pick("ny-two");
  const visible = l => l.filter({ visible: true }).first();
  const panel = (s, wait) => async page => { await page.setViewportSize(TALL); await openChat(page, s.title, s.prompt); await page.getByRole("button", { name: "Follow-up", exact: true }).last().click(); await visible(page.getByText(wait)).waitFor(); };
  const homePhone = (s, wait) => async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, s.title); await visible(page.getByText(wait)).waitFor(); };
  const dialog = (s, wait) => async page => {
    await panel(s, wait)(page);
    await visible(page.getByRole("tab", { name: /^Questions/ })).click();
    await visible(page.getByRole("button", { name: /^Q1, Missing keys/ })).click();
    await visible(page.getByRole("dialog")).waitFor();
  };
  const scope = page => page.getByRole("dialog").count().then(n => n ? page.getByRole("dialog").last() : page);
  const own = async page => {
    const root = await scope(page);
    if (before) { await visible(root.getByLabel("Note for the agent about Q1, optional")).fill(OWN); return; }
    await visible(root.getByRole("radio", { name: /^Something else/ })).click();
    await visible(root.getByLabel("Your answer to Q1, required")).fill(OWN);
  };
  const note = async page => {
    const root = await scope(page);
    await visible(root.getByRole("radio", { name: /^A\. The English text/ })).click();
    if (!before) await visible(root.getByRole("button", { name: "Add a note for the agent about Q1" })).click();
    await visible(root.getByLabel(before ? "Note for the agent about Q1, optional" : "Note for the agent, sent with A on Q1, optional")).fill(NOTE);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(name(`own-panel-${theme}`), TALL, theme, async page => { await panel(lone, "Missing keys")(page); await own(page); });
    await shoot(name(`note-panel-${theme}`), TALL, theme, async page => { await panel(lone, "Missing keys")(page); await note(page); });
    if (!before) await shoot(name(`picked-panel-${theme}`), TALL, theme, async page => { await panel(lone, "Missing keys")(page); await visible(page.getByRole("radio", { name: /^A\. The English text/ })).click(); });
    await shoot(name(`own-home-phone-${theme}`), PHONE, theme, async page => { await homePhone(lone, "Missing keys")(page); await own(page); });
    await shoot(name(`note-home-phone-${theme}`), PHONE, theme, async page => { await homePhone(lone, "Missing keys")(page); await note(page); });
    await shoot(name(`own-dialog-${theme}`), DESKTOP, theme, async page => { await dialog(lone, "Missing keys")(page); await own(page); });
    await shoot(name(`two-panel-${theme}`), TALL, theme, panel(two, "Limit scope"));
    await shoot(name(`two-home-phone-${theme}`), PHONE, theme, homePhone(two, "Limit scope"));
  }
}
