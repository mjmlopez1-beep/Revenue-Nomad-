#!/usr/bin/env bash
# The checks as CI runs them (.github/workflows/ci.yml): every suite of scripts/test-all.sh, with
# no private seed, no seed key and no secrets. The serve suites run on a made-up seed made here
# (scripts/make-test-seed.mjs), so their seed-member checks run too.
#
#   npm run build && bash scripts/test-ci.sh
#
# It refuses to run where the real seed is (data/intel-seed.json or data/intel-seed.key): in a
# worktree those are links to real member data. Run it from a clean checkout (CI's, or a copy
# made with `git archive`).
#
# Writes to CI_OUT (default: a new temporary folder): test-seed.json, logs/ (every suite's
# output), summary.json and summary.md. With GITHUB_STEP_SUMMARY set, summary.md is
# added to the job summary. Exits with the number of suites that failed.
#
#   LANES=<n>         run n suites side by side, each lane with servers and ports of its own (default 1; GitHub's jobs: 3)
#   PORT              the first lane's first port (default 4600); the next lane's is a thousand on
#   TYPES_CHECKED=1   the workflow runs npx tsc --noEmit in a job of its own: the types suite is listed as skipped
#   SUITE_TIMEOUT     seconds before one suite is stopped (default 900)
#   PROD_DEFAULTS=1   run with production's feature flags: RN_ULTRA and RN_PROPOSALS unset (off), as the Dockerfile
#                     and the deployed service leave them, instead of both on as scripts/test-all.sh sets them for CI.
#                     The flag-sensitive suites check what each value means (scripts/test-plan-matrix.mts and others).
#   ONLY_SUITES       run only these suites (scripts/test-all.sh); the rest are listed as skipped
#                     ONLY_SUITES=flag-sensitive runs FLAG_SUITES below (CI's job "test (production defaults)")
#   SHARD=<i>/<n>     run only the suites of CI's job i of n (scripts/ci-shards.mjs), dealt out of all of them or, with
#                     ONLY_SUITES=flag-sensitive, of those; the rest are listed as skipped
set -u
cd "$(dirname "$0")/.."
export ZZ_OFF=$(( $(date -d "2027-01-01T13:00:00Z" +%s%3N) - $(date +%s%3N) )) NODE_OPTIONS="--require $PWD/scripts/zz-clock.cjs"

# The flag-sensitive suites: those whose checks change with RN_ULTRA and RN_PROPOSALS (plans, prices, the trial's
# name, Coming soon, Proposals, the Deal desk, the workflows that watch proposals, the pages that show them). Found by
# running every suite both ways and comparing (2026-12-13), with each suite that reads either flag. The rest give the
# same result either way. ONLY_SUITES=flag-sensitive runs these, and LIST_FLAG_SUITES=1 prints them and runs nothing (scripts/ci-shards.mjs).
FLAG_SUITES="plan-matrix agentplg beta billing call-triggers close-merge company-page contracts copy dealdesk documents
  evidence evidence-page evidence-plus case-share func buttons journey legal mcp nav overlays personas plg prices proposals proposals3 skin stale-select
  stripe-e2e today trustfix wf3 workflows workflows2 yours-bar soon"
if [ -n "${LIST_FLAG_SUITES:-}" ]; then printf '%s\n' $FLAG_SUITES; exit 0; fi
case "${SHARD:+dealt}:${ONLY_SUITES:-}" in dealt: | dealt:flag-sensitive | :*) ;; *) echo "test-ci: SHARD deals out every suite, or ONLY_SUITES=flag-sensitive, and no other list" >&2; exit 2 ;; esac

for f in data/intel-seed.json data/intel-seed.key; do
  if [ -e "$f" ] || [ -L "$f" ]; then
    echo "test-ci: $f is here. CI runs without the real seed: run this from a clean checkout (git archive), never next to member data." >&2
    exit 2
  fi
done

# Nothing that could open the sealed seed or reach a real service.
for v in $(env | sed -n 's/^\(RN_INTEL_SEED[A-Z0-9_]*\)=.*/\1/p') RN_REQUIRE_SEED RN_ID_SECRET RN_SEAL_KEY \
  ANTHROPIC_API_KEY ANTHROPIC_BASE_URL ANTHROPIC_AUTH_TOKEN RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET \
  GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_GMAIL_CLIENT_ID GOOGLE_GMAIL_CLIENT_SECRET SLACK_CLIENT_ID SLACK_CLIENT_SECRET \
  RN_BACKUP_S3_ENDPOINT RN_BACKUP_S3_BUCKET RN_BACKUP_S3_KEY_ID RN_BACKUP_S3_SECRET RN_FREEHIRE_KEY RN_GREENHOUSE_BOARDS; do
  unset "$v"
done

# As on GitHub: a suite that leaves something out fails (scripts/ci-skips.mjs). Playwright is in npm's global folder there.
export CI="${CI:-1}"
NODE_PATH="${NODE_PATH:+$NODE_PATH:}$(npm root -g)"
export NODE_PATH

OUT="${CI_OUT:-$(mktemp -d)}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
rm -rf "$OUT/logs"

node scripts/make-test-seed.mjs "$OUT/test-seed.json" || exit 2

# The flags production runs with: neither is set there, so both are off (lib/soon.ts ultraOn, proposalsOn).
# Set to empty, not unset: scripts/test-all.sh turns an unset one on for the CI pass.
if [ "${PROD_DEFAULTS:-}" = "1" ]; then
  export RN_ULTRA="" RN_PROPOSALS="" RN_CONTRACTS_OPEN=""
  echo "test-ci: production's defaults: RN_ULTRA, RN_PROPOSALS and RN_CONTRACTS_OPEN off"
