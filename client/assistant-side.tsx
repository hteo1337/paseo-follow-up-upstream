import { useSyncExternalStore } from "react";
import { View } from "react-native";
import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { withNeeds } from "../shared/daily-message";
import { overseerRowState } from "../shared/overseer";
import { FleetNeeds } from "./fleet-view";
import { useText } from "./i18n";
import { useHomeModel } from "./home-data";
import type { HomeDeps } from "./home";
import { useInbox } from "./inbox";
import type { Theme } from "./kit";
import { OverseerPanel } from "./overseer-panel";

/**
 * The Assistant panel beside its real chat (docs/assistant-cards.md, Part 2): today's message and What's moving, with
 * Paseo's own timeline and composer as the conversation (`chat={false}`). The side pane on a desktop, the Explorer
 * overlay on a phone (`openAssistant` in index.client.tsx). Reads what Home's panel reads, nothing more.
 */
export function AssistantSide({ props, deps }: { props: PluginWorkspacePanelProps; deps: HomeDeps }) {
  const { extras, inbox } = deps.sources;
  const model = useHomeModel(deps.sources);
  const status = useSyncExternalStore(extras.subscribe, extras.overseer, extras.overseer);
  const row = useInbox(inbox, () => inbox.overseer());
  const day = useSyncExternalStore(extras.subscribe, extras.day, extras.day);
  const tr = useText();
  const compact = props.layout.compact;
  // What waits on the developer, the pill's number over every host (#884): the row's line and the headline carry it.
  return <FleetNeeds own={deps.sources}>{needs => <View style={{ flex: 1 }}>
    <OverseerPanel theme={props.theme as Theme} compact={compact} o={overseerRowState(status, row, day?.line ? { ...day, line: withNeeds(day.line, needs, tr) } : null)} model={model} chat={false} needs={needs}
      onRow={key => deps.openItem?.(key, { at: String(Date.now()) })}
      agentId={status?.agentId ?? null} agentModel={status?.model ?? null} restartWith={status?.restartWith ?? null} configured={status?.configured ?? null}
      deps={deps} navigation={props.navigation as never} />
  </View>}</FleetNeeds>;
}
