// --only open-in-terminal (invariant 1001, ask-to-run-shows-the-command): an agent can't log in to the forge itself
// and asks the developer to run one command. After: the command is needs_you's own field, drawn verbatim with Copy and
// Open in terminal on Home (phone), the side panel and the workspace tab at 1440; `terminal-*` presses Open in terminal
// and shows the new terminal tab with the command typed in, not run. `--open-in-terminal-before` seeds the shape the
// instructions asked for before (a ```sh block in context, which main draws as a code block) and names the shots
// `before-open-in-terminal-*`; run it from a checkout of main. Needs Paseo 0.21 (plugin terminals). All data fictional.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

let kit;
const rpc = (name, input) => ({ rpc: name, input });
const msg = text => ({ item: { type: "assistant_message", text } });
const ASK = "Log in to the example forge so I can push the branch";
const COMMAND = "gh auth login --hostname forge.example.com --web";
const WHY = "The saved token for forge.example.com expired, and the push needs a browser sign-in only you can do.";
// A long command (about 120 characters) wraps at spaces on every surface, never cut.
const LONG_ASK = "Approve the staging deploy from your machine";
const LONG = "acme-deploy promote --env staging --service docs-site --image registry.example.com/acme/docs-site:2026.12.17 --wait";
const LONG_WHY = "Promoting to staging needs your hardware key, so I can't run it from here.";

export default {
  names: ["open-in-terminal"],
  review: true,
  paseo: 21,
  init: k => { kit = k; },
  states: () => {
    const before = kit.argv.includes("--open-in-terminal-before");
    return [{ key: "open-in-terminal", title: "Release notes page", minute: 202, prompt: "ACME-941: add a release notes page to the docs site.",
      steps: [rpc("follow.enroll", { goal: "ACME-941 Release notes page" }),
        msg("The page is built and committed. The push failed: the forge token expired."),
        rpc("follow.needs-you", before
          ? { kind: "action", ask: ASK, context: `${WHY} Run:\n\`\`\`sh\n${COMMAND}\n\`\`\`` }
          : { kind: "action", ask: ASK, context: WHY, command: COMMAND })] },
    ...(before ? [] : [{ key: "open-in-terminal-long", title: "Docs deploy", minute: 201, prompt: "ACME-958: deploy the docs site to staging.",
      steps: [rpc("follow.enroll", { goal: "ACME-958 Docs deploy" }), msg("The image is built and pushed."),
        rpc("follow.needs-you", { kind: "action", ask: LONG_ASK, context: LONG_WHY, command: LONG })] }])];
  },
  run: ({ shoot, cli, out }) => shots({ shoot, cli, out }),
};

