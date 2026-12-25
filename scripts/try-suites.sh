#!/usr/bin/env bash
# Run chosen suites on GitHub's machines instead of this one, and wait for the answer (README, "Checks on GitHub").
#
#   bash scripts/try-suites.sh "copy short-cards"     names as LIST_SUITES=1 bash scripts/test-all.sh prints them; "db-*" is every one that fits
#   bash scripts/try-suites.sh --run <run id>         wait for a run already started, and print what it said: a try, or a full run of CI
#   PROD_DEFAULTS=1 bash scripts/try-suites.sh "plg"  with production's flags, as the job "test (production defaults)" runs them
#
# It pushes HEAD (what is committed, nothing else) plus one empty commit that names the suites to
# agent-try-<this branch without "agent-">, where .github/workflows/try.yml builds it and runs them in one or two jobs. Your
# own branch stays as it is. A newer try from the same branch stops the older one. Then it prints ok or FAILED for each suite,
# what failed, its seed when it draws at random, the last 40 lines of each failed log, and the file that holds all of it. The
# build here leaves the type check out: ask for the suite "types".
#
# Six jobs of tries run at once at most, whoever asked, so that a full run of CI finds its machines free. The others wait their
# turn on GitHub ("pending"), in the place of the queue with the fewest before them. The sixth place is for tries whose suites take
# under two minutes, so a short one never waits behind a long one.
#
# Exits 0 when every suite passed, 1 when one failed, 2 when one could not be run. TRY_MINUTES (default 60) is the longest wait.
# It needs gh signed in, for the REST API only.
set -u
cd "$(dirname "$0")/.." || exit 2
say() { printf '%s\n' "$*"; }
stop() { printf 'try-suites: %s\n' "$*" >&2; exit 2; }
API="repos/{owner}/{repo}/actions"

# All of it in one function, so bash has read the whole script before it starts: a merge that changes this file while a run is
# waited for does not change what is running.
main() {
  if [ "${1:-}" = "--run" ]; then
    id="${2:-}"
    case "$id" in '' | *[!0-9]*) stop "give the run's number: bash scripts/try-suites.sh --run <run id>" ;; esac
  else
    [ $# -gt 0 ] || stop 'name the suites: bash scripts/try-suites.sh "copy short-cards"'
    [ -f .github/workflows/try.yml ] || stop "this branch has no .github/workflows/try.yml yet: merge the branch that added it first"
    branch=$(git branch --show-current)
    [ -n "$branch" ] || branch=$(git rev-parse --short HEAD)
    branch=${branch#agent-}
    branch="agent-try-${branch#try-}"
    # The only branches this script ever writes to, and it writes over them.
    case "$branch" in agent-try-?*) ;; *) stop "not a try branch: $branch" ;; esac
    git check-ref-format "refs/heads/$branch" || stop "not a branch name: $branch"

    # The repository is public: nothing private goes up, not even in an older commit of this branch.
    private=$(git rev-list --objects HEAD --not --remotes=origin | grep -E ' (data/(intel-seed\.json|.*\.private\..*|intel-member-links\.csv|intel\.json|members/.*|documents/.*|proposals/.*|fit-tags.*\.(json|csv))|.*\.(key|pem)|\.env(\..*)?)$' | grep -v '\.env\.example$')
    [ -z "$private" ] || stop "a commit of this branch holds a private file, so nothing was pushed"
    # What is not committed is not in the run.
    left=$(git status --porcelain --untracked-files=no | wc -l)
    [ "$left" -eq 0 ] || say "NOTE: $left changed file(s) here are not committed, so they are not in this run."

    # One at a time from this machine, until GitHub lists the run: two at once would pick the same places in the queue.
    exec 9> "${TMPDIR:-/tmp}/try-suites.lock"
    flock -w 120 9 2> /dev/null
    going=$(gh api "$API/workflows/try.yml/runs?per_page=50" --jq '.workflow_runs[] | select(.status != "completed") | .head_commit.message' 2> /dev/null)
    plan=$(node scripts/try.mjs plan "$*" "$going") || exit 2
    [ "${PROD_DEFAULTS:-}" != "1" ] || plan+=$'\nFlags: production'
    # The empty commit: HEAD's files, HEAD as its parent, and the lines HEAD's own message ends with.
    sha=$(printf 'Try chosen suites on GitHub\n\n%s\n\n%s\n' "$plan" "$(git log -1 --format='%(trailers:only)')" | git commit-tree 'HEAD^{tree}' -p HEAD) || exit 2
    said=$(git push --quiet --force origin "$sha:refs/heads/$branch" 2>&1) || stop "the push to $branch did not go through: $said"
    say "Pushed $(git rev-parse --short HEAD) to $branch. $(tr '\n' ' ' <<< "$plan")"
    id=""
    for _ in $(seq 1 30); do
      id=$(gh api "$API/runs?head_sha=$sha&per_page=20" --jq '[.workflow_runs[] | select(.path | startswith(".github/workflows/try.yml"))][0].id // empty' 2> /dev/null)
      [ -z "$id" ] || break
      sleep 4
    done
    exec 9>&-
    [ -n "$id" ] || stop "GitHub started no run for $sha"
  fi

  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  say "Waiting for run $id. To wait for it again later: bash scripts/try-suites.sh --run $id"
  t0=$SECONDS
  was=""
  while :; do
    now=$(gh api "$API/runs/$id/jobs?per_page=100" --jq '[.jobs[] | .name + ": " + (if .status == "completed" then .conclusion else ([.steps[]? | select(.status == "in_progress") | .name][0] // .status) end)] | join(", ")' 2> /dev/null)
    if [ -n "$now" ] && [ "$now" != "$was" ]; then
      say "$(((SECONDS - t0) / 60))m$(((SECONDS - t0) % 60))s  $now"
      was=$now
    fi
    # A question GitHub does not answer this time is asked again.
    if gh api "$API/runs/$id" > "$dir/run.json" 2> /dev/null && [ "$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).status' "$dir/run.json" 2> /dev/null)" = "completed" ]; then break; fi
    [ $((SECONDS - t0)) -lt $((${TRY_MINUTES:-60} * 60)) ] || stop "still running after ${TRY_MINUTES:-60} minutes: bash scripts/try-suites.sh --run $id"
    sleep 15
  done

  # Only the jobs' own logs are read: the uploaded files are for people (a machine with a closed network cannot fetch them).
  get() { for _ in 1 2 3 4 5; do gh api "$1" > "$2" 2> /dev/null && return 0; sleep 3; done; return 1; }
  get "$API/runs/$id/jobs?per_page=100" "$dir/jobs.json" || stop "GitHub did not give the run's jobs: bash scripts/try-suites.sh --run $id"
  for j in $(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).jobs.filter((j) => j.conclusion !== "skipped").map((j) => j.id).join(" ")' "$dir/jobs.json"); do
    get "$API/jobs/$j/logs" "$dir/$j.log" || rm -f "$dir/$j.log"
  done
  say
  node scripts/try.mjs report "$dir" "${TMPDIR:-/tmp}/try-$id"
}
main "$@"
exit
