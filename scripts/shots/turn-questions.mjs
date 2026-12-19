// --only turn-questions (invariant 905, a-turn-s-questions-are-its-ask): a main agent answers the turn-end check by
// asking Q1 with ask_question and ends its turn without needs_you. Before the fix the chat collapsed to "Finished ·
// Waiting on your answer to Q1"; after it the turn's brief is Q1 and the chat draws the question card, desktop light and
// dark. Run on main's code with `--turn-questions-before` to name the shots `before-tq-*`. All data fictional.

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["turn-questions"],
  review: true,
  init: k => { kit = k; },
  states: () => {
    const { rpc, msg } = kit;
    return [{ key: "tq-importer", title: "Importer retries", minute: 197, prompt: "EX-214: make the importer retry failed batches.",
      steps: [rpc("follow.enroll", { goal: "EX-214 Importer retries" }),
        rpc("follow.ask-question", { title: "Importer retry policy", question: "How should the importer retry a failed batch?",
          background: "Quick retries clear most network blips; backing off spares the upstream API during an outage.", links: [],
          options: [{ letter: "A", label: "Three quick retries" }, { letter: "B", label: "Back off for an hour" }], recommend: "A" }),
        msg("Asked Q1 about the retry policy. The importer change waits on it.")] }];
  },
  run: ({ shoot }) => turnQuestionsShots({ shoot }),
};

async function turnQuestionsShots({ shoot }) {
  const { DESKTOP, argv, openChat } = kit;
  const name = n => `${argv.includes("--turn-questions-before") ? "before-" : ""}tq-${n}`;
  const TALL = { width: DESKTOP.width, height: 1100 };
  for (const theme of ["light", "dark"]) await shoot(name(`chat-desktop-${theme}`), TALL, theme, async page => {
    await page.setViewportSize(TALL); await openChat(page, "Importer retries", "EX-214: make the importer retry failed batches.");
    await page.getByText(/Asked Q1 about the retry policy/).first().waitFor();
    await page.waitForTimeout(2500);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("the page overflows");
  });
}
