// --only attach-images: moved from scripts/screenshots.mjs (one file per scene, AGENTS.md "Screenshots and the gallery").
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { openHomeRow } from "../ui-home.mjs";

/** The screenshot script's helpers and run state (scripts/screenshots.mjs `kit`), set before the scene runs. */
let kit;

export default {
  names: ["attach-images"],
  review: true,
  init: k => { kit = k; },
  run: ({ shoot, call }) => attachImagesShots({ shoot, call }),
};

/**
 * paste-images (every-agent-field-takes-images, docs/client.md#pasted-images): New with two pasted images, the
 * Overseer's reply box with one, a question's own answer with one, and the refusal past the cap (seven at once), desktop
 * and 390x844, light and dark. The images are fake app screenshots drawn on a canvas in the page, never anything from
 * the machine; each paste is a real ClipboardEvent on the field. The fixture provider counts as taking images here
 * (FOLLOW_UP_HARNESS_IMAGE_PROVIDERS, honoured only under the temp dir). Writes paste-images.json with every check.
 */
/**
 * attach-images (every-agent-field-takes-images): the Add image button on every kind of field, desktop light and
 * 390×844 dark. New's task field (inline, before ⌘V), a question's own answer (under the field), then a real pick
 * through the browser's file chooser (Playwright answers it with a canvas-drawn screenshot) showing its thumbnail, and
 * the Overseer's reply box (beside Send) with Home's search asking the Overseer (at its end), six pasted and Add image
 * pressed at the cap. Checks: the chooser takes only image types, several at once; a pick adds a thumbnail to its own
 * field; at the cap no picker opens and the line says why; no horizontal overflow. Writes `attach-images.json`.
 */