else
  echo "test-ci: CI's flags: RN_ULTRA=${RN_ULTRA-on} RN_PROPOSALS=${RN_PROPOSALS-on} RN_CONTRACTS_OPEN=${RN_CONTRACTS_OPEN-on}"
fi
FROM="${ONLY_SUITES:-}"
if [ "${ONLY_SUITES:-}" = "flag-sensitive" ]; then
  ONLY_SUITES="$(printf '%s' "$FLAG_SUITES" | tr -s ' \n' ' ')"
fi
if [ -n "${SHARD:-}" ]; then
  ONLY_SUITES="$(node scripts/ci-shards.mjs names "$SHARD" $FROM)" || exit 2
  [ -n "$ONLY_SUITES" ] || exit 2
  ONLY_WHY="runs in another of CI's jobs"
  echo "test-ci: job $SHARD"
fi
if [ -n "${ONLY_SUITES:-}" ]; then ONLY_WHY="${ONLY_WHY:-not flag-sensitive: it runs in the CI flags pass}"; fi

SKIPS=""
if [ "${TYPES_CHECKED:-}" = "1" ]; then
  SKIPS="types|checked in the workflow's own job, types (npx tsc --noEmit)"
fi

# The lanes: each runs its part of the suites, one after the other, with servers and fakes on ports of its own (a thousand
# apart) and a log folder of its own. More than one: a lane's lines start with its number, and the suites that measure speed
# (scripts/ci-shards.mjs ALONE) come after them all, in a lane with nothing beside it.
LANES="${LANES:-1}"
FIRST="${PORT:-4600}"
MINE="${ONLY_SUITES:-$(LIST_SUITES=1 bash scripts/test-all.sh | tr '\n' ' ')}"
export ONLY_WHY="${ONLY_WHY:-not in this run}"
busy() { awk '/^cpu / { print $2 + $3 + $4 + $7 + $8 + $9, $2 + $3 + $4 + $5 + $6 + $7 + $8 + $9 }' /proc/stat 2> /dev/null || echo "0 0"; }
B0=$(busy)
T0=$SECONDS
rm -rf "$OUT"/lane-*
lane() { # <its number>, with its suites in $part
  local port=$((FIRST + ($1 - 1) * 1000))
  [ "$LANES" -eq 1 ] || export MOCK_BASE=$((port + 50))
  PORT=$port ONLY_SUITES="$part" SERVE_SEED="$OUT/test-seed.json" SKIP_SUITES="$SKIPS" SUITE_TIMEOUT="${SUITE_TIMEOUT:-900}" \
    LOG_DIR="$OUT/lane-$1" bash scripts/test-all.sh 2>&1 | grep --line-buffered -v -e '^SUMMARY_JSON ' -e "^skip .* $ONLY_WHY\$" | sed -u "$([ "$LANES" -eq 1 ] || echo "s/^/$1| /")"
  return "${PIPESTATUS[0]}"
}
rc=0
pids=()
for k in $(seq "$((LANES + 1))"); do
  part="$(node scripts/ci-shards.mjs lane "$k/$LANES" "$MINE")" || exit 2
  if [ "$k" -le "$LANES" ]; then
    [ -z "$part" ] || { lane "$k" & pids+=($!); }
  else
    for p in ${pids[@]+"${pids[@]}"}; do wait "$p" || rc=$((rc + $?)); done
    [ -z "$part" ] || lane "$k" || rc=$((rc + $?))
  fi
done
[ "$rc" -le 125 ] || rc=125

# The lanes' logs in one folder, and their results on one list: each suite's line from the lane it ran in, and once the line of
# one that ran in none.
mkdir -p "$OUT/logs"
cat "$OUT"/lane-*/results.tsv | awk -F'\t' -v why="$ONLY_WHY" '{ row[NR] = $0; name[NR] = $1; not[NR] = $3 == "skipped" && $5 == why; if (!not[NR]) had[$1] = 1 }
  END { for (i = 1; i <= NR; i++) if (!not[i] || !had[name[i]]++) print row[i] }' > "$OUT/results.tsv"
for d in "$OUT"/lane-*; do rm "$d/results.tsv"; mv "$d"/* "$OUT/logs/" 2> /dev/null; rmdir "$d"; done
mv "$OUT/results.tsv" "$OUT/logs/results.tsv"
node scripts/test-summary.mjs "$OUT/logs" "$((SECONDS - T0))" > "$OUT/summary.json"
printf 'SUMMARY_JSON %s\n' "$(cat "$OUT/summary.json")"
echo "$B0 $(busy)" | awk -v n="$LANES" -v s="$((SECONDS - T0))" '$4 > $2 { printf "test-ci: %d s in %d lane(s), the machine %d%% busy\n", s, n, 100 * ($3 - $1) / ($4 - $2) }'

if [ -s "$OUT/summary.json" ] && node scripts/test-summary.mjs --markdown "$OUT/summary.json" > "$OUT/summary.md"; then
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat "$OUT/summary.md" >> "$GITHUB_STEP_SUMMARY"; fi
else
  echo "test-ci: no summary was written" >&2
  [ "$rc" -eq 0 ] && rc=1
fi
# On GitHub, each failed suite's whole log goes into the job's own log too: the uploaded files open only in a browser.
if [ "$rc" -ne 0 ] && [ -n "${GITHUB_ACTIONS:-}" ]; then node scripts/try.mjs logs "$OUT"; fi
echo "test-ci: logs and summary in $OUT"
exit "$rc"
