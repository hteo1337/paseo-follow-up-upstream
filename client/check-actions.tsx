/** The buttons that act on a tracked PR's checks, shared by the workspace PR sheet, Needs you's card and the Pull requests pane. */
import { useState } from "react";
import { Text } from "./text";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useRpc } from "@getpaseo/plugin/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Pr } from "../shared/model";
import { controlRpc, rerunChecksRpc } from "../shared/contracts";
import { rerunBlock } from "../shared/rerun-checks";
import { refOf } from "../shared/forge";
import { Button, errorText, text, type Theme } from "./kit";
import { useText } from "./i18n";

/** What the button reads of a tracked PR: the full workspace's PR or a list's (Needs you reads the list form). */
export type RerunPr = Pick<Pr, "key" | "repo" | "number"> & { snapshot?: { head?: string; state?: string; failedChecks?: readonly string[]; otherFailedChecks?: readonly string[]; cancelledChecks?: readonly string[] } | null };

/** A tracked PR's failing checks as Rerun failed checks reads them (invariant 476): required and optional alike, and required ones cancelled with nothing newer (invariant 855). */
export function rerunFailed(pr: Pick<RerunPr, "snapshot">): string[] {
  return [...pr.snapshot?.failedChecks ?? [], ...pr.snapshot?.otherFailedChecks ?? [], ...pr.snapshot?.cancelledChecks ?? []];
}

/** The workspace's only open PR with failing checks, or null: what a card that names no PR offers Rerun for. */
export function onlyFailingPr<P extends RerunPr>(prs: readonly P[] | undefined): P | null {
  const failing = (prs ?? []).filter(p => p.snapshot?.state === "OPEN" && rerunFailed(p).length > 0);
  return failing.length === 1 ? failing[0] : null;
}

/**
 * Rerun failed checks on a tracked PR (invariant 476, `rerun-failed-checks-is-one-action`): the one client hook every
 * workspace surface draws (the PR sheet and the reader on Home and in the panel, Needs you's card), sending
 * `follow.rerun-checks`, the same `PrActions.rerunChecks` the Pull requests page and the agent tools reach. Null when
 * the action can't run here (`rerunBlock`), so no surface offers a click the server would refuse (invariant 8). Once
 * submitted it reads "Checks rerunning" until the PR's head or its failing checks change.
 */
export function useRerun(workspaceId: string | null, pr: RerunPr | null): { label: string; icon: string; busy: boolean; done: boolean; run: () => void; a11y: string } | null {
  const tr = useText();
  const rerun = useRpc(rerunChecksRpc); const toast = useToast(); const cache = useQueryClient();
  const failed = pr ? rerunFailed(pr) : [];
  const at = pr ? `${pr.key}@${pr.snapshot?.head ?? ""}:${failed.join(",")}` : "";
  const [doneAt, setDoneAt] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: () => rerun({ workspaceId: workspaceId!, prKey: pr!.key }),
    onSuccess: out => {
      if (out.state === "failed") { toast.error(out.result); return; }
      setDoneAt(at);
      toast.show(out.result, { variant: out.state === "submitted" ? "success" : "default" });
      void cache.invalidateQueries({ queryKey: ["follow-up"] });
    },
    onError: e => toast.error(errorText(e)),
  });
  if (!workspaceId || !pr) return null;
  const block = rerunBlock({ repo: pr.repo, state: pr.snapshot?.state ?? "UNKNOWN", failed: failed.length, head: pr.snapshot?.head ?? "" });
  if (block) return null;
  const done = doneAt === at;
  return { label: tr(run.isPending ? "prs.rerun.running" : done ? "prs.rerun.done" : "prs.rerun.label"), icon: done ? "Check" : "RotateCcw", busy: run.isPending, done,
    run: () => { if (!run.isPending && !done) run.mutate(); }, a11y: tr("prs.rerun.onPr", { pr: refOf(pr.repo, pr.number) }) };
}

/** The hook as a kit button: the PR sheet and the reader draw it beside the failed checks. */
export function RerunChecksButton({ workspaceId, pr, theme, compact }: { workspaceId: string; pr: RerunPr; theme: Theme; compact: boolean }) {
  const r = useRerun(workspaceId, pr);
  if (!r) return null;
  if (r.done) return <Text style={[text(theme.colors, compact).small, { flexShrink: 0 }]}>{r.label}</Text>;
  return <Button theme={theme} compact={compact} kind="ghost" icon={r.icon} title={r.label} accessibilityLabel={r.a11y} loading={r.busy} onPress={r.run} />;
}

/**
 * Add to repairs from anywhere that knows the tracked PR by key (invariant 222): the workspace sheet above and the Pull
 * requests page's pane, which knows it from its row's `optionalChecks`. One button, one `follow.control` write.
 */
export function AddCheckToRepairs({ workspaceId, prKey, prRef, check, added, theme, compact }: { workspaceId: string; prKey: string; prRef: string; check: string; added: boolean; theme: Theme; compact: boolean }) {
  const tr = useText();
  const control = useRpc(controlRpc); const toast = useToast(); const cache = useQueryClient();
  const run = useMutation({ mutationFn: () => control({ workspaceId, repairCheck: { prKey, check } }),
    onSuccess: () => { toast.show(`${check} is in the next message to the main agent`, { variant: "success" }); void cache.invalidateQueries({ queryKey: ["follow-up"] }); }, onError: e => toast.error(errorText(e)) });
  if (added || run.isSuccess) return <Text style={[text(theme.colors, compact).small, { flexShrink: 0 }]}>{tr("prs.checks.inRepairs")}</Text>;
  return <Button theme={theme} compact={compact} kind="ghost" icon="Wrench" title={tr("prs.checks.addToRepairs")} accessibilityLabel={tr("prs.checks.addToRepairsLabel", { check, pr: prRef })} loading={run.isPending} onPress={() => run.mutate()} />;
}
