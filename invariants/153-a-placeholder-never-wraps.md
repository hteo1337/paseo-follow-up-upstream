153. **A placeholder never wraps** (`a-placeholder-never-wraps`). A one-line field's placeholder fits its one line at
   any width and font scale: every field is `Field` (`client/field.tsx`), which measures its own text room on layout
   (its width less its padding, Android's own 12 dp a side where the style sets none) and draws the longest of its
   wordings that fits in the drawn font (`fitPlaceholder`, `shared/placeholder-fit.ts`; the style's size times the
   system font scale on a phone, from a conservative Roboto estimate 13-18 % over Roboto's own widths, and the
   browser's own measure on the web), else the shortest cut after its last whole word that fits with "…", else none,
   never cut inside a word. A field passes its wordings longest first (Home's search: "Search or ask the Overseer",
   "Search or ask", "Search"; `searchPlaceholder`), is named by its full wording whatever the width shows, and on a
   phone shows its shortest wording until its width is known. A multi-line field's hint wraps with its text and is
   left alone. 2026-11-28, the developer on an
   Android phone with a large font size (2.6.0-beta.5): Home's search sits at about half the width beside four icon
   buttons, and "Search or ask the Overseer" broke after "the" with the second line clipped under it. React Native on
   Android draws a one-line TextInput's placeholder as a wrapping hint (its issue 14839), and Follow-up handed every
   field its full wording whatever room it had; the web clipped the same hint mid-word ("Search or ask t"). Guarded by
   `tests/placeholder-fit.test.ts` (the real `Field` and `QueryField` under the native stand-in, widths 40-360 at font
   scales 0.85-2) and `scripts/screenshots.mjs --only search-wrap` (Home at 360 and 390, normal and large font, light
   and dark; every visible placeholder measured against its room; writes `search-wrap.json`).
