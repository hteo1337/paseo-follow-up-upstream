// --only keyboard-room: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["keyboard-room"],
  review: true,
  traits: ["needs-you-states"],
  init: k => { kit = k; },
  run: ({ shoot, call, home }) => keyboardRoomShots({ shoot, call, home }),
};

/**
 * keyboard-room (the-keyboard-never-covers-a-field): a phone keyboard that overlays the page, as iOS and Android do in
 * Paseo's edge-to-edge app: the visual viewport shrinks to 508 over an unchanged 390x844 page, and a block stands in
 * for the keys. The Overseer's reply box, and an answer field in the workspace view's tab at phone width.
 * `--keyboard-before` names the shots `before-`.
 */
async function keyboardRoomShots({ shoot, call, home }) {
  const { PHONE, argv, openChat, openHome, pick } = kit;
  const before = argv.includes("--keyboard-before");
  const name = n => `${before ? "before-" : ""}kb-${n}`;
  const KEYS_TOP = 508;
  const visible = l => l.filter({ visible: true }).first();
  const keys = async page => {
    page.keepFocus = true;
    await page.evaluate(top => {
      Object.defineProperty(VisualViewport.prototype, "height", { configurable: true, get() { return top; } });
      const k = document.createElement("div");
      k.setAttribute("aria-hidden", "true");
      Object.assign(k.style, { position: "fixed", left: "0", right: "0", top: `${top}px`, bottom: "0", zIndex: "2147483647", pointerEvents: "none",
        background: "repeating-linear-gradient(90deg, #8e8e93 0 34px, #6c6c70 34px 39px)", opacity: "0.94", display: "flex", alignItems: "center", justifyContent: "center",
        color: "#fff", font: "600 15px system-ui" });
      k.textContent = "keyboard";
      document.body.appendChild(k);
      window.visualViewport.dispatchEvent(new Event("resize"));
    }, KEYS_TOP);
    await page.waitForTimeout(900);
  };
  // The Overseer, asked from Home's search, its answer scripted (as the gallery does).
  const started = await call("follow.overseer-start", {});
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8").catch(() => "{}"));
  scripts[`agent:${started.agentId}`] = [{ item: { type: "assistant_message", text: "Two workspaces wait on review. Billing retries needs a fix first; Onboarding email has a merge conflict." } }];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  let asked = false;
  const overseer = async page => {
    await openHome(page); await page.setViewportSize(PHONE);
    if (!asked) {
      const search = visible(page.getByPlaceholder(/^Search/));
      await search.click(); await search.fill("What's blocked on review?");
      await visible(page.getByRole("button", { name: "Ask the Assistant: What's blocked on review?" })).click();
      asked = true;
    } else await visible(page.getByRole("button", { name: /^Assistant\. / })).click();
    await visible(page.getByText(/^Two workspaces wait on review/)).waitFor({ timeout: 60000 });
    await visible(page.getByLabel(/^Reply to /)).fill("And which one should I review first?");
    await keys(page);
  };
  const lone = pick("ny-lone");
  const view = async page => {
    await openChat(page, lone.title, lone.prompt);
    await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
    await page.setViewportSize(PHONE);
    await visible(page.getByTestId("follow-up-view-tab")).waitFor();
    await visible(page.getByText("Missing keys")).waitFor();
    await visible(page.getByRole("radio", { name: /^Something else/ })).click();
    await visible(page.getByLabel("Your answer to Q1, required")).fill("Show the key itself, and log it so we add the translation.");
    await keys(page);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(name(`overseer-${theme}`), PHONE, theme, overseer);
    await shoot(name(`view-${theme}`), PHONE, theme, view);
  }
}
