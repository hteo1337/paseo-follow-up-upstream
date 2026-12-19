// pr-jobs-take-the-freest-lane: a PR's long job (ci.yml's tests, scale-live.yml's live) takes the PR runner lane with
// the least work left, not the one its run number names. Follow-up's four PR lanes (`follow-up-pr-runner-{a..d}`,
// invariant 963) are FIFO queues; a fixed lane queues a run behind busy lanes while others sit idle. 2026-12-19: CI run
// 5075 (a draft's ~10-minute quick tests) waited from 05:51 to after 06:53Z in lane b, behind two tests jobs and a
// scale-live, while lane c was idle after 06:08, lane d the whole window and lane a after 06:29.
//
// Each workflow's `lane` job (seconds long, in the shared short slot) runs `node scripts/runner-lane.mjs` and writes
// `lane=<a..d>` to $GITHUB_OUTPUT; the long job's concurrency group reads `needs.lane.outputs.lane`. The lane job then
// names a step `runner lane <x>`, which is how the next picker reads this run's lane from the jobs API (a concurrency
// group isn't in the API, and the required check names `verify` and `scale-live` stay as they are).
//
// Reads (GITHUB_TOKEN with actions: read): the repository's in-progress and queued pull_request runs (two calls), then
// the jobs of at most MAX_RUNS of CI's and Scale live's runs. More active runs than that means every lane is busy, and
// then a lane by load does no better than the run number's (the 12-18 14:18Z burst replays the same either way), so it
// takes the run number's lane without reading them. Any error, or fewer than RESERVE requests left in the hour, takes
// the run number's lane too: the job never fails a run.
import { appendFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LANES = ["a", "b", "c", "d"];
/** The workflows whose long jobs hold a PR lane, by path, and the long job's name in each. */
export const LANE_WORKFLOWS = { ".github/workflows/ci.yml": /^tests( \(draft, quick\))?$/, ".github/workflows/scale-live.yml": /^scale-live$/ };
/** The lane job's marker step: `runner lane b`. */
export const MARKER = /^runner lane ([a-d])$/;
/** The lane job's own name, so a run that has one but no marker yet is still picking (its lane unknown). */
export const LANE_JOB = "runner lane";
/** Median minutes per long job (12-18 08:00Z to 12-19 07:00Z: tests 24.3 of 48, quick 10.6 of 26, scale-live 24.4 of 31). */
export const TYPICAL_MIN = { tests: 24, quick: 11, "scale-live": 24 };
/** A running job past its typical time still counts this much: it is about to end, not ended. */
export const OVERDUE_MIN = 2;
export const MAX_RUNS = 12;
export const RESERVE = 200;

/** The lane the run number names, as before (the fallback and the tie-break): the last digit, 0/4/8 a, 1/5/9 b, 2/6 c, 3/7 d. */
export function digitLane(runNumber) {
  const d = Number(String(runNumber).slice(-1));
  return [0, 4, 8].includes(d) ? "a" : [1, 5, 9].includes(d) ? "b" : [2, 6].includes(d) ? "c" : "d";
}

const kind = name => (name.startsWith("tests (draft") ? "quick" : name.startsWith("tests") ? "tests" : "scale-live");

/**
 * Minutes of work left in each lane. `runs` are { run, jobs } pairs (GitHub's run and job objects). A run's lane is its
 * lane job's marker step; a run without a lane job (a workflow from before this one, such as a stale merge ref) holds
 * its run number's lane; a run whose lane job hasn't named its lane yet is skipped (two pickers at once may then pick
 * the same lane, which just queues, as before). Only long jobs not yet completed count: a queued one its typical
 * time, a running one what is left of it, at least OVERDUE_MIN.
 */
export function laneLoad(runs, now) {
  const load = Object.fromEntries(LANES.map(l => [l, 0]));
  for (const { run, jobs } of runs) {
    const long = LANE_WORKFLOWS[run.path?.replace(/@.*$/, "")];
    if (!long) continue;
    const picker = jobs.find(j => j.name === LANE_JOB);
    let lane = null;
    if (!picker) lane = digitLane(run.run_number);
    else for (const s of picker.steps ?? []) lane = s.name.match(MARKER)?.[1] ?? lane;
    if (!lane) continue;
    for (const j of jobs) {
      if (!long.test(j.name) || j.status === "completed") continue;
      const typical = TYPICAL_MIN[kind(j.name)];
      const running = j.status === "in_progress" && j.started_at;
      load[lane] += running ? Math.max(typical - (now - Date.parse(j.started_at)) / 60000, OVERDUE_MIN) : typical;
    }
  }
  return load;
}

/** The lane with the least work left; a tie goes to the run number's lane, then to the first. */
export function pickLane(load, runNumber) {
  const own = digitLane(runNumber);
  return [...LANES].sort((x, y) => load[x] - load[y] || (y === own) - (x === own) || x.localeCompare(y))[0];
}

export async function main({ env = process.env, now = Date.now(), log = console.log } = {}) {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: self, GITHUB_RUN_NUMBER: runNumber } = env;
  const fallback = digitLane(runNumber ?? 0);
  const decide = (lane, why) => {
    log(`runner lane ${lane}: ${why}`);
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `lane=${lane}\n`);
    return lane;
  };
  try {
    if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
    let remaining = Infinity;
    const api = async path => {
      if (remaining < RESERVE) throw new Error(`${remaining} API requests left this hour, under the ${RESERVE} reserve`);
      const res = await fetch(`https://api.github.com/${path}`, {
        headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
        signal: AbortSignal.timeout(15000),
      });
      remaining = Number(res.headers.get("x-ratelimit-remaining") ?? Infinity);
      if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
      return res.json();
    };
    const active = [];
    for (const status of ["in_progress", "queued"]) {
      const { workflow_runs } = await api(`repos/${repo}/actions/runs?event=pull_request&status=${status}&per_page=100`);
      active.push(...workflow_runs.filter(r => String(r.id) !== String(self) && LANE_WORKFLOWS[r.path?.replace(/@.*$/, "")]));
    }
    if (active.length > MAX_RUNS) return decide(fallback, `${active.length} active PR runs, every lane busy: the run number's lane`);
    const runs = [];
    for (const run of active) runs.push({ run, jobs: (await api(`repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`)).jobs });
    const load = laneLoad(runs, now);
    const lane = pickLane(load, runNumber ?? 0);
    return decide(lane, `minutes of work left per lane ${LANES.map(l => `${l} ${Math.round(load[l])}`).join(", ")} (run number's lane ${fallback})`);
  } catch (e) {
    return decide(fallback, `the run number's lane (${e instanceof Error ? e.message : e})`);
  }
}

const invoked = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invoked) await main();
