import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LABEL, missingNote } from "../scripts/check-release-note.mjs";

// 2026-11-12: three user-visible fixes merged without a changes/ fragment, so v2.0.1-beta.0's generated notes said
// "no user-visible changes" (scripts/check-release-note.mjs).
test("user-visible-change-has-a-note: a code change needs a changes/ fragment, a CHANGELOG.md line or the no-release-note label", () => {
  assert.match(missingNote(["server/daemon.ts", "tests/x.test.ts"], []) ?? "", /adds no release note/, "the #125 shape fails");
  assert.match(missingNote(["index.server.ts"], []) ?? "", /index\.server\.ts/, "the entry files count");
  assert.match(missingNote(["shared/model.ts", "changes/README.md"], []) ?? "", /adds no release note/, "the rules file isn't a note");
  assert.equal(missingNote(["server/daemon.ts", "changes/fix-observe-io.md"], []), null, "with a fragment");
  assert.equal(missingNote(["client/home.tsx", "CHANGELOG.md"], []), null, "a line in a curated section already on main");
  assert.equal(missingNote(["client/app.tsx"], [LABEL]), null, "a labelled refactor");
  assert.equal(missingNote(["tests/x.test.ts", "scripts/y.mjs", "docs/z.md"], []), null, "tests, scripts and docs need none");
});

test("user-visible-change-has-a-note: CI runs the check on every pull request and re-runs it when labels change", () => {
  const wf = readFileSync(".github/workflows/release-note.yml", "utf8");
  assert.match(wf, /run: node scripts\/check-release-note\.mjs/);
  assert.match(wf, /types: \[[^\]]*\bopened\b[^\]]*\bsynchronize\b[^\]]*\blabeled\b[^\]]*\bunlabeled\b[^\]]*\]/);
  assert.match(wf, /fetch-depth: 0/, "the diff needs the base branch");
  // The check's name is release-note, the name the merge gate requires, when it runs (not on drafts:
  // follow-up-leaves-runner-headroom, tests/scale-live-ready.test.ts).
  assert.match(wf, /^    name: \$\{\{ github\.event\.pull_request\.draft && 'release-note \(not on drafts\)' \|\| 'release-note' \}\}$/m);
  assert.match(wf, /^permissions:\n  contents: read$/m, "read-only token");
  assert.doesNotMatch(wf, /run:\s*npm (ci|install)/, "plain node: nothing installed");
});

// release-note-check-runs-alone (2026-12-15): the check was a step in ci.yml's verify, so ci.yml ran on labeled and
// unlabeled, and every label change re-ran verify and scale-live (two runners for ~25 min each, on a 20-runner pool;
// 16 of 152 PR heads that day ran twice). A label never changes what they test.
test("release-note-check-runs-alone: a label change never re-runs ci.yml's verify and scale-live", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const types = ci.match(/pull_request:\n(?:\s*#.*\n)*\s+types: \[([^\]]*)\]/)?.[1] ?? "";
  // ready_for_review runs the full verify after a draft's quick one (follow-up-leaves-runner-headroom); never a label.
  assert.deepEqual(types.split(",").map(t => t.trim()), ["opened", "synchronize", "reopened", "ready_for_review"]);
  assert.doesNotMatch(ci, /check-release-note/, "the check runs only in release-note.yml");
});
