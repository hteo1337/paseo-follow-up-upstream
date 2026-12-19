import type { Scene } from "./index.mjs";
declare const scene: Omit<Scene, "file" | "review" | "traits"> & Partial<Pick<Scene, "review" | "traits">>;
export default scene;
/** Today's headline as the page draws it: the stored headline plus `withNeeds`'s optional clause. */
export function drawnHeadline(line: string): RegExp;
