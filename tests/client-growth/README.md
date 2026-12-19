One file per PR that grows the compiled client past `GROWTH_ALLOWANCE` (`scripts/client-size.mjs`, invariant 1031):

```
raw: 9000
gzip: 3000

What grew the client and why it needs these bytes.
```

The numbers are the growth over the allowance this file covers. Only files the PR adds count, so a merged file never
covers a later PR. Name it after the change, never edit another PR's file.
