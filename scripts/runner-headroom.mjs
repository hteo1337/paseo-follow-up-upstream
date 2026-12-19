// follow-up-leaves-runner-headroom: Follow-up's CI shares the account's concurrent-job limit with every other repository
// of its owner. 2026-12-16 17:33Z: Follow-up held 15 runners and 36 queued runs, and another repository's fix waited
// about an hour for a runner. The workflows cap Follow-up's own jobs (tests/runner-headroom.test.ts); this watch says
// when the cap isn't enough: a job in another of the owner's repositories queued longer than LIMIT_MIN.
//
// runner-headroom.yml runs it on a schedule: `node scripts/runner-headroom.mjs` (GITHUB_TOKEN, GITHUB_REPOSITORY). It
// reads only public data (the owner's public repositories and their Actions runs) and, on a find, opens one issue
// labelled LABEL in this repository (updated, never duplicated), closed again once nothing waits. Cost per tick: one
// repository list, one queued-runs list per recently pushed repository, and the jobs of in-progress runs only there.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LIMIT_MIN = 15;
export const LABEL = "runner-headroom";
/** Repositories pushed in this window are watched. GitHub turns a repository's scheduled workflows off after 60 days
 * without activity, so every scheduled run is in it; the one wait it can't see is a run started by hand
 * (workflow_dispatch) in a repository idle longer than that, which costs ~3x the reads per tick to cover. */
export const ACTIVE_DAYS = 60;

/**
 * Jobs queued longer than limitMin, in repositories other than `self`. `jobs` are GitHub job objects plus `repo`
 * (owner/name). Only `queued` jobs count (a job waiting on an environment or on `needs` isn't waiting for a runner).
 */
export function queuedTooLong(jobs, now, self, limitMin = LIMIT_MIN) {
  return jobs
    .filter(j => j.repo !== self && j.status === "queued" && j.created_at)
    .map(j => ({ repo: j.repo, name: j.name, url: j.html_url, minutes: Math.floor((now - Date.parse(j.created_at)) / 60000) }))
    .filter(j => j.minutes >= limitMin)
    .sort((a, b) => b.minutes - a.minutes);
}

/** The issue body for a find: what waits, for how long, and what Follow-up held at that moment. */
export function alertBody(waiting, ownRunning, ownQueued, checkedAt) {
  const rows = waiting.slice(0, 20).map(w => `| ${w.repo} | ${w.name} | ${w.minutes} min | [job](${w.url}) |`);
  return [
    `Jobs in other repositories have waited over ${LIMIT_MIN} minutes for a runner (checked ${checkedAt}).`,
    "",
    "| Repository | Job | Waiting | Link |",
    "| --- | --- | --- | --- |",
    ...rows,
    waiting.length > 20 ? `\nand ${waiting.length - 20} more.` : "",
    "",
    `Follow-up at that moment: ${ownRunning} jobs running, ${ownQueued} queued. The cap is in the workflows (invariant 963, follow-up-leaves-runner-headroom); if Follow-up holds more than its share, find which workflow escaped it.`,
    "",
    "Closed automatically once nothing waits over the limit.",
  ].join("\n");
}

export async function main() {
  const token = process.env.GITHUB_TOKEN;
  const self = process.env.GITHUB_REPOSITORY;
  if (!token || !self) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
  const owner = self.split("/")[0];
  const api = async (path, init = {}) => {
    const res = await fetch(`https://api.github.com/${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  /** Every page of a list (`key` names the array in an object reply), so a long list never hides a queued job. */
  const all = async (path, key) => {
    const out = [];
    for (let page = 1; ; page++) {
      const reply = await api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      const items = key ? reply[key] : reply;
      out.push(...items);
      if (items.length < 100) return out;
    }
  };
  const now = Date.now();
  const repos = (await all(`users/${owner}/repos?type=owner&sort=pushed`))
    .filter(r => !r.archived && Date.parse(r.pushed_at) > now - ACTIVE_DAYS * 86400000)
    .map(r => r.full_name);
  // Keyed by repository and job id: a run read as queued and again as in progress counts once, at its latest state.
  const seen = new Map();
  const unread = [];
  for (const repo of repos) {
    // One repository that can't be read (gone, made private mid-tick) never hides the others.
    try { await readRepo(repo); } catch (e) { unread.push(repo); console.log(`::warning::${repo}: ${e.message.slice(0, 200)}`); }
  }
  async function readRepo(repo) {
    for (const status of ["queued", "in_progress"]) {
      const runs = await all(`repos/${repo}/actions/runs?status=${status}`, "workflow_runs");
      for (const run of runs) {
        // A queued run's jobs are queued; an in-progress run may still have a job waiting for a runner.
        for (const j of await all(`repos/${repo}/actions/runs/${run.id}/jobs?filter=latest`, "jobs")) seen.set(`${repo}#${j.id}`, { ...j, repo });
      }
    }
  }
  const jobs = [...seen.values()];
  const own = jobs.filter(j => j.repo === self);
  const ownRunning = own.filter(j => j.status === "in_progress").length, ownQueued = own.filter(j => j.status === "queued").length;
  const waiting = queuedTooLong(jobs, now, self);
  const open = await api(`repos/${self}/issues?labels=${LABEL}&state=open&per_page=1`);
  const checkedAt = new Date(now).toISOString().slice(0, 16) + "Z";
  if (waiting.length) {
    const body = alertBody(waiting, ownRunning, ownQueued, checkedAt);
    const title = `Runner headroom: ${waiting[0].repo} waited ${waiting[0].minutes} min for a runner`;
    if (open.length) await api(`repos/${self}/issues/${open[0].number}`, { method: "PATCH", body: JSON.stringify({ title, body }) });
    else await api(`repos/${self}/issues`, { method: "POST", body: JSON.stringify({ title, body, labels: [LABEL] }) });
    console.log(`::warning::${title} (Follow-up: ${ownRunning} running, ${ownQueued} queued)`);
  } else if (unread.length) {
    // An incomplete scan never says all clear: an open alert stays open until every repository was read.
    console.log(`No wait over ${LIMIT_MIN} min in the repositories read; ${unread.length} unread (${unread.join(", ")}), so an open alert stays open.`);
  } else {
    if (open.length) {
      await api(`repos/${self}/issues/${open[0].number}/comments`, { method: "POST", body: JSON.stringify({ body: `Nothing waits over ${LIMIT_MIN} minutes now (checked ${checkedAt}).` }) });
      await api(`repos/${self}/issues/${open[0].number}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
    }
    console.log(`No job in ${repos.length - unread.length} watched repositories waited over ${LIMIT_MIN} min. Follow-up: ${ownRunning} running, ${ownQueued} queued.`);
  }
}

// Resolved on both sides: import.meta.url is the real path, argv[1] the path as typed (a symlinked folder differs).
if ((() => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } })()) {
  main().catch(e => { console.error(`::error::${e.message}`); process.exit(1); });
}