async function shots({ shoot, cli, out }) {
  const { PHONE, argv, openChat, openHome } = kit;
  const before = argv.includes("--open-in-terminal-before");
  const name = n => `${before ? "before-" : ""}open-in-terminal-${n}`;
  const spec = { title: "Release notes page", prompt: "ACME-941: add a release notes page to the docs site." };
  const view = (page, place) => page.locator(`[data-testid="follow-up-view-${place}"]`).filter({ visible: true }).first();
  const sideways = async (page, n) => { if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) throw new Error(`${n} scrolls sideways`); };
  const openPanel = async page => {
    await openChat(page, spec.title, spec.prompt);
    await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
    await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
    await view(page, "panel").waitFor({ timeout: 60_000 }); await page.getByText(ASK).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
  };
  // Never cut: the command's text is drawn whole (no ellipsis), wrapping at spaces.
  const whole = async (page, command) => {
    const cut = await page.evaluate(c => [...document.querySelectorAll("div,span")].filter(e => e.childElementCount === 0 && e.textContent === c && e.getClientRects().length)
      .some(e => e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth), command);
    const shown = await page.getByText(command, { exact: true }).filter({ visible: true }).count();
    if (!shown || cut) throw new Error(`the command isn't drawn whole: ${command}`);
  };
  for (const theme of ["light", "dark"]) {
    await shoot(name(`panel-${theme}`), { width: 1440, height: 1000 }, theme, async page => {
      await openPanel(page);
      await page.mouse.move(1200, 980); await page.waitForTimeout(1500); await sideways(page, "panel"); if (!before) await whole(page, COMMAND);
    });
    await shoot(name(`tab-1440-${theme}`), { width: 1440, height: 1000 }, theme, async page => {
      await openChat(page, spec.title, spec.prompt);
      await page.getByRole("button", { name: "Follow-up", exact: true }).last().click();
      await view(page, "tab").waitFor({ timeout: 60_000 }); await page.getByText(ASK).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.mouse.move(1200, 980); await page.waitForTimeout(1500); await sideways(page, "tab");
    });
    await shoot(name(`phone-${theme}`), { ...PHONE, height: 1100 }, theme, async page => {
      await openHome(page); await page.setViewportSize({ ...PHONE, height: 1100 }); await openHomeRow(page, spec.title);
      await page.getByText(ASK).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1500); await sideways(page, "phone"); if (!before) await whole(page, COMMAND);
    });
  }
  if (!before) {
    const long = { title: "Docs deploy", prompt: "ACME-958: deploy the docs site to staging." };
    await shoot(name("panel-long-light"), { width: 1440, height: 1000 }, "light", async page => {
      await openChat(page, long.title, long.prompt);
      await page.keyboard.press("Control+k"); await page.keyboard.type("Follow-up: open in the side panel");
      await page.getByText("Follow-up: open in the side panel").first().waitFor(); await page.keyboard.press("Enter");
      await view(page, "panel").waitFor({ timeout: 60_000 }); await page.getByText(LONG_ASK).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.mouse.move(1200, 980); await page.waitForTimeout(1500); await sideways(page, "panel"); await whole(page, LONG);
    });
    await shoot(name("phone-long-dark"), { ...PHONE, height: 1100 }, "dark", async page => {
      await openHome(page); await page.setViewportSize({ ...PHONE, height: 1100 }); await openHomeRow(page, long.title);
      await page.getByText(LONG_ASK).filter({ visible: true }).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1500); await sideways(page, "phone"); await whole(page, LONG);
    });
  }
  if (before) return;
  // Open in terminal from the side panel: a terminal tab named after the command, the command typed in and focused, not
  // run; the card then says it was typed. A second press focuses the same tab and types nothing more.
  for (const theme of ["dark", "light"]) await shoot(name(`terminal-${theme}`), { width: 1440, height: 1000 }, theme, async page => {
    await openPanel(page);
    const press = () => page.getByRole("button", { name: "Open in terminal" }).filter({ visible: true }).first().click();
    const ours = async () => ((await cli("terminal", "ls", "--all")) ?? []).filter(t => t.name === "gh auth login");
    const before = new Set((await ours()).map(t => t.id)); const had = before.size;
    await press();
    await page.getByText("Typed in the terminal. Press Enter there to run it.").filter({ visible: true }).first().waitFor({ timeout: 45_000 });
    await page.waitForTimeout(2500);
    const made = await ours();
    if (made.length !== had + 1) throw new Error(`Open in terminal made ${made.length - had} terminals named "gh auth login"`);
    const mine = made.find(t => !before.has(t.id));
    const capture = async () => ((await cli("terminal", "capture", "-S", mine.id)).lines ?? []).join("\n").replace(/\n+$/, "");
    // The terminal settles within a few seconds (a late pane resize is tidied with Ctrl+L): read until it shows the
    // command once.
    let lines = await capture();
    for (let i = 0; i < 24 && lines.replace(/\n/g, "").split(COMMAND).length !== 2; i++) { await page.waitForTimeout(500); lines = await capture(); }
    const flat = lines.replace(/\n/g, "");
    if (!flat.includes(COMMAND)) throw new Error(`the terminal doesn't hold the command: ${flat.slice(-200)}`);
    if (!flat.trimEnd().endsWith(COMMAND)) throw new Error("something ran after the command was typed");
    if (lines.replace(/\n/g, "").split(COMMAND).length !== 2) { writeFileSync(join(out, `open-in-terminal-${theme}-twice.txt`), lines.replace(/^[^\n]*?\$ /gm, "PROMPT$ ")); throw new Error("the shell echoed the command before its prompt: it shows twice"); }
    // Second press: the same tab again, nothing typed twice.
    await press(); await page.waitForTimeout(2000);
    if ((await ours()).length !== had + 1) throw new Error("a second press opened another terminal");
    if ((await capture()).replace(/\n/g, "").split(COMMAND).length !== 2) throw new Error("the command shows more than once in the terminal");
    // What the daemon's terminal holds, beside the shots, with the prompt replaced by a fictional one (it names the
    // machine's user and host).
    if (theme === "dark") writeFileSync(join(out, "open-in-terminal-terminal-capture.txt"), `${lines.replace(/^[^\n]*?\$ /, "dev@acme:~/app$ ")}\n`);
    if (await page.getByText("Couldn't open a terminal").filter({ visible: true }).count()) throw new Error("Open in terminal failed");
    // Headless Chromium paints no terminal (its WebGL/canvas stays blank, swiftshader too), so the terminal shot is
    // cropped to the tab strip (the tab named after the command, focused), and the card's typed state is cropped beside
    // it; the capture file above is the proof of what the terminal holds.
    await page.mouse.move(700, 600); await page.waitForTimeout(500);
    const tab = await page.getByText("gh auth login", { exact: true }).filter({ visible: true }).last().boundingBox();
    const width = page.viewportSize().width;
    await page.screenshot({ path: join(out, `follow-up-open-in-terminal-terminal-${theme}-tabs.png`), clip: { x: 0, y: 0, width, height: Math.ceil(tab.y + tab.height + 14) } });
    const title = await page.getByText(ASK).filter({ visible: true }).first().boundingBox();
    const line = await page.getByText("Typed in the terminal. Press Enter there to run it.").filter({ visible: true }).first().boundingBox();
    const left = Math.max(0, title.x - 32);
    await page.screenshot({ path: join(out, `follow-up-open-in-terminal-typed-${theme}.png`), clip: { x: left, y: Math.max(0, title.y - 56), width: width - left, height: line.y + line.height + 80 - Math.max(0, title.y - 56) } });
  });
}
