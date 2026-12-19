#!/bin/sh
# Wait (folded in from paseo-wait 0.0.1). Invoked by the agent's native Bash tool, never by the plugin worker.
# It records "started" once and writes an atomic exit receipt (result.json), the only proof of completion.
set -u
umask 077
job_directory=$1
working_directory=$2
job_command=$3
if ! mkdir "$job_directory/started" 2>/dev/null; then
  echo 'This prepared job has already started; prepare a new job to run it again.' >&2
  exit 125
fi
finish() {
  job_status=$?
  trap - EXIT
  if [ -e "$job_directory/timed-out" ]; then
    printf '{"exitCode":%s,"timedOut":true}\n' "$job_status" > "$job_directory/result.tmp"
  else
    printf '{"exitCode":%s}\n' "$job_status" > "$job_directory/result.tmp"
  fi
  mv "$job_directory/result.tmp" "$job_directory/result.json"
  exit "$job_status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
cd "$working_directory" || exit 126
# A time limit (seconds) written at prepare: the command is stopped after it (TERM, then KILL 30 s later), so a
# job that never finishes (an unbounded poll loop) can't keep the machine busy forever. Exit 124 means it hit the
# limit; the receipt records that. Without timeout(1) (macOS) the command runs unbounded, as before.
#
# GNU timeout puts itself and the command in a new process group, so a TERM sent to this runner's group (Stop,
# Claude Code killing the background task) wouldn't reach the job, and a foreground child would hold this shell's
# TERM trap until it exited. So timeout runs in the background and every TERM, INT or HUP is forwarded to it; timeout
# passes it on to the command's group (and KILLs it 30 s later if it's still there). The job's stdin is /dev/null
# (an asynchronous command's default), which a Wait job never reads.
job_limit=$(cat "$job_directory/timeout" 2>/dev/null || true)
if [ -n "$job_limit" ] && command -v timeout >/dev/null 2>&1; then
  # The trap is set first, so a signal that lands before timeout has started is passed on once it has.
  job_pid= job_stop= job_trapped=
  trap 'job_stop=1 job_trapped=1; [ -n "$job_pid" ] && kill -TERM "$job_pid" 2>/dev/null' TERM INT HUP
  timeout -k 30 "$job_limit" bash -c "$job_command" &
  job_pid=$!
  if [ -n "$job_stop" ]; then kill -TERM "$job_pid" 2>/dev/null; fi
  # A trapped signal interrupts wait (128+n), so wait again until a wait ends without one: that one returns timeout's
  # real status. Never ask kill -0 whether the job is still there: dash reaps a finished child by itself at the next
  # command boundary, so a job that exits right after the interruption is already gone, while wait still returns the
  # status dash kept for it (a-stopped-job-keeps-its-own-exit).
  # A signal that lands just after a wait returned the status makes the next wait ask for a job dash already handed
  # back (127), so that answer keeps the status we have.
  job_status=
  while :; do
    job_trapped=
    wait "$job_pid"
    job_wait=$?
    if [ "$job_wait" -eq 127 ] && [ -n "$job_status" ]; then break; fi
    job_status=$job_wait
    [ -n "$job_trapped" ] || break
  done
  # Some coreutils versions also exit 124 when timeout itself is signalled, so 124 means the limit only when nobody
  # stopped the job; a stopped job reports 143 (TERM), like the unbounded path.
  if [ -n "$job_stop" ]; then
    if [ "$job_status" -eq 124 ]; then job_status=143; fi
  elif [ "$job_status" -eq 124 ]; then
    : > "$job_directory/timed-out"
  fi
  exit "$job_status"
fi
bash -c "$job_command"
exit $?
