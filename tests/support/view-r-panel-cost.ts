// Prototype (proto/view-r-panel): the side panel's cost at rest and on a new question for each layout, against today's
// panel, on view-r-cost's packed example. npx tsx tests/support/view-r-panel-cost.ts [root]. Invented data only.
import { measure } from "./view-r-cost";
const root = process.argv[2] ?? process.cwd();
for (const dir of ["today", "a", "c", "d"]) {
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => k === "follow-up.panel-proto" && dir !== "today" ? dir : null, setItem: () => undefined, removeItem: () => undefined };
  for (const [width, place] of [[440, "panel"], [1440, "tab"]] as const) {
    const m = await measure(root, `view-r-panel-cost-${dir}-${width}`, width, place, false, true);
    console.log(`RESULT ${dir} | ${place} ${width} | open ${m.opened.texts} texts · ${m.opened.views} views · ${m.opened.rpcs} reads | new question ${m.asked.texts} texts · ${m.asked.views} views · ${m.asked.rpcs} reads`);
  }
}
