1009. **An icon-only control says what it is** (`an-icon-says-what-it-is`). A control whose face is only an icon (a ×, a
   gear, an arrow, a source's mark in the Assistant's row) names itself on hover and on a phone's long-press with the
   same words as its accessibility label: `{...hoverTitle(label)}` (`client/hover-title.ts`) sets the node's DOM
   `title` on desktop (React Native Web drops a `title` prop) and shows the text on a long-press where there
   is no hover, standing against the pressed control (`labelPlace`, `shared/hover-title.ts`: under it, above it with no room, inside the window, touching within 3 px, after invariant 1015's rule), above any dialog and never in the toast list (`client/label-tip.tsx`: an Undo keeps its place); a control
   with words gets no onLongPress, since even an empty one makes a held press skip onPress, and neither does any control where there is hover (a held click on Close still closes). The web label takes Interface size (`useScaledSize`), and a ToastHost inside a clipped card never hosts labels (`labels={false}`). It reveals nothing on hover, so a control never hides under the pointer (invariant 287). `IconButton`
   always carries it, and `SmallButton` and `Segmented` in their icon-only forms. The Assistant's source icons lead with the
   source's name as a title, in its own casing ("Warehouse: not read yet…"), its server's when they differ, what the Assistant reads there and its state (`sourceTip`,
   `shared/source-display.ts`); a server no product or recipe names wears an icon from a word in its name or its first
   letter, so two of them never look alike. 2026-12-15, the developer on the Pull requests page's status icons: "also
   make it so when hovering on this it says what they are" (invariant 485's addendum); 2026-12-17, on the Assistant's
   row of four identical database icons: "MAke sure that whne I hover on these it says what they are". Guarded by
   `tests/icon-hover-label.test.ts` (every icon-only pressable in client/, parsed, carries `hoverTitle` and an
   accessibility label, with a short allow list that says why) and `tests/source-tip.test.ts`.
