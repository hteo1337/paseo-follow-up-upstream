// --only dock-in-view: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["dock-in-view"],
  review: true,
  traits: ["needs-you-states", "pick-notes-states"],
  init: k => { kit = k; },
  run: ({ shoot }) => dockInViewShots({ shoot }),
};

/**
 * dock-in-view (a-focused-field-and-its-send-stay-in-view): Home's detail pane on a phone while typing, the keyboard
 * down (390x844) and up (390x508: the page resized for it, as `interactive-widget=resizes-content` does). Writing your
 * own answer, a note on a picked option, and a decision card's Something else. The field keeps focus for the shot
 * (page.keepFocus), since the dock yields only while a field has it. `--dock-before` names the shots `before-`.
 */
async function dockInViewShots({ shoot }) {
  const { PHONE, argv, openHome, pick } = kit;
  const before = argv.includes("--dock-before");
  const name = n => `${before ? "before-" : ""}dv-${n}`;
  const KB_UP = { width: PHONE.width, height: 508 };
  const lone = pick("ny-lone"), card = pick("pn-one");
  const visible = l => l.filter({ visible: true }).first();
  const open = (s, wait) => async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, s.title); await visible(page.getByText(wait)).waitFor(); };
  const keyboard = async (page, up) => { page.keepFocus = true; if (up) await page.setViewportSize(KB_UP); await page.waitForTimeout(800); };
  const own = async page => {
    await visible(page.getByRole("radio", { name: /^Something else/ })).click();
    await visible(page.getByLabel("Your answer to Q1, required")).fill("Show the key itself, and log it so we add the translation.");
  };
  const note = async page => {
    await visible(page.getByRole("radio", { name: /^A\. The English text/ })).click();
    await visible(page.getByRole("button", { name: "Add a note for the agent about Q1" })).click();
    await visible(page.getByLabel("Note for the agent, sent with A on Q1, optional")).fill("Only in production; staging should show the key.");
  };
  const cardOwn = async page => {
    await visible(page.getByRole("radio", { name: /^Something else/ })).click();
    await visible(page.getByLabel(/^Your answer.*required$/)).fill("Write UTF-8 with the BOM, so Excel opens it right.");
  };
  for (const theme of ["light", "dark"]) for (const [kb, frame] of [["kb-down", PHONE], ["kb-up", KB_UP]]) {
    await shoot(name(`own-${kb}-${theme}`), frame, theme, async page => { await open(lone, "Missing keys")(page); await own(page); await keyboard(page, kb === "kb-up"); });
    await shoot(name(`note-${kb}-${theme}`), frame, theme, async page => { await open(lone, "Missing keys")(page); await note(page); await keyboard(page, kb === "kb-up"); });
    await shoot(name(`card-${kb}-${theme}`), frame, theme, async page => { await open(card, "Which encoding should the export use?")(page); await cardOwn(page); await keyboard(page, kb === "kb-up"); });
  }
}
