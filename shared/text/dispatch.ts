/** Dispatch: starting work from an issue, a PR, a link or words (client/new*.tsx, action-row.tsx). */
import { texts } from "./define";

export default texts(() => ({
  dispatch: {
    host: {
      label: ["Host",
        "Dispatch's Host row label (shown only when Follow-up runs on two hosts or more): the machine the new workspace and its agent start on."],
      chipLabel: ["Host: {{host}}",
        "Screen-reader label of a host chip in Dispatch's Host row. {{host}} is the host's name as Paseo labels it."],
      offline: ["{{host}} is offline",
        "A muted host chip's reason in Dispatch's Host row: the host can't take work now."],
      none: ["{{host}} has no Follow-up",
        "A muted host chip's reason in Dispatch's Host row: Follow-up isn't installed on that host."],
      older: ["{{host}} runs an older Follow-up",
        "A muted host chip's reason in Dispatch's Host row: that host's Follow-up predates several hosts."],
      offlineTag: ["offline",
        "Small muted tag after a host's name on its chip in Dispatch's Host row: the host is offline."],
      noneTag: ["no Follow-up",
        "Small muted tag after a host's name on its chip in Dispatch's Host row: Follow-up isn't installed there."],
      olderTag: ["older Follow-up",
        "Small muted tag after a host's name on its chip in Dispatch's Host row: that host's Follow-up is too old."],
      whyPicked: ["Your pick",
        "Beside Dispatch's Host chips after the developer picked a host in this dialog."],
      whyAsked: ["Where you started from",
        "Beside Dispatch's Host chips: the host was chosen because the dialog was opened for it (a retry, or a workspace on that host)."],
      whyLast: ["Where you started work last",
        "Beside Dispatch's Host chips: the host the developer last started work on."],
      whyMost: ["Most of your workspaces are here",
        "Beside Dispatch's Host chips: the host with most of the developer's tracked workspaces."],
      whyHere: ["This host",
        "Beside Dispatch's Host chips: the host whose Home opened Dispatch."],
      on: ["on {{host}}",
        "Inserted into Dispatch's summary line after the project (\"app on dev-box from main\"), and as a tag on a project only another host has."],
      moved: ["{{project}} is only on {{host}}",
        "Line under Dispatch's Host row after picking a project only another host has: the Host chip moved with it."],
    },
    actions: {
      "readingThePlan": ["Reading the plan",
        "Dispatch, the action row. Screen-reader label on the button-shaped placeholders while the plan for the picked work is still being read; the buttons replace them."],
    },
  },
}));
