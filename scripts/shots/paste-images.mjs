// --only paste-images: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["paste-images"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call }) => pasteImagesShots({ shoot, call }),
};

async function pasteImagesShots({ shoot, call }) {
  const { DESKTOP, PHONE, failures, log, openHome, out, pick } = kit;
  const checks = [];
  const check = (name, okay, detail = {}) => { checks.push({ name, ok: !!okay, ...detail }); if (!okay) failures.push(`paste-images: ${name}`); log(`paste-images check ${okay ? "ok" : "FAILED"}: ${name} ${JSON.stringify(detail)}`); };
  const visible = l => l.filter({ visible: true }).first();
  const lone = pick("ny-lone");
  /** Pastes fake app screenshots into the field: each a canvas-drawn dashboard (title bar, sidebar, cards, a chart). */
  const paste = (field, names) => field.evaluate(async (el, names) => {
    const shot = (i, name) => new Promise(resolve => {
      const c = document.createElement("canvas"); c.width = 640; c.height = 400; const g = c.getContext("2d");
      const hue = [214, 152, 28, 280, 350, 190, 60][i % 7];
      g.fillStyle = "#f6f7f9"; g.fillRect(0, 0, 640, 400);
      g.fillStyle = `hsl(${hue} 45% 28%)`; g.fillRect(0, 0, 640, 44);
      g.fillStyle = "#fff"; g.font = "600 18px sans-serif"; g.fillText(`acme · ${name.replace(/\.png$/, "")}`, 18, 28);
      g.fillStyle = "#e3e6eb"; g.fillRect(0, 44, 140, 356);
      for (let r = 0; r < 6; r++) { g.fillStyle = r === 1 ? `hsl(${hue} 60% 85%)` : "#cfd4db"; g.fillRect(16, 66 + r * 34, 108, 14); }
      for (let k = 0; k < 3; k++) { g.fillStyle = "#fff"; g.fillRect(160 + k * 156, 64, 140, 72); g.fillStyle = `hsl(${hue} 55% ${40 + k * 10}%)`; g.font = "700 26px sans-serif"; g.fillText(String([128, 42, 7][k]), 176 + k * 156, 112); }
      g.fillStyle = "#fff"; g.fillRect(160, 152, 452, 224);
      for (let b = 0; b < 12; b++) { const h = 30 + ((b * 37 + i * 23) % 150); g.fillStyle = `hsl(${hue} 60% ${50 + (b % 3) * 8}%)`; g.fillRect(180 + b * 35, 356 - h, 22, h); }
      c.toBlob(resolve, "image/png");
    });
    const data = new DataTransfer();
    for (const [i, name] of names.entries()) data.items.add(new File([await shot(i, name)], name, { type: "image/png" }));
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, names);
  const thumbs = page => page.getByRole("button", { name: /^Remove .+\.png$/ }).filter({ visible: true });
  const noOverflow = async (page, name) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${name}: no horizontal overflow`, o <= 1, { overflow: o }); };
  const settle = async page => { await page.waitForTimeout(600); };

  // The Overseer, started on the fixture provider: its pane's reply box.
  await call("follow.overseer-start", {});
  const NEW_FIELD = "Task";
  for (const theme of ["light", "dark"]) for (const [device, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    const phone = vp.width < 768;
    const name = state => `pi-${state}-${device}-${theme}`;
    await shoot(name("new"), vp, theme, async page => {
      await openHome(page); if (phone) { await page.setViewportSize(vp); await page.waitForTimeout(300); }
      await page.getByRole("button", { name: /^Dispatch( \(.+\))?$/ }).filter({ visible: true }).last().click();
      const dialog = visible(page.locator('[role="dialog"][aria-label="Dispatch"]'));
      await dialog.waitFor();
      const field = visible(dialog.getByRole("textbox", { name: NEW_FIELD }));
      await field.fill("The revenue chart overlaps its legend at narrow widths. Screenshots attached.");
      await paste(field, ["revenue-chart.png", "legend-overlap.png"]);
      await visible(dialog.getByRole("button", { name: "Remove legend-overlap.png" })).waitFor();
      check(`${device} ${theme}: New shows both thumbnails`, await thumbs(page).count() === 2);
      // The source card (desktop) or the bar's line (phone) counts them once the plan re-renders.
      const counted = await page.getByText(/· 2 images/).filter({ visible: true }).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
      check(`${device} ${theme}: New's summary counts the images`, counted);
      await settle(page); await noOverflow(page, name("new"));
    });
    await shoot(name("overseer"), vp, theme, async page => {
      await openHome(page); if (phone) { await page.setViewportSize(vp); await page.waitForTimeout(300); }
      await visible(page.getByRole("button", { name: /^Assistant\. / })).click();
      const field = visible(page.getByRole("textbox", { name: "Reply to the Assistant" }));
      await field.waitFor();
      await field.fill("Ask the billing agent why the chart looks like this");
      await paste(field, ["billing-chart.png"]);
      await visible(page.getByRole("button", { name: "Remove billing-chart.png" })).waitFor();
      check(`${device} ${theme}: the Assistant's reply shows one thumbnail`, await thumbs(page).count() === 1);
      // A click on the thumbnail shows it larger; the X closes it and the image stays attached.
      await visible(page.getByRole("button", { name: /^View billing-chart\.png/ })).click();
      const viewer = page.getByRole("dialog", { name: /^billing-chart\.png/ });
      await viewer.waitFor();
      check(`${device} ${theme}: a thumbnail opens the viewer`, await viewer.count() > 0);
      await page.getByRole("button", { name: "Close image" }).click();
      await viewer.waitFor({ state: "detached" });
      check(`${device} ${theme}: closing the viewer keeps the image`, await thumbs(page).count() === 1);
      await settle(page); await noOverflow(page, name("overseer"));
    });
    const ownAnswer = async page => {
      await openHome(page); if (phone) { await page.setViewportSize(vp); await page.waitForTimeout(300); }
      await openHomeRow(page, lone.title); await visible(page.getByText("Missing keys")).waitFor();
      await visible(page.getByRole("radio", { name: /^Something else/ })).click();
      const field = visible(page.getByLabel("Your answer to Q1, required"));
      await field.fill("Show the key, like this screenshot from staging.");
      return field;
    };
    await shoot(name("question"), vp, theme, async page => {
      const field = await ownAnswer(page);
      await field.focus();
      await paste(field, ["staging-keys.png"]);
      const x = visible(page.getByRole("button", { name: "Remove staging-keys.png" }));
      await x.waitFor();
      // Centred: the phone dock covers the page's last rows, where the thumbnail would sit.
      await x.evaluate(el => el.scrollIntoView({ block: "center" }));
      check(`${device} ${theme}: the question's answer shows one thumbnail`, await thumbs(page).count() === 1);
      await settle(page); await noOverflow(page, name("question"));
    });
    await shoot(name("refusal"), vp, theme, async page => {
      const field = await ownAnswer(page);
      await field.focus();
      await paste(field, ["one.png", "two.png", "three.png", "four.png", "five.png", "six.png", "seven.png"]);
      const line = visible(page.getByText("6 images is the most one message takes."));
      await line.waitFor();
      // Centred, as a focused field sits: the phone dock covers the page's last rows.
      await line.evaluate(el => el.scrollIntoView({ block: "center" }));
      check(`${device} ${theme}: seven at once is refused with the reason, and none is added`, await thumbs(page).count() === 0);
      await settle(page); await noOverflow(page, name("refusal"));
    });
  }
  await fs.writeFile(join(out, "paste-images.json"), JSON.stringify({ checks }, null, 2));
}
