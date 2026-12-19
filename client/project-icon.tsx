// A project's icon where Follow-up names a project (`project-rows-wear-paseo-s-icon`, invariant 480): Paseo 0.21's
// `<ProjectIcon>` (`@getpaseo/plugin/client/ui`) draws the same icon Paseo's sidebar shows for the project (its
// favicon, a custom icon, or Paseo's lettered square), from Paseo's own icon cache. Older Paseo has no ProjectIcon:
// the caller's own mark (Follow-up's initials box) draws as before.
import * as ui from "@getpaseo/plugin/client/ui";
import { createElement, type ComponentType, type ReactElement } from "react";
import type { Workstream } from "../shared/home";

/** The SDK's ProjectRef: `key` is Paseo's `[hostId, id]` pair (Paseo plugins/react-native/project-icon). */
export type ProjectRef = { readonly kind: "project"; readonly key: string; readonly hostId: string; readonly id: string };
type HostIcon = ComponentType<{ project: ProjectRef; size?: number; displayName?: string; testID?: string }>;

/** The host's ProjectIcon, or null on Paseo older than 0.21 (the export is missing at runtime there). */
export function hostProjectIcon(api: unknown): HostIcon | null {
  const icon = (api as { ProjectIcon?: unknown } | null)?.ProjectIcon;
  return typeof icon === "function" || (typeof icon === "object" && icon !== null) ? icon as HostIcon : null;
}
const HostProjectIcon = hostProjectIcon(ui);

export const projectRef = (hostId: string, id: string): ProjectRef => ({ kind: "project", key: JSON.stringify([hostId, id]), hostId, id });

type ProjectFacts = { projectId?: string | null; hostId?: string } | undefined;
/**
 * The project a section of rows is about: the first row whose Paseo workspace names its project id, on that row's host
 * (a row from another host carries it) or this client's own. Null when none does, or the host isn't known yet.
 */
export function sectionProject(items: readonly Workstream[], facts: ((workspaceId: string) => ProjectFacts) | undefined, ownHost: string | null): ProjectRef | null {
  for (const s of items) {
    const f = s.workspaceId ? facts?.(s.workspaceId) : undefined;
    const hostId = f?.hostId ?? ownHost;
    if (f?.projectId && hostId) return projectRef(hostId, f.projectId);
  }
  return null;
}

/** Paseo's icon for `project` at `size`, else `fallback` (no project known, or a host without ProjectIcon). */
export function ProjectMark({ project, name, size, fallback, icon = HostProjectIcon }: { project: ProjectRef | null; name: string; size: number; fallback: ReactElement | null; icon?: HostIcon | null }): ReactElement | null {
  return project && icon ? createElement(icon, { project, size, displayName: name, testID: "follow-up-project-icon" }) : fallback;
}
