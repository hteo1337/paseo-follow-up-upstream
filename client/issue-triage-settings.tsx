import { useEffect, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { useRoutedRpc as useRpc } from "./fleet";
import { Text } from "./text";
import { Field } from "./field";
import { Button, SubmitScope, errorText, text, type Theme } from "./kit";
import { FeatureBody, FeatureSwitch } from "./features";
import { useText } from "./i18n";
import { pushToast } from "./toast-store";
import { displayValues, publishDisplay, subscribeDisplay } from "./display-store";
import { displayRpc, writeDisplay, type DisplayClient } from "../shared/display";
import { DECISION_ORDER, QUEUES, TRIAGE_LABELS_MAX, TRIAGE_REPOS_MAX, triageSettingsOf, type Decision, type TriageSettings } from "../shared/issue-triage";

/**
 * Settings → Pull requests → Issue triage (docs/prs.md#issues): the feature's one switch (off by default, invariant
 * 1012), then, under it, the tab's settings: repositories, what the queue holds, label filter, which decision buttons
 * show and look-alikes. Saved per developer in Display `issue_triage` (set_display takes it), so every device and
 * agent reads the same. Kept while the feature is off.
 */
export function IssueTriageSettings({ theme, compact }: { theme: Theme; compact: boolean }) {
  const tr = useText(); const c = theme.colors; const t = text(c, compact);
  const saved = useSyncExternalStore(subscribeDisplay, () => displayValues()?.issue_triage, () => undefined);
  const s = triageSettingsOf(saved);
  const read = useRpc(displayRpc.read); const write = useRpc(displayRpc.write);
  const save = (patch: Partial<TriageSettings>) => {
    const next = { ...s, ...patch };
    const now = displayValues();
    if (now) publishDisplay({ ...now, issue_triage: next });
    const client: DisplayClient = { rpc: (contract, input) => (contract as unknown) === displayRpc.read ? read(input as never) : write(input as never) };
    void writeDisplay(client, values => ({ issue_triage: { ...triageSettingsOf(values.issue_triage), ...patch } }))
      .then(ok => { if (!ok) pushToast("error", tr("issues.settings.saveFailed", { why: "" })); }, e => pushToast("error", tr("issues.settings.saveFailed", { why: errorText(e) })));
  };
  const list = (v: string, max: number) => [...new Set(v.split(",").map(x => x.trim()).filter(Boolean))].slice(0, max);
  const [repos, setRepos] = useState(s.repos.join(", "));
  const [labels, setLabels] = useState(s.labels.join(", "));
  useEffect(() => { setRepos(s.repos.join(", ")); }, [s.repos.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLabels(s.labels.join(", ")); }, [s.labels.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const repoList = list(repos, TRIAGE_REPOS_MAX).filter(r => /^[^/\s]+\/[^/\s]+$/.test(r));
  const field = { flex: 1, minWidth: 0, minHeight: compact ? 44 : 32, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: compact ? 15 : 13, backgroundColor: c.surface0 } as const;
  const textRow = (label: string, hint: string, value: string, set: (v: string) => void, placeholder: string, dirty: boolean, onSave: () => void) =>
    <View style={{ paddingHorizontal: compact ? 16 : 14, paddingVertical: 10, gap: 6 }}>
      <Text style={t.label}>{label}</Text>
      <SubmitScope enabled={dirty} onSubmit={onSave} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Field accessibilityLabel={label} value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={c.foregroundMuted} autoCapitalize="none" autoCorrect={false} style={field} />
        {dirty && <Button theme={theme} compact={compact} kind="primary" shortcut title={tr("issues.settings.save")} onPress={onSave} />}
      </SubmitScope>
      <Text style={t.meta}>{hint}</Text>
    </View>;
  const toggle = (d: Decision, on: boolean) => {
    const next = DECISION_ORDER.filter(x => x === d ? on : s.decisions.includes(x));
    if (next.length) save({ decisions: next });
  };
  const button = (d: Decision) => ({ value: s.decisions.includes(d), disabled: s.decisions.length === 1 && s.decisions.includes(d), onValueChange: (on: boolean) => toggle(d, on) });

  return <SettingsSection title={tr("issues.settings.section")}>
    <FeatureSwitch id="issues" />
    <FeatureBody id="issues">
      <SettingsCard>
        {textRow(tr("issues.settings.repos"), tr("issues.settings.reposHint"), repos, setRepos, tr("issues.settings.reposPlaceholder"),
          repoList.join(",") !== s.repos.join(","), () => save({ repos: repoList }))}
      </SettingsCard>
      <SettingsCard>
        <SettingsSelect<(typeof QUEUES)[number]> label={tr("issues.settings.queue")} value={s.queue}
          options={[{ value: "unassigned", label: tr("issues.settings.queueUnassigned") }, { value: "open", label: tr("issues.settings.queueOpen") }]} onValueChange={v => save({ queue: v })} />
        {textRow(tr("issues.settings.labels"), tr("issues.settings.labelsHint"), labels, setLabels, tr("issues.settings.labelsPlaceholder"),
          list(labels, TRIAGE_LABELS_MAX).join(",") !== s.labels.join(","), () => save({ labels: list(labels, TRIAGE_LABELS_MAX) }))}
      </SettingsCard>
      <Text style={[t.meta, { marginTop: 4, paddingHorizontal: compact ? 6 : 5 }]}>{`${tr("issues.settings.buttons")} · ${tr("issues.settings.buttonsHint")}`}</Text>
      <SettingsCard>
        {/* One row each, with static labels, so Settings search reads every button's name (invariant 268). */}
        <SettingsSwitch label={tr("issues.settings.button.mine")} hint={tr("issues.tip.mine")} {...button("mine")} />
        <SettingsSwitch label={tr("issues.settings.button.duplicate")} hint={tr("issues.tip.duplicate")} {...button("duplicate")} />
        <SettingsSwitch label={tr("issues.settings.button.not_planned")} hint={tr("issues.tip.not_planned")} {...button("not_planned")} />
        <SettingsSwitch label={tr("issues.settings.button.completed")} hint={tr("issues.tip.completed")} {...button("completed")} />
        <SettingsSwitch label={tr("issues.settings.button.agent")} hint={tr("issues.tip.agent")} {...button("agent")} />
      </SettingsCard>
      <SettingsCard>
        <SettingsSwitch label={tr("issues.settings.lookalikes")} hint={tr("issues.settings.lookalikesHint")} value={s.lookalikes} onValueChange={on => save({ lookalikes: on })} />
      </SettingsCard>
    </FeatureBody>
  </SettingsSection>;
}