async function attachImagesShots({ shoot, call }) {
  const { DESKTOP, PHONE, failures, log, openHome, out, pick } = kit;
  const checks = [];
  const check = (name, okay, detail = {}) => { checks.push({ name, ok: !!okay, ...detail }); if (!okay) failures.push(`attach-images: ${name}`); log(`attach-images check ${okay ? "ok" : "FAILED"}: ${name} ${JSON.stringify(detail)}`); };
  const visible = l => l.filter({ visible: true }).first();
  const lone = pick("ny-lone");
  const thumbs = page => page.getByRole("button", { name: /^Remove .+\.png$/ }).filter({ visible: true });
  const noOverflow = async (page, name) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${name}: no horizontal overflow`, o <= 1, { overflow: o }); };
  /** A fake app screenshot, drawn on a canvas in the page, as the file the chooser hands over. */
  const screenshotFile = async (page, name) => ({ name, mimeType: "image/png", buffer: Buffer.from(await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 640; c.height = 400; const g = c.getContext("2d");
    g.fillStyle = "#f6f7f9"; g.fillRect(0, 0, 640, 400); g.fillStyle = "hsl(152 45% 28%)"; g.fillRect(0, 0, 640, 44);
    g.fillStyle = "#fff"; g.font = "600 18px sans-serif"; g.fillText("acme · staging keys", 18, 28);
    for (let b = 0; b < 12; b++) { const h = 30 + ((b * 37) % 150); g.fillStyle = `hsl(152 60% ${50 + (b % 3) * 8}%)`; g.fillRect(180 + b * 35, 356 - h, 22, h); }
    return c.toDataURL("image/png").split(",")[1];
  }), "base64") });
  /** Clicks the Add image button and answers the browser's chooser; returns what the chooser asked for. */
  const pickThrough = async (page, button, name) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
    const accept = await chooser.element().evaluate(el => el.getAttribute("accept"));
    await chooser.setFiles(await screenshotFile(page, name));
    return { accept, multiple: chooser.isMultiple() };
  };
  await call("follow.overseer-start", {});
  for (const [device, vp, theme] of [["desktop", DESKTOP, "light"], ["phone", PHONE, "dark"]]) {
    const phone = vp.width < 768;
    const name = state => `ai-${state}-${device}-${theme}`;
    await shoot(name("new"), vp, theme, async page => {
      await openHome(page); if (phone) { await page.setViewportSize(vp); await page.waitForTimeout(300); }
      await page.getByRole("button", { name: /^Dispatch( \(.+\))?$/ }).filter({ visible: true }).last().click();
      const dialog = visible(page.locator('[role="dialog"][aria-label="Dispatch"]'));
      await dialog.waitFor();
      check(`${device} ${theme}: New's task field has Add image`, await dialog.getByRole("button", { name: "Add image" }).filter({ visible: true }).count() === 1);
      await page.waitForTimeout(400); await noOverflow(page, name("new"));
    });
    await shoot(name("question"), vp, theme, async page => {
      await openHome(page); if (phone) { await page.setViewportSize(vp); await page.waitForTimeout(300); }
      await openHomeRow(page, lone.title); await visible(page.getByText("Missing keys")).waitFor();
      await visible(page.getByRole("radio", { name: /^Something else/ })).click();
      const field = visible(page.getByLabel("Your answer to Q1, required"));
      await field.fill("Show the key, like this screenshot from staging.");
      // The answer's own Add image (Home's search has one too while it asks the Overseer): the one in the field's form.
      const form = field.locator("xpath=ancestor::*[.//*[@role='button' and @aria-label='Add image']][1]");
      const add = form.getByRole("button", { name: "Add image" }).first();
      const asked = await pickThrough(page, add, "staging-keys.png");
      check(`${device} ${theme}: the chooser takes image types only, several at once`, asked.accept === "image/png,image/jpeg,image/gif,image/webp" && asked.multiple, asked);
      const x = form.getByRole("button", { name: "Remove staging-keys.png" });
      await x.waitFor();
      check(`${device} ${theme}: a pick adds its thumbnail to that field, and nowhere else`, await thumbs(page).count() === 1 && await form.getByRole("button", { name: /^Remove / }).count() === 1);
      await x.evaluate(el => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400); await noOverflow(page, name("question"));
    });
    await shoot(name("overseer"), vp, theme, async page => {
      await openHome(page); if (phone) { await page.setViewportSize(vp); await page.waitForTimeout(300); }
      await visible(page.getByRole("button", { name: /^Assistant\. / })).click();
      const reply = visible(page.getByRole("textbox", { name: "Reply to the Assistant" }));
      await reply.waitFor();
      const box = reply.locator("xpath=ancestor::*[.//*[@aria-label='Send']][1]");
      check(`${device} ${theme}: the Assistant's reply box has Add image beside Send`, await box.getByRole("button", { name: "Add image", exact: true }).count() === 1);
      if (!phone) check(`${device} ${theme}: Home's search asking the Assistant has Add image for the Assistant`, await page.getByRole("button", { name: "Add image for the Assistant" }).filter({ visible: true }).count() === 1);
      // At the cap: six pasted, then Add image opens no picker and says why on the box's line.
      await reply.fill("Six screenshots of the billing chart");
      await reply.evaluate(async el => {
        const data = new DataTransfer();
        for (let i = 0; i < 6; i++) {
          const c = document.createElement("canvas"); c.width = 320; c.height = 200; const g = c.getContext("2d");
          g.fillStyle = "#f6f7f9"; g.fillRect(0, 0, 320, 200); g.fillStyle = `hsl(${[214, 152, 28, 280, 350, 190][i]} 50% 45%)`; g.fillRect(0, 0, 320, 28);
          for (let b = 0; b < 8; b++) g.fillRect(40 + b * 32, 180 - (20 + ((b * 29 + i * 17) % 110)), 18, 20 + ((b * 29 + i * 17) % 110));
          data.items.add(new File([await new Promise(r => c.toBlob(r, "image/png"))], `billing-${i + 1}.png`, { type: "image/png" }));
        }
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      });
      // The thumbnails and the line sit in the composer above the field's row (box is that row).
      await visible(page.getByRole("button", { name: "Remove billing-6.png" })).waitFor();
      let opened = false; page.once("filechooser", () => { opened = true; });
      await box.getByRole("button", { name: "Add image", exact: true }).click();
      const line = visible(page.getByText("6 images is the most one message takes. Nothing was added."));
      await line.waitFor();
      await page.waitForTimeout(300);
      check(`${device} ${theme}: Add image at the cap opens no picker and says why`, !opened && await line.isVisible());
      await page.waitForTimeout(400); await noOverflow(page, name("overseer"));
    });
  }
  await fs.writeFile(join(out, "attach-images.json"), JSON.stringify({ checks }, null, 2));
}
