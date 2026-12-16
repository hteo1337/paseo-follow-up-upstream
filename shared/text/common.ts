/** Words many surfaces share with one meaning (Cancel, Close, Undo, Retry, Previous, Next…). A word whose meaning differs by place gets its own key in that area instead. */
import { texts } from "./define";

export default texts(() => ({
  common: {
    retry: ["Retry",
      "Button. Reads or sends again what just failed (a pull request that couldn't be read, its description)."],
  },
}));
