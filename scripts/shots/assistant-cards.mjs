// --only assistant-cards: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["assistant-cards"],
  review: true,
  traits: ["prs-api"],
  init: k => { kit = k; },
  run: ({ shoot, call, home, cli }) => assistantCardsShots({ shoot, call, home, cli }),
};

/**
 * Assistant cards (`--only assistant-cards`, docs/assistant-cards.md, design round 1): the Assistant's real chat, opened
 * from its panel's Open full. First the answer as it is today (plain text and a decision card), then the same question
 * answered with a card of PRs: eight ready with nobody asked, "+5 still running checks", a per-row Add naming the
 * people and one Add to all. Then one row's click, the bulk click (each with its Undo toast, undone after the shot so
 * the next theme starts clean) and the card later, after one PR got reviewers elsewhere and one merged. 1440, 2560 and
 * 390, light and dark. Every string and number is invented.
 */
async function assistantCardsShots({ shoot, call, home, cli }) {
  const { PHONE, PRS_FIXTURE, openHome, out } = kit;
  await call("follow.save-reviewers", { repo: null, reviewers: [{ login: "ana-p", name: "Ana Park" }, { login: "ben-i", name: "Ben Ito" }] });
  const view = await call("follow.pr-inbox", { fresh: true, wait: true });
  for (const p of view.prs ?? []) await call("follow.pr-seen", { key: `${p.repo}#${p.number}`, updatedAt: p.updatedAt });
  const started = await call("follow.overseer-start", {});
  const READY = ["example/app#2241", "example/app#2243", "example/app#2246", "example/app#2248", "example/app#2250", "example/web#412", "example/web#415", "example/web#417"];
  const MORE = ["example/app#2252", "example/app#2253", "example/app#2254", "example/web#419", "example/web#420"];
  const BEFORE_Q = "Which PRs are ready and need reviewers?";
  const AFTER_Q = "Same question: which PRs are ready and need reviewers?";
  const STATES_Q = "And the rest, the ones that can't just take reviewers?";
  const STATES = ["example/app#2262", "example/app#2264", "example/app#2260", "example/app#2199", "example/web#430", "example/docs#61"];
  let n = 0;
  const tool = (leaf, input, result) => ({ type: "tool_call", callId: `ac-${++n}`, name: `mcp__paseo__follow_${leaf}`, status: "completed", error: null, detail: { type: "unknown", input, output: { output: result } } });
  const say = text => ({ item: { type: "assistant_message", text } });
  const ask = "Want me to add Ana Park and Ben Ito to all eight?";
  const block = { type: "prs", id: "prs", keys: READY, more: MORE, action: "add_reviewers", all: "add_reviewers" };
  const card = { id: "ready-no-reviewers", title: "Ready for review, nobody asked yet", blocks: [block] };
  const scripts = JSON.parse(await fs.readFile(join(home, "fixture-scripts.json"), "utf8").catch(() => "{}"));
  scripts[BEFORE_Q] = [
    { item: tool("pr_inbox", {}, { prs: 21 }) },
    say(["Eight PRs are ready (checks green) with no reviewers yet:", "",
      "- #2241 Retry failed webhook deliveries with backoff (Webhook retries)", "- #2243 Cache the plan lookup per request (Plan cache)",
      "- #2246 Show the plan limit on the usage page (Usage limits)", "- #2248 Validate webhook URLs on save (Webhook retries)",
      "- #2250 Split the invoice export into pages (Invoice export)", "- #412 Keyboard focus ring on the settings tabs (Settings a11y)",
      "- #415 Empty state for the invoices list (Invoice export)", "- #417 Lazy-load the chart bundle (Chart speed)", "",
      "Five more are still running checks (#2252, #2253, #2254, #419, #420). example/docs has a few too.", "", ask].join("\n")),
    { rpc: "follow.needs-you", input: { kind: "decision", ask, decisions: [{ question: ask, options: [{ label: "Yes, all 8" }, { label: "Only some, tell me which" }, { label: "Not now" }], recommend: 0 }] } },
  ];
  scripts[AFTER_Q] = [
    { item: tool("pr_inbox", {}, { prs: 21 }) },
    say("Eight are ready and nobody has been asked to review them yet."),
    { item: tool("show_card", card, { workspaceId: started.workspaceId ?? null, id: card.id, shown: true, blocks: 1, bytes: 512, notes: [] }) },
  ];
  const statesCard = { id: "the-rest", title: "The rest, and why", blocks: [{ type: "prs", id: "rest", keys: STATES, action: "add_reviewers", all: "add_reviewers" }] };
  scripts[STATES_Q] = [
    { item: tool("pr_inbox", {}, { prs: 26 }) },
    say("Here they are, each with what it needs."),
    { item: tool("show_card", statesCard, { workspaceId: started.workspaceId ?? null, id: statesCard.id, shown: true, blocks: 1, bytes: 400, notes: [] }) },
  ];
  await fs.writeFile(join(home, "fixture-scripts.json"), JSON.stringify(scripts));
  await call("follow.overseer-ask", { text: BEFORE_Q });
  const inboxFile = join(home, "plugin-data", "follow-up", "inbox.json");
  for (let i = 0; !(await fs.readFile(inboxFile, "utf8").catch(() => "")).includes(ask); i++) { if (i > 160) throw new Error("the Assistant's decision never reached the inbox"); await new Promise(r => setTimeout(r, 250)); }
  await call("follow.overseer-ask", { text: AFTER_Q });
  await new Promise(r => setTimeout(r, 3000));
  const visible = l => l.filter({ visible: true }).first();
  const results = [];
  const chat = async (page, vp) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    await visible(page.getByRole("button", { name: "Open full" })).click({ timeout: 60_000 });
    await page.setViewportSize(vp);
    await visible(page.getByText(AFTER_Q)).waitFor({ timeout: 60_000 });
  };
  const cardEl = page => visible(page.getByTestId("follow-up-prs-card"));
  // Buttons by their accessible names, which say whom they ask on which PR (the visible label is shorter).
  const BULK = /^Ask Ana Park and Ben Ito to review \d+ pull requests$/;
  // The chat sticks to its end and re-pins a scrollIntoView, so move it with the wheel over the chat column, as a person
  // would, until the target's top sits at `top` (CSS px).
  const wheelTo = async (page, target, top) => {
    const vp = page.viewportSize();
    await page.mouse.move(vp.width > 700 ? Math.round(vp.width * 0.62) : Math.round(vp.width / 2), Math.round(vp.height * 0.45));
    for (let i = 0; i < 60; i++) {
      const b = await target.boundingBox().catch(() => null);
      if (b && Math.abs(b.y - top) < 24) break;
      await page.mouse.wheel(0, b ? Math.max(-400, Math.min(400, b.y - top)) : -400); await page.waitForTimeout(150);
    }
  };
  const showCard = async page => {
    await cardEl(page).waitFor({ timeout: 60_000 });
    await visible(page.getByText("example/app#2241", { exact: false })).waitFor({ timeout: 1000 }).catch(() => undefined);
    await visible(page.getByRole("button", { name: BULK })).waitFor({ timeout: 60_000 });
    await wheelTo(page, cardEl(page), 110);
    await page.mouse.move(0, 0); await page.waitForTimeout(600);
  };
  const note = async (page, name) => {
    const text = await cardEl(page).innerText().catch(() => "");
    // What to box on the render (CSS px): the card, its buttons, the rows whose words say a click or a live change.
    const boxes = await page.evaluate(() => {
      const card = [...document.querySelectorAll('[data-testid="follow-up-prs-card"]')].find(e => e.offsetParent);
      if (!card) return [];
      const r = e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
      const out = [{ what: "card", ...r(card) }];
      for (const b of card.querySelectorAll('[role="button"]')) { const t = b.textContent ?? ""; if (/Add|Retry|Pick|Request/.test(t)) out.push({ what: `button:${t}`, ...r(b) }); }
      for (const t of card.querySelectorAll("div,span")) if (t.children.length === 0 && /^(Asked|Requesting|Not requested|Nobody|No longer|Merged$|.* asked$|\+\d)/.test(t.textContent ?? "")) out.push({ what: `word:${t.textContent}`, ...r(t) });
      const toast = [...document.querySelectorAll('[role="button"]')].find(e => e.textContent === "Undo" && e.offsetParent);
      if (toast) out.push({ what: "undo-target", ...r(toast) });
      if (toast) out.push({ what: "undo", ...r(toast.parentElement ?? toast) });
      return out;
    });
    results.push({ shot: name, overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), text, boxes });
  };
  const undo = async page => { const u = visible(page.getByRole("button", { name: "Undo" })); if (await u.isVisible().catch(() => false)) await u.click(); await page.waitForTimeout(5000); };
  const SIZES = [["1440", { width: 1440, height: 900 }], ["390", PHONE]];
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    const o = { noWide: true };
    await shoot(`ac-5-before-${size}-${theme}`, vp, theme, async page => {
      await chat(page, vp);
      // Scroll up to today's answer (the plain list and its decision card), as a person would.
      await wheelTo(page, page.getByText(BEFORE_Q, { exact: true }).first(), 90);
      await page.mouse.move(0, vp.height - 5); await page.waitForTimeout(600);
    }, o);
    await shoot(`ac-1-answer-${size}-${theme}`, vp, theme, async page => { await chat(page, vp); await showCard(page); await note(page, `answer-${size}-${theme}`); }, o);
    // A click's state is taken mid-drive (shoot.now), then its own toast's Undo puts the card back, so the next shot
    // and the next theme start from the same card (the toast lives only in the page that clicked).
    const undoHere = async (page, want) => {
      await page.waitForFunction(() => !/Requesting/.test(document.querySelector('[data-testid="follow-up-prs-card"]')?.textContent ?? ""), null, { timeout: 60_000 });
      await visible(page.getByRole("button", { name: "Undo" })).click({ timeout: 30_000 });
      await page.waitForFunction(n => (document.querySelector('[data-testid="follow-up-prs-card"]')?.textContent?.match(/Asked Ana, Ben(?! on)/g)?.length ?? 0) === n, want, { timeout: 60_000 }).catch(() => undefined);
      // Back to the card the next shot expects, or this shot fails here rather than the next one far away.
      await visible(page.getByRole("button", { name: BULK })).waitFor({ timeout: 60_000 });
      await page.waitForTimeout(800);
    };
    await shoot(`ac-2b-undone-${size}-${theme}`, vp, theme, async page => {
      await chat(page, vp); await showCard(page);
      await visible(page.getByRole("button", { name: "Ask Ana Park and Ben Ito to review #2241", exact: true })).click();
      await visible(page.getByText("Asked Ana, Ben", { exact: true })).waitFor({ timeout: 30_000 });
      await visible(page.getByRole("button", { name: "Undo" })).waitFor({ timeout: 30_000 });
      await page.mouse.move(0, 0); await page.waitForTimeout(300);
      await note(page, `row-click-${size}-${theme}`);
      await shoot.now(`ac-2-row-click-${size}-${theme}`, page, theme);
      await undoHere(page, 0);
    }, o);
    await shoot(`ac-3b-undone-${size}-${theme}`, vp, theme, async page => {
      await chat(page, vp); await showCard(page);
      await visible(page.getByRole("button", { name: BULK })).click();
      await page.waitForFunction(() => (document.querySelector('[data-testid="follow-up-prs-card"]')?.textContent?.match(/Asked Ana, Ben(?! on)/g)?.length ?? 0) >= 7, null, { timeout: 60_000 });
      await visible(page.getByRole("button", { name: "Undo" })).waitFor({ timeout: 30_000 });
      await page.mouse.move(0, 0); await page.waitForTimeout(300);
      await note(page, `bulk-${size}-${theme}`);
      await shoot.now(`ac-3-bulk-${size}-${theme}`, page, theme);
      await undoHere(page, 0);
    }, o);
    PRS_FIXTURE.later = true; await call("follow.pr-inbox", { fresh: true, wait: true });
    await shoot(`ac-4-later-${size}-${theme}`, vp, theme, async page => {
      await chat(page, vp); await cardEl(page).waitFor({ timeout: 60_000 });
      await visible(page.getByText("Merged", { exact: true })).waitFor({ timeout: 60_000 });
      await cardEl(page).evaluate(el => el.scrollIntoView({ block: "center" })); await page.mouse.move(0, 0); await page.waitForTimeout(600);
      await note(page, `later-${size}-${theme}`);
    }, o);
    PRS_FIXTURE.later = false; await call("follow.pr-inbox", { fresh: true, wait: true });
  }
  for (const theme of ["light", "dark"]) await shoot(`ac-1-answer-2560-${theme}`, { width: 2560, height: 1440 }, theme, async page => { await chat(page, { width: 2560, height: 1440 }); await showCard(page); }, { noWide: true });
    // The states card (`ac-6`, `ac-7`): what the main card never shows. Reviewer presets per repository now (none by
  // default): example/app asks three people, example/web one of them, so the bulk names each PR's own; example/docs
  // has nobody to suggest. Then #2262 (refused) and #2264 (slow) are pressed: the failed row with Retry, the running
  // row, and the bulk slot's status while the card works.
  await call("follow.save-reviewers", { repo: null, reviewers: [] });
  await call("follow.save-reviewers", { repo: "example/app", reviewers: [{ login: "ana-p", name: "Ana Park" }, { login: "ben-i", name: "Ben Ito" }, { login: "cy-r", name: "Cy Reed" }] });
  await call("follow.save-reviewers", { repo: "example/web", reviewers: [{ login: "ana-p", name: "Ana Park" }] });
  await call("follow.pr-inbox", { fresh: true, wait: true });
  await call("follow.overseer-ask", { text: STATES_Q });
  await new Promise(r => setTimeout(r, 3000));
  const restEl = page => visible(page.getByTestId("follow-up-prs-card").filter({ hasText: "Fix broken links in the API guide" }));
  const MIXED = /^Ask each pull request's own reviewers \(Ana Park, Ben Ito and Cy Reed\) to review \d+ pull requests$/;
  const showRest = async (page, vp) => {
    await chat(page, vp);
    await visible(page.getByText(STATES_Q)).waitFor({ timeout: 60_000 });
    await restEl(page).waitFor({ timeout: 60_000 });
    await visible(page.getByText("No longer open", { exact: false })).waitFor({ timeout: 60_000 });
    await wheelTo(page, restEl(page), 110); await page.mouse.move(0, 0); await page.waitForTimeout(600);
  };
  const noteRest = async (page, name) => {
    const text = await restEl(page).innerText().catch(() => "");
    const boxes = await page.evaluate(() => {
      const card = [...document.querySelectorAll('[data-testid="follow-up-prs-card"]')].filter(e => e.offsetParent).find(e => /Fix broken links/.test(e.textContent ?? ""));
      if (!card) return [];
      const r = e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
      const out = [{ what: "card", ...r(card) }];
      for (const b of card.querySelectorAll('[role="button"]')) out.push({ what: `button:${b.getAttribute("aria-label") ?? b.textContent}`, ...r(b) });
      for (const t of card.querySelectorAll("div,span")) if (t.children.length === 0 && /^(Asked|Requesting|Not requested|Not confirmed|Nobody|No longer|Draft|Add )/.test(t.textContent ?? "")) out.push({ what: `word:${t.textContent}`, ...r(t) });
      return out;
    });
    results.push({ shot: name, overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), text, boxes });
  };
  // Every untouched states shot first, so each shows the card as the agent showed it.
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) await shoot(`ac-6-states-${size}-${theme}`, vp, theme, async page => {
    await showRest(page, vp);
    await visible(page.getByRole("button", { name: MIXED })).waitFor({ timeout: 60_000 });
    await noteRest(page, `states-${size}-${theme}`);
  }, { noWide: true });
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    const o = { noWide: true };
    await shoot(`ac-7b-undone-${size}-${theme}`, vp, theme, async page => {
      await showRest(page, vp);
      await visible(page.getByRole("button", { name: "Ask Ana Park, Ben Ito and Cy Reed to review #2262", exact: true })).click();
      await visible(page.getByRole("button", { name: "Ask Ana Park, Ben Ito and Cy Reed to review #2264", exact: true })).click();
      await visible(page.getByText(/^Not requested: /)).waitFor({ timeout: 30_000 });
      await page.mouse.move(0, 0); await page.waitForTimeout(300);
      await noteRest(page, `running-failed-${size}-${theme}`);
      await shoot.now(`ac-7-running-failed-${size}-${theme}`, page, theme);
      // Back to the card the next shot expects: #2264's ask lands, then its own Undo takes it back.
      await visible(page.getByRole("button", { name: /^Undo/ })).click({ timeout: 30_000 });
      await page.waitForFunction(() => !/Asked Ana, Ben and Cy(?! on)/.test([...document.querySelectorAll('[data-testid="follow-up-prs-card"]')].find(e => /Fix broken links/.test(e.textContent ?? ""))?.textContent ?? ""), null, { timeout: 60_000 }).catch(() => undefined);
      await page.waitForTimeout(1500);
    }, o);
  }
  // A press whose write may have gone through (CodeRabbit on #868): #430's ask gets no answer from GitHub (the fake
  // drops the connection), so the row says "Not confirmed: …" with a Check that opens the PR, never Retry. The outcome
  // stays on the worker, so a later shot's card may already show it: press only while the Add is there.
  for (const theme of ["light", "dark"]) for (const [size, vp] of SIZES) {
    await shoot(`ac-7c-unconfirmed-${size}-${theme}`, vp, theme, async page => {
      await showRest(page, vp);
      const add = visible(page.getByRole("button", { name: "Ask Ana Park to review #430", exact: true }));
      if (await add.count()) await add.click();
      await visible(page.getByText(/^Not confirmed: /)).waitFor({ timeout: 60_000 });
      await page.mouse.move(0, 0); await page.waitForTimeout(800);
      await noteRest(page, `unconfirmed-${size}-${theme}`);
    }, { noWide: true });
  }
await fs.writeFile(join(out, "assistant-cards.json"), JSON.stringify(results, null, 2));
}
