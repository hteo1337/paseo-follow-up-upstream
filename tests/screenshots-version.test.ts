import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript-5";
import { loadScenes } from "../scripts/shots/index.mjs";

const source = readFileSync("scripts/screenshots.mjs", "utf8");
// SHOTS and REVIEW_SHOTS' inline names, then every scene file's names (scripts/shots/).
const groups: string[] = [...["SHOTS", "REVIEW_SHOTS"].flatMap(name =>
  JSON.parse(source.match(new RegExp(`const ${name} = (\\[[^;]+?)(?:, \\.\\.\\.SCENES[^;]*)?\\];`))![1]! + "]")),
  ...(await loadScenes()).flatMap(scene => scene.names)];
// Execute the real preflight, without starting a daemon, packing the plugin or launching a browser.
const preflight = source.slice(source.indexOf('const paseoVersion = await exec("paseo"'), source.indexOf("if (changelogArg &&"));
const SCENES = await loadScenes();
const check = (version: string | null, only: string[], argv: string[] = []) => runInNewContext(
  `(async () => { ${preflight}\nreturn paseoAtLeast; })()`, {
    only, argv, SCENES,
    exec: async () => ({ stdout: version ?? "" }),
    fail: (message: string) => { throw new Error(message); },
    PASTE_LIKE: (names: string[]) => names.some(n => ["paste-images", "attach-images"].includes(n)),
  });

test("every screenshot group accepts later Paseo minors and majors", async () => {
  // 0.21: the newest minimum a scene declares (open-in-terminal needs 0.21's plugin terminals).
  for (const version of ["0.21.0", "0.100.0", "1.0.0", "10.0.0"]) {
    for (const group of groups) await assert.doesNotReject(() => check(version, [group]), `${group} on ${version}`);
    for (const flag of ["--sidebar-review", "--overseer-review", "--keys-review", "--parity-review"])
      await assert.doesNotReject(() => check(version, ["home"], [flag]));
  }
});

test("lower bounds reject old or missing CLIs and name the actual requirement", async () => {
  for (const [group, minimum] of [["home", 15], ["chat-section", 15], ["cards", 16], ["view-r", 16], ["sidebar", 16], ["badges", 17], ["overseer-setup", 16]] as const) {
    await assert.doesNotReject(() => check(`0.${minimum}.0`, [group]));
    for (const version of [null, "unknown", `0.${minimum - 1}.99`])
      await assert.rejects(() => check(version, [group]), new RegExp(`${group}.*0\\.${minimum}\\.0 or later`));
  }
  // Combining groups must retain the highest minimum, regardless of selection order.
  await assert.rejects(() => check("0.16.9", ["chat-section", "badges"]), /0\.17\.0 or later/);
  await assert.rejects(() => check("0.15.9", ["needs-you-chips", "cards"]), /0\.16\.0 or later/);
});

test("the shared version helper compares patches and accepts CLI output", async () => {
  const atLeast = await check("0.20.0", ["home"]);
  for (const [version, accepted] of [["0.18.0", false], ["Paseo CLI 0.18.1", true], ["0.20.0", true], ["1.0.0", true], [null, false], ["unknown", false]] as const)
    assert.equal(atLeast(version, 0, 18, 1), accepted, String(version));
});

test("no screenshot group or feature gate bypasses the shared lower-bound helper", () => {
  const file = ts.createSourceFile("screenshots.mjs", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const offenders: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === "paseoVersion") {
      const p = node.parent;
      const allowed = (ts.isVariableDeclaration(p) && p.name === node)
        || (ts.isCallExpression(p) && p.expression.getText(file) === "paseoAtLeast" && p.arguments[0] === node)
        || ts.isTemplateSpan(p) // diagnostics
        || (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && ts.isTemplateSpan(p.parent))
        || ts.isShorthandPropertyAssignment(p)
        || (ts.isPropertyAssignment(p) && p.initializer === node); // evidence
      if (!allowed) offenders.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.deepEqual(offenders, [], "all comparisons of paseoVersion must use paseoAtLeast");
});

// 2026-12-16: overseer-setup opens Paseo's sidebar view (Settings > Sidebar > Default view), which Paseo 0.15 doesn't
// draw, but declared no lower bound, so harness-slot's default 0.15.4 ran it and its sidebar shots timed out on a click.
test("a scene that opens Paseo's sidebar view is refused below Paseo 0.16, or skips it there", async () => {
  const missing: string[] = [];
  for (const scene of SCENES) {
    const text = readFileSync(`scripts/shots/${scene.file}`, "utf8");
    if (!/\/settings\/sidebar/.test(text) || !/"Default view"/.test(text) || /\bpaseo016\b/.test(text)) continue;
    for (const name of scene.names) if (await check("0.15.99", [name]).then(() => true, () => false)) missing.push(`${scene.file} (${name})`);
  }
  assert.deepEqual(missing, [], "add `paseo: 16` to the scene's export (or skip its sidebar shots unless kit.paseo016)");
});

// openSettingsAt(page, category, PHONE) on a page that opened at desktop width (every shot does: capture): it narrows
// to the phone first. 2026-12-16: it didn't, so on 0.15 the phone's Sources button was never drawn (a 30 s click
// timeout) and on 0.16+ the "phone" shot was a desktop frame.
test("openSettingsAt narrows a desktop-sized page to the phone size it's given", async () => {
  const fn = source.slice(source.indexOf("async function openSettingsAt("), source.indexOf("/** The sidebar shot's window"));
  for (const native of [true, false]) {
    let size = { width: 1440, height: 900 };
    const calls: string[] = [];
    const locator: any = { filter: () => locator, first: () => locator, waitFor: async () => { calls.push(`wait@${size.width}`); }, click: async () => { calls.push(`click@${size.width}`); } };
    const page = { viewportSize: () => size, setViewportSize: async (vp: any) => { size = vp; calls.push(`size ${vp.width}`); }, goto: async () => { calls.push(`goto@${size.width}`); },
      locator: () => locator, getByRole: (role: string) => { calls.push(role); return locator; } };
    const open = runInNewContext(`${fn}; openSettingsAt`, { nativeSettingsTabs: native, ORIGIN: "http://x", SERVER_ID: "s", SETTINGS_SCREENS: { brief: "brief" }, SETTINGS_TITLES: { brief: "Sources" } });
    await open(page, "brief", { width: 390, height: 844 });
    assert.equal(size.width, 390, `native tabs ${native}: ${calls.join(", ")}`);
    if (!native) assert.ok(calls.includes("button") && calls.includes("click@390"), calls.join(", "));
    // A desktop caller's page is left as it is.
    size = { width: 1440, height: 900 }; calls.length = 0;
    await open(page, "brief", { width: 1440, height: 900 });
    assert.ok(!calls.some(c => c.startsWith("size")), calls.join(", "));
  }
});
