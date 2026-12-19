// project-rows-wear-paseo-s-icon (invariant 480): where Follow-up names a project (Home's and the sidebar view's
// project section heads under Grouping › Project), Paseo 0.21's ProjectIcon draws the project's own icon; older Paseo
// has no ProjectIcon and keeps Follow-up's initials box.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement as ce } from "react";
const createElement = (type: unknown, props: unknown, ...kids: unknown[]) => ce(type as never, props as never, ...(kids as never[]));

register("./support/native/hooks.mjs", import.meta.url);
type Node = { type: unknown; props: Record<string, any> };
type Rendered = { root: { findAll(f: (n: Node) => boolean): Node[] }; unmount(): void };
const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => Rendered; act: (f: () => Promise<void> | void) => Promise<void> };
const icons = await import("../client/project-icon");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ROOT = join(import.meta.dirname, "..");

const row = (workspaceId: string | null) => ({ workspaceId } as never);

test("a section's project is its first row that names one, on that row's host or this client's", () => {
  const facts = (id: string) => ({ w1: {}, w2: { projectId: "p-acme" }, w3: { projectId: "p-other", hostId: "host-b" } } as Record<string, { projectId?: string; hostId?: string }>)[id];
  assert.deepEqual(icons.sectionProject([row(null), row("w1"), row("w2")], facts, "host-a"),
    { kind: "project", key: JSON.stringify(["host-a", "p-acme"]), hostId: "host-a", id: "p-acme" });
  assert.equal(icons.sectionProject([row("w3")], facts, null)?.hostId, "host-b", "a row from another host keeps its own host");
  assert.equal(icons.sectionProject([row("w2")], facts, null), null, "no host known yet: the initials box");
  assert.equal(icons.sectionProject([row("w1")], facts, "host-a"), null, "no project id (a row kept by an older client)");
  assert.equal(icons.sectionProject([row("w2")], undefined, "host-a"), null);
});

test("Paseo 0.21 draws its ProjectIcon; an older host keeps the initials box", async () => {
  const HostIcon = (props: Record<string, unknown>) => createElement("HostProjectIcon", props);
  assert.equal(icons.hostProjectIcon({ ProjectIcon: HostIcon }), HostIcon);
  assert.equal(icons.hostProjectIcon({}), null, "the export is missing on Paseo < 0.21");
  const project = icons.projectRef("host-a", "p-acme");
  const fallback = createElement("Initials", null);
  const draw = async (icon: unknown, ref: unknown) => {
    let r!: Rendered;
    await act(() => { r = create(createElement(icons.ProjectMark, { project: ref, name: "acme", size: 18, fallback, icon })); });
    const found = { host: r.root.findAll(n => n.type === "HostProjectIcon").map(n => ({ props: { ...n.props } })), initials: r.root.findAll(n => n.type === "Initials").length };
    await act(() => r.unmount());
    return found;
  };
  const now = await draw(HostIcon, project);
  assert.equal(now.host.length, 1); assert.equal(now.initials, 0);
  assert.deepEqual(now.host[0]!.props.project, project);
  assert.equal(now.host[0]!.props.size, 18); assert.equal(now.host[0]!.props.displayName, "acme");
  const old = await draw(null, project);
  assert.equal(old.host.length, 0); assert.equal(old.initials, 1, "older Paseo: today's row, unchanged");
  const unknown = await draw(HostIcon, null);
  assert.equal(unknown.initials, 1, "no project known: the initials box");
});

test("the section head reads the icon through the guarded import", async () => {
  const list = await readFile(join(ROOT, "client/home-list.tsx"), "utf8");
  assert.match(list, /<ProjectMark project=\{projectRef \?\? null\}/);
  assert.doesNotMatch(list, /import \{[^}]*\bProjectIcon\b[^}]*\} from "@getpaseo\/plugin\/client\/ui"/, "a named import would be undefined on old hosts, never guarded");
  const data = await readFile(join(ROOT, "client/home-data.ts"), "utf8");
  assert.match(data, /projectId: w\.projectId \?\? null/, "Paseo's rows carry their project id");
});

test("New's project chip, its candidate chips and the picker rows wear the project's icon; Catch up's project too (invariant 480)", async () => {
  const { ProjectLead } = await import("../client/new");
  const colors = new Proxy({}, { get: () => "#888888" }) as never;
  const HostIcon = (props: Record<string, unknown>) => createElement("HostProjectIcon", props);
  // ProjectLead reads the module's host icon; the stand-in SDK may have none, so draw through ProjectMark's own seam.
  const lead = ProjectLead({ projectId: "p-acme", name: "acme-web", hostId: "host-a", c: colors }) as unknown as { type: unknown; props: Record<string, any> };
  assert.equal(lead.type, icons.ProjectMark, "drawn through ProjectMark (guarded for older Paseo)");
  assert.deepEqual(lead.props.project, icons.projectRef("host-a", "p-acme"));
  assert.equal(lead.props.name, "acme-web");
  assert.equal((lead.props.fallback as { props: { name: string } }).props.name, "Folder", "older Paseo: the folder New always drew");
  const noHost = ProjectLead({ projectId: "p-acme", name: "acme-web", hostId: null, c: colors }) as { props: Record<string, any> };
  assert.equal(noHost.props.project, null, "no host known: the folder");
  let r!: Rendered;
  await act(() => { r = create(createElement(icons.ProjectMark, { ...lead.props, icon: HostIcon })); });
  try { assert.equal(r.root.findAll(n => n.type === "HostProjectIcon").length, 1); }
  finally { await act(() => r.unmount()); }

  const src = await readFile(join(ROOT, "client/new.tsx"), "utf8");
  assert.doesNotMatch(src, /icon="Folder" choice/, "candidate chips: the project's icon, not a folder");
  assert.doesNotMatch(src, /icon="Folder" label=\{plan\.where\.projectName/, "the Project chip: the project's icon");
  assert.match(src, /lead: <ProjectLead projectId=\{\(p as \{ projectId\?: string \}\)\.projectId \?\? p\.id\} name=\{p\.name\} hostId=\{\(p as \{ hostId\?: string \}\)\.hostId \?\? projectHost\}/, "picker rows, another host's on its host");
  const rows = await readFile(join(ROOT, "client/action-row.tsx"), "utf8");
  assert.match(rows, /\{it\.lead\}/, "Choices draws a row's lead");
  const catchUp = await readFile(join(ROOT, "client/catch-up.tsx"), "utf8");
  assert.match(catchUp, /<ProjectMark project=\{sectionProject\(\[s\], id => deps\.sources\.paseo\.get\(id\), notedHost\(\)\)\} name=\{s\.project\}/);
});
