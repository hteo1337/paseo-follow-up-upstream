/**
 * The glyph a pull request is drawn with (invariant 485, `a-draft-reads-at-a-glance`): GitHub's convention, so it needs
 * no explanation. A merged PR draws the merge glyph, a closed one the closed glyph, an open draft the draft glyph (with
 * the muted "Draft" label, `DraftMark`), and every other open PR the plain one. Every surface that draws a PR's icon
 * reads it here, never its own state check, so a draft can't look like a ready PR on one of them.
 */
export type GlyphPr = { state?: string | null; draft?: boolean | null };

/** An open draft: the only PR that wears the draft mark. */
export const isOpenDraft = (p: GlyphPr | null | undefined): boolean => !!p?.draft && p.state !== "MERGED" && p.state !== "CLOSED";

export function prGlyph(p: GlyphPr | null | undefined): "GitMerge" | "GitPullRequestClosed" | "GitPullRequestDraft" | "GitPullRequest" {
  if (p?.state === "MERGED") return "GitMerge";
  if (p?.state === "CLOSED") return "GitPullRequestClosed";
  return isOpenDraft(p) ? "GitPullRequestDraft" : "GitPullRequest";
}
