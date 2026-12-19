/** Words many surfaces share with one meaning (Cancel, Close, Undo, Retry, Previous, Next…). A word whose meaning differs by place gets its own key in that area instead. */
import { texts } from "./define";

export default texts(() => ({
  common: {
    pick: {
      search: ["Search",
        "Placeholder of the search field at the top of a long pick list (the Pull requests page's repository menu, Dispatch's project and model lists). Typing filters the list."],
      searchLabel: ["Search the list",
        "Screen-reader name of that search field."],
      none: ["Nothing matches “{{query}}”",
        "Under that search field when no row matches. {{query}} is what the developer typed."],
    },
    retry: ["Retry",
      "Button. Reads or sends again what just failed (a pull request that couldn't be read, its description)."],
    close: ["Close",
      "Hover, long-press and screen-reader name of an X button that closes a dialog or viewer."],
    clear: ["Clear",
      "Hover, long-press and screen-reader name of the X that empties a search or task field."],
    remove: ["Remove {{name}}",
      "Hover, long-press and screen-reader name of a small X that removes one item (an image, a reviewer, a term). {{name}} is the item's own name."],
  },
}));
