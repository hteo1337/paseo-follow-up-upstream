import { z } from "zod";
import { HOME_GROUPS, type HomeModel, type Workstream } from "./home";
import { lazySchema } from "./lazy-schema";

/**
 * a-phone-open-draws-the-last-sidebar (invariant 873): what the sidebar view drew, kept for the next open. Not its
 * inputs: the tracked list behind the rows is 2.3 MB of JSON at about 170 workspaces (over every storage cap, and a
 * compressed copy took ~570 ms to inflate on the phone's Hermes), while the rows the sidebar draws are a few hundred
 * bytes each. The rows are the output of shared/status.ts and buildHome, so a cached frame can't disagree with the
 * live one's rules, and every row and count is there (no "60 of 170" on the first frame).
 *
 * Pure: the record's shape, its version check and its validation. client/kept-sidebar.ts keeps and draws it.
 */

/** The model without its Maps (`byKey` is rebuilt from the groups; `priorities` only matters for re-sorting live data). */
export type KeptSidebar = { version: string; model: Omit<HomeModel, "byKey" | "priorities"> };

/**
 * Checked at read time. A version other than this copy's is dropped (a model shape change never draws old rows); within
 * a version the shape is the one this code wrote, so the check guards damage: every row needs the fields a row draws
 * and a tap reads (`key`, `title`, `group`, ids), the rest passes through as written.
 */
const rowSchema = lazySchema(() => z.object({
  key: z.string().min(1), agentId: z.string().nullable(), workspaceId: z.string().nullable(), title: z.string(),
  group: z.enum(HOME_GROUPS), icon: z.string(), tone: z.string(), line: z.string().optional(), badges: z.array(z.unknown()),
}).passthrough());
export const keptSidebarSchema = (version: string) => z.object({
  version: z.literal(version),
  model: z.object({
    groups: z.array(z.object({ id: z.enum(HOME_GROUPS), title: z.string(), items: z.array(rowSchema) })),
    needs: z.number(), hold: z.string().nullable(), sort: z.string(), rankedAt: z.string().nullable(),
  }).passthrough(),
});

/** What is kept for `model`: its groups and scalars, no Maps. */
export function keptSidebar(model: HomeModel, version: string): KeptSidebar {
  const { byKey: _byKey, priorities: _priorities, ...rest } = model;
  return { version, model: rest };
}

/** The kept record back as a model the list can draw (`byKey` rebuilt), or null. */
export function keptModel(kept: { model: unknown } | null): HomeModel | null {
  if (!kept) return null;
  const m = kept.model as Omit<HomeModel, "byKey">;
  const byKey = new Map<string, Workstream>();
  for (const g of m.groups) for (const s of g.items) byKey.set(s.key, s);
  return { ...m, byKey };
}

/**
 * Which model the sidebar draws: the kept one until every store behind the live one has its first answer from the
 * worker (the tracked list, Needs you and Paseo's listing), then the live one, in one swap. A live model built from
 * half its inputs would drop rows and put them back. `waitedOut`: past `KEPT_SIDEBAR_MAX_WAIT_MS` the live model draws
 * whatever it has (a feed that never answers can't hold the kept rows on screen forever).
 */
export const KEPT_SIDEBAR_MAX_WAIT_MS = 20_000;
export function sidebarModel(input: { built: HomeModel; kept: HomeModel | null; filled: boolean; waitedOut: boolean }): { model: HomeModel; kept: boolean } {
  if (input.filled || input.waitedOut || !input.kept) return { model: input.built, kept: false };
  return { model: input.kept, kept: true };
}
