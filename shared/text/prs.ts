/** Pull requests: the list, a PR's detail, review, controls, reviewers, stacks, shipping, PR stats (client/pr*.tsx, reviewers*.tsx, stacks.tsx, shipping.tsx, merge-button.tsx). */
import { texts } from "./define";

export default texts({
  prs: {
    steady: {
      "movedHint": ["The list just changed under the pointer. Nothing was done: click again.",
        "Pull requests page. Warning toast when a click landed on a row that had just moved (another PR may have been under the pointer), so the click was ignored."],
      "oneUpdate": ["1 update",
        "Pull requests page. Small pill over the top of the list while the pointer holds the list still: one PR's place changed in the latest read. Pressing it shows the new order."],
      "updates": ["{{count}} updates",
        "Pull requests page. Same pill, several PRs changed place. {{count}} is the number of PRs."],
      "showUpdates": ["Show {{updates}}",
        "Pull requests page. Screen-reader label of the updates pill. {{updates}} is the pill's words, such as \"3 updates\"."],
      "check": ["Check",
        "Pull requests page. Row button after a merge the forge never confirmed (it may have gone through): opens the PR to look. Replaces Retry there."],
      "notConfirmed": ["{{verb}} not confirmed: {{reason}}",
        "Pull requests page. Line under a row whose action the forge never confirmed. {{verb}} is the action (Merge), {{reason}} what the forge said."],
    },
    rerun: {
      label: ["Rerun failed checks",
        "Button and menu item: run a PR's failed CI checks again."],
      running: ["Rerunning…",
        "The same button while the request is going out."],
      done: ["Checks rerunning",
        "Shown in place of the button once the checks were asked to run again."],
      onPr: ["Rerun failed checks on {{pr}}",
        "Screen-reader label of the button. {{pr}} is the PR's reference, e.g. \"#12\"."],
    },
    checks: {
      optionalTag: [" · optional",
        "After a failing check's name in a PR's Checks list: the check isn't required to merge. Keep the leading space and dot."],
      inRepairs: ["In repairs",
        "Shown in place of the Add to repairs button once the failing check is in the next message to the main agent."],
      addToRepairs: ["Add to repairs",
        "Button beside a failing optional check: adds it to the repairs the main agent is asked to make."],
      addToRepairsLabel: ["Add {{check}} to the repairs for {{pr}}",
        "Screen-reader label of that button. {{check}} is the check's name, {{pr}} the PR's reference, e.g. \"#12\"."],
    },
  },
});
