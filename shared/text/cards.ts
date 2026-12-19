/** Cards and chat rows: card blocks, the card viewer, questions, created agent and workspace cards (client/card-*.tsx, questions.tsx, chat.tsx, created.tsx, timeline-card.tsx). */
import { texts } from "./define";

export default texts(() => ({
  cards: {
    prs: {
      openAll: ["Open all in Pull requests",
        "A card of pull requests in an agent's chat (an Assistant answer): the link that opens the Pull requests page."],
      count: ["{{count}} pull requests",
        "A card of pull requests in an agent's chat: the line under the card's title. {{count}} is how many PRs it lists (2 or more)."],
      countOne: ["1 pull request",
        "A card of pull requests in an agent's chat: the line under the card's title when it lists one PR."],
      reading: ["Reading the pull requests",
        "A card of pull requests in an agent's chat: the spoken name of the small spinner beside the count until the Pull requests page's first read arrives."],
      requesting: ["Requesting…",
        "A card of pull requests in an agent's chat: a row's button while its Add reviewers request is on its way."],
      openOne: ["Open {{ref}} {{title}} in Pull requests, {{word}}",
        "A card of pull requests in an agent's chat: the accessible name of a row's title, which opens that one PR on the Pull requests page. {{ref}} is its number (#2241), {{title}} its title, {{word}} what the row says about it now (Merged, Asked Ana, Ben)."],
      changed: [", changed since shown",
        "A card of pull requests in an agent's chat: added to a row's accessible name when the PR changed since the agent showed the card (the row's thin edge says the same)."],
      undo: ["Undo",
        "A card of pull requests in an agent's chat: the toast's button that takes back the reviewers just requested."],
    },
    iconLabel: {
      closeImage: ["Close image",
        "Hover, long-press and screen-reader name of the X on the full-window image viewer."],
      copyCode: ["Copy code",
        "Hover, long-press and screen-reader name of the copy icon on a code block."],
    },
  },
}));
