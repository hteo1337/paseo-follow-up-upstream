// measurement-steps-say-where-they-stuck (invariant 1038): a CI measurement (test:scale, the same-runner round, a probe) ends at its own
// deadline with one plain line saying how long it ran and what it was doing, instead of running into the job's
// timeout-minutes, which GitHub reports only as "The job has exceeded the maximum execution time" and cancels without
// a word of where. 2026-12-17: #1024's paired round (run 50144439018) held a PR runner slot for 73 min and was cancelled
// by hand; its log could not say whether a read was stuck or the round was still reading (it was reading: eight reads).
//
// The step's timeout-minutes stays as the backstop above this deadline.

/** The line a run that reached its deadline prints: what, after how long, and the phase it was in. */
export function timeoutLine({ what, minutes, phase }) {
  return `::error::${what} timed out after ${minutes} min while ${phase || "starting"}`;
}

const defaultExit = c => process.exit(c);

/**
 * Arms a deadline for this process. At `minutes`, prints timeoutLine with `phase()`'s current answer, gives
 * `onTimeout` (cleanup: stop a daemon, kill a child) up to `graceMs` to finish, then exits with `code` (124, as
 * timeout(1) does). The timer is unref'd, so a run that ends in time never waits for it. Returns `clear()`.
 */
export function deadline({ minutes, what, phase = () => null, onTimeout = async () => {}, graceMs = 30_000, code = 124, exit = defaultExit, log = line => console.error(line), timers = globalThis }) {
  let fired = false;
  const timer = timers.setTimeout(async () => {
    fired = true;
    log(timeoutLine({ what, minutes, phase: phase() }));
    // Cleanup (stopping a daemon) makes the run's own pending calls reject, and a rejected top-level await would end the
    // process with 1 before the deadline's code: from here on, those failures are noted and the exit is the deadline's.
    // 2026-12-17's real run: "timed out after 1 min while installing the plugin", then exit 1, not 124.
    if (exit === defaultExit) for (const event of ["uncaughtException", "unhandledRejection"]) process.on(event, e => log(`(after the deadline) ${e?.message ?? e}`));
    let grace;
    await Promise.race([Promise.resolve().then(onTimeout).catch(() => {}), new Promise(r => { grace = timers.setTimeout(r, graceMs); grace?.unref?.(); })]);
    timers.clearTimeout(grace);
    exit(code);
  }, minutes * 60_000);
  timer?.unref?.();
  return { clear: () => timers.clearTimeout(timer), get fired() { return fired; } };
}

/** A child process group's end: SIGTERM, then SIGKILL after `killAfterMs` if it is still there. */
export async function killGroup(child, killAfterMs = 15_000) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(r => child.once("exit", r));
  const signal = s => { try { process.kill(-child.pid, s); } catch { try { child.kill(s); } catch {} } };
  signal("SIGTERM");
  let t;
  const late = new Promise(r => { t = setTimeout(() => r("late"), killAfterMs); });
  if (await Promise.race([exited, late]) === "late") { signal("SIGKILL"); await exited; }
  clearTimeout(t);
}
