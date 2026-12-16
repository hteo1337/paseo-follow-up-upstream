/** Dispatch: starting work from an issue, a PR, a link or words (client/new*.tsx, action-row.tsx). */
import { texts } from "./define";

export default texts(() => ({
  dispatch: {
    actions: {
      "readingThePlan": ["Reading the plan",
        "Dispatch, the action row. Screen-reader label on the button-shaped placeholders while the plan for the picked work is still being read; the buttons replace them."],
    },
  },
}));
