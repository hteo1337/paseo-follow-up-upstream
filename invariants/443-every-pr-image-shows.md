443. **Every PR image shows** (`every-pr-image-shows`). Every image in a PR's words (its description, its sent
   reviews and its review threads' comments) is drawn in the PR pane and the workspace PR sheet as a picture, fitted to
   the column at its own shape (`fitSize`, at most `FIT_MAX_H` tall, never past its own pixels), opening the viewer on a
   click; one that can't be read stays today's link row. The daemon reads every image (`follow.pr-image`, `PrInbox.image`,
   `server/pr-images.ts`) and the client gets data URLs only, never a token or a forge address to fetch: each image the
   Markdown names is paired with the address GitHub drew for it in `bodyHTML` (`pairImages`: by camo's original
   address, the same address or the attachment's id, in order only when the counts agree), on GitHub's signed hosts,
   its camo proxy (how GitHub shows any other host's image, a private bucket's screenshot included), or another https
   host only when a read paired it, and then only from a public address checked in the connection's own lookup
   (`fetchPublicImage`); a GitLab upload goes through glab (invariant 411). A private attachment's signature lasts 300 s,
   so a kept read holding one is read again after `SIGNED_FRESH_MS` (one request; a limit keeps the last read, invariant
   438), and the bytes are kept in memory by the source as written (`PrImages`, `IMAGE_CACHE_BYTES`), so a re-signed
   link isn't fetched again. The pane loads at most 40 images a PR, 4 at a time, none through GitHub's API. 2026-12-14,
   the developer: a private repository's PR showed its before/after screenshots, and the images in its comments, as link
   rows (the screenshots sat in a bucket GitHub draws through camo, which wasn't read; comments were never paired).
   Guarded by `tests/every-pr-image-shows.test.ts` ([docs/prs.md](docs/prs.md#the-pull-requests-page)).
