479. **Text follows Paseo's sizes** (`text-follows-paseo-sizes`). Follow-up's written font sizes follow Paseo's
   Settings → Appearance → Interface size through one type scale (`client/type-scale.tsx`): the ratio is Paseo 0.21's
   `theme.fontSize.base` over the platform's default (14 on web and desktop, 15 in the phone app, Paseo's
   `initialUiBaseFontSize`), and each size and numeric line height is multiplied by it and rounded as Paseo rounds its
   ramp (on web a 12 here is Paseo's `sm` at every size). At the default size, and on hosts older than 0.21 that send no
   `fontSize`, the ratio is exactly 1 and every style reaches React Native as written, the same object: no visual
   change and no extra work. Sizes stay plain numbers in the code; the ratio is applied in one place per kind of
   drawing: Follow-up's `Text` (`client/text.tsx`, which every surface uses, `tests/selectable-text.test.ts`), its `Field`
   (`client/field.tsx`, which every text field uses, before the placeholder fit measures) and `useScaledSize` for text
   drawn outside React Native (the line hover's card on `document.body`, `client/line-hover.tsx`). It reaches them from
   each surface's own `theme`: `contribute()` wraps the host once (`withTypeScale`), so every `add*` contribution with a
   `Component` (screens, panels, the sidebar view and rows, row badges, timeline renderers, settings screens) is drawn
   inside `TypeScaleRoot`, and a missing `add*` on an older host stays missing. What is sized to text follows it too: a
   box one line high (`scaleSize`), and the row's width estimates (`lineWidth`, `rowReserve`, `titleRoom` and the rest
   in `shared/home.ts` take the ratio; 1 leaves each exactly as it was), or larger text is cut beside blank room. Interface size only: Content and Code
   sizes aren't mapped. 2026-12-15 (the Paseo 0.21 review, item 4): about 600 hardcoded sizes ignored the setting.
   Guarded by `tests/type-scale.test.ts` (both host paths through the real wrapper, Text and Field) and
   `scripts/screenshots.mjs --ui-size <px>` (renders at a chosen Interface size).
