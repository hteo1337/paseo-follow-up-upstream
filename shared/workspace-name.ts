/**
 * How a workspace Follow-up opens for the developer's work is named (invariant 458).
 *
 * Paseo names a workspace made from its New workspace button with AI, from the first agent's words
 * (`firstAgentContext`): the title starts as the words' first line and is replaced by the generated name, but only
 * while no other title was set. So a workspace Follow-up opens for work that is only the developer's words (Dispatch's
 * typed task, the Assistant's start_workspace with no issue) passes those words and no title, and gets the same name.
 *
 * Follow-up's own title is kept when it is the right name: it carries an issue or PR key (Follow-up links a workspace
 * to its issue by the key in the title, and the issue's title is its real name) or the developer typed it.
 */

/** The words Paseo names a workspace from are cut to this many characters. */
export const NAME_FROM_MAX = 2000;

export type WorkspaceName = { title: string } | { firstAgentContext: { prompt: string } };

/** The name part of `paseo.workspaces.create`: Paseo's AI name from `nameFrom`, or `title` when there are no words. */
export function workspaceName(title: string, nameFrom: string | null | undefined): WorkspaceName {
  const words = nameFrom?.trim();
  return words ? { firstAgentContext: { prompt: words.slice(0, NAME_FROM_MAX) } } : { title };
}

/** The words Paseo should name a workspace from: work that is only the developer's words and has no typed title. */
export function paseoNamesFrom(o: { kind: string; words: string | null | undefined; typedTitle?: string | null }): string | null {
  if (o.kind !== "text" || o.typedTitle?.trim()) return null;
  return o.words?.trim().slice(0, NAME_FROM_MAX) || null;
}
