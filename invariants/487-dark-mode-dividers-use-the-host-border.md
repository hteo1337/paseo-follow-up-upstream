487. **An alpha over a host colour scales its opacity** (`dark-mode-dividers-use-the-host-border`). `withAlpha`
   (`client/theme.ts`) multiplies a colour's own alpha (`alphaOf`: rgba/hsla's fourth value, `#rgba`, `#rrggbbaa`) and
   never replaces it, so a divider drawn from the host's `border` keeps the host's weight. The Pull requests page's rows
   draw their divider at `c.border` as is, like Paseo's own lists. Dividers and borders take the host token, never a
   literal white line (the image lightboxes, on their own black scrim, are the exception). 2026-12-15, the developer:
   the white divider lines between PRs in dark mode "are a little too prominent": Paseo 0.21 derives `border` as the
   foreground at ~7% (`rgba(255, 255, 255, 0.07)`), and `withAlpha(c.border, 0.7)` drew it at 70% white (70% black in
   light), on the PR rows and 14 other dividers. Guarded by `tests/translucent-border.test.ts`.
