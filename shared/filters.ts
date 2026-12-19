import { groupLines, type HomeGroup, type HomeModel } from "./home";

/**
 * Display's filters (docs/needs-you.md#filters): Project, Host (two hosts or more) and Labels, each named on the list's
 * line and carried to every count. They live in `home_view.projects`, `home_view.hosts` and `home_view.labels`
 * (host-scoped, so a filter set at the desk also filters the phone), and `set_display` sets, changes and clears them.
 * There is no other filter setting and no other test: `filterKeeps` is the one rule, read by Home's arrangement, the
 * agent tools and any path that sends the developer a notification (filter-is-one-test, invariant 354).
 */
export type FilterView = { projects: readonly string[]; labels: readonly string[];
  /** Hosts by their label in the app (a-host-filter-narrows-every-list, invariant 414). Absent in a view saved before it. */
  hosts?: readonly string[] };
/**
 * What the test reads about a workspace: its project's display name, Paseo's labels and its host's label. `hostName` is
 * `PaseoWorkspaceLite.hostName` (every host's label, not `host`, which names only the other hosts), set only where more
 * than one host is drawn (the merged lists, `client/fleet.ts`). Undefined means this surface doesn't know the host (one
 * host, or a host's own tools), and the host part doesn't narrow it (unknown keeps, invariant 7).
 */
export type FilterTarget = { project?: string | null; labels?: readonly string[] | null; hostName?: string | null };

const hostsOf = (v: FilterView): readonly string[] => v.hosts ?? [];
/** A filter is on: a host, a project or a label is picked. */
export const filterOn = (v: FilterView): boolean => hostsOf(v).length > 0 || v.projects.length > 0 || v.labels.length > 0;

/**
 * The filter test: does Display's filter keep this workspace? With no filter on everything does. Picked hosts,
 * projects and labels combine: a row must be on one of the hosts (when any is picked), in one of the projects (when any
 * is picked) and carry one of the labels (when any is picked), so "laptop" with "app" keeps app's work on laptop. A
 * notification path calls this with the row's workspace and the saved `home_view`, and sends only when it returns true.
 */
export function filterKeeps(view: FilterView, target: FilterTarget | null | undefined): boolean {
  if (!filterOn(view)) return true;
  const project = target?.project ?? null, labels = target?.labels ?? [], hosts = hostsOf(view);
  return (!hosts.length || target?.hostName === undefined || (!!target.hostName && hosts.includes(target.hostName)))
    && (!view.projects.length || (!!project && view.projects.includes(project)))
    && (!view.labels.length || labels.some(l => view.labels.includes(l)));
}

/** Each filter named, in the line's order: "Project: app", "Host: laptop", "Labels: billing". */
export const filterParts = (v: FilterView): string[] => [
  v.projects.length ? `Project: ${v.projects.join(", ")}` : null,
  hostsOf(v).length ? `Host: ${hostsOf(v).join(", ")}` : null,
  v.labels.length ? `Labels: ${v.labels.join(", ")}` : null,
].filter((p): p is string => !!p);
/** The filters in words: "Project: app · Host: laptop". */
export const filterName = (v: FilterView): string => filterParts(v).join(" · ");

/** The same view with every filter cleared (Clear on the line, All on each Display page). Only the filters' fields change. */
export const unfiltered = <V extends FilterView>(v: V): V => ({ ...v, hosts: [], projects: [], labels: [] });

/** What agent tools report: the picked hosts, projects and labels, or null with no filter on. */
export const filterOf = (v: FilterView): { hosts: string[]; projects: string[]; labels: string[]; name: string } | null =>
  filterOn(v) ? { hosts: [...hostsOf(v)], projects: [...v.projects], labels: [...v.labels], name: filterName(v) } : null;

/** "2 need you elsewhere": the line's count of Needs-you rows the filters hide. */
export const elsewhereText = (n: number): string => `${n} need${n === 1 ? "s" : ""} you elsewhere`;

/**
 * The words on the one line above Home's and the sidebar view's lists while the list is narrowed: each filter names
 * itself ("Project: app", "Host: laptop"), then this surface's Active window (`activeLine`, "Active in the last week ·
 * 19 hidden"). One line keeps one count (`elsewhereText`, Needs you the filters hid; Active never hides Needs you) and
 * one action.
 */
export function narrowParts(v: FilterView, active: string | null = null): string[] {
  return [...filterParts(v), active].filter((p): p is string => !!p);
}

/** Catch up's last screen under a filter: what it dealt and how many still wait outside it. */
export function catchUpFilterLine(v: FilterView, outside: number): string | null {
  if (!filterOn(v)) return null;
  return `${filterName(v)}.${outside ? ` ${outside} more need${outside === 1 ? "s" : ""} you elsewhere.` : ""}`;
}

/**
 * Home's model as the filters see it: each status group holds only the rows the arrangement kept (`byGroup`), and
 * Needs you's and Working's counts follow. "Sign off & next" and Catch up read this, so
 * none of them leads with a row the list hides. With no filter on it is the model itself.
 */
export function filteredModel<M extends Pick<HomeModel, "groups" | "needs" | "running">>(model: M, byGroup: readonly HomeGroup[], view: FilterView): M {
  if (!filterOn(view)) return model;
  const items = byGroup.flatMap(g => g.items);
  const needs = byGroup.find(g => g.id === "needs")?.items ?? [];
  return { ...model, groups: [...byGroup], needs: groupLines(needs), running: new Set(items.filter(s => s.running || s.group === "running").map(s => s.workspaceId ?? s.key)).size };
}

/** Workspaces the filters keep, by their Paseo facts (Done while you were away, the server's tools). */
export function filteredWorkspaces<W extends { id: string }>(workspaces: readonly W[], view: FilterView, facts: (id: string) => FilterTarget | null | undefined): W[] {
  return filterOn(view) ? workspaces.filter(w => filterKeeps(view, facts(w.id))) : [...workspaces];
}

