14. **Menu glyphs centre on their item** (`menu-glyphs-center-on-their-item`). Every menu item (the Display menu, the row
   menu, the panel's More menu) lays out through `MenuItemContent` (`client/menu-item.tsx`): one leading glyph slot
   centred on the item, sized for touch as its text is. No menu builds its own glyph slot, and none pins a glyph to
   the first line. Guarded by `tests/menu-glyph.test.ts` ([docs/client.md](docs/client.md#row-menu)).
