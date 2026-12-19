// Every harness browser starts here (harness-pages-run-plugins, AGENTS.md invariant 214).
//
// Paseo 0.19.0 (#11717) asks once per host before the app runs a plugin's client code: an "Allow plugin in this app?"
// sheet over the whole page until someone presses Allow. A harness page has nobody to press it, so every render and
// every locator behind it timed out (2026-12-03: all 16 review shots on 0.19.0). The app reads one switch for this,
// General → "Run plugins without asking", kept in the page's storage under PLUGIN_BYPASS_KEY; every page a harness
// opens has it set before the app's first script runs. Older Paseo ignores the key.
//
// A hidden measuring node never widens the page (invariant 1025). Paseo 0.21's composer measures its text in a hidden
// <textarea> on <body> (absolute, visibility:hidden, z-index:-1), sized at the window's width when it mounts and never
// resized. A harness opens every page at desktop width and then narrows it, so on a phone that node stayed about twice
// the window's width and every "scrolls sideways" check (documentElement.scrollWidth) failed though nothing visible crossed the edge
// (2026-12-17 full scan: 12 scenes, agent-card, now-line, paged-lists among them). Every harness page reads its
// scrollWidth without such a node (WIDTH_WITHOUT_MEASURERS), inside the read only: the page's own layout is never changed
// (a lasting CSS rule did: it broke agent-card's side panel in 3 of 4 runs). Visible content past the edge still fails.
//
// Use launchBrowser / launchPersistentContext instead of playwright's own; tests/harness-browser.test.ts fails on a
// script that launches Chromium itself.

export const PLUGIN_BYPASS_KEY = "@paseo:plugin-execution-approval-bypass";

/** Runs in the page before the app (addInitScript): plugins run without the approval prompt. */
export const RUN_PLUGINS = key => { try { localStorage.setItem(key, "true"); } catch {} };

/** What a hidden text measurer looks like: a hidden <textarea> placed directly on <body> (no children). */
export const HIDDEN_MEASURER = 'body > textarea[style*="visibility: hidden"]';

/**
 * Runs in the page before the app (addInitScript): the page's scrollWidth, as every "scrolls sideways" check reads it,
 * leaves hidden measurers out. Within the one synchronous read they are made fixed, measured past, and their exact style
 * attribute put back, so the page never paints or lays out the change; nothing else in the page is touched. A page's
 * MutationObserver still gets the style records: harness watches skip records on a measurer (instant-remove).
 */
export const WIDTH_WITHOUT_MEASURERS = selector => {
  try {
    const own = Object.getOwnPropertyDescriptor(Element.prototype, "scrollWidth");
    if (!own?.get) return;
    Object.defineProperty(Element.prototype, "scrollWidth", {
      configurable: true, enumerable: own.enumerable,
      get() {
        const native = own.get.call(this);
        if (this !== document.documentElement || native <= this.clientWidth + 1) return native;
        const nodes = [...document.querySelectorAll(selector)];
        if (!nodes.length) return native;
        // The exact style text goes back (a style write reserializes the whole attribute).
        const kept = nodes.map(n => [n, n.getAttribute("style")]);
        try { for (const [n] of kept) n.style.setProperty("position", "fixed", "important"); return own.get.call(this); }
        finally { for (const [n, text] of kept) text == null ? n.removeAttribute("style") : n.setAttribute("style", text); }
      },
    });
  } catch {}
};

/** Adds the approval switch and the measurer-free page width to a context: its open pages on their next navigation, and every page after. */
export async function runPlugins(context) {
  await context.addInitScript(RUN_PLUGINS, PLUGIN_BYPASS_KEY);
  await context.addInitScript(WIDTH_WITHOUT_MEASURERS, HIDDEN_MEASURER);
  return context;
}

/**
 * `chromium.launch(options)` whose every context runs plugins: `newContext` adds the switch, and `newPage` (playwright's
 * one-page context) goes through it too, closing its context with the page as playwright's does.
 */
export async function launchBrowser(chromium, options) {
  const browser = await chromium.launch(options);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => runPlugins(await newContext(contextOptions));
  browser.newPage = async (contextOptions) => {
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    page.once("close", () => { context.close().catch(() => {}); });
    return page;
  };
  return browser;
}

/** `chromium.launchPersistentContext(profile, options)` that runs plugins. */
export async function launchPersistentContext(chromium, profile, options) {
  return runPlugins(await chromium.launchPersistentContext(profile, options));
}
