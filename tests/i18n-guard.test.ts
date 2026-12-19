/**
 * Invariant 199: Follow-up's UI text comes from shared/i18n.ts, so a language can translate it. This guard holds every
 * client file to its count of hardcoded UI text in tests/i18n-baseline.json (scripts/i18n-scan.ts finds it): a file
 * at 0 (converted, or new) must stay at 0, and no file may grow. Converting a file lowers its count; never raise one.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { scanFile, scanSource } from "../scripts/i18n-scan";

const root = new URL("../", import.meta.url);
const baseline = JSON.parse(readFileSync(new URL("tests/i18n-baseline.json", root), "utf8")) as Record<string, number>;

/** Client files that hold no UI text: maps of why a component may scroll or sit in a pane, for reviewers. */
const NOT_UI = new Set(["client/scroll-allowlist.ts", "client/pane-allowlist.ts"]);
/**
 * The paseo-dictation recorder, copied unchanged (client/dictation-kit/README.md, invariant 860): its English is
 * translated where it's shown (`engineWords`, client/dictation-engine.ts), and the next test checks every string here
 * is. Only this folder, never a file Follow-up writes.
 */
const VENDORED = "client/dictation-kit/";

/** client/**.ts(x) and index.client.tsx, plus any shared/ module a conversion listed in the baseline. */
function scanned(): string[] {
  const walk = (dir: string): string[] => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(`${dir}${e.name}/`) : /\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name) ? [`${dir}${e.name}`] : []);
  return [...new Set([...walk("client/"), "index.client.tsx", ...Object.keys(baseline)])].filter(f => !NOT_UI.has(f) && !f.startsWith(VENDORED)).sort();
}

test("no client file has more hardcoded UI text than its baseline (new files: none)", () => {
  const over: string[] = [];
  for (const file of scanned()) {
    const hits = scanFile(new URL(file, root).pathname);
    const allowed = baseline[file] ?? 0;
    if (hits.length > allowed) over.push(`${file}: ${hits.length} hardcoded UI strings, ${allowed} allowed\n${hits.map(h => `    ${file}:${h.line} ${JSON.stringify(h.text)}`).join("\n")}`);
  }
  assert.deepEqual(over, [], "Put UI text in shared/text/<area>.ts and read it with useText() / t(\"area.key\") (docs/translations.md). Never raise a baseline count.");
});

test("every word the copied recorder can show has a text key where it's shown (engineWords)", async () => {
  // React Native under the phone stand-in, as the box tests load it.
  (await import("node:module")).register("./support/native/hooks.mjs", import.meta.url);
  const { engineWordKey } = await import("../client/dictation-engine");
  // Shown only when the box is gone and the recorder's insert says so; Follow-up's insert never does (it toasts instead).
  // "Couldn't send: …" comes only from stop({ send }), the plugin's own Send; Follow-up's boxes never send, they insert.
  const NEVER_SHOWN = new Set([
    "The text box closed before the text was ready. It's in Settings → Dictation.",
    "Couldn't send: {} The text is in the message box.",
    "Couldn't send: {} The text is in Settings → Dictation.",
  ]);
  const files = readdirSync(new URL(VENDORED, root)).filter(f => f.endsWith(".ts")).map(f => `${VENDORED}${f}`);
  const words = files.flatMap(f => scanFile(new URL(f, root).pathname).map(h => h.text));
  assert.ok(words.length > 0, "the scanner reads the copied recorder");
  const untranslated = words.filter(w => !NEVER_SHOWN.has(w) && !engineWordKey(w));
  assert.deepEqual(untranslated, [], "add these to engineWords' table and shared/text/app.ts");
});

test("the baseline names only files that exist", () => {
  for (const file of Object.keys(baseline)) assert.ok(existsSync(new URL(file, root)), `${file} is gone: drop it from tests/i18n-baseline.json`);
});

test("the scanner finds UI text and leaves code alone", () => {
  const hits = scanSource("x.tsx", `
    import { View } from "react-native";
    const parity = { exempt: "Navigation: opens the workspace and changes nothing." };
    const ROW_ACTIONS = { open: { note: "Opens the workspace for navigation; changes nothing." } };
    const a = <Text>Nothing needs you</Text>;
    const b = <Button title="Send now" testID="send-now" icon="ArrowRight" onPress={f} />;
    const c = <Row label={busy ? "Sending…" : "Send"} accessibilityLabel={\`Open \${name}\`} />;
    const d = { label: "Later", icon: "Clock", kind: "primary" };
    const e = <Icon name={open ? "ChevronDown" : "ChevronRight"} />;
    if (mode === "Needs you") go("needs-you");
    const f = <View style={{ color: "#fff" }}>{"https://example.com"}</View>;`);
  assert.deepEqual(hits.map(h => h.text), ["Nothing needs you", "Send now", "Sending…", "Send", "Open {}", "Later"]);
});
