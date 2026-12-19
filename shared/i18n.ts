/**
 * Follow-up's UI text, in one place for translators (invariant 199, docs/translations.md).
 *
 * Resources keep the shape of the plugin SDK's `defineTranslations` (`{ resources: { en, ... } }`, nested objects of
 * strings, `{{name}}` placeholders, `_one`/`_other` plural suffixes), so they stay loadable by it; tests run them
 * through it. The lookup is Follow-up's own, because Follow-up has its own Language setting (Display `language`):
 * Paseo's app offers only its own languages, and Follow-up may ship others.
 *
 * A key names one meaning, not one English word: `moves.later` (the move) and `moves.laterStatus` (what the pill
 * says after it) are separate keys, so a language can word them apart. Agent-facing text (tool descriptions, hook
 * text) stays English and never comes here.
 */

import { notesOf, textOf, type TextOf } from "./text/define";
import app from "./text/app";
import cards from "./text/cards";
import common from "./text/common";
import compass from "./text/compass";
import dispatch from "./text/dispatch";
import home from "./text/home";
import issues from "./text/issues";
import moves from "./text/moves";
import needsYou from "./text/needs-you";
import onboarding from "./text/onboarding";
import prs from "./text/prs";
import settings from "./text/settings";
import workspace from "./text/workspace";

/**
 * Every area's text, one file each in shared/text/ (each key `[English, note]`), as a function that builds it on first
 * use. An area's top-level keys are its own namespaces; `tests/i18n.test.ts` fails when two areas claim the same one.
 */
export const AREAS = { app, cards, common, compass, dispatch, home, issues, moves, needsYou, onboarding, prs, settings, workspace };
type Defs = ReturnType<typeof app> & ReturnType<typeof cards> & ReturnType<typeof common> & ReturnType<typeof compass>
  & ReturnType<typeof dispatch> & ReturnType<typeof home> & ReturnType<typeof issues> & ReturnType<typeof moves> & ReturnType<typeof needsYou>
  & ReturnType<typeof onboarding> & ReturnType<typeof prs> & ReturnType<typeof settings> & ReturnType<typeof workspace>;
/** English's shape: every area's keys, nested. */
export type EnglishText = TextOf<Defs>;

/**
 * Text tables load on first use (`text-tables-load-on-first-use`): nothing here builds a table when the module loads,
 * so the worker, which imports this module for a few strings it shows on request, never evaluates the UI's text at
 * start. 2026-12-15: two text-only merges (#798, #806) stepped test:scale's judged peak 335 → 345 MB.
 */
let defs: Defs | null = null;
const allDefs = (): Defs => defs ??= Object.assign({}, ...Object.values(AREAS).map(area => area())) as Defs;
let en: EnglishText | null = null;
/** English, the source every other locale is checked against. Each key has a note in `textNotes()`. */
export function englishText(): EnglishText { return en ??= textOf(allDefs()); }
/** One note per key: where it shows and what it does, for translators (`npm run i18n:export`). */
export function textNotes(): Record<TextKey, string> { return notesOf(allDefs()) as Record<TextKey, string>; }

