// --only attention-link-field (invariant 262): an invented plugin, acme-sync, sends two Home-level Needs-you items: a
// link button (`opens: "link"`), and a link button with one masked input (`field`). Home at 1440 and 1920 and a
// 390x844 phone, light and dark, plus the field with a value typed (masked). Before this change the contract refuses
// the new fields, so the scene sends the same items without them and the rows read as they do today: run it on a
// checkout without the change for the "before" shots (`--alf-before` names them `before-alf-*`). All data fictional.

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["attention-link-field"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call }) => shots({ shoot, call }),
};

const SOURCE = "acme-sync";
const items = (withFields) => [
  { key: "drive", title: "Connect acme-drive", detail: "Agents can use its tools once you connect", severity: "warning",
    action: { label: "Connect", plugin: SOURCE, rpc: "link.open", input: { target: "acme-drive" }, ...(withFields ? { opens: "link" } : {}) } },
  { key: "mail", title: "Connect acme-mail", detail: "Then paste the code", severity: "warning",
    action: { label: "Connect", plugin: SOURCE, rpc: "link.finish", input: { target: "acme-mail" },
      ...(withFields ? { opens: "link", field: { name: "code", label: "Code", placeholder: "Paste the code from the sign-in page", secret: true, submitLabel: "Finish" }, dismissRpc: "link.cancel" } : {}) } },
];

async function shots({ shoot: shootAny, call }) {
  const { PHONE, failures, log, openHome } = kit;
  const before = process.argv.includes("--alf-before");
  const tag = before ? "before-alf" : "alf";
  const shoot = (name, vp, theme, drive) => shootAny(name, vp, theme, drive, { init: () => { try { localStorage.setItem("@paseo:plugin-execution-approval-bypass", "true"); } catch { /* none */ } } });
  let reply = await call("follow.attention-set", { source: SOURCE, ttlMs: 3_600_000, items: items(!before) }).catch(e => ({ error: String(e) }));
  if (reply?.error) { log(`attention-link-field: the new fields were refused (${reply.error.slice(0, 120)}); sending today's shape`); reply = await call("follow.attention-set", { source: SOURCE, ttlMs: 3_600_000, items: items(false) }); }
  log(`attention-link-field: ${JSON.stringify(reply)}`);
  const row = page => page.getByText("Connect acme-mail", { exact: true }).filter({ visible: true }).first();
  const settle = async (page, vp, name) => {
    page.keepPointer = true; await page.mouse.move(Math.round(vp.width / 2), 6); await page.waitForTimeout(700);
    if (await page.evaluate(() => document.documentElement.scrollWidth) > page.viewportSize().width) failures.push(`attention-link-field: ${name} scrolls sideways`);
    const boxes = await page.evaluate(() => [...document.querySelectorAll("[aria-label]")].filter(el => /^Needs you: Connect acme-/.test(el.getAttribute("aria-label") ?? "") && el.getClientRects().length)
      .map(el => { const r = el.getBoundingClientRect(); return { label: el.getAttribute("aria-label"), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }));
    log(`${name} rows: ${JSON.stringify(boxes)}`);
  };
  const sizes = [["1440", { width: 1440, height: 900 }], ["1920", { width: 1920, height: 1080 }], ["phone", PHONE]];
  for (const theme of ["light", "dark"]) {
    for (const [label, vp] of sizes) {
      const name = `${tag}-${label}-${theme}`;
      await shoot(name, vp, theme, async page => {
        await openHome(page); await page.setViewportSize(vp); await row(page).waitFor({ timeout: 60_000 }); await settle(page, vp, name);
      });
    }
    if (before) continue;
    const typed = `${tag}-typed-1440-${theme}`;
    await shoot(typed, { width: 1440, height: 900 }, theme, async page => {
      await openHome(page); await row(page).waitFor({ timeout: 60_000 });
      await page.getByLabel("Code", { exact: true }).filter({ visible: true }).first().fill("example-code-1234");
      await settle(page, { width: 1440, height: 900 }, typed);
    });
  }
}
