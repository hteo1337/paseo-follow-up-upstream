// --only steps-md: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["steps-md"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot }) => stepsMarkdownShots({ shoot }),
};

/**
 * No raw Markdown mark in Follow-up's view (agent-text-renders-its-markdown): no backtick and no `**` in any visible
 * text, Home's rows and the workspace view's Chat section, Needs you, Tasks and Activity alike. Only Follow-up's
 * screens: Paseo's own chat shows the developer's prompt as typed.
 */
async function rawMarks(page, name) {
  const raw = await page.locator('[data-testid^="follow-up-view-"], [data-testid="follow-up-home-split"]').evaluateAll(views => views.flatMap(v => (v.innerText || "").split("\n")).filter(l => /`|\*\*/.test(l)));
  if (raw.length) throw new Error(`${name}: raw Markdown on screen: ${raw.slice(0, 3).join(" | ")}`);
}

/**
 * The Chat section with Markdown (`--only steps-md`): Home's pane and the side panel, desktop and 390x844, light and
 * dark; then the same workspace's Needs you question and Activity's task-done note (agent-text-renders-its-markdown).
 */
async function stepsMarkdownShots({ shoot }) {
  const { DESKTOP, PHONE, STEPS_MD_STATES, openChat, openHome } = kit;
  const spec = STEPS_MD_STATES[0];
  const steps = page => page.getByRole("button", { name: /^Chat(,|$)/ }).filter({ visible: true }).first();
  const ready = name => async page => {
    await steps(page).waitFor({ timeout: 60_000 });
    if ((await steps(page).getAttribute("aria-expanded")) === "false") await steps(page).click();
    await page.getByText("Rebased", { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    const more = page.getByRole("button", { name: "Show the whole message" }).filter({ visible: true }).last();
    if (await more.count()) await more.click();
    const code = page.getByText("caps the gap between retries", { exact: false }).filter({ visible: true }).first();
    await code.waitFor({ timeout: 60_000 }); await code.scrollIntoViewIfNeeded(); await page.waitForTimeout(800);
    await rawMarks(page, name);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (over) throw new Error(`${name} scrolls sideways`);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(`steps-md-home-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => { await openHome(page); await openHomeRow(page, spec.title); await ready("steps-md-home")(page); });
    await shoot(`steps-md-panel-${theme}`, { ...DESKTOP, height: 1000 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await ready("steps-md-panel")(page);
    });
    await shoot(`steps-md-phone-${theme}`, PHONE, theme, async page => { await openHome(page); await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); await ready("steps-md-phone")(page); });
    // Needs you's question, then Activity's task-done note, in Home's pane and on a phone.
    for (const [where, size] of [["home", { ...DESKTOP, height: 1000 }], ["phone", PHONE]]) {
      const open = async page => { await openHome(page); if (where === "phone") await page.setViewportSize(PHONE); await openHomeRow(page, spec.title); };
      await shoot(`steps-md-ask-${where}-${theme}`, size, theme, async page => {
        await open(page);
        const title = page.locator('[data-testid^="follow-up-view-"]').getByText(/Default for maxBackoffMs/).filter({ visible: true }).first();
        await title.waitFor({ timeout: 60_000 }); await title.scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
        await rawMarks(page, `steps-md-ask-${where}`);
        // Inline code draws in a real monospace: "iiii" as wide as "MMMM" in the chip's computed font.
        const mono = await title.evaluate(el => {
          const chip = [...el.querySelectorAll("*")].find(n => /monospace/.test(getComputedStyle(n).fontFamily));
          if (!chip) return "no code chip";
          const cs = getComputedStyle(chip);
          const width = t => { const s = document.createElement("span"); s.style.cssText = `font-family:${cs.fontFamily};font-size:${cs.fontSize};position:absolute;visibility:hidden;white-space:pre`; s.textContent = t; document.body.append(s); const w = s.getBoundingClientRect().width; s.remove(); return w; };
          const [i, m] = [width("iiii"), width("MMMM")];
          return Math.abs(i - m) < 0.5 ? null : `proportional (${cs.fontFamily}: iiii ${i.toFixed(1)} vs MMMM ${m.toFixed(1)})`;
        });
        if (mono) throw new Error(`steps-md-ask-${where}: inline code is ${mono}`);
      });
      await shoot(`steps-md-activity-${where}-${theme}`, size, theme, async page => {
        await open(page);
        const view = page.locator('[data-testid^="follow-up-view-"]');
        const head = view.getByRole("button", { name: /^Activity(,|$)/ }).filter({ visible: true }).first();
        await head.waitFor({ timeout: 60_000 });
        if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
        const done = view.getByText(/Task done · Cap RetryQueue/).filter({ visible: true }).first();
        await done.waitFor({ timeout: 60_000 }); await done.scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
        await rawMarks(page, `steps-md-activity-${where}`);
      });
    }
  }
}
