303. **Every hook runs every render** (`every-hook-runs-every-render`). No client hook call sits inside a `try` block,
   and none sits behind a condition that can change while a component is mounted (invariant 277 covers early returns; a
   check fixed for the app's lifetime, such as "this Paseo has `useComposers`", is fine). React matches hooks by call
   order, so a hook that throws part-way and is caught leaves the component with a different number of hooks on the
   next render, and every later hook reads another hook's slot. 2026-12-07, the developer on 2.7.0-beta.30 in the Paseo
   Android app: Catch up's first card read "This card couldn't be shown · Cannot convert undefined value to object",
   thrown in React's `updateMemo` under `useText` (CardViewBody's first line). Hermes words `undefined[1]` exactly so:
   `updateMemo` read `prevState[1]` from a slot holding undefined. `useAppLocale` called the SDK's `useTranslation`
   inside try/catch. It now reads the app's language from the host's `client.i18n` through `useSyncExternalStore`
   (`setAppLocaleSource`, English when absent), and `useComposer` (`client/composers.ts`) calls the host's
   `useComposers` unconditionally. Every Paseo surface is inside that hook's provider, the same one `useRpc` needs, so
   a throw from it goes to the surface's boundary. Guarded by `tests/hooks-every-render.test.ts`: a card through
   `useText` draws on three renders when the host's `useTranslation` throws on the first one, either after its first
   slot or before any; Same as Paseo follows `client.i18n` live; and a scan of `client/` and `index.client.tsx`
   (`tests/support/hook-calls.ts`, `@babel/parser`) fails on any hook called inside a `try`.