export type TextResource = { readonly [key: string]: string | TextResource };
type Leaves<T, P extends string = ""> = { [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`> }[keyof T & string];
type PluralKey<K> = K extends `${infer Base}_other` ? Base : never;
export type TextKey = Leaves<EnglishText> | PluralKey<Leaves<EnglishText>>;
export type TextVars = { count?: number; [name: string]: string | number | undefined };
/** Looks up one key in the chosen language. */
export type Tr = (key: TextKey, vars?: TextVars) => string;

/**
 * The languages Follow-up ships, in the SDK's `resources` shape. English only for now; a translation adds its file
 * here (and to LANGUAGE_NAMES). Tests add a test-only locale to prove the switch.
 */
export const LOCALES: Record<string, TextResource> = Object.defineProperty({}, "en", { get: englishText, enumerable: true });

/**
 * The languages on offer now: LOCALES, plus any a render run hands the page (`scripts/screenshots.mjs --only i18n`
 * sets `__FOLLOW_UP_RENDER_LOCALES__` before the app loads, so the Language row can be rendered while only English
 * ships). Nothing in the product sets it.
 */
export function localesNow(): Record<string, TextResource> {
  const extra = (globalThis as { __FOLLOW_UP_RENDER_LOCALES__?: Record<string, TextResource> }).__FOLLOW_UP_RENDER_LOCALES__;
  return extra && typeof extra === "object" ? { ...extra, ...LOCALES } : LOCALES;
}

/** Settings shows the Language row only once there's a real choice: a second language besides English. */
export function languageRowShown(locales: Record<string, TextResource> = localesNow()): boolean {
  return Object.keys(locales).length > 1;
}
export const SOURCE_LOCALE = "en";
/** The Display `language` value that follows Paseo's app (also what an unset value means). */
export const SAME_AS_PASEO = "app";

/** Each language in its own name, for the picker. */
export const LANGUAGE_NAMES: Record<string, string> = {
  ar: "العربية", en: "English", es: "Español", fr: "Français", ja: "日本語", ko: "한국어", "pt-BR": "Português (Brasil)",
  ru: "Русский", tr: "Türkçe", "zh-CN": "简体中文",
};

/** A language's name in itself from Intl, capitalised ("eo" → "Esperanto"); the code when Intl can't say. */
export function languageName(code: string): string {
  if (LANGUAGE_NAMES[code]) return LANGUAGE_NAMES[code];
  try { const name = new Intl.DisplayNames([code], { type: "language" }).of(code); if (name && name !== code) return name[0].toLocaleUpperCase(code) + name.slice(1); } catch { /* old engines */ }
  return code;
}

/**
 * The picker's choices: Same as Paseo (naming the app's language when known, so it says what it resolves to), then
 * every shipped language in its own name.
 */
export function languageOptions(t: Tr, locales: Record<string, TextResource> = localesNow(), appLocale?: string): { value: string; label: string }[] {
  return [{ value: SAME_AS_PASEO, label: appLocale ? t("settings.language.sameAsPaseoNow", { language: languageName(appLocale) }) : t("settings.language.sameAsPaseo") },
    ...Object.keys(locales).sort().map(code => ({ value: code, label: languageName(code) }))];
}

/** True when `value` is a Display `language` set_display accepts: Same as Paseo or a shipped language. */
export function isLanguageChoice(value: unknown, locales: Record<string, TextResource> = LOCALES): value is string {
  return value === SAME_AS_PASEO || (typeof value === "string" && Object.hasOwn(locales, value));
}

/** The locale Follow-up shows: the setting's language, or (Same as Paseo, unset) the app's, else English. */
export function resolveLocale(setting: string | null | undefined, appLocale: string | null | undefined): string {
  if (setting && setting !== SAME_AS_PASEO) return setting;
  return appLocale || SOURCE_LOCALE;
}

/** "pt-BR" → ["pt-BR", "pt", "en"]: the locales a key is looked up in, in order. */
export function localeChain(locale: string): string[] {
  const chain = [locale];
  const base = locale.split("-")[0];
  if (base && base !== locale) chain.push(base);
  if (!chain.includes(SOURCE_LOCALE)) chain.push(SOURCE_LOCALE);
  return chain;
}

function find(resource: TextResource | undefined, path: string): string | undefined {
  let at: TextResource | string | undefined = resource;
  for (const part of path.split(".")) {
    if (!at || typeof at === "string" || !Object.hasOwn(at, part)) return undefined;
    at = at[part];
  }
  return typeof at === "string" && at.trim() ? at : undefined;
}

function plural(locale: string, count: number): string {
  try { return new Intl.PluralRules(locale).select(count); } catch { return "other"; }
}

const fill = (text: string, vars: TextVars | undefined) =>
  text.replace(/{{\s*-?\s*([^}\s,]+)[^}]*}}/g, (_, name: string) => vars?.[name] === undefined ? "" : String(vars[name]));

/**
 * A lookup in `locale` that falls back key by key (`pt-BR`, then `pt`, then English) and never shows a raw key: a
 * key missing everywhere reads as nothing, not as "moves.signOff".
 */
export function translator(locale: string, locales: Record<string, TextResource> = localesNow()): Tr {
  const chain = localeChain(locale);
  return (key, vars) => {
    for (const code of chain) {
      const resource = locales[code];
      const count = vars?.count;
      const text = (typeof count === "number" ? find(resource, `${key}_${plural(code, count)}`) ?? find(resource, `${key}_other`) : undefined) ?? find(resource, key);
      if (text !== undefined) return fill(text, vars);
    }
    return "";
  };
}

/** English, for pure code with no locale in reach and for tests. */
export const english: Tr = translator(SOURCE_LOCALE);

/** Every key of a resource, flattened ("moves.signOff"). */
export function flatKeys(resource: TextResource, prefix = ""): string[] {
  return Object.entries(resource).flatMap(([key, value]) => typeof value === "string" ? [`${prefix}${key}`] : flatKeys(value, `${prefix}${key}.`));
}

const placeholders = (text: string) => [...new Set([...text.matchAll(/{{\s*-?\s*([^}\s,]+)[^}]*}}/g)].map(m => m[1]))].sort().join(",");

/**
 * What's wrong with a locale's file against English: keys English doesn't have (a plural form counts as its base),
 * placeholders that differ, empty strings. Empty means it's fine. Missing keys are fine: they fall back to English.
 */
export function localeProblems(locale: string, resource: unknown): string[] {
  if (!resource || typeof resource !== "object" || Array.isArray(resource)) return [`${locale}: not an object of strings`];
  const problems: string[] = [];
  const walk = (node: Record<string, unknown>, prefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      const path = `${prefix}${key}`;
      if (value && typeof value === "object" && !Array.isArray(value)) { walk(value as Record<string, unknown>, `${path}.`); continue; }
      if (typeof value !== "string") { problems.push(`${locale}: ${path} is not a string`); continue; }
      const base = path.replace(/_(zero|one|two|few|many|other)$/, "");
      const en = englishText();
      const source = find(en, path) ?? find(en, base) ?? find(en, `${base}_other`);
      if (source === undefined) { problems.push(`${locale}: unknown key ${path}`); continue; }
      if (!value.trim()) problems.push(`${locale}: ${path} is empty`);
      else if (placeholders(value) !== placeholders(source)) problems.push(`${locale}: ${path} placeholders differ from English (${placeholders(source) || "none"})`);
    }
  };
  walk(resource as Record<string, unknown>, "");
  return problems;
}

/** The translators' file: every English string with its note, keyed like the resource. */
export function exportEnglish(): { locale: string; strings: Record<string, { text: string; context: string }> } {
  const en = englishText(); const notes = textNotes();
  return { locale: SOURCE_LOCALE, strings: Object.fromEntries(flatKeys(en).map(key => [key, { text: find(en, key)!, context: notes[key as TextKey] }])) };
}
