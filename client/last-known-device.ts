import { useEffect, useRef } from "react";
import * as plugin from "@getpaseo/plugin";
import * as sdk from "@getpaseo/plugin/client";
import { z } from "zod";
import { expectDeviceRecords, loadDeviceRecords, setDeviceSaver } from "./last-known";
import { lazySchema } from "../shared/lazy-schema";

/**
 * a-phone-open-draws-the-last-sidebar (invariant 873): where the phone keeps the last-known records. Paseo's phone app
 * has no localStorage or sessionStorage; the only storage a plugin gets there that outlives the app is a device settings
 * document (`scope: "device"`, Paseo 0.16+), which Paseo keeps in the app's native storage (AsyncStorage) and which
 * only a mounted surface can read or save (`useSettings`). Mounted by the sidebar view and every surface that mounts
 * ViewSync. On web and desktop (localStorage) and on 0.15 (no device settings) it does nothing.
 */
export const KEPT_SCHEMA = lazySchema(() => z.object({ records: z.record(z.string(), z.string()).default({}) }));
type Values = z.output<typeof KEPT_SCHEMA>;
type State = { status: string; values?: Values; revision?: string; save?(values: Values, revision: string): Promise<boolean>; reload?(): Promise<void> };

type Define = (definition: { id: string; scope: "device"; version: number; schema: typeof KEPT_SCHEMA }) => unknown;
const hasLocalStorage = (): boolean => { try { return typeof (globalThis as { localStorage?: Storage }).localStorage?.getItem === "function"; } catch { return false; } };
const definition = (() => {
  if (hasLocalStorage()) return null;
  const define = (plugin as { defineSettings?: unknown }).defineSettings;
  if (typeof define !== "function") return null;
  try { return (define as Define)({ id: "follow-up-last-known", scope: "device", version: 1, schema: KEPT_SCHEMA }); } catch { return null; }
})();
const useSettings = (sdk as { useSettings?: (definition: unknown) => State }).useSettings;
/** True on the phone app with device settings: the records live in the document. */
export const deviceRecordsExpected = !!definition && typeof useSettings === "function";
expectDeviceRecords(deviceRecordsExpected);

/**
 * Saves `records` on the latest revision; a refused save (the document moved on) reloads and tries once more. Saves
 * chain, so two keeps in a row land in order.
 */
export function deviceWriter(current: () => State): (records: Record<string, string>) => void {
  let chain: Promise<void> = Promise.resolve();
  return records => {
    chain = chain.then(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const s = current(); if (!s.save || s.revision == null) return;
        if (await s.save({ records }, s.revision)) return;
        await s.reload?.(); await new Promise(r => setTimeout(r, 0));
      }
    }).catch(() => undefined);
  };
}

/** Every mounted surface that could save; the first one saves, and the next takes over when it unmounts. */
const writers: ((records: Record<string, string>) => void)[] = [];
const pick = () => setDeviceSaver(writers[0] ?? null);
function useKeptDeviceLive() {
  const state = useSettings!(definition);
  const live = useRef(state); live.current = state;
  const ready = state.status === "ready" && !!state.values;
  // The document arrived: every store still waiting on it draws what it holds (once per app; later copies no-op).
  // A document that can't be read (invalid, error) loads as empty, so keeps can start over it.
  useEffect(() => {
    if (ready) loadDeviceRecords(live.current.values!.records);
    else if (state.status === "invalid" || state.status === "error") loadDeviceRecords({});
  }, [ready, state.status]);
  const writable = ready || state.status === "invalid";
  useEffect(() => {
    if (!writable) return;
    const write = deviceWriter(() => live.current);
    writers.push(write); pick();
    return () => { const i = writers.indexOf(write); if (i >= 0) writers.splice(i, 1); pick(); };
  }, [writable]);
}

/** Mount on every surface that can be the first to show (the sidebar view, the sidebar row, Home, the panel). */
export const useKeptDevice: () => void = deviceRecordsExpected ? useKeptDeviceLive : () => undefined;
