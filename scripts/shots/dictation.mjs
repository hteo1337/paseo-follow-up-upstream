// --only dictation: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import { openCatchUp } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["dictation"],
  review: true,
  traits: ["needs-you-states", "pick-notes-states"],
  init: k => { kit = k; },
  run: ({ shoot }) => dictationShots({ shoot }),
};

/**
 * The harness's stand-in for Paseo's usePaseoDictation (a proposed plugin API; the harness's Paseo has none): wraps the
 * page's eval so Follow-up's client bundle gets `@getpaseo/plugin/client` plus a fake hook driven by
 * `window.__dictation` ({ status, unavailable, error, volume }; `emit(text)` delivers a transcript). Harness only:
 * nothing in the plugin reads a global, and without this the shots show what a Paseo without the hook shows.
 */
const FAKE_DICTATION = () => {
  const host = window.__dictation = { status: "idle", unavailable: null, error: null, volume: 0.6, texts: new Set(), bumps: new Set(), emit(text) { for (const f of host.texts) f(text); host.status = "idle"; host.bump(); }, bump() { for (const f of host.bumps) f(); } };
  const realEval = globalThis.eval;
  globalThis.eval = function (src) {
    const out = realEval(src);
    if (typeof out !== "function" || typeof src !== "string" || !src.includes("usePaseoDictation")) return out;
    return require => out(name => {
      const mod = require(name);
      if (name !== "@getpaseo/plugin/client") return mod;
      const React = require("react");
      const usePaseoDictation = ({ onText }) => {
        const [, set] = React.useState(0);
        React.useEffect(() => { const b = () => set(x => x + 1); host.bumps.add(b); host.texts.add(onText); return () => { host.bumps.delete(b); host.texts.delete(onText); }; }, [onText]);
        return { unavailable: host.unavailable, status: host.status, volume: host.volume, error: host.error,
          start: async () => { host.status = "listening"; host.bump(); }, stop: async () => { host.status = "transcribing"; host.bump(); }, cancel: async () => { host.status = "idle"; host.bump(); } };
      };
      return { ...mod, usePaseoDictation };
    });
  };
};

/**
 * dictation (docs/needs-you.md#catch-up, invariant dictated-text-lands-in-the-field): Catch up's mic on a Paseo with
 * dictation (FAKE_DICTATION): idle, listening, transcribing, the words landed in the field, and unavailable saying why;
 * phone and desktop, light and dark. Plus the keys sheet with V, and the same card on a Paseo without the hook.
 */
async function dictationShots({ shoot }) {
  const { DESKTOP, PHONE, openHome } = kit;
  const card = "fail with card_declined retry";
  const enter = async (page, size) => {
    await openHome(page); if (size === PHONE) await page.setViewportSize(PHONE);
    await openCatchUp(page);
    for (let i = 0; !(await page.locator("[data-catch-up-card]").getByText(card).filter({ visible: true }).first().isVisible()); i++) {
      if (i > 30) throw new Error(`dictation: no card shows ${card}`);
      await page.getByRole("button", { name: /^Skip this (?!workspace)/ }).filter({ visible: true }).first().click();
      await page.waitForTimeout(250);
    }
    await page.locator("[data-catch-up-card]").getByRole("radio", { name: /^Something else/ }).filter({ visible: true }).first().click();
    await page.waitForTimeout(500);
  };
  const mic = page => page.locator("[data-catch-up-card] [data-dictate]").filter({ visible: true }).first();
  const field = page => page.getByLabel(/^Your answer.*required$/).filter({ visible: true }).first();
  const set = (page, state) => page.evaluate(s => { Object.assign(window.__dictation, s); window.__dictation.bump(); }, state);
  const states = {
    idle: async page => { await mic(page).waitFor(); },
    listening: async page => { await mic(page).getByRole("button").first().click(); await page.getByText(/^Listening ·/).filter({ visible: true }).first().waitFor(); },
    transcribing: async page => { await mic(page).getByRole("button").first().click(); await mic(page).getByRole("button").first().click(); await page.getByText("Writing it down…").filter({ visible: true }).first().waitFor(); },
    landed: async page => {
      await field(page).fill("Retry soft declines once after a day.");
      await field(page).evaluate(el => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
      await mic(page).getByRole("button").first().click(); await mic(page).getByRole("button").first().click();
      await page.evaluate(() => window.__dictation.emit("Hard declines go straight to dunning, and email the customer."));
      await page.waitForTimeout(400);
    },
    unavailable: async page => { await set(page, { unavailable: { reason: "not_ready", message: null } }); await mic(page).getByRole("button").first().click(); await page.getByText(/^Can't dictate/).filter({ visible: true }).first().waitFor(); },
    failed: async page => { await set(page, { error: "Microphone permission was denied." }); await page.getByText(/^Couldn't dictate/).filter({ visible: true }).first().waitFor(); },
  };
  for (const [key, drive] of Object.entries(states)) for (const [size, tag] of [[PHONE, "phone"], [DESKTOP, "desktop"]]) for (const theme of ["light", "dark"]) {
    await shoot(`cu-dict-${key}-${tag}-${theme}`, size, theme, async page => { await enter(page, size); await drive(page); }, { init: FAKE_DICTATION });
  }
  for (const theme of ["light", "dark"]) {
    await shoot(`cu-dict-keys-sheet-desktop-${theme}`, DESKTOP, theme, async page => { await enter(page, DESKTOP); await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press("s"); await page.getByRole("dialog", { name: "Catch up keys" }).waitFor(); }, { init: FAKE_DICTATION });
  }
  // V from the card with no field open: Something else opens and listening starts, focus on the mic (V again stops).
  await shoot("cu-dict-key-v-desktop-dark", DESKTOP, "dark", async page => {
    await enter(page, DESKTOP);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press("v");
    await page.getByText(/^Listening ·/).filter({ visible: true }).first().waitFor();
    page.keepFocus = true;
  }, { init: FAKE_DICTATION });
  // A Paseo without usePaseoDictation: the same card, no mic, no line, no space.
  for (const [size, tag] of [[PHONE, "phone"], [DESKTOP, "desktop"]]) await shoot(`cu-dict-nohook-${tag}-light`, size, "light", page => enter(page, size));
}
