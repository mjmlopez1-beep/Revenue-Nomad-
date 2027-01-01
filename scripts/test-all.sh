#!/usr/bin/env bash
# Run every Merlin check: types, then each suite.
#
#   npm run build && npm run test:all        (PORT=4600 by default)
#
# The suites that talk to a server each get their own server (next start) on a fresh data
# folder, because they count credits and store test scans. Nothing is left running, and the
# data folders are removed when everything passed. On a failure the logs stay and the path is
# printed. The private seed (data/intel-seed.json) is used when it is there. Without it the
# checks that sign in as a seed member are skipped.
#
# Optional (scripts/test-ci.sh sets them; unset, nothing changes):
#   SERVE_SEED=<file>    the serve suites' servers run on this seed (RN_INTEL_SEED) and their checks
#                        read it (SEED_FILE), instead of data/intel-seed.json
#   SKIP_SUITES=<list>   suites not to run, one "name|reason" a line: each is listed as skipped with its reason
#   ONLY_SUITES=<names>  run only these suites (space or comma separated); every other one is listed as skipped,
#                        with ONLY_WHY as its reason
#   LIST_SUITES=1        print every suite's name, in order, and run nothing (scripts/ci-shards.mjs deals them out to CI's jobs)
#   MOCK_BASE=<port>     the journeys', personas' and first-run walks' fakes listen on MOCK_BASE, +1 and +2
#                        (default PORT+50), so a run can keep every port in a narrow range
#   SUITE_TIMEOUT=<secs> stop a suite that runs longer (it fails)
#   LOG_DIR=<dir>        keep every suite's output there (else a temporary folder, removed when all passed)
#   SUMMARY_JSON=<file>  also write the run's JSON summary there
# At the end it prints the JSON summary (scripts/test-summary.mjs) on one line after "SUMMARY_JSON ":
# suites and checks passed, failed and skipped, every failure and skip, and the seconds each suite took.
set -u
cd "$(dirname "$0")/.."
PORT="${PORT:-4600}"
MOCK_BASE="${MOCK_BASE:-$((PORT + 50))}"
export -n PORT MOCK_BASE # each suite below is told its own port
# Ultra, the proposal builder and Contracts are off by default in code (lib/soon.ts, owner decisions 2026-12-12
# and 2026-12-15). The suites keep testing them as built, so they run with all three on unless the caller sets
# them: set to empty (RN_ULTRA= RN_PROPOSALS= RN_CONTRACTS_OPEN=) they are off, as production runs
# (scripts/test-ci.sh PROD_DEFAULTS=1). The suites that depend on them read them and check what each value means;
# the beta suite, the "beta" journeys and scripts/test-soon.mts turn them off again to check the defaults members get.
export RN_ULTRA="${RN_ULTRA-on}" RN_PROPOSALS="${RN_PROPOSALS-on}" RN_CONTRACTS_OPEN="${RN_CONTRACTS_OPEN-on}"
# The servers are started with these as RN_SUPPORT_EMAIL and RN_INTRO_EMAIL, and the checks expect them in View.contact.
SUPPORT_EMAIL="support-qa@example.com"
INTRO_EMAIL="intro-qa@example.com"
if [ -n "${LIST_SUITES:-}" ]; then
  TMP=/dev/null
elif [ -n "${LOG_DIR:-}" ]; then
  TMP="$LOG_DIR"
  mkdir -p "$TMP"
else
  TMP="$(mktemp -d)"
fi
[ -n "${LIST_SUITES:-}" ] || : > "$TMP/results.tsv"
fails=0
T0=$(date +%s%N)

if [ -z "${LIST_SUITES:-}" ] && [ ! -f .next/BUILD_ID ]; then
  echo "Build first: npm run build"
  exit 1
fi

# On GitHub the browser checks must run: no build, no Playwright or no Chromium stops the run here.
if [ -z "${LIST_SUITES:-}" ] && [ -n "${CI:-}" ]; then node scripts/ci-skips.mjs ready || exit 1; fi

# skipped <name>: the reason SKIP_SUITES gives for not running this suite, or nothing.
skipped() {
  if [ -n "${ONLY_SUITES:-}" ] && ! printf '%s\n' "$ONLY_SUITES" | tr ', ' '\n\n' | grep -qxF "$1"; then
    echo "${ONLY_WHY:-not in ONLY_SUITES}"
    return
  fi
  printf '%s\n' "${SKIP_SUITES:-}" | awk -F'|' -v n="$1" '$1 == n { sub(/^[^|]*\|/, ""); print; exit }'
}

# run <name> <command...>: run one suite, print its last line and any failed checks. A suite that draws at random says its seed
# (scripts/dice.mjs seedOf): it is put beside the result, so a failure can be run again as it was.
run() {
  local name=$1 kind=${KIND:-run} why t s rc=0 status=ok note="" left seed
  shift
  why=$(skipped "$name")
  if [ -n "$why" ]; then
    printf 'skip    %-12s %s\n' "$name" "$why"
    printf '%s\t%s\tskipped\t0\t%s\n' "$name" "$kind" "$why" >> "$TMP/results.tsv"
    return
  fi
  t=$(date +%s%N)
  if [ -n "${SUITE_TIMEOUT:-}" ]; then
    timeout --kill-after=10 "$SUITE_TIMEOUT" "$@" > "$TMP/$name.out" 2>&1 || rc=$?
  else
    "$@" > "$TMP/$name.out" 2>&1 || rc=$?
  fi
  s=$((($(date +%s%N) - t) / 1000000))
  # On GitHub a suite that passed but left something out fails, unless scripts/ci-skips.mjs lists it with a reason.
  if [ "$rc" -eq 0 ] && [ -n "${CI:-}" ]; then
    left=$(node scripts/ci-skips.mjs check "$name" "$TMP/$name.out") || { rc=1; note="left checks out"; printf '\n%s\n' "$left" >> "$TMP/$name.out"; }
  fi
  seed=$(sed -nE 's/^seed ([A-Z_]+=-?[0-9]+)$/ (\1)/p' "$TMP/$name.out" | tr -d '\n')
  if [ "$rc" -eq 0 ]; then
    printf 'ok      %-12s %s\n' "$name" "$(tail -n 1 "$TMP/$name.out")$seed"
  else
    fails=$((fails + 1))
    status=failed
    if [ -n "${SUITE_TIMEOUT:-}" ] && [ "$rc" -eq 124 ]; then note="timed out after ${SUITE_TIMEOUT}s"; fi
    printf 'FAILED  %-12s %s\n' "$name" "$(tail -n 1 "$TMP/$name.out")$seed${note:+ ($note)}"
    # Each failed check's own line, indented or not, and the line under it that says what it got.
    awk '/^ *(FAIL|✗|not ok)/ { print; got = 1; next } got && /^ {6}/ { print } { got = 0 }' "$TMP/$name.out" | cut -c1-600 | head -n 60
  fi
  printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$kind" "$status" "$s" "$note" >> "$TMP/results.tsv"
}

# serve <name> <command...>: the same, against a server started for this suite alone.
# The free company of the day (one free company unlock a member a day) is off on these servers
# (RN_FREE_COMPANY=off, honoured only with RN_SCAN_TEST=1), so their checks of what unlocks cost
# stay exact. FREE_COMPANY=on serve ... keeps it on: credits-free checks it over HTTP, and the
# in-process suites (lock, radar, invites, econ, billing) run with it on.
serve() {
  local name=$1
  shift
  if [ -n "$(skipped "$name")" ]; then
    KIND=serve run "$name"
    return
  fi
  # SERVE_SEED: the server runs on that seed and the checks read the same file.
  local seed_env=() check_env=()
  if [ -n "${SERVE_SEED:-}" ]; then
    seed_env=(RN_INTEL_SEED="$SERVE_SEED")
    # SEED_EMAIL and SKIN_TOKEN: one made-up member's address and link (never read from the real seed).
    check_env=(SEED_FILE="$SERVE_SEED" $(node -e 'const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).members[50]; if (m) console.log(`SEED_EMAIL=${m.email} SKIN_TOKEN=${m.token}`)' "$SERVE_SEED"))
  fi
  mkdir -p "$TMP/data-$name"
  # SERVE_STATE=<file>: the server starts on that state (its intel.json) instead of an empty one.
  if [ -n "${SERVE_STATE:-}" ]; then cp "$SERVE_STATE" "$TMP/data-$name/intel.json"; fi
  env ${seed_env[@]+"${seed_env[@]}"} RN_STRICT_PASSES=log RN_DATA_DIR="$TMP/data-$name" RN_STARTER_CREDITS=25 RN_ADMIN_EMAILS="admin-qa@example.com${ADMIN_GMAIL:+,$ADMIN_GMAIL}" RN_SCAN_TEST=1 RN_CRON_SECRET=qa-cron RN_LOGO_LOOKUP=off RN_FREE_COMPANY="${FREE_COMPANY:-off}" \
    RN_SUPPORT_EMAIL="$SUPPORT_EMAIL" RN_INTRO_EMAIL="$INTRO_EMAIL" \
    node node_modules/next/dist/bin/next start -p "$PORT" > "$TMP/$name.server.log" 2>&1 &
  local pid=$!
  for _ in $(seq 1 80); do
    curl -s -o /dev/null "http://localhost:$PORT/api/health" && break
    sleep 0.5
  done
  KIND=serve run "$name" env ${check_env[@]+"${check_env[@]}"} BASE="http://localhost:$PORT" STARTER=25 SUPPORT_EMAIL="$SUPPORT_EMAIL" INTRO_EMAIL="$INTRO_EMAIL" FREE_COMPANY="${FREE_COMPANY:-off}" "$@"
  kill "$pid" 2> /dev/null
  wait "$pid" 2> /dev/null
  # No whole Crystal Ball pass worked out at once on the server's thread (RN_STRICT_PASSES=log, lib/radar/signals.ts
  # coldPass): every reader warms first or answers from what it has. One said in the server's log fails the suite.
  if grep -q '^COLD PASS ' "$TMP/$name.server.log" 2> /dev/null; then
    fails=$((fails + 1))
    printf 'FAILED  %-12s %s\n' "$name-cold" "a pass worked out at once on the server: $(grep -c '^COLD PASS ' "$TMP/$name.server.log")x $(grep '^COLD PASS ' "$TMP/$name.server.log" | sort | uniq -c | tr -s ' ' | tr '\n' ';' | cut -c1-200)"
    printf '%s\t%s\t%s\t%s\t%s\n' "$name-cold" "serve" failed 0 "cold pass on the server" >> "$TMP/results.tsv"
  fi
  rm -rf "$TMP/data-$name"
}

# LIST_SUITES: each suite says its name; the lines below that make their files do nothing.
if [ -n "${LIST_SUITES:-}" ]; then
  run() { printf '%s\n' "$1"; }
  serve() { printf '%s\n' "$1"; }
  node() { :; }
  cp() { :; }
fi

# The critical paths first, so a broken core path fails the run fast (scripts/test-critical.mts): sign up, connect Google, open a company on Free, the trial and Pro, find an email (Clay and Google), draft and mark sent, pay and change plan, fix a fact, through the real API on its own server with fake Stripe, Google and Clay on 127.0.0.1; then Home and a company page in Chromium at 1440 and as an iPhone 13, with no console error and no 5xx.
run critical env CRIT_PORT="$PORT" npx tsx scripts/test-critical.mts
run types npx tsc --noEmit -p .
# Every limit (scripts/test-limits.mts): the inventory with file:line, below, at and just above each, the words at that moment, the UTC-day reset, and a guard that fails on a new *_MAX, *_CAP or *_LIMIT in lib/ with no entry. In process.
run limits npx tsx scripts/test-limits.mts
# The owner feedback trace (docs/feedback-trace.md): every Dec 3 and Dec 4 beta item's named check is still in its named file.
run trace npx tsx scripts/test-trace.mts
serve server node scripts/test-server.mjs
serve rules node scripts/test-rules.mjs
# ADMIN_GMAIL: a made-up admin address, on this server only and never written to.
ADMIN_GMAIL=qa.merlin.nobody.0000@gmail.com serve credits node scripts/test-credits.mjs
# The free company of the day over HTTP: 0 credits, its ledger line, then 3 credits, and the day's limit.
FREE_COMPANY=on serve credits-free env ONLY=freeco node scripts/test-credits.mjs
serve integration node scripts/test-integration.mjs
# What members add stays honest: a seat already found is claimed, not added twice; a person already on file is added to; Not my seat takes back what it earned; example names; contact details only after the name.
serve integrity node scripts/test-integrity.mjs
# The landing page's "Try it" preview and example record: real companies, never a person, email, phone, posting or rate, and at most 3 companies with an open role named in all, the same 3 whatever the filters.
serve preview node scripts/test-preview.mjs
# The same with no open-role company named (lib/preview.ts PREVIEW_OPEN_NAMED at 0, a test-server-only override).
RN_PREVIEW_OPEN_ROLE_COMPANIES=0 serve preview-lock env PREVIEW_LOCKED=1 node scripts/test-preview.mjs
# The landing page's Explore tabs (scripts/test-explore.mts, app/landing/explore.ts): each tab's population for one function (a seat or role on file, hiring now inside it, no fractional yet as other companies), no "All" and no sum, the scope and how the counts relate said under the tabs. In process.
run explore npx tsx scripts/test-explore.mts
# The Claude connector. RN_MCP_TEST=1: 2-second tokens for one test app, a short refresh grace, and metadata documents over http on localhost.
RN_MCP_TEST=1 serve mcp node scripts/test-mcp.mjs
# What Claude's and ChatGPT's directories check (scripts/test-mcp-directory.mts): the 401 and both discovery documents, registration for both callbacks, PKCE S256 and a form token request, a metadata document shaped like ChatGPT's, every tool's title and explicit read-only, destructive and open-world hints, the words both refuse, every tool run once for each app, no plans link or price for ChatGPT, the ChatGPT package (scripts/plugin-zip.mts), the domain check and the connector page.
RN_MCP_TEST=1 RN_OPENAI_APPS_CHALLENGE=qa-openai-challenge-token serve mcp-directory npx tsx scripts/test-mcp-directory.mts
# The same with unlock offered to ChatGPT too (RN_MCP_OPENAI_UNLOCK=1), as it would be if it is opened later.
RN_MCP_TEST=1 RN_MCP_OPENAI_UNLOCK=1 RN_OPENAI_APPS_CHALLENGE=qa-openai-challenge-token serve mcp-directory-unlock npx tsx scripts/test-mcp-directory.mts
# What members read about prices: the connector's words and unlock plans for the bundles (who held a seat with their role, contact details after the name, people after the company) on view data shaped as the server sends it, and the landing page's matrix and Questions.
run prices npx tsx scripts/test-prices.mts
# An email or phone costs 3 and earns 3 (Dec 23, 2026): the charge, the refusals, undo, the cap, and that no file types the number again.
run contact-price npx tsx scripts/test-contact-price.mts
# A day written with no year (lib/nearDay.ts) is the one nearest to today, and a written year wins: drafted agreements, a pasted call's date, the 48 hours after a call and the end of a signed engagement. In process.
run near-day npx tsx scripts/test-near-day.mts
# Undo takes back the one unlock it was tapped on (scripts/test-undo-unlock.mts, the credits review of Dec 25, 2026): 40 members a kind with two unlocks in one millisecond (two paid emails, a paid and a free one, Open all and a single email, a company and an email there or elsewhere, the trial's opens), each undone by its own id: its own credits back, what it paid for locked, companies the trial opened in the same tap still open and counted, the other one open and paid; a page from before undo ids (it sends the time), Undo beside a refused request, too late, another member's id. In process on a clock that stands still, then over HTTP on a server of its own, with a restart in between and the ledger read from the disk.
run undo-unlock env UNDO_PORT="$PORT" npx tsx scripts/test-undo-unlock.mts
# The messaging audit (2026-12-06): the trial cap never quotes a refused charge, one plan-aware price, one journey,
# one Crystal Ball scale, empty states that agree, honest role dates, a footer the wordmark never covers.
run msgfix npx tsx scripts/test-msgfix.mts
run gate npx tsx scripts/test-gate.mts
# Back, Forward and a reload find a page as it was left (scripts/test-place.mts): app/ui/place.ts and layer.tsx on a small shell in a real browser, with Next's own rewrites, sign-in pages, another member. No server.
run place npx tsx scripts/test-place.mts
# Back is exactly where they left off (scripts/test-back.mts): the app itself in a browser at 1440 and 390, each list, record, pod and map set up by hand, left, and come back to by the page's own Back, the browser's Back, Forward and a reload; their own scroll wins, the menu opens a page fresh, two tabs never mix, another member finds none of it, a browser that refuses storage. Starts its own servers on PORT and the one after.
# One suite a size: both in one took 14 minutes, and CI stops a suite at 15.
run back env PORT="$PORT" WIDTHS=1440 npx tsx scripts/test-back.mts
run back-phone env PORT="$PORT" WIDTHS=390 npx tsx scripts/test-back.mts
# Rows on People and Seats, and the Full table (scripts/test-explore-rows.mts): the company's name opens the company and the row the person; Back from Full table is Companies at 1440 and 390; a price never sits over a long name; a header's click always does what it says. Starts its own server on made-up members.
run explore-rows env PORT="$PORT" npx tsx scripts/test-explore-rows.mts
# The copy guard (scripts/test-copy.mts): member-facing strings with no em dash, no "AI" in the app's own words, "Claude" only where a member connects their own, "Merlin" speaking (not "Revenue Nomad" or "we"), no LinkedIn on the public pages, and the Phase 2 rewrites. Reads the source, in process.
run copy npx tsx scripts/test-copy.mts
# Pods (lib/pods, app/post/pods, scripts/test-pods.mts): one ideal client, up to 8 people, names only when both sides said yes, never an email or a phone, California and abroad names hidden, a locked company described on Free, only real counts, smooth curves. In process on a made-up seed, with RN_PODS=1 and RN_POD_REACH=1.
run pods env RN_PODS=1 RN_POD_REACH=1 npx tsx scripts/test-pods.mts
# Pods over HTTP (scripts/test-pods-http.mts): with the flag off (the default) every answer is { on: false }; with it on, signed out reads nothing and a POST from another site is refused.
serve pods-off npx tsx scripts/test-pods-http.mts
RN_PODS=1 RN_POD_REACH=1 serve pods-http env PODS_ON=1 npx tsx scripts/test-pods-http.mts
# Outside steps stay current (scripts/test-external-steps.mts, lib/externalSteps.ts, docs/external-steps.md): every app's steps in another app (LinkedIn, Claude, ChatGPT, Claude Code, Cursor, Google, Granola, Fathom, Slack) carry the vendor's help page and a check no older than 45 days, no UI file spells out another app's menu words itself, and the surfaces read the module. In process, reads the source.
run external-steps npx tsx scripts/test-external-steps.mts
# Stage 8: Rate benchmarks and Credits and usage in the new look (tabs and old addresses, the working of What should I charge on the server's floors, ledger kinds with Other and Workflows, ways to earn, no export). In process.
run rates-credits npx tsx scripts/test-rates-credits.mts
# The company lock: every company's name, website and LinkedIn locked for a member until they unlock it (3 credits) or already know it, its About without its name or links, its logo through /api/logo read from the company's own site (a mock server on 127.0.0.1:6781, never an icon service), on a made-up seed in process.
run lock npx tsx scripts/test-company-lock.mts
# Free's company unlock and rates (scripts/test-free-unlock.mts, owner decisions Dec 16, 2026): on Free a company is 3 credits with every fact on it and one ledger row, no fact sold on its own; email and phone never part of it, refused while the company is locked ("Unlock this company first to get emails and phones.") on the server, the connector and the app, 1 credit each after; no rates on Free (seat and posted rates read "Rates are on Pro", the benchmarks refused in the view and the connector), the member's own rate shown; Pro and the trial unchanged. In process, billing live with made-up Stripe settings.
run free-unlock npx tsx scripts/test-free-unlock.mts
# "You opened" (scripts/test-opened.mts): every company a member opened is listed, whatever way it opened: credits, the free move, the trial (Open all free), their plan, someone they know there; its seats and people with it; gone when the trial's opens lock again. In process.
run opened npx tsx scripts/test-opened.mts
# An email from the member's own contacts is theirs and free (scripts/test-own-email.mts): 0 credits from the page, a run, its quote and the connector, on Free, the trial and Pro; a different address still costs its price; the words read free. In process.
run own-email npx tsx scripts/test-own-email.mts
# A file of guesses learns nothing from a price of 0 (scripts/test-own-guess.mts): ten forms of one address cost the usual price through re-uploads, removals and other names, for 30 days; honest files (work and private, two employers, one name twice, a big staff file) stay free; Google always is. In process.
run own-guess npx tsx scripts/test-own-guess.mts
# One rule says whether a company fits an ideal client (scripts/test-one-fit.mts): fractionals, leads and partner seats read lib/idealClient.ts as Companies does, a search for SaaS says SaaS back, and no line says a member has clients when only their ideal client is known. In process.
run one-fit npx tsx scripts/test-one-fit.mts
# A company with nothing on file costs nothing, on every plan (lib/emptyRow.ts; owner order, Dec 25, 2026): the lists' mark and the price are one rule, no limit of the day is used, and no list leads with one.
run empty-rows npx tsx scripts/test-empty-rows.mts
# Landing preview described, share links, public rate pages with the floor, lock source and age, Not for me reasons (scripts/test-grow.mts). Over HTTP too, signed out.
serve grow npx tsx scripts/test-grow.mts
# Fixing a company fact: shown to its maker at once, to everyone once a second member agrees; credits, the daily 5, the lock unchanged.
run fact-fix npx tsx scripts/test-fact-fix.mts
# Health at the top of Pilot metrics (lib/health.ts) on a made-up state with known counts: the funnel, retention by month, facts and credits a week, invites, plans, the outcomes from members' pipelines (outcomeStats as rows, replies and wins through Merlin at 20 members a group), What's working and What isn't (20 members a group), CSV; and the public data page (app/data). In process.
run health npx tsx scripts/test-health.mts
# Usage and Data freshness in Pilot metrics' Health (lib/funnel.ts, lib/visits.ts): the visit counter keeps daily totals only (no address, browser, page or cookie) and skips signed-in, prefetch and crawler requests; the usage funnel's exact counts for 7 days, 30 days and all time on a made-up state; freshness; a member's days and first company open counted once; admins only. In process.
run funnel npx tsx scripts/test-funnel.mts
# Opportunity evidence (lib/opportunity.ts, F2) on made-up companies: the five parts (Fit, Need, Timing, Way in, Why you) at Strong, Some and None with one reason each; "Strong on N of 5" and the weaker parts; the order; Confirmed facts with sources, Likely worded as likely, Not known yet with its one step; skip advice (a full-time leader, a seat still held, over the revenue ceiling, the member's own client); the next step by way in ("Follow up with Sam", never an intro to the buyer themself); the copy rules. In process.
run opportunity npx tsx scripts/test-opportunity.mts
# The read (lib/read): one person on the company page (the read and the Warm path agree), Crystal Ball's leadership gap only after a real check, leader status per function (has, hiring, none, not checked) from people on file, the team page, members and job postings; every strategy matrix row; the Need tooltip; the four read lines with source and confidence; fit and evidence agreeing; the read-led outreach note (the owner's case). Synthetic companies, in process.
run the-read npx tsx scripts/test-the-read.mts
# The read's gaps (scripts/test-read-gaps.mts): every server-built draft follows the read the way the company page does: lib/paths' company story and route notes, a workflow's draft step, the connector's draft_outreach with only a company; names only as the member may see them, a locked company never named. A made-up seed in a temporary folder, in process.
run read-gaps npx tsx scripts/test-read-gaps.mts
# The results loop (scripts/test-results.mts): Home's line from real events only (replies Merlin detected, calendar meetings on deals, wins through Merlin, counts only and never a dollar figure, a zero part left out, no line at all at zero), Health's retention signals each against its target with Not tracked yet where nothing is stored, and Why are you leaving? stored on the member and the closure row and classified. In process.
run results npx tsx scripts/test-results.mts
# The Privacy Policy and Terms of Service (app/privacy, app/terms): both render with the effective date and version, Google's Limited Use sentence word for word with its link and #google, the support address, the Terms' numbers from the billing rules and the sender's duty from the proposals, no em dashes or owner notes, the governing law Connecticut's with its state and federal courts, and the links from the landing page, the signing page, the signed copy, Your credits and each Connect Google; the verification kit's scopes and no secrets.
serve legal npx tsx scripts/test-legal.mts
# Onboarding: suggestions and their heading, Find your seats cards, a new member's title, the weekly email offered at the end.
serve onboard npx tsx scripts/test-onboard.mts
# "Set it up for me" (scripts/test-onboard-audit.mts, app/onboard/audit.ts): the audit's proposal from the seats on file, a file's roles placed by exact name, removal, nothing saved before Looks right, the plan sent through the claim rules as they are (pending where another name is on the seat), the three questions when nothing is on file, and the manual path in both looks. In process, on a made-up seed.
run onboard-audit npx tsx scripts/test-onboard-audit.mts
# One onboarding (scripts/test-onboard-unified.mts, owner Dec 21, 2026, mockups A0 to D2 and S1 to S3): one path of 11 on one counter through every route without restarting, one lime on Home at every step, one network ask, the four numbers nesting, Connect Slack as step 4 (Get them by email through the table; Slack's OAuth with set-up's welcome is in notify), and the old set-up screens, Finish setting up and the First win card gone. In process, made-up data.
run onboard-unified npx tsx scripts/test-onboard-unified.mts
# The first hour in a real browser (scripts/test-ready-start.mts, production audit Dec 30, 2026): what a member picked by hand is what is saved, email instead of Slack, a way past that step, the file of who they know showing on Home with no reload, and See your map opening the map.
run ready-start env PORT="$PORT" npx tsx scripts/test-ready-start.mts
# Your market's numbers carry through (scripts/test-market-numbers.mts, owner retest Dec 21, 2026): each number is the count of the list its Show all opens (every row and reason, the set in the address), Match most of your ideal client is Companies' own count, one list of today's moves on Home, Needs you today and Crystal Ball, late counts equal the cards that say late, no zeros while loading, compact counts round to the nearest, one order for N of M, no read adds to the pipeline, and nothing to show is no section on Home (source checks, then Chromium on a build at 390, 1440, 1920 and 2300: no empty card, the rows close up). Made-up data.
run market-numbers env MKT_PORT="$PORT" npx tsx scripts/test-market-numbers.mts
# The pages connect (scripts/test-connected.mts, owner's experience audit Dec 22, 2026): one made-up company walked through every stage, and every page says the same: one status, one way in, one next step, copying marks nothing sent, an intro ask is its own state with a nudge day, an answer, a reply and a meeting are bell lines on the member's own screen only, a win leaves targets and warm paths, counts are their lists, every late deal gets a draft, Back closes the last thing opened, a failed pipeline read is said (in process, then Chromium on a build at 390 and 1280).
# In three parts, each check in one of them (PARTS in the file): the rules with one browser's two members, the pages at 1280, and at 390.
run connected env CONNECTED_PORT="$PORT" CONNECTED_PART=1/3 npx tsx scripts/test-connected.mts
run connected-2 env CONNECTED_PORT="$PORT" CONNECTED_PART=2/3 npx tsx scripts/test-connected.mts
run connected-3 env CONNECTED_PORT="$PORT" CONNECTED_PART=3/3 npx tsx scripts/test-connected.mts
# The joined build (scripts/test-joined.mts, owner Dec 22, 2026): seven journeys at 390 and 1280 on made-up members, from set-up to the first note, a morning in month three, one company across every page, a reply to won, earn and spend, Free, and back after 30 days, each checking the connection rules it meets.
run joined env JOINED_PORT="$PORT" npx tsx scripts/test-joined.mts
# The first screen after an email's button (scripts/test-landing.mts, lib/landing.ts, RN_LANDING): the invite's join page and the inviter's card after set-up, the claim emails' line counted again, a claim straight into the usual set-up with the seat in it (one, several, or one an admin checks) and on to Home, a referred lead's join page and company, what a connection by invite never opens, nothing more told to whoever holds a forwarded link, off by default, and the lead part behind its own switch (RN_LANDING_LEAD), as it was without it. In process, then at 390 and 1280.
# Four suites of one file (PARTS there): each width in two parts, each with its own server and state, every check in exactly one of them. The file alone, with no options, runs all of it.
run landing env LANDING_PORT="$PORT" LANDING_PART=1/4 npx tsx scripts/test-landing.mts
run landing-2 env LANDING_PORT="$PORT" LANDING_PART=2/4 npx tsx scripts/test-landing.mts
run landing-3 env LANDING_PORT="$PORT" LANDING_PART=3/4 npx tsx scripts/test-landing.mts
run landing-4 env LANDING_PORT="$PORT" LANDING_PART=4/4 npx tsx scripts/test-landing.mts
# Inviting a fractional the member knows, email first (scripts/test-invitenow.mts, app/post/InviteOne.tsx, lib/linkedinLink.ts): their email in the row and Merlin sends it, on Merlin's record with a credit only when one is earned, the address the member already has found (a nameless one that spells one person's full name), several to choose from, and LinkedIn second: the note to read, never its home page, sent only on I sent it. In process, then a browser at 390 and 1280.
run invitenow env INVITENOW_PORT="$PORT" npx tsx scripts/test-invitenow.mts
# Ask Claude or ChatGPT (scripts/test-icp-paste.mts, lib/icpPaste.ts, mockups C1 to C3): the pasted answer read onto Merlin's own picker values, hard (markdown, tables, ranges, other languages, junk, huge and hostile pastes), then the page: one copy button, plain links, one paste field, badges, nothing saved until Looks right. In process.
run icp-paste npx tsx scripts/test-icp-paste.mts
# The company field and set-up's companies (scripts/test-company-field.mts): suggestions as you type from a bundled directory, any website shape, and a company new to Merlin added with its website, never refused. In process.
run company-field npx tsx scripts/test-company-field.mts
# Build your ideal client (scripts/test-setup-connect.mts, owner 2026-12-04): Answer the questions myself is the big button; Let Claude or ChatGPT draft it is one Copy and one Open, asks whether Merlin is connected while the page is in view (GET /api/table?setupConnected=1, signed in, only { connected, app }), marks step one Connected when it appears and skips it when it already is; the copy rules, 44px taps and 375px. Its own server, a made-up seed, Chromium.
run setup-connect env SETUP_CONNECT_PORT="$PORT" npx tsx scripts/test-setup-connect.mts
# The owner's beta walk fixed at the root (scripts/test-beta-fixes.mts): related software industries meet a SaaS ideal client, the strict size and country rules stand, Crystal Ball points to companies hiring outside the ideal client, the suggested ideal client carries how the client sells, and set-up reads the new member's clients' websites. In process.
run beta-fixes npx tsx scripts/test-beta-fixes.mts
# The activation journey (scripts/test-activation.mts, app/post/journey.ts, ui3/Journey.tsx): the owner's order, each step ticked from what the member did, steps whose tool is off left out, Home leads with it and every other page carries the next step, with nothing to hide it. In process.
run activation npx tsx scripts/test-activation.mts
# Day 1 (scripts/test-day1.mts, lib/day1.ts, ui3/Day1.tsx, ui3/InviteKnown.tsx): the seven steps in order, each ticked from a real action, 20 ticked from the member's own network list, 10 credits once for 5 or more list invites (typed ones never), the first warm company opens and has an email on file, the unlock spends 1 credit, the note names only the real tie, I sent it ticks step 7, Day 1 done's real counts, the reply line's fallback, Day 3's pod card and capped email, the copy. In process.
run day1 npx tsx scripts/test-day1.mts
# Home and its getting-started checklist at the quality bar (scripts/test-home-bar.mts): the current step and Next pill readable, the strip never pinned or painted over, one step count read from the journey, steps ticked at once and only when done, "Connect your network" and the picker's line, no Evidence Bank request while it is Coming soon. In process.
run home-bar npx tsx scripts/test-home-bar.mts
# Home's path to your next client after the owner's beta notes (scripts/test-journey-fb2.mts): each step ticks only from this member's own action, the invite sheet, LinkedIn's file waiting a day, the draft step from the live pipeline, the goal line and what changed, Draft a note opening at once, the strip at the page's width. In process.
run journey-fb2 npx tsx scripts/test-journey-fb2.mts
# The shorter set-up (RN_SETUP3, lib/setup3.ts): who has it, the path Home asks after it, and every other member's path as it was. In process.
run setup3 npx tsx scripts/test-setup3.mts
# What its "Unlock company" and "Unlock email" charge: once, never for what is free, never with too few credits. In process.
run setup3-unlock npx tsx scripts/test-setup3-unlock.mts
# The same in a real browser at 1440, 1280 and 390 (scripts/test-setup3-walk.mts, a build): Free, trial and Pro each to their first companies , what "Unlock company" and "Unlock email" take, too few credits, a failure, a closed tab, who is not held, a found seat hidden first, the old set-up half done.
run setup3-walk env PORT="$PORT" npx tsx scripts/test-setup3-walk.mts
# The first day (RN_FIRSTDAY, lib/firstday.ts): one unlock after set-up, three facts that earn at once and once only, the trial after it, the first Home, a locked name never sent. In process.
run first-day npx tsx scripts/test-first-day.mts
# The same for a hundred kinds of member with no news and no open role: five companies, someone who decides at the first, a note.
run first-day-quiet npx tsx scripts/test-first-day-quiet.mts
# The same in a real browser at 1440 and 390 (scripts/test-first-day-walk.mts, a build): the trial, Free by keyboard, a lost answer, a closed tab, no client, too few credits, a quiet day, and off.
run first-day-walk env PORT="$PORT" npx tsx scripts/test-first-day-walk.mts
# The guided first session (RN_SESSION, lib/session.ts): who gets it, what ticks a stop, "Later", and that Free sees no locked name.
run session npx tsx scripts/test-session.mts
# The same in a real browser at 1440 and 390 (a build): Google and Slack turned down and connected, the LinkedIn file, the way back, the days after, and off.
run session-walk env PORT="$PORT" npx tsx scripts/test-session-walk.mts
# After the trial (scripts/test-aftertrial.mts, lib/afterTrial.ts): each member whose trial ended into Free in one lane (aha, halfway, gave, quiet, in that tie order) and Home's card for it, Admin Health's counts by lane, the locked pair (Open for 3 credits beside Open every company with Pro) on Free at a locked company that fits, at zero credits too, and Confirm what you know (never their own facts, a locked company described not named, 1 credit a Yes, the day's cap said). In process, billing live with made-up Stripe settings.
run aftertrial npx tsx scripts/test-aftertrial.mts
# Crystal Ball on a member's first day (scripts/test-crystal-day1.mts): filled the moment onboarding ends, open roles counted first, a new function or ideal client changes it, a seat just filled is no opening, the trial names companies. In process, on a made-up seed.
run crystal-day1 npx tsx scripts/test-crystal-day1.mts
# Merlin's first three (scripts/test-first-three.mts, owner 2026-12-21 after an outside stress test): an open role's level against the member's in every function (a table of titles), a role in another region or not listed lately never an opening, the minimum fit scaled to what is on file, a leadership need only on evidence and in words that state it, Strong on 1 of 5 and a far-off fractional never a best move, fewer shown rather than padded; then on a made-up world, First win's three best, Today's moves and the top of Crystal Ball one list, and set-up's hiring count by the same rules. In process.
run first-three npx tsx scripts/test-first-three.mts
# One company, one record (scripts/test-company-record.mts): the status, the way in, the next step and why now, each worked out once (lib/company/record.ts). A past holder never leads someone who decides or can introduce the member. Pure.
run company-record npx tsx scripts/test-company-record.mts
# Home, the daily loop (scripts/test-home-loop.mts, owner 2026-12-21, the approved mockup): one server-built list for the day; every count is its list's length; add to pipeline, Undo, Not now, act and hide each move the company to the right place; opening a draft never marks a note sent; money only as typed; empty sections absent; loading shows no zeros; Free's answer names no locked company; the meeting question never with a calendar connected; a member a year in; Crystal Ball's order is Home's. In process, then Chromium at 390, 820, 1280 and 1800 on a server of its own, a made-up world (scripts/homeLoopWorld.mts).
run home-loop env HOME_LOOP_PORT="$PORT" npx tsx scripts/test-home-loop.mts
# The whole path, walked (scripts/test-path-walk.mts, owner 2026-12-30): from Home, every step's own button changes the screen, on the trial, Pro and Free at 1440 and 390; the path stays until its last step; counts agree; one note window everywhere, with Unlock email when Merlin has the address.
run path-walk env PATH_WALK_PORT="$PORT" npx tsx scripts/test-path-walk.mts
# Home is never empty (scripts/test-never-empty.mts; owner, 2026-12-30): a member for every function, with a usual, narrow and odd ideal client, on each plan, in a week with no news, gets 3 to 5 companies with a true reason; the same all day, new ones tomorrow; set-up's list is what Home shows; Free never names a locked one. Then with four companies in all.
run never-empty npx tsx scripts/test-never-empty.mts
run never-empty-few npx tsx scripts/test-never-empty.mts --small
# The new Home (RN_HOME3, scripts/test-home3.mts): who has it, which company leads, Not now on a target and its Undo, Free never named, what each part says; then the page at 390 and 1280: one lime button, one ask, short lines, Explore network to the map.
run home3 env HOME3_PORT="$PORT" npx tsx scripts/test-home3.mts
# The new Home the owner drew (RN_HOME4, scripts/test-home4.mts): who has it; which card leads in 14 states on Pro and Free; no locked name in the cards; who they know is never a connection never in touch; then the page at 1440 and 390: one lime button, one ask for Pro at most, nothing twice, the paper is the note the button opens, no read more than before.
run home4 env HOME4_PORT="$PORT" npx tsx scripts/test-home4.mts
# How Pipeline and Money begin (scripts/test-pipestart.mts, RN_PIPE_START, lib/pipeStart.ts, owner, Dec 31, 2026): who has the start pages; each stays on every visit until something on it is tapped or there is a deal or a client; never back after that, on any device, after a reload, Undo or a new plan; it never changes under an open form, and stays when a tap does not save; then the working page with one designed action, once each; one free unlock, no visitor offered; a thousand companies read as fast as before. Then the built app at five widths.
run pipestart env PIPESTART_PORT="$PORT" npx tsx scripts/test-pipestart.mts
# What a typed name may put on the list of companies everyone sees (scripts/test-name-check.mts, lib/clientNames.ts, Dec 31, 2026): a person's name or a number waits for the website from every form, Proposals and the connector, and a company's own name goes straight in; then the forms in Chromium at 1440 and 390.
run name-check env NAMECHECK_PORT="$PORT" npx tsx scripts/test-name-check.mts
# Your first reply (scripts/test-first-reply.mts, owner 2026-12-24, the approved pictures): a pick needs a real signal and a real way in; follow up on the deal's own day, the one Pipeline and the morning email say; Merlin sees the reply or asks; every answer with its Undo; the last days; three emails free, once each, only the plan's own, only in the trial, safe against two taps; three hundred made-up trials of two weeks; RN_FIRST_REPLY off leaves Home as it was. In process.
run first-reply npx tsx scripts/test-first-reply.mts
# Who a reply is put down to (scripts/test-who-replied.mts, Dec 25, 2026): someone else at the company answers, and the bell, the morning email, the Pipeline card, the company page and Home name nobody
run who-replied npx tsx scripts/test-who-replied.mts
# Its page (scripts/test-first-reply-page.mts): every state on a phone and a computer, one lime button, nothing cut or said twice, the note first on its sheet, a free email at a company that was locked, and every answer with its Undo. Chromium at 390 and 1280 on a server of its own, a made-up world (scripts/firstReplyWorld.mts).
run first-reply-page env FIRST_REPLY_PORT="$PORT" npx tsx scripts/test-first-reply-page.mts
# The parts of the app whose code is fetched when they open (scripts/test-on-demand.mts, app/post/onDemand.tsx): offline, slow, or from before a release, the page stays and the sheet or the page says it didn't go through, with Try again; back online it opens with its own look, and the button has focus again once it is closed. The source's rules, then Chromium at 390 and 1280 on a server of its own, a made-up world (scripts/homeLoopWorld.mts).
run on-demand env ON_DEMAND_PORT="$PORT" npx tsx scripts/test-on-demand.mts
# The day turns over at the member's own midnight (scripts/test-local-day.mts, owner 2026-12-23): companies added at 9am, 8pm and 11:59pm keep their places until then, the next morning brings the next three, and Home, Crystal Ball, todays_moves, Today and the morning email agree, in Eastern, Sydney, both daylight saving nights and with no zone known; a follow-up is due from that midnight on Your pipeline, in my_pipeline and in the morning email, once, in Sydney, Honolulu and Kolkata; the zone is kept, checked, private and gone with the account. In process, on its own clock.
run local-day npx tsx scripts/test-local-day.mts
# The persona walk's findings fixed at the root (scripts/test-persona-fixes.mts): onboarding's hiring count and Crystal Ball's
# day-one open roles from one rule, Home's heading and card from one count with Since your last visit, the trial's Open all
# estimate, warm paths at locked companies named as the plan describes them with one action, the contributor's seat form,
# Add what you know on a phone, a confirmation that earns nothing saying so, and a seat starting in the member's function.
run persona-fixes npx tsx scripts/test-persona-fixes.mts
# One number per label on every surface (scripts/test-fitnumbers.mts, data audit 2026-12-12): fit and hiring in your function now from Home, onboarding, the connector, Companies and Hiring now, in one wording; fit your ideal client one count; Close to your ideal client apart; Crystal Ball's badge and trial card count only what is new this week; Warm Paths' badge follows the page's map; Posted for a role's date; Connections counted once every source answered; the example warm path marked Example. In process, made-up seed.
run fitnumbers npx tsx scripts/test-fitnumbers.mts
# Phase 3a (scripts/test-phase3a.mts): Home leads with a first move (the best company, its note drafted, one next tap; honest
# when none fits), next moves on open deals from real proposal events, Free's banner with the member's own numbers, an
# opened company kept in place and shown again, and the first note, reply and win marked once. In process, made-up seed.
run phase3a npx tsx scripts/test-phase3a.mts
run scan npx tsx scripts/test-scan.mts
# The wider job search (RN_JOBS_WIDE=1, lib/scan/run.ts) and each board's off switch (RN_JOBS_OFF): off, a scan as it was; only leaders' seats in; LinkedIn never given; credits held per day, month and first run; a refused board read through Firecrawl inside a scan only; four more job systems; older finds never told as new. In process, on a made-up Firecrawl.
run jobs-wide npx tsx scripts/test-jobs-wide.mts
# Opportunity kinds (scripts/test-opp-kinds.mts, lib/oppKind.ts, owner review 2026-12-18): a talent network's evergreen "join our advisor
# network" posting is kept with its kind and why and never counted as a company hiring; a direct client's counts; a staffing firm's posting for
# one of its clients counts, labeled "Through {intermediary}"; a full-time opening is a buying signal; the separate "Talent networks hiring
# fractional CFOs" group; the view, friendly.open, the scan's count, Hiring now, list_open_roles, find_clients and the audit's counts.
# In process, fixture postings on a scratch table.
run opp-kinds npx tsx scripts/test-opp-kinds.mts
# One rule for "hiring now" (scripts/test-hiring-truth.mts, lib/openNow.ts): every function and every kind of role in a made-up
# world, the same companies on every surface, and a source check that no file decides "open" by a rule of its own.
run hiring-truth npx tsx scripts/test-hiring-truth.mts
# A role as a reason to call (scripts/test-role-work.mts, lib/roleWork.ts, lib/seniority.ts): never a student's, an assistant's or a coordinator's; each says fractional, interim, contract or full-time, fractional first, on Role posted, Crystal Ball and through the connector.
run role-work npx tsx scripts/test-role-work.mts
# One way to count days (scripts/test-signal-days.mts, lib/localDay.ts daysSince), in the member's time zone: a signal reads the same number on Home, Crystal Ball, Role posted and the company's page.
run signal-days npx tsx scripts/test-signal-days.mts
# ChatGPT gets open roles from cleared sources only (scripts/test-cleared-roles.mts, lib/scan/cleared.ts): a made-up world read through every read tool, with and without the uncleared roles on file, answers ChatGPT the same word for word, and Claude is told of them all.
run cleared-roles npx tsx scripts/test-cleared-roles.mts
# Funding from SEC Form D filings (lib/funding): the EDGAR listings and Form D parsed from fixtures, fair access (User-Agent, spacing, backoff, stop on 403), each matching rule with what it refuses, SEC's quarterly data sets (a zip read without its people tables, one raise per offering with its amendments), the daily run and the resumable 3-year backfill on a made-up seed (never a person, never twice, never a new company, counts by reason and rule), the record's Funding facts (band and month at a locked company), get_company, Raised in the last 12 months / 3 years and the Latest raise sort, Crystal Ball dated by the raise with the 90-day and history caps, and the card. No network.
run funding npx tsx scripts/test-funding.mts
# Investors you work with (lib/investors): the firm field (a name or website in any form, suggestions, an unknown firm added), the member's private list, the portfolio reader on fixture pages, the diff (a first read is a baseline, an unchanged page is no news, a new company is), investor-new-company and investor-add-on (High for a follower above an open role, capped and unnamed for anyone else), Free's lock rules, the RevOps private equity path, the job, admin counts, my_account and alerts, the words. In process, made-up firms, no network.
run investor-follow npx tsx scripts/test-investor-follow.mts
# The investor graph (lib/investors/graph.ts, RN_INVESTOR_GRAPH=1, RN_INVESTOR_HISTORY=1): firms found on a company's own site, on a portfolio page's co-investor line and in the admin's import, each firm once (by domain, else name), a long import in parts (each firm whole for whoever reads in between, the list started over after a crash or a restart between two), a new firm's portfolio page found from its homepage, the 30-day and daily cadence, the reverse lookup, the member's history firms and the companies sharing a backer, the history signal for that member alone shown outside the ideal client and tagged, the "Shares a backer" warm path, admin counts only, counts-only logs, both switches off. In process, made-up firms, no network.
run invgraph npx tsx scripts/test-invgraph.mts
# Rows on file that are no company: counted at every start, set aside with RN_NAMES_ASIDE=1 (lib/notCompanies.ts).
run names-aside npx tsx scripts/test-names-aside.mts
# The admin's list of them: admins only, the numbers of the start's log line, 50 at a time, and "Keep it" through every later start (lib/notCompaniesAdmin.ts).
run names-admin npx tsx scripts/test-names-admin.mts
# People moves (lib/people/moves.ts, RN_PEOPLE_MOVES=1): who a member worked with at their own seats (with overlap), moves from their connections file, team pages and Google contacts, the people-move signal for that member alone shown outside the ideal client and tagged, the "Someone you worked with works here now" warm path, California names hidden, a team page's leavers kept only with the switch on, counts-only logs. In process, made-up people, no network.
run people-moves npx tsx scripts/test-people-moves.mts
run seniority npx tsx scripts/test-seniority.mts
run digest npx tsx scripts/test-digest.ts
# The look of every email Merlin sends (scripts/test-mail-look.mts over scripts/mail-gallery.mts): size, one lime button, the text part, the
# preview line, banned words, the way to stop it, contrast in light and dark, no picture needed, tables only. Sends nothing.
run mail-look npx tsx scripts/test-mail-look.mts
# The studio pass (docs/design-system.md): every email in the new frame (the lockup and its Fractions strip on pine, never the photo banner, one pine button, dark mode), the header strips and the link preview at their sizes, monogram tiles in brand tints only, the system's components (Chip, Stat, EmptyState, PageHead, Logo, WonMoment) and where WonMoment lives, the loading shell with the lockup (over HTTP).
serve studio npx tsx scripts/test-studio.mts
run messages npx tsx scripts/test-messages.mjs
# Messages in the new look (app/post/messages, lib/messagesDraft.ts, lib/messagesAi.ts, app/api/messages): kinds, filters and words, Draft with Merlin from a template in the member's voice, Merlin's AI behind its switch, Close and its own agreement, the route, purge and the export. In process, on a made-up seed.
run messages2 npx tsx scripts/test-messages2.mts
run chat npx tsx scripts/test-chat.mts
# Alerts in Slack and webhooks (lib/notify), with fetch and name lookups replaced: nothing leaves the machine.
run notify npx tsx scripts/test-notify.mts
# The radar (lib/radar; FEATURE_NAME to members): each signal, the profile and before-function matching, never twice, every signal for every member with nothing locked named, links to the day's companies, the day's view and its 2-credit unlock, instant for Pro, no nothing-days, opt-out and unsubscribe, Slack and email, follow-ups due from Your pipeline (above the companies, a day with only follow-ups still emails once, nothing locked or from Google named). Fetch replaced: nothing leaves the machine.
run radar npx tsx scripts/test-radar.mts
# Crystal Ball's ranges (lib/radar radarView with &range=): Today, Last 7 days, Last 30 days, each company once at its latest day, most likely first; the default (Last 30 days, owner audit 2026-12-03); an email's day link opens that day alone, one past the keep the default range; "new" counted as before; the trial names only what it opened, Free one a day across 30 days, the server's check; the 31-day keep and the state's cost. In process, billing live with made-up Stripe settings.
run radar-ranges npx tsx scripts/test-radar-ranges.mts
# Daily coverage and the signal matrix (lib/radar/coverage.ts, lib/radar/matrix.ts, docs/signal-matrix.md): every function counted, members with no function, Other or no ideal client not ready; high, building and warming tiers (a standing state never high intent); the day as the run makes it (sent before today not counted again, sent today still is, the cap); the counts add up; pure and read-only; the matrix's sources permitted and no licensed dataset; the gap ranking; the audit script prints counts only and writes nothing. In process, on a made-up seed.
run signal-coverage npx tsx scripts/test-signal-coverage.mts
run signals-wave1 npx tsx scripts/test-signals-wave1.mts
run first-claims npx tsx scripts/test-first-claims.mts
run pick-order npx tsx scripts/test-pick-order.mts
# What was written this hour shows this hour (lib/radar/signals.ts hourEnd): each kind written half past the hour is in the hour's pass, dated as at that moment; dated in the next hour, it waits for it.
run signals-now npx tsx scripts/test-signals-now.mts
# Today before the table (GET ?today=1, lib/today.ts): the view's own Me, Crystal Ball's top 4, today's moves with records exactly as the table builds them (its locks with them), under 20 KB, the "Since Tuesday" counts. In process.
run today npx tsx scripts/test-today.mts
# Your three moves today (lib/moves.ts, lib/movesView.ts), the drafted note, the writing voice (lib/voice.ts, save_my_voice, my_voice, todays_moves) and Home's one-time Pro welcome: which three and in what order (someone you know, a seat holder or an open role, nothing), each plan, Google on, off and not connected, a move's record and person the member's own table's and network's, Done and Snooze (the next best, 7 days, the month's count, Undo, others untouched), every note template in every voice never with a locked name, a rate or another member's data, mail links with an address only when the member has it, what a voice refuses, todays_moves the same as Home, ?today=1 under its size, the welcome once. In process, billing live with made-up Stripe settings, fetch replaced.
run moves npx tsx scripts/test-moves.mts
# Crystal Ball and Today together (scripts/test-cb-today.mts, owner 2026-12-16): one ranking, so the top of Crystal Ball is Today's moves in the same order on every plan; Free's first move opens free in full and moves 2 and 3 are described, never named, each with its unlock; Free's list is its top 10, described; Gmail moves the pipeline on Pro and the trial only, with the line on Free; no "Crystal Ball company a day" wording left. In process, billing live with made-up Stripe settings, fetch replaced.
run cb-today npx tsx scripts/test-cb-today.mts
# Blind confirms (scripts/test-blind-confirm.mts, owner 2026-12-16): confirming earns only before the member can see the value. Unlock then confirm earns 0; an email or phone the member sees (bought, Pro, proven) is never confirmed; "Have their email?" earns 1 on a match and shows it, a miss earns 0, shows nothing and is saved for an admin; 3 tries a person a day; a fact paid for with a company unlock earns 0 on Confirm. In process, billing live with made-up Stripe settings, fetch replaced.
run blind-confirm npx tsx scripts/test-blind-confirm.mts
# Home's Late card (scripts/test-late-card.mts, owner 2026-12-16): They replied, Not yet, Done and Hide this on each row, Clear all with Undo, hidden rows kept on the server per deal and move (still hidden after a reload, back on a new move), my_pipeline leaving them out, and the standard card's padding and headline. In process.
run late-card npx tsx scripts/test-late-card.mts
# Your pipeline (lib/pipeline.ts, lib/pipelineActions.ts, lib/pipelineNote.ts): Merlin moves each deal by itself (a note used or Mark as sent, Merlin messages and invites, replies on Merlin, Gmail headers and calendar attendees from a fake Google, the proposal hook, a seat added), Went quiet, corrections, Lost and Not now, follow-ups due in business days with their words, Won and Add it as your seat (credits as usual), intros credited on the win, privacy (another member, the shared table, the export, the connector, never a title, subject or text), my_pipeline and update_pipeline, outcomeStats, and deleting what came from Google (Disconnect and delete everything, access removed at Google kept 29 days and deleted at 30). In process, a fake Google on 127.0.0.1.
run pipeline npx tsx scripts/test-pipeline.mts
# Pipeline in the new look (app/post/pipeline, lib/pipeline.ts value and pitch, lib/pipelineActions.ts papersFor): a deal's value a month and the seat pitched as the member typed them (never a guess), Add a deal, the value on the card, a deal's proposal or contract (their own only), the board's words, filters, sorts and totals, the two Example cards never counted. In process.
run pipeline2 npx tsx scripts/test-pipeline2.mts
# A deal's one next step (lib/dealNext.ts): every stage and every page that names it, one deal walked through all of them.
run deal-next npx tsx scripts/test-deal-next.mts
# The new Pipeline's rules and actions (scripts/test-pipe2.mts, RN_PIPE2, owner 2026-12-24): Today as one ranked list with 0, 1, 40 and 500 deals and every word on it; a start month that passed, alone and four together; the board, Closed and a deal's own page; the days and months to pick (month ends, time zones); what a proposal adds to the money engine; the switch off, nothing new; a price, a win, a call, a reminder, people, notes, closing, clearing and "Already did it", each with Undo; every stage to every stage; two tabs; a reminder on a deal that has since closed; a check-back on a company put in again; nothing of it in the connector or for another member. In process, on a clock of its own.
run pipe2 npx tsx scripts/test-pipe2.mts
# The new Pipeline switched off (scripts/test-pipe2-off.mts): what a member reads is what the release before it said, word for word, but for the kinds named one by one in that file. 1,200 made-up deals on every page that speaks of a deal, 510 taps with Undo, the rules that move a deal by themselves, ways to type a price; beside what that release says (scripts/fixtures/pipe2-off.json). Anything else fails in one sentence: the page, the deal, the kind it looks like, both texts. In process, on a clock that stands still.
run pipe2-off npx tsx scripts/test-pipe2-off.mts
# The new Pipeline in a real browser at 390 and 1280 (scripts/test-pipe2-pages.mts, RN_PIPE2=1, a build): the approved screens word for word (Today, the board, one deal, a call logged, a reminder, lost), what a proposal is asked, a month that passed alone and four together, a win, Closed and Reopen, Back one step at a time, 500 deals, none, a locked one, two tabs, and a member whose day is not the server's; on every screen, nothing wider than the page, words that fit their buttons, big taps, short cards. On its own made-up companies (scripts/pipe2World.mts).
run pipe2-pages env PIPE2_PORT="$PORT" npx tsx scripts/test-pipe2-pages.mts
# The money engine (scripts/test-money.mts, lib/money.ts): what each client pays, month by month, from the terms they signed. A month is Committed once the client's last day to opt out of it has passed; the owner's approved figures come out to the dollar; month ends, leap years, renewals, early exits, price steps, time off, hourly minimums and one-time projects; a proposal counts from the month work starts, moves to this month when that passes, and takes the place of what a current client pays; the goal, the gap after it and the headline; growth; forty clients and nonsense entries. In process.
run money npx tsx scripts/test-money.mts
# Clients from their SOW (scripts/test-money-sow.mts, RN_MONEY_SOW, lib/moneySow): 17 made-up SOWs, each built as a real PDF and a real Word file, read by Merlin's rules alone and with a second reader, every line and every question right and every line's words found in the file; lies (a price, a day, a client or a quote that isn't there, "net 30" as notice, a file that gives orders) become questions; one yes before anything is sent, no and signed out, the same file twice, an answer that is slow, broken, cut, refused or down; the month's readings for one member and for everyone and the hidden cost cap; every file that can't be read, with its words; nothing kept of a file but its terms, not on disk, in the log, in the export or for another member, drafts gone after 14 days and with the account; "Looks right" makes the client; the connector's add_my_clients (drafts only, on Free, each value in its own sentence); the Privacy Policy and Where your data goes; the switch off, nothing at all. In process, with a pretend Anthropic.
run money-sow npx tsx scripts/test-money-sow.mts
# A member's file is read in a process of its own (scripts/test-apart.mts, lib/apart): ten made-up files under 100 KB that held Merlin for minutes are read, refused or stopped after 10 seconds while the server's own thread never stands still for a second; one at a time, members in turn, a fresh process after one is stopped, none of the server's settings in it; the same answers and errors as reading here; the one file the build makes for it reads an SOW. In process.
run apart npx tsx scripts/test-apart.mts
# Money's record and its route (scripts/test-money-store.mts, lib/moneyStore.ts, app/api/money, RN_MONEY on top of RN_PIPE2, owner 2026-12-24): the approved case typed in comes to every number of the approved pictures; every tap says what it did, shows it at once and has an Undo that puts the record and the Pipeline back exactly; a deal signed, said yes, taken back and won again; the member's own seats and won deals asked about once; a locked company never named or hinted at; saves at the same moment all kept and a tap sent twice done once; what can't be read refused in one plain sentence with nothing written (600 requests of anything at all); 300 made-up books counted a second way, a calendar day at a time; every line's grammar at one and many; nobody else, not admin, the download, the connector or the log, ever has it, and a closed account takes it along; the switch off changes nothing; 40 clients and 500 deals in milliseconds
run money-store npx tsx scripts/test-money-store.mts
# Every way a proposal can pay (scripts/test-deal-shapes.mts, lib/dealMore.ts, owner 2026-12-29): fourteen kinds of deal, from a 1 month trial to pay by the hour, the day or the quarter, exact days, several payments and a price that changes. Each is said on the proposal, read again, on the chart, in Best case and the gap, won and undone, against months worked out by hand; hours or days nobody gave are never guessed; 0 months, a last day before the first and a new price after the end are refused in words; clients saved before keep how they count
run deal-shapes npx tsx scripts/test-deal-shapes.mts
# Money's screens in a real browser at 390 and 1280 (scripts/test-money-ui.mts, RN_MONEY=1, a build): every kind of member (one client, forty, long names, no goal, everything signed, everything over, only proposals) on Money, 12 months and one client, every number and sentence the engine's own; a client added by hand, from an SOW, through Claude or ChatGPT; a goal, a new price, a pause, a renewal and its note, a last day changed after the fact and "They are staying"; a deal signed on the board; 24 opt-outs on one card; a month that passed once and twice; the chart by keyboard; Undo, Back, a slow answer and one that never comes; on every screen nothing wider than the page, words that fit and can be read, big taps, short cards. On its own made-up members and days (scripts/moneyWorlds.mts).
run money-ui env MONEYUI_PORT="$PORT" npx tsx scripts/test-money-ui.mts
# Deals and Money in the look of Dec 28, 2026 (scripts/test-bi.mts, RN_BI on top of RN_PIPE2 and RN_MONEY, lib/moneyAim.ts, lib/pipeBi.ts): the first short month that can still be filled in time and the day to start looking, never one that has passed; months covered, signed and short over the next 12 months, no month over the goal hiding one under it; what could change the plan; the strip of stages, the open deals that need the member first, what was won, lost (soonest to try again first) and went quiet. Then a real browser at 1440, 1280 and 390: every number of the chart as text and by keyboard, a client, a month, the goal, a reminder, a deal signed and lost and opened again, the first visit typed step by step, left and come back to, once only; every edge (nobody, no goal, one, forty, long names, a goal never reached, always reached, a project only, by the hour, past clients, no price); nothing wider than the page; no Money figure without RN_MONEY; the switch off, today's pages. On its own made-up members (scripts/biWorld.mts).
run bi env BI_PORT="$PORT" npx tsx scripts/test-bi.mts
# Companies in Money and in Deals (scripts/test-money-names.mts, owner, Dec 30, 2026), in a real browser at 390, 1280 and 1440: "+ Add a deal" beside "+ Add a client" with one lime button; a deal added there is in Money's table, one at an earlier stage says where it is; companies found with their logo and website as they are typed; Their website for a new name, which can be left empty; "Add website" on a row; a name opens its company and Back is the same place; Change company on a client and a deal, with Undo and the one already on the list; one look for every Add on Company facts; and the top search.
run money-names env MN_PORT="$PORT" npx tsx scripts/test-money-names.mts
# "Build it with Claude or ChatGPT" on Money's first step (scripts/test-money-build.mts, RN_MONEY_BUILD on top of RN_PIPE2, RN_MONEY and RN_BI, lib/moneyBuild.ts, lib/moneyTold.ts, the connector's draft_my_clients): a client the member's own app sends is a draft, in no total, chart, headline or company on Merlin before Keep; a part that can't be read is said back; one client twice is one draft; private to the member, in no log, export or other member's page, deleted with the account; its words never ask an app to look anywhere; off, no tool, answer or row, and with "owner" the owner's alone. Then the built app at 1440 and 390: the words to say, the rows to check, Keep, Keep both, Undo, Remove all.
run money-build env BUILD_PORT="$PORT" npx tsx scripts/test-money-build.mts
# The new Pipeline and Money for the owner's account first (scripts/test-owner-first.mts, lib/ownerFirst.ts, RN_PIPE2, RN_MONEY and RN_BI set to "owner"): the owner alone has them, on their own pages; no link, cookie or header, no other admin and no "See what members see"; Home, the bell, companies' records, the connector and the morning email are as with the switches off, to the letter; changes queued together each go by their own member's rules; owner, off and owner again loses nothing; a made-up Google Calendar with a call booked, moved, cancelled, with nobody from the pipeline, and read in Tokyo. The last part needs a build.
run owner-first env OWNER_PAGES=1 OWNER_PORT="$PORT" npx tsx scripts/test-owner-first.mts
# A test member the owner makes, in a real browser (scripts/test-testmember-pages.mts, a build): with every switch at "owner", through set-up, Home, Pipeline's start page, a deal, the board, Money's start page and a client; one on Free too; another admin's test member has today's, and the owner's own deals and clients are untouched.
run testmember-pages env TESTMEMBER_PORT="$PORT" npx tsx scripts/test-testmember-pages.mts
# What a member types into Money (scripts/test-money-typed.mts, lib/moneyTyped.ts): some 370 plain ways to write an amount, hours, notice, a term, a day or a name, each read as it was meant or asked for in words; odd shapes and 80,000 letters of anything never break it or hold it up; the thousandth agreement is the last. In process.
run money-typed npx tsx scripts/test-money-typed.mts
# Taps on Money, one after another, with every sum worked out by hand (scripts/test-money-taps.mts, lib/moneyBook.ts): a client who leaves, comes back, or was gone all along, changed long after the fact; an agreement's form opened and saved changes nothing; renewals, new prices, pauses and the goal; growth; opt-out days to the day; the cards; the note's choices. In process.
run money-taps npx tsx scripts/test-money-taps.mts
# Money and everything around it (scripts/test-money-around.mts): whom a note greets and whose voice it has; no reported rate, inner id or mark goes out with the page; Undo never wipes a newer change on the deal; fifteen other places, Peers, the assistant and Admin among them, are the same to the letter with a member's Money and without it; nothing in the server's log; one busy member never makes another wait, and an endless body is refused early. In process, on a made-up seed.
run money-around npx tsx scripts/test-money-around.mts
# Money over 14 months (scripts/test-money-year.mts): eight made-up fractionals on a clock that moves day by day, with clients who leave, renew, pause, change price or are forgotten, pay by the hour, quarter and year, and proposals that slip: no month's total moves without a tap or a day that explains it, and each month comes to what was worked out by hand. In process.
run money-year npx tsx scripts/test-money-year.mts
# The terms a contract can have beside a plain retainer (scripts/test-money-terms.mts): project payments on their days, a share of revenue in the forecast only, one opt-out day, hours by the week or the job and hours not known yet, another first payment, hours the client may cut, and a note; ten made-up contracts month by month, each typed as the form sends it, and the plain ones counted as before.
run money-terms npx tsx scripts/test-money-terms.mts
# The owner audit 2026-12-03, the first move (scripts/test-audit-firstmove.mts): no email on file offers Find them on LinkedIn (the note copied, a search in a new tab) and Add their email for a credit, nothing sent; Mark as sent or a note used puts the company in the pipeline at Sent; Default voice until one is set; "Add it, earn 1 credit" and How credits work; company names shown as the brand, capitalised, the stored name kept; 1 person; 2025 for a seat from 2025 to 2025. In process, on a made-up seed.
run audit-firstmove npx tsx scripts/test-audit-firstmove.mts
# The warm note (scripts/test-warmnote.mts, owner 2026-12-13): the source line names the exact source (LinkedIn connections, contacts file, Google contacts, Gmail, Calendar, messages on Merlin); an email the member already has (their Google metadata, addresses only) before "No email yet", never a guess between two; with none, one line saying why and the options in order (find the email with its cost, Enrich with Clay once connected, Copy note, their LinkedIn as a real button); the note warm from facts on file only (when they connected, where each was then only when the dates overlap, the card's signal, the member's work and recent work, a soft ask), clauses dropped when their facts are missing; nothing invented; the copy rules. In process, on a made-up seed.
run warmnote npx tsx scripts/test-warmnote.mts
# The outreach note engine (scripts/test-outreach-story.mts, owner 2026-12-14 and 2026-12-15, lib/outreachStory.ts): never refuses a note; the ladder, richest first (a matching case or past seat, any past seat in the function, the hiring signal alone, the plainest facts), each rung a little less personal, with "Add a past seat" offered below rung 1 and never a Coming soon page; under 110 words; banned phrases ("came up for me", "I noticed", "just checking in", "bumping", "touch base") and data sources never in a note; each sentence cites a fact on file; no invented number; the recipient by role; no pronouns; follow-ups that add one new thing or none; a locked company never named (the one gate left). Pure, made-up facts.
run outreach-story npx tsx scripts/test-outreach-story.mts
# A drafted note never has more sentences than the member's voice says (scripts/test-voice-length.mts): every kind of note, every tone, 1,008 voices each. Pure.
run voice-length npx tsx scripts/test-voice-length.mts
# Phase 0, Trust (scripts/test-trust.mts, owner 2026-12-15 "Automate it, or don't ask for it"): a note for every member through the app's drafter; Home says "Your note is drafted" only when the drafter returns a body, else the gate's one fix; never a move at a deal marked Lost or Not now (whatever its age) or a lead passed to a peer; late next moves above the first move, and Pipeline's late strip by days late then value; no revenue figure on Home; Pipeline's money totals only engagements still going (Won terms' start plus months). Pure, made-up facts.
run trust npx tsx scripts/test-trust.mts
# The relationship map (scripts/test-relmap.mts, owner 2026-12-13): the strength chip from real signals only (a warm tie with a band from dated meetings, emails or messages is Strong; a real tie with no recent date Familiar; never met or a cold note Unverified); the evidence lines with their source and recency from dates on file, dropped when none; a locked person never named; the cooldown only for an ask still waiting under a week; ONE primary button wired to the warm note drafter; Other people to reach and Who do you want to reach? never naming a locked company or person; Requests and its empty state; Map and Compare, Top path only, Best path and the legend on Warm Paths and the company page; no new server read; the copy rules, 44px taps and the phone layout. In process.
run relmap npx tsx scripts/test-relmap.mts
# The features audit fixes: own client never a first move, the company field on file, set-up seats pending, one warm count, one pipeline verb.
run featfix npx tsx scripts/test-featfix.mts
# The a100 onboarding fixes (scripts/test-onbfix.mts): one company never two, no credits for typed names, every function and "Pick up to 3", Home's first move never an own client and honest at the trial cap, one Getting started, the sign-in code box. In process.
run onbfix npx tsx scripts/test-onbfix.mts
# The tester's phone round of 2026-12-12 (scripts/test-onb-home.mts), in Chromium on its own server and a made-up seed with email on: set-up ends on Home at 390 and 1440 wide (the steps by hand and "Looks right"), a refused save says why by the button and the next try opens Home, a refused first view finishes without it; Contracts step 3 on a phone draws the pages with small fields on screen, never piled; a toast closes with its X and goes on another page; "Your circle" said once; Settings draws before the whole table.
run onbhome env ONBHOME_PORT="$PORT" npx tsx scripts/test-onb-home.mts
# The table's first page before the full view (GET ?first=1, lib/firstPage.ts, app/post/place.ts): each company exactly the full view's record (a member with unlocks, one without, no profile, an admin), only the first 50 rows' companies, the same first rows in the same order on the page, the whole table's counts. In process.
run first npx tsx scripts/test-first.mts
# No dataset totals, owner decision 2026-12-13 (scripts/test-nototals.mts, lib/countRules.ts scopedCount, lib/table.ts sealStats): the member's view, ?first=1, Companies' paged answer and the connector's search_companies, list_open_roles and my_account carry no count of the whole of Merlin when nothing is filtered, and say their own count once a filter is on; an admin keeps the stats; the nav, Seats, Hiring now, Fractionals, Home and the landing pages never say "N of TOTAL". In process, on a made-up seed.
run nototals npx tsx scripts/test-nototals.mts
# Connect, owner request 2026-12-13 (scripts/test-connect.mts, app/post/ConnectInvite.tsx, lib/connectCore.ts, lib/grow.ts, lib/growMail.ts connectEmail): a Connect button in place of "Not on Merlin" in every look, on any seat (not only seat scans) and at a company still locked to the member; none and no label outside the US, in California, after Remove my name or "Don't invite me again"; the email from an address Merlin holds, the member's own contacts, or one the member types (kept as theirs, never in the exchange); who it's from, the note, why, Find your way in, Don't invite me again with List-Unsubscribe; Connection pending, Send again after 24 hours, 3 in all; a join through the link connects both ways, "Connected" and the notification. In process, on a made-up seed.
run connect npx tsx scripts/test-connect.mts
# A member's first visit in a browser (middleware.ts, app/Root.tsx): the page says a sign-in cookie is there (rn_in=1), the same page byte for byte and no cookie signed out; Home's first screen for a member and an admin is Today's small answer with the whole table's own records; a cookie that is nobody's gets the signed-out view from ?first=1 itself; the whole table unchanged.
serve firstvisit npx tsx scripts/test-firstvisit.mts
# The same person on two records at one company (lib/table.ts samePersonHeld): paying for one record's name and title opens the other's for that member alone, at no charge; a different name, or the same name at another company, stays locked; contact details come over only when identical; the first page, Today's patch and the connector agree. In process.
run same-person npx tsx scripts/test-same-person.mts
# Opening companies from Crystal Ball, billing live (lib/table.ts crystalOf, the unlock's from "crystal", lib/radar crystalCompanyIds): Trial and Pro open any Crystal Ball company for 0 credits (theirs, ledger why crystal, the free company of the day kept), people still 1; outside it 2 as before; a company not in theirs refused; Free names nothing there and opens one a UTC day with everything on it (contact details and seat holders), then refused, then again the next day; nothing for Free outside it; a fully known company doesn't use it; another member untouched; the connector's quotes, ?first=1 and ?today=1, the Slack and email words. In process.
run crystal npx tsx scripts/test-crystal.mts
# Crystal Ball in the new look (lib/radar/tune.ts, out.ts, app/post/crystal): tuning by signal group (Profile.radarTune) and that nobody untuned changes, Why not (left out by you, kept off the email by Merlin), each signal's date, window and weight, the page's words. In process.
run crystal-ball npx tsx scripts/test-crystal-ball.mts
# The owner's Crystal Ball beta notes (scripts/test-crystal-icp.mts): every ideal client and function has its own companies at once (kept deliveries judged again), Act now a part of All, nothing locked on the trial (the daily cap said plainly), Act now's buttons answer at once, the plain words (Fits your ideal client, Enrich +1, Still true as of, Strong / Building / Early, the tabs), Home's trial card, and one logo component on every surface (a busy logo server asked again). In process, on a made-up seed.
run crystal-icp npx tsx scripts/test-crystal-icp.mts
# Business model and sales motion in the ideal client (owner beta, scripts/test-icp-sells.mts): Any changes nothing, a B2C-only pick leaves out known B2B companies and keeps the unknown ones (Crystal Ball, the app's fit, the shared rule), onboarding asks both in plain words and saves them, and the fit names the facts that matched. In process, on a made-up seed.
run icp-sells npx tsx scripts/test-icp-sells.mts
# The owner's first-time-user audit of Crystal Ball (scripts/test-crystal-audit.mts, 2026-12-03): opens on the last 30 days, ranges and Home filter by the day each signal happened, strength by age (Strong for 30 days), no raise under $1M as a signal, no dot drawn outside its timeline, 20 cards then Show more, the company page's Need from Crystal Ball's row, fit out of every criterion asked. In process, on a made-up seed.
run crystal-audit npx tsx scripts/test-crystal-audit.mts
# Crystal Ball's ranking by age (scripts/test-crystal-rank.mts, owner 2026-12-11: the same companies on top every day): every signal ages from its own day, else the day Merlin first saw it (RadarState.seen), else it is old; an undated old signal sinks below a dated one of the same strength and is never High; New (first seen in the last 7 days) ranks first in its strength and says so; the daily run notes first days. In process, on a made-up seed.
run crystal-rank npx tsx scripts/test-crystal-rank.mts
# The match lists (scripts/test-matches.mts, owner audit 2026-12-07): one row per company and role, full-time jobs only when Type is Full-time, the member's own seats, clients and won deals never a prospect (Crystal Ball, Act now, today's moves, find_clients, Companies, My Network), list values and follow-ups worded cleanly, and earning (+1 credit) and spending (1 credit) marked apart. In process, on a made-up seed.
run matches npx tsx scripts/test-matches.mts
# The owner's Crystal Ball and company record beta notes (scripts/test-crystal-beta.mts, 2026-12-03): the whole card opens the record, every signal chip explains itself (tooltip and legend, its own color, contrast), the Dropbox-style logo on its own asset domain, the warm-paths empty state with its connect button, Who decides here, open roles with their postings, no 404 on the record. In process.
run crystal-beta npx tsx scripts/test-crystal-beta.mts
# The shared table (lib/table.ts memberView): every member's table, admins' included, the same JSON as the table built whole after each kind of action; nothing one member did in another's; a change in everyone's next table; built once per state. In process.
run viewcache npx tsx scripts/test-viewcache.mts
# The table in parts (lib/table.ts viewerView, sharedPart, adminBlock; scripts/test-viewparts.mts): an admin's and a Pro member's table from their kept records, the same JSON as the table built whole (packed for the wire too) after each kind of action and 60 random ones; a save by a background job (the About job, the schedule, a sign-in) building no table whole; builds in slices while saves land; Pilot metrics counted once per state; nothing one member did in another's. In process, billing on with made-up keys.
run viewparts npx tsx scripts/test-viewparts.mts
# An admin's table from shared records (lib/table.ts partsFor, ADMIN_PARTS; scripts/test-admin-table.mts): admins on every plan, as admins and looking as a member, get the table built whole for them, whoever asked first and after 90 random things; nothing made for an admin reaches a member, and no locked name; Pilot metrics (GET /api/admin/metrics) answer admins alone, and no packed table carries them. In process, billing on with made-up keys.
run admin-table npx tsx scripts/test-admin-table.mts
# Work given back in steps (lib/stepping.ts; scripts/test-stepped.mts): every page of five members, asked for all at once with the thread given back at every chance, is the page worked out in one go, before and after a follow, a fact and a hidden name. In process, two servers' worth, a made-up world.
run stepped npx tsx scripts/test-stepped.mts
# An admin looking as a member (lib/table.ts asPlain, perform; scripts/test-as-member.mts): admin-only actions refuse in one plain line and change nothing, a fix is a member's fix, prices and locks are that plan's, their own unlocks, follows and saves work, and the normal admin view is as before. In process, billing on with made-up keys.
run as-member npx tsx scripts/test-as-member.mts
# Who sees an email or a phone somebody found or paid for (lib/table.ts cellOf, fullView; scripts/test-whosees.mts): made-up members each own addresses nobody else does, and every viewer (admin, seen as a member, Pro, Close, trial, ended trial, never on one, signed out) asks the table, company page, search, connector, Clay, Home, Slack and the export, and every email Merlin sends is built and read (subject, text, HTML); nobody is sent another member's, a locked company never shows one the finder found, and the table as kept is the one built whole for every view.
run whosees npx tsx scripts/test-whosees.mts
# How late a member may see a change (lib/fresh.ts, scripts/test-fresh.mts): every part that gates privacy or money (a plan, an unlock, a credit, a block, a conversation, a hidden name or an opt-out, where a company or seat holder is, a row taken away) reaches the members it touches, or everyone, at once; a quiet change by somebody else (a follow, a person added) is served for under 3 seconds and never after; never once the member changed something; Warm paths and a way in carried across a change they don't read are the ones worked out anew. In process, on a made-up world.
run fresh npx tsx scripts/test-fresh.mts
# Right after an import (scripts/test-import-ready.mts, 2026-12-22): a member's 3,000 connections are matched in slices, once, before Home asks; the ways in are the same as worked out at once. In process.
run import-ready npx tsx scripts/test-import-ready.mts
# Automatic jobs (lib/schedule.ts, lib/scheduler.ts, lib/jobs.ts, app/api/table/jobs, instrumentation.ts): each cadence's due and next run across day and week boundaries, env switches that keep a job off, a running job never started twice, cadence changes admin-only and checked, the timer never during a build or on a test server. In process, homepage reads replaced.
run schedule npx tsx scripts/test-schedule.mts
# The background worker (lib/worker, scripts/start.mjs, RN_WORKER=1): which process runs which job, the spend brakes at 70, 85, 95 and 100 percent, the tier scheduler's clocks and order, run records; then web and worker started together on a made-up seed: the worker runs the About job and the web process has the result within the bound, members' writes and the worker's results sent at once all land on the disk, a call left in the outbox is sent at the next start, and with the switch off the web process runs the job itself. Needs a build (uses PORT and PORT+1).
run worker env WORKER_PORT="$PORT" npx tsx scripts/test-worker.mts
# Whoever reads the log goes away (scripts/test-log-pipe.mts, lib/logPipe.ts, scripts/start.mjs): the web process and the worker still answer, stay calm and stop when asked.
run log-pipe env LOG_PIPE_PORT="$PORT" npx tsx scripts/test-log-pipe.mts
# The website finder (lib/websites): the candidate domains a name gives, never a private or loopback address (DNS that lies, redirects to one), parked, for-sale, directory and social pages and redirects to another brand turned down, the acceptance rules and their confidence, a country that conflicts, never overwriting a website or LinkedIn page, the 60-day retry, a dry run that writes nothing, the admin's finds and Undo, nothing of it in a member's table, the schedule's default and RN_WEBSITES. A fake DNS and HTTP layer and a server on 127.0.0.1; nothing leaves the machine.
run websites npx tsx scripts/test-websites.mts
# Crystal Ball's likelihood and timing (lib/radar/predict.ts): the rules by stage and ownership, the unknown-type blend, the Beta update, the timing curve, the ranking, Low off the email, the new seat and company facts (who introduced you stays the seat holder's), first sales hires and departed leaders. In process, fetch replaced.
run predict npx tsx scripts/test-predict.mts
# The back-test's pure helpers (lib/radar/backtest.ts): what was knowable at a past cutoff, what counts as a hit after it, rates, lifts and intervals. Pure: no seed. The back-test itself (scripts/analysis/cb-backtest.mts) needs the private seed and is run by hand.
run backtest npx tsx scripts/test-backtest.mts
# Recently hired (lib/hired.ts): the filter, its counts and sort, the address and saved views, the weekly email's line, the post in Slack and the connector's params, on a made-up seed with fetch replaced.
run hired npx tsx scripts/test-hired.mts
# Hiring now (app/post/hiring, redesign Dec 21, 2026): its place in the registry and old addresses, the ask, the words (a locked company described), quick filters and sorts, Save as alert down to the weekly email's matcher, the Back cache, and the page's source (placeholders, Try again, the drawer's buttons, never LinkedIn). Pure.
run hiring npx tsx scripts/test-hiring.mts
# Hiring now's server paging (lib/hiringNow.ts, GET /api/hiring) on the made-up world: the pages joined equal today's full list for every ask (search, functions, the six sorts, the quick filters), exact counts, nothing locked in a Free member's JSON, the drawer's one-company read, and no whole-table build. In process.
run hiring-paged npx tsx scripts/test-hiring-paged.mts
# Hiring now in a real browser at 390 and 1280 for Free, trial and Pro (the built app): placeholders only while loading, the counts, the function sheet, quick filters and Save as alert, the drawer and its buttons, Draft outreach, no results, Back restoring the page and its scroll, the error card, never "Loading" or "couldn't".
run hiring-browser env HIRE_PORT="$PORT" npx tsx scripts/test-hiring-browser.mts
# A switch, a check mark or a choice shows the tap at once and saves behind it (app/ui/instant.ts): the order of saves, the last tap wins, a refusal goes back, then a real browser at 390 and 1280 with every save held for 3 seconds: Settings and a deal's stage change in under 100 ms, quick taps, no connection, a second tab.
run fast-switch env FAST_PORT="$PORT" npx tsx scripts/test-fast-switch.mts
# Fewer names for the pod, then Sign out at once, with a server that takes 3 seconds (the built app, a real browser at 390 and 1280): "Just show how many" while names show, and "Turn names off". Read as the pod-mate reads it, the names are off on the server afterwards.
run pod-signout env PODOUT_PORT="$PORT" npx tsx scripts/test-pod-signout.mts
# Connect Google's pop-up, "Your pods can see these people's names." switched off (the built app, a real browser at 390 and 1280, a made-up Google): it stays off through Google and back with nothing, a reload, another button and the first session, never for the next person, and a no the server knows starts it off.
run google-no env GNO_PORT="$PORT" npx tsx scripts/test-google-no.mts
# About texts from company websites (lib/about): extraction, the fetch safety rules and storage, against a mock server on $PORT. Nothing leaves the machine.
run about env ABOUT_PORT="$PORT" npx tsx scripts/test-about.mts
# How a company sells, from its own website (lib/about/sells.ts, in the daily About read): each rule on made-up pages (who it sells to, customer size, business model, motion), the synonyms, the cap of three, the pages read and robots.txt, system facts a member's own answer replaces, nobody earns, nothing written with the switch off, Pilot metrics. A mock server on $PORT.
run sells env SELLS_PORT="$PORT" npx tsx scripts/test-sells.mts
# The second reader of how a company sells (lib/sells2, RN_SELLS2): what leaves the server (no person, member or record id), the sentence behind each value found on the page, every way an answer fails, pages that try to steer it, a member's own fact, the cap, the month's brake, stops and lost sends, and the test mode, which writes to no company. A made-up reader on localhost.
run sells2 env SELLS2_PORT="$PORT" npx tsx scripts/test-sells2.mts
# Companies' own news pages (lib/news, RN_NEWS): made-up releases in eight layouts, half of them traps; robots.txt; the second sign each
# function needs; a dry run that stops at 100 and changes nothing; the list only an admin opens, gone after 14 days.
run news env NEWS_PORT="$PORT" npx tsx scripts/test-news.mts
# Merlin's own dated history (lib/past, RN_HISTORY): jobs, seats, the menu, software, prices and dated news, first and last seen, never written over; no name kept; the store
# beside the state, 24 months, the weekly copy; off keeps nothing; Monday's frozen lists and their rules. In process, made-up companies, no network.
run past npx tsx scripts/test-past.mts
# Who leads each function, from company websites (lib/leaders): titles, the pages found, robots.txt, the page cap, same site only, no names where the HQ isn't in the United States, the record's line, "No fractional Sales yet" and its ranking, the connector, Pilot metrics, RN_LEADERS off. A mock server on $PORT; nothing leaves the machine.
run leaders env LEADERS_PORT="$PORT" npx tsx scripts/test-leaders.mts
# Every company the nightly readers read is kept (scripts/test-reads-kept.mts): 90 made-up sites answer after different waits, twelve at a time, so every save of 20 has reads still on their way. About and leaders both: none lost, none left uncounted. In process.
run reads-kept npx tsx scripts/test-reads-kept.mts
# The leaders named from a company's website as decision makers: the CEO and each function's leader, nobody below, US companies only, Remove my name on every later read, a member's own choice, 1 credit for name and title then 1 for the email, merged with a member-added person, the likely email (2 or more emails on one pattern, never verified), the connector, Pilot metrics. A mock server on $PORT.
run leaders-names env LEADERS_PORT="$PORT" npx tsx scripts/test-leaders-names.mts
# Remove my name where the person and the page write the name differently (Dec 25, 2026): a title, a degree or "Jr." on one side only, or on the page later, on every place a name stands (leaders, seats, prospects, suggested people, people moves, Clay, members out of view), nobody else touched; a removal already on file holds the same way; what came back before comes off at the next start, once, with refunds and one line with a count. Made-up names, no network.
run nameoff npx tsx scripts/test-nameoff.mts
# Who leads a function, read honestly (owner, Dec 17, 2026): a site builder's leadership page past 512 KB read in full and its VP of Operations found, a page with nobody readable a miss (never "none"), the addresses and nav links tried, every title phrasing for every function; one read listing nobody says exactly that with its page and day (One read, never "left", never "has no leader"); "Leader left" only from a leader seen on an earlier read of the same page, with both days; old departures and old team reads without evidence left out at compute time; the timeline draws one marker per read, an event apart from a state. A mock server on $PORT and a made-up seed.
run leader-honest env HONEST_PORT="$PORT" npx tsx scripts/test-leader-honest.mts
# Only people are people who decide (live audit, Dec 2026): made-up pages in many shapes (a homepage, product, pricing, customer or blog page makes nobody; a team page gives each person with their own one title), records an older reader left moved aside and never deleted, who decides on a fractional hire, a title naming another company, "their first" role, another company's job boards, "(opens in new tab)" in a name, find_clients led by the ideal client. Made-up data, no network.
run not-people npx tsx scripts/test-not-people.mts
run truth npx tsx scripts/test-truth.mts
# What a company's own pages and its postings already say (RN_SITE_FACTS=1, off by default): where it is, how big, since when, what it raised, who leads there, a posting's pay and week, each with a look-alike that must not be taken; kept behind a member's own words, shown where such facts show, the line of companies to read, a whole night against made-up sites (huge, endless, looping pages), the paid page reader (off) and everything as before with the switch off.
run truth2 env PORT="$PORT" npx tsx scripts/test-truth2.mts
# A new rule of the leaders' reader is no news: the same pages read by the live reader (scripts/fixtures/leaders-live.json) and then by this one make no arrival, departure, move, alert, signal or gap, and give credits back only for who leads nothing there; the same when a release goes back and forward. Made-up pages, no network.
run rule-news npx tsx scripts/test-rule-news.mts
# Companies a scan brings in, and more open roles, each one findable.
run new-companies npx tsx scripts/test-new-companies.mts
run more-roles npx tsx scripts/test-more-roles.mts
run freshten npx tsx scripts/test-fresh-ten.mts
# Who decides when it is the COO: up to 200 people for every function, above that or with no size RevOps and Operations only,
# the same on every page, path, tool and email (lib/decidesTitle.ts cooDecides).
run coo npx tsx scripts/test-coo.mts
# A person's title has no stray comma, dash or bullet at its ends, saved or new, on every page and answer (lib/titleTidy.ts).
run title-tidy npx tsx scripts/test-title-tidy.mts
# Own sites (lib/ownsites, scripts/add-own-sites.mjs): the import (US only, California out, person keys only, counts only), which address is theirs (a name match with first initial forms, nicknames with the last name, their own bio page, obfuscations, a generic inbox only on a one-person site and then invites only: never on a table, the connector or the export, never another domain), robots.txt, the 5-page cap, same site only, the start-up dry run's counts-only log, the switch off and on, 1 credit after the name, Invite to connect and claim outreach, the connector, Remove my name, Undo, the job's row. A mock server on $PORT.
run ownsites env OWNSITES_PORT="$PORT" npx tsx scripts/test-ownsites.mts
# Starter emails (lib/starter): an admin-only run that finds verified work emails, a fake provider, made-up data.
run starter npx tsx scripts/test-starter.mts
# The nightly email search (RN_STARTER_NIGHTLY, lib/starter/night.ts): off by default, after the leaders read, newest leaders first, then older ones, then fractionals; the night's and the month's credits held at a supplier that never answers, over a kill, in two processes and at midnight; never at once with an admin's run; counts only. Made-up suppliers, here and on 127.0.0.1.
run nightly-emails npx tsx scripts/test-nightly-emails.mts
# A fractional's practice email (lib/practiceEmail.ts, owner 2026-12-16): at sign-up and sign-in their own firm's address replaces the email on their own record (tied by a claimed seat, their person key or their LinkedIn profile link, never a name); never a client's domain, free mail or a role mailbox; never unproven; the old value kept for admins, the new one verified; a member who bought the old one sees the new one free; California and opted-out people untouched; idempotent. In process, made-up data.
run practice-email npx tsx scripts/test-practice-email.mts
# The "Claim your {company} seat" pilot (lib/claimMail.ts, lib/claimPilot.ts, owner 2026-12-17): the template's copy rules and subject; never a member, California, outside the United States, opted out, a role mailbox, a client company's domain, anyone the pilot emailed (one per person, the 90-day rule) or a member invited in the last 90 days, or an address at the weekly cap; 50 a day at most; the preview is exactly what is sent and nothing sends without the admin's tap; sent, opened (first-party) and claimed counts; Don't email me again; the link opens the right seat. In process, a fake email API, made-up data.
run claim-mail npx tsx scripts/test-claim-mail.mts
run signin env SIGNIN_PORT="$PORT" npx tsx scripts/test-signin.mjs
# A renewed sign-in link (scripts/test-renewed-link.mts): new hires on a saved list, workflows and "A call ends" run once more with every member's link renewed. Every check of theirs holds, and every link they send signs that member in.
run renewed-link npx tsx scripts/test-renewed-link.mts
# Accessibility on the key screens (landing, sign-in, onboarding, Home, Pipeline, a company page, the plans): labels, names, alt text, visible focus, dialogs that hold focus and close on Escape.
run a11y env A11Y_PORT="$PORT" npx tsx scripts/test-a11y.mts
run model npx tsx scripts/test-model.mts
# Bundles and prices on the server module: Ongoing end months free and refunded once on load, SEAT_SCAN_ROLE_FREE both ways (a copy of lib/ flips it).
run econ npx tsx scripts/test-econ.mts
# Clean company data: HQ country and region, standard industry, employees and revenue values, fractional firms removed, research firmographics, place filters.
run geo npx tsx scripts/test-geo.mts
run bench npx tsx scripts/test-bench.mjs
# The seat scan (scripts/add-seat-scan.mjs) and claiming its seats, on a made-up seed, with its own server.
run seatscan env SEATSCAN_PORT="$PORT" npx tsx scripts/test-seatscan.mts
# Names on found seats (scripts/add-seat-names.mjs, claim-outreach.mjs), Verify, claim links, Remove my name and the switch, on a made-up seed and key, with its own servers.
run names env NAMES_PORT="$PORT" npx tsx scripts/test-names.mts
# Ended seats (scripts/add-past-seats.mjs) and person keys (add-seat-scan.mjs --backfill-holder-keys): the drop rules, year-only dates, status Ended, HMAC ids and keys kept off every view, re-runs, duplicates of current seats, enrichment by match_method, US-only names and the refusal, counts-only output, the firm rule, claiming an ended seat and no hire alert for one; interim seats (--interim) and firm clients (add-firm-clients.mjs): types, labels, services kept out of repeat hirers, staffing firms, countries, the website finder queue; on a made-up seed and key.
run pastseats npx tsx scripts/test-pastseats.mts
run seatspage npx tsx scripts/test-seatspage.mts
# Referral partners: Invite to connect, the claim bonus and the conversation it opens, Message, the Referral partners page and the connector's warm paths, on a made-up seed and key, with its own server.
run partners env PARTNERS_PORT="$PORT" npx tsx scripts/test-partners.mts
# Fractionals (lib/fractionals.ts, lib/fractionalsCore.ts, lib/table.ts personIndex, unlockFractional and activate): one record per fractional (by member, by person key, else the seat), who shows and how, every credit case (no second charge, plans, limits, refunds), invites and activating a profile with its bonuses and cap, Not mine, This isn't me, Remove my name, old claim links, Referral partners' links, the rename, and no person key in any answer. In process, billing live with made-up Stripe settings, fetch replaced.
run fractionals npx tsx scripts/test-fractionals.mts
# Claim a seat, "Are these yours?" (lib/table.ts foundSeatsOf, lib/seatCode.ts, app/post/FoundSeats.tsx): seats on file listed only for the person they are proven to be (the email on file, the emailed link, a code, an admin), nobody's until they claim, every impostor case, two people at once, undo by an admin. In process, email faked.
run seat-claim npx tsx scripts/test-seat-claim.mts
# Profile, privacy and onboarding (lib/memberName.ts, lib/rates.ts parseRate, lib/table.ts foundSeatsOf, displayName, foundSeats): one rule for how a member's name shows to others (directory, seat holders, Peers, Messages, connector, search), one profile per fractional with "Are these yours?" inside the claim rules, the self-serve display name and its guard, one rate reader everywhere a rate is typed, Google turned away (RN_GOOGLE_VERIFIED) with the LinkedIn file and a CSV first, and a new account's starting credits with nothing opened. In process.
run profile npx tsx scripts/test-profile.mts
# Members' pictures (scripts/test-avatars.mts, lib/avatar.ts, lib/picture.ts, lib/pictureCore.ts, app/ui/Avatar.tsx): the Nomad avatars (the same id the same one, brand tones only, hood, face and two eyes and nothing else, contrast, the detail left out below 40px, drawn in code), a headshot upload (type by its bytes, 2 MB, unreadable refused, a 256 WebP square with no metadata, kept on the volume), where it shows (Me, Fractionals, seats; never past a hidden name, the directory choice or a block; the file refused to anyone who may not see it), pick, company logo by own seat only, remove, the hourly limit, nothing sent anywhere. In process, on a made-up seed.
run avatars npx tsx scripts/test-avatars.mts
# Peers (lib/peers.ts, lib/peersCore.ts, lib/mcp/peers.ts): the sections per member and private (the member's own LinkedIn, Google contacts and conversations; complementary functions), pass a lead (the company and its open role's posting open free for the peer alone, the passer's 5 credits on take, 10 a day, a mute from before the feature went (new ones refused), a win counted for the passer in outcomeStats), team up (the shared thread, both pipeline entries, the draft, leaving), circles (formation up to 8, the monthly thread, the shared Crystal Ball view with no locked name or anyone's contacts, admin counts), Home's From your peers, the emails to a fake endpoint and their switch, the connector's tools asking first, the export, ?p=fractionals. In process, on a made-up seed.
run peers npx tsx scripts/test-peers.mts
# PMF F4, invites in context and referred leads (lib/peers.ts peer.refer, peer.linkOff, peer.linkAgain, peer.offerNo, the private page /l/<key>, settleLeadLinks; app/post/company/referOffer.ts): pod mates first, a locked company referred and described (no gift), one capped email to someone not on Merlin with Don't email me again, the 14-day page, Accept and the join (Target, connected, Accepted), the shared 10 a day, Not now resting 30 days, the words. In process, on a made-up seed.
run f4 npx tsx scripts/test-f4.mts
# Search and invite in the Team up and Refer it sheets (lib/peers.ts peerFind, peerInviteTo, peer.invite, the join): members and fractionals not on Merlin yet, ranked and capped at 20; never outside the US, a Californian, a name taken off, someone known only from locked companies, a member out of the directory, or a test account; the invite kept with its company and intent, nothing sent; a join through the member's link, the inviter's alert and the team-up or referral waiting with the note. In process, on a made-up seed.
run teamup npx tsx scripts/test-teamup.mts
# Closing an account (lib/account.ts, lib/table.ts purgeMember): closed at once (signed out, out of Peers, the directory and every list, no email but the restore link), restored by the link or an admin within 30 days, the scheduled delete after 30 days (profile, LinkedIn import, network, messages written, proposals, AI usage, saved views), facts kept with no attribution, the legal pages and the data page. In process, on a made-up seed.
run closure npx tsx scripts/test-closure.mts
# Test members (lib/testMembers.ts, app/api/admin/test-members): admins only (403 for members and for "See it as a member"), Free, Trial and Pro test members whose one-time link signs in once onto onboarding with the right plan, left out of every list, Peers, the directory, the weekly email, the metrics and invite credit, no email to their .invalid address, and Delete leaving nothing. In process, billing live with made-up Stripe settings.
run testmembers npx tsx scripts/test-testmembers.mts
# Close an account, for admins (lib/adminClose.ts, lib/orphanCompanies.ts, app/api/admin/close-account, app/post/AdminCloseAccount.tsx): 403 for members, signed out and "See it as a member"; search by email or name for admins only, with plan, join date and seats; never the admin's own account or another admin's, refused on the server; close then restore with nothing else changed; the companies only this member added counted, kept by default, and with the box ticked only those removed (another member's fact, seat, deal, follow or unlock, a seed or scan fact keeps one); counts only in the log. In process.
run adminclose npx tsx scripts/test-admin-close.mts
# The Members list, for admins (lib/adminMembers.ts, app/api/admin/members, app/post/AdminMembers.tsx): 403 for members, signed out and "See it as a member", no-store; each row's name, email, joined, how, plan, onboarding, last visit and status; New, Active, Quiet, Inactive and Churned at their boundaries; closed accounts with the close date only; test members left out; the chips' counts match the Members card; nothing logged. In process.
run adminmembers npx tsx scripts/test-admin-members.mts
# The admin portal (lib/adminPortal.ts, lib/table.ts testAccountsOf, app/api/admin/portal, app/api/admin/test-accounts, app/post/admin2): one test-account rule (made as a test member, an address that can't receive mail, the owner's and the team's accounts, marked by hand) that every admin number respects, the owner's account in no number, mark and unmark (the product unchanged for them), each number on a made-up state worked out by hand, 403 for members, signed out and "See it as a member", no invented number on an empty state, the gradient funnel, and every earlier admin tool still reachable. In process.
run admin2 npx tsx scripts/test-admin2.mts
# What the privacy page promises about admins (lib/adminPromise.ts): until a member is told their steps are recorded, nothing beside a member's name in the portal, the members list or the download comes from their pipeline, network or notes; test and team accounts keep their steps, a mark by hand opens nobody's. In process, on a made-up seed.
run adminpromise npx tsx scripts/test-admin-promise.mts
# "Let Merlin record what I do" (lib/policy/steps.ts, owner 2026-12-29): who may be recorded and from when (joined with 1.9 or later, from joining; everyone else from January 1, 2027, no card), the switch off for good, an old open page's word about the card Home had, and nothing left of that card. In process.
run changes npx tsx scripts/test-changes.mts
# What a member let Merlin send to Anthropic, taken back in Settings, and Remove my name in members' unsent drafts (scripts/test-yeses.mts, lib/policy/yeses.ts, owner 2026-12-28). In process, no network.
run yeses npx tsx scripts/test-yeses.mts
# How a member hears of a new policy, in Chromium, phone and desk: no card on Home for anyone, the policy's own row in Settings with the day it was updated, the switch and its day, each yes taken back, and the ask on Workflows.
run changes-web npx tsx scripts/test-changes-web.mts
# The one-time removal of the audit's test records (DATA-5: lib/testCleanup.ts, lib/testCleanupCore.ts, loadState, lib/backup.ts snapshotBefore): on a made-up state with the targets under made-up ids and look-alikes that must stay, the backup first (and nothing changed when it can't be written), every target gone with what hangs on it, the look-alikes untouched, a second run and a resumed run counted once, one log line of counts; going forward, no test company named to a real member in a list, Peers or the connector. In process.
run cleanup npx tsx scripts/test-cleanup.mts
# Plans and payments (lib/plan.ts, lib/billing): the trial and its extension, pause, cancel, the Stripe webhook (signature, each event, once), monthly credits and top-ups, Free's limits on and off, nothing changed with billing off. Fetch replaced: nothing reaches Stripe.
run billing npx tsx scripts/test-billing.mts
# The hour of a renewal (lib/plan.ts renewalHold): Stripe charges about an hour after a paid period ends, and Pro goes on meanwhile, by the month, by the year, on the founding price and after a trial, whatever order the events come in; 4 days at most; a failed payment, a cancel, a pause and an ended subscription are as they were. In process, nothing reaches Stripe.
run renew-hour npx tsx scripts/test-renew-hour.mts
# The paid path end to end through the routes (scripts/test-stripe-e2e.mts): Checkout for every price (Pro and Close, monthly and yearly, the top-up, the drafting pack), each with the promotion code box and no discount of its own (a code sent with the request is ignored), Stripe's signed events (completed, paid, failed, updated, deleted), plan, tier, credits and access after each, duplicates once, bad signatures refused. A fake Stripe API on 127.0.0.1; with STRIPE_TEST_SECRET_KEY=sk_test_... also real Stripe test mode.
run stripe-e2e npx tsx scripts/test-stripe-e2e.mts
# The beta launch (scripts/test-beta.mts): the 14-day trial (a running one keeps its end), the beta link marking a member with no discount anywhere (no beta price in the rules, plans, banner or emails; every checkout has the promotion code box and no coupon), Health's beta counts, Proposals and Evidence Bank "Coming soon" (RN_SOON: rows, cards, workflow holds, the APIs refusing a member and answering an admin, Contracts still listed), Close hidden (RN_CLOSE_HIDDEN: Free and Pro only, Close refused, its live gates open on Pro, a paid Close kept), and the trial emails. In process.
run beta npx tsx scripts/test-beta.mts
# The founding member offer (scripts/test-founding.mts, owner 2026-12-18, lib/billing/founding.ts): RN_FOUNDING off is a normal join and the normal landing; on, /founding stamps the account with a 21-day trial, the coupon merlin-founding-29 is made once at Stripe then reused, a founding Pro monthly checkout has it with no promotion code box and keeps trial_end, yearly, Ultra and every non-founding checkout have no discount, the button for members on Free, in the trial and on Pro, the webhook, the price on the cards, billing and emails, /founding as the homepage itself in founding mode (the same sections, $59 struck through beside $29 on Pro, the 21-day trial, the founding mark, the plain homepage with the offer off), and admin's counts. In process.
run founding npx tsx scripts/test-founding.mts
# The plan matrix (scripts/test-plan-matrix.mts): Free, the trial, Pro, Ultra, a lapsed, a paused and a new member, and one
# moving through the plans (trial, Pro in the trial, Ultra and back, cancelled, lapsed), each checked for what is locked and
# open, credits, the Workflows limits, "Coming soon", checkout entry points and no dead ends, under the flags as set
# (RN_ULTRA, RN_PROPOSALS): CI runs it with both on and with production's defaults. In process, fake Stripe.
run plan-matrix npx tsx scripts/test-plan-matrix.mts
# Plans, credits and upgrade moments (the PLG decisions): Pro opens everything, fellow fractionals free, contact details paid, PlanPill, Free / Pro / Close and the landing pricing, the three choices at 0 credits, the trial summary, Keep Pro or Keep Close for an active Close user, no Free earning taper (25 a day for good) with the clock moved. In process.
run plg npx tsx scripts/test-plg.mts
# Open data on paid plans ("Pro opens everything"): Pro and Close see everything with 0 credits but email and phone (1 credit each, peer-added only), the email finder private to its runner, the trial's 40 companies a UTC day in full (the 41st refused, Open all's quote), trial end and cancel relock except paid, contributed or held, Free unchanged, California and directory privacy on Pro, per-member rate limits and Health's counts, the one line. In process.
run open-plans npx tsx scripts/test-open-plans.mts
# Your network (lib/google): the OAuth start and callback, sealed tokens, the sync and matching on fixture companies, warmth, named free, privacy (another member, admins, the export, the connector), Gmail via Claude (text refused, the caps, deletion), Gmail headers for test members (the gate, bulk skipped, invalid_grant), disconnect, RN_GOOGLE off. A fake Google server on 127.0.0.1; nothing leaves the machine.
run google npx tsx scripts/test-google.mts
# What stays in Your pipeline when what Merlin read from Google goes (lib/pipeline.ts forgetGoogle and onlyRead, lib/google keptFrom): Disconnect, Drop Gmail and 30 days after the access ended, each on the same deals. A deal the member added or touched stays with its price, seat and stage, without the name from Google; who the member has from elsewhere too stays; one Gmail opened that nobody touched goes; the count in the log
run google-deals npx tsx scripts/test-google-deals.mts
# An admin who sees Merlin as a member (scripts/test-admin-look.mts, lib/look.ts): that view saves none of their deals and opening a page there moves none; their own view and every member save as before. In process, a made-up world.
run admin-look npx tsx scripts/test-admin-look.mts
# Approve, then send (lib/send, RN_SEND): off hides everything; the first Approve and send asks Google for gmail.send only (incremental) and resumes; Undo cancels; a double tap sends once; locked, California and unseen addresses refused; the daily cap of 50; a follow-up cancelled on a reply, else sent in the thread; agents queue, never send; counts only on Health. A fake Google on 127.0.0.1.
run send npx tsx scripts/test-send.mts
# Client agreements picked from Google Drive (scripts/test-gdrive.mts, lib/gdrive, RN_GDRIVE): asks for drive.file alone, reads only picked files after the yes, disconnect. In process, a made-up Google.
run gdrive npx tsx scripts/test-gdrive.mts
# The same in a real browser (scripts/test-gdrive-page.mts, a build): the tap, Google's page, the picker's page and its own policy, back, one file read. Google's picker script is a stand-in.
run gdrive-page env PORT="$PORT" npx tsx scripts/test-gdrive-page.mts
# "Analyze Google Drive" on every page that has it (scripts/test-gdrive-screens.mts, RN_GDRIVE, a build): set-up to Money at 1440 and on a phone, bad files, typed names, a no at Google, Money, Evidence Bank, Home, Settings, and the flag off. A made-up Google.
run gdrive-screens env GDRIVE_PORT="$PORT" npx tsx scripts/test-gdrive-screens.mts
# What a member sees with Google connected (app/post/network, Charge.tsx): a record's Your way in once with the people they know first, Crystal Ball's chip with its warmth printed, the connect moment's numbers against Your network and Crystal Ball (many, 2, none), What to charge them by the Rate benchmarks' own floors on Free and Pro with the member's own rate for them alone, Confirm and Not a seat on the seats their calendar suggests (credits, the claim, when confirmed), another member's table, network and Crystal Ball unchanged, and the line on Your network when Google access was removed. Rendered in process; a fake Google server on 127.0.0.1.
run google-pages npx tsx scripts/test-google-pages.mts
# Granola (lib/granola, app/api/integrations/granola, lib/mcp/granola.ts) and Integrations' top row: connect a personal API key (its shape, a bad key, a plan without the API; sealed, the last four only), calls by a company's domain, by email or any recent call (30 days, newest first, today's before Granola's search has it, a locked company refused, titles only when asked), a picked call's transcript (in pages when too large, transcripts off, Close), 429 backoff and pacing, nothing stored after drafting, the key never in an answer, the export or a log, a revoked key, Disconnect, account closure and the 30-day delete, list_granola_calls, the routes, RN_GRANOLA off; the top row's statuses (Claude grants active, expired and revoked; Google's Calendar, Contacts, Gmail, reconnect, RN_GOOGLE off; Granola; Slack). A fake Granola on 127.0.0.1, billing live with made-up Stripe settings.
run granola npx tsx scripts/test-granola.mts
# Enrich with Clay (scripts/test-clay.mts): RN_CLAY off shows and sends nothing; Clay's sign-in against a fake Clay on 127.0.0.1 (discovery, DCR or CLAY_CLIENT_ID, PKCE S256, a wrong state or member refused, tokens sealed, refresh and its rotation, a refused refresh says Reconnect, Disconnect revokes); one person's email or phone found, nothing found, out of Clay credits, Clay's error, a slow lookup, a missing tool; only the name and the company's domain sent; never California, outside the US or opted out; five a minute; what Clay found never in another member's view, the exchange, the counts, the export, the connector, the fractionals view, a status, a result or a log; a fractional not on Merlin; Find their email from My Clay in workflows; the routes; Clay's real answer shapes (JSON text beside a widget's structuredContent, mcp-task_ ids, notFoundContacts, a search read again before "none", queued data points polled, nested values, nicknames and credentials, busy at the deadline then the same task read again, one outcome log line per lookup). In process.
run clay npx tsx scripts/test-clay.mts
# Finding a person's email (scripts/test-find-email.mts): the find-email button wherever a person has no email, Clay connected or not and RN_CLAY off (it opens the connect sheet: one line, Connect Clay, Not now); California, outside the US and no HQ switched off with the reason, the seat holder's kind refused at the server too; the person card, the company record's people and seat rows, the note sheets; an email in the member's own Google contacts shown only to them (never another member's contacts or view), added only on Add it to Merlin, earning 1 credit, then locked for others; a fellow fractional who held a seat there, known from Google. In process.
run find-email npx tsx scripts/test-find-email.mts
# A note with no email (scripts/test-noemail-ways.mts, owner Dec 21, 2026): the button that opens the note's sheet and the sheet agree for every kind of person (on Merlin and locked, a seat holder not on Merlin with Clay connected or not, California, outside the US, a seat holder with a record the email finder can look at, a buyer with an empty email, a locked company): "Find <first>'s email" only over the email finder or Enrich with Clay, never Clay for California or outside the US (one line why), nothing sent without a tap. In process, then in Chromium at 390 on its own server (Home's button and the sheet it opens, Clay connected and not).
run noemail env NOEMAIL_PORT="$PORT" npx tsx scripts/test-noemail-ways.mts
# The call picker (app/post/callPick.ts, GranolaCallPicker.tsx, ProposalStart.tsx): typing who signs never searches Granola; a search waits 400 ms, is asked once, cancels the older request and drops a late answer; the picked call stays; the company preselected from the call's attendee domain (never a locked one). Pure.
run call-picker npx tsx scripts/test-call-picker.mts
# Smart ways in (lib/paths): the member's own LinkedIn Connections.csv (its notes, quotes, dates), matching precisely (weak matches refused), each kind of path found and ranked, the words (no locked name, the member's voice), Your hidden paths, privacy (another member, the table, the export, the connector by count only, never a person key), the daily upload limit, delete removing everything from the file, and Disconnect Google taking its ways in and leaving the import. A made-up seed and file.
run paths npx tsx scripts/test-paths.mts
# LinkedIn's names-only Connections.csv (December 2026, lib/paths/csv.ts, index.ts contactsOf linkMatch, lib/notify/knownView.ts): the file reads (an older one as before, neither Company nor URL refused, no Sales Navigator id kept), people placed by profile link alone (a person on file at one company, a member's own profile), never by a name, a locked company a count only, a Californian never matched or named, the record's locked values never shown, Someone you know only when precise, Suggested additions untouched. A made-up seed, in process.
run paths-li npx tsx scripts/test-paths-li.mts
run lix npx tsx scripts/test-linkedin-export.mts
# Your way into a company (lib/paths/rank.ts, plan.ts, ways.ts, lib/mcp/ways.ts, app/post/network/Ways.tsx): the internal score and its band in words (the links, the hand-offs, who decides, the hiring signals, rounded to 5 and kept between 5 and 85, more hand-offs lower; never a percentage or a time to a meeting), the plan's state machine (go, each step, No reply yet and its nudge, can't help and plan B, switch), persistence (hop ids, never a name) and Go with on the pipeline deal, the gates (a locked company never named, people by today's rules, public-profile names on US seats outside California only, Google and LinkedIn people never named by ways_in, no Gmail text, LinkedIn never Merlin's source), the export, deleting (Google, the LinkedIn import, account closure), Where you can get in, Home's move, the route line, the pages and the reduced-motion CSS. A made-up seed, in process.
run paths3 npx tsx scripts/test-paths3.mts
# Who really knows whom: evidence behind every way in, one path a person, "Is this your contact?", the catch-up with a fractional in their seat, and the answer's privacy.
run ties npx tsx scripts/test-ties.mts
run tieaudit npx tsx scripts/test-tieaudit.mts
run heldtie npx tsx scripts/test-heldtie.mts
run audit-ties npx tsx scripts/audit-ties.mts --small
# Someone blocked, either way, is never a way in (scripts/test-blockfellow.mts): not as a fellow fractional, through a shared client, as the member's own contact, between a contact and a company, from a company's own record or in Home's moves, with no message offered on their seat; others unchanged, and back when lifted. In process, made-up data.
run blockfellow npx tsx scripts/test-blockfellow.mts
# The same with the new Warm paths on (RN_WARM2=1): each of its pages is, byte for byte, the one a member with no tie is given.
run blockfellow-warm2 env RN_WARM2=1 npx tsx scripts/test-blockfellow.mts
# Connect between two members (lib/connectAsk.ts, scripts/test-connectreq.mts): a request and a yes, nothing opens before it; "Not now" is the same as still waiting everywhere the asker can look, asking again, the limits, hiding, blocks and closing included; no email, Slack or message; the export and deletion.
run connectreq npx tsx scripts/test-connectreq.mts
# Community as one row of tabs (owner, Dec 23, 2026; scripts/test-commpages.mts): who can open a door and in which order, Connected and its reasons, "Not now" the same as no answer yet end to end, the badge the tabs' numbers added up, old addresses, every action kept; then the pages in Chromium at 1440, 390 and 320 on a made-up world.
run commpages env COMMPAGES_PORT="$PORT" npx tsx scripts/test-commpages.mts
# Community, the faults a design review found (Dec 2026; scripts/test-commfaults.mts): pod Talk and board at full width, one way to count a pod, invite links that end, "By kind", someone who left, referral partner cards, Fractionals drawing people first; in Chromium at 1440 and 2380 on a made-up world (scripts/commFaultsWorld.mts).
run commfaults env COMMFAULTS_PORT="$PORT" npx tsx scripts/test-commfaults.mts
# Community in the look of Dec 28, 2026 behind RN_COMM3 (scripts/test-comm3.mts): tick several and invite, message a partner, add a company from the board, a pod's tabs, and off.
run comm3 env COMM3_PORT="$PORT" npx tsx scripts/test-comm3.mts
# The new Messages behind RN_MSG2 (scripts/test-msg2.mts): a shared company read by each reader as they may see it, whom a person opens, pods of 1, 5 and 12, 500 messages and 5,000, phone, and off with its faults fixed.
run msg2 env MSG2_PORT="$PORT" npx tsx scripts/test-msg2.mts
# Whose full name a member sees (owner, Dec 23, 2026; scripts/test-fullnames.mts): members who are connected, where both took part, from both sides for every reason; never for a referral nobody took or a team-up nobody answered; ended by hiding, leaving the directory, a block or a closed account; "Not now" the same as no answer yet; one name on every page. In process.
run fullnames npx tsx scripts/test-fullnames.mts
# No false precision (owner, 2026-11-25): no member-facing success percentage or predicted timeline on Your way in, Warm paths, Hiring now, Crystal Ball, the workflow step and the connector's ways_in; the score stays inside and members see Warm intro, Good path or Long shot. Pure, no seed.
run noodds npx tsx scripts/test-noodds.mts
# Warm paths (lib/paths/ways.ts warmOf, rank.ts, app/post/network/WarmPaths.tsx): the lines placed from the data, all four quadrants, fellow fractionals as routes, the locked-match rule, the file without Google, ways_in with RN_PATHS, the page's words, no export. A made-up seed, in process.
# Warm paths that starts with who to go after now (RN_WARM2): each standing, each source, search, locks, blocks, asks, Keep.
run warm2 npx tsx scripts/test-warm2.mts
run warm npx tsx scripts/test-warm.mts
# On Free a company the member has a real warm path into is open, at no credit, and locks again when the path goes (owner decision 2026-12-10).
run warmopen npx tsx scripts/test-warmopen.mts
# The outside audit's warm path and slow start (scripts/test-warmfix.mts): the route in words (who, how you know them, who decides, one action) before the drawing and while it is slow or failed, Home's ready claim from the same row, reads that never hang, the Crystal Ball passes worked out once a load, and the startup times under the measured level (scripts/bench-startup.mts, a made-up seed of real size). In process.
run warmfix npx tsx scripts/test-warmfix.mts
# Companies' lists from the index (scripts/test-list-index.mts, lib/list/targets.ts): the same companies, order and counts as the rules worked
# out from every row, over random members, asks and changes; every field of a member and a company from the types, one at a time; the page byte for byte.
run list-index npx tsx scripts/test-list-index.mts
# Merlin's picks (RN_NEED, scripts/test-picks.mts): two changes that make one story, the member's own proof, a person and a way in; the one order
# Opportunities, Home, Crystal Ball and find_clients share; what the night reads first; what is kept of what came of a pick.
run picks npx tsx scripts/test-picks.mts
# Every company a member could help, past hire or not (RN_NEED, scripts/test-need.mts): a dated Crystal Ball sign counts in Opportunities, its
# number and find_clients; Free's ten alone, never named; what a confirmed fractional hire is; "Same" takes two facts, one about the work.
run need npx tsx scripts/test-need.mts
# The Companies page (RN_NEED, scripts/test-companies-page.mts) in a browser: chips add up, filters and order hold, Not now and Undo, columns,
# a saved view opened again, All with no number, Free's names hidden, a phone.
run companies-page npx tsx scripts/test-companies-page.mts
# What a kept pass can hold (scripts/test-pack.mts, lib/radar/pack.ts): every field of every type in it, generated from the types themselves,
# written and read back exactly; a field added later of a type the packer can't hold fails here; what can't be held is said by field names, never a value.
run pack npx tsx scripts/test-pack.mts
# The whole-table passes kept across a restart (scripts/test-kept-passes.mts, lib/radar/passFile.ts): used only for the very same records,
# seed, switches and code, with the same answer as worked out; a damaged file or another key's is no file; a deleted connections file takes it along.
run kept-passes npx tsx scripts/test-kept-passes.mts
# Numbers and names that agree across screens (branch consist): a person shown with one company, never another company's title beside the one they decide at (lib/paths find, words, ways, intro). Pure, a made-up world.
run consist npx tsx scripts/test-consist.mts
# Suggested additions from your connections (lib/paths/suggest.ts, RN_SUGGEST, off by default): only ticked rows added, name, title and relationship only, Google never feeds it, California and non-US never suggested, credits and the cap, Remove my name. In process.
run suggest npx tsx scripts/test-suggest.mts
# Proposals (lib/proposals, lib/mcp/proposals.ts): the library and its checklist, the transcript extractor (no model), create, edit and reorder, fields from the record, profile and call, the rate suggestion, Free's one template and Pro's sending, privacy (another member, the export, the signer's view), send with a signed expiring link, the email code, consent, signing with the document's SHA-256 and the audit trail, decline, void, a new version on a change, an expired link, the pipeline moving on send, sign and decline (Proposal, Won with the proposal's fee and hours and any intro credited, Lost), the connector's tools asking first, drafting with Claude against a fake Anthropic endpoint (off without RN_AI_DRAFTS, the kit in one request, the transcript never stored), the AI budget (metered in micro-dollars from the API usage, nothing charged on a failure, allowed just under 100 percent and refused at it, the trial budget, packs after the budget and granted once per payment, the 50, 75 and 90 percent notices once a month, the month rolling over, a percentage only in what the member reads, Build it in Claude never metered), get_proposal_kit, My templates read from a .docx, .pdf, .md and .txt made in the test, one unit after a price, the company named once in the email. In process, billing live with made-up Stripe settings, email to a fake endpoint, fetch replaced.
run proposals npx tsx scripts/test-proposals.mts
# Proposals in the new look (app/post/proposalsPage): the rows' words, views and next steps, the Example rows never counted, a template from the library read back, the outline (Proof says Evidence Bank is coming), the client preview, and in the source: Merlin never Claude, no export, the one editor's saving and two-tab check, the addresses unchanged. Pure.
run proposals-page npx tsx scripts/test-proposals-page.mts
# The one-screen Proposals (RN_PROPOSALS2: lib/proposals/flag.ts, recent.ts, quick.ts, app/post/proposalsPage Home2, Rail2, SendSheet): flag off is the old page; the home's recent calls kept and read in the background by Merlin's rules (never the transcript); a tap on a call opens a filled document with no Granola request on that path (the company, who signs, the call's fee, Evidence Bank cases, the profile, a handful of blanks); the rate from ONE calculation with What should I charge; only What we heard and What I recommend go to Merlin's AI, from the reading, put in only where the member hasn't changed a word; Draft ready and a second tap; the template switch; Send with the client first and the member countersigning last; no Add what you know detours. In process, a fake Granola, AI and email.
run proposals2 npx tsx scripts/test-proposals2.mts
# How Merlin turns a call into a proposal (RN_PROPOSALS2, lib/proposals/brief.ts, operator.ts, operatorLib.ts, deck.ts, learn.ts, quick.ts writeSections and draftAgreement, app/post/proposalsPage Deck, LearnTemplate, Rail2): a synthetic three-party call cleaned of its header, audio trouble and filler; rules only conservative; the call brief by a fake AI (the client and its decider, the member as the firm, the candidate, insights with quotes kept for the member, the constraint, the alternatives, a number the call never said dropped, charged, each gate said plainly); a pasted call opening the Senior operator family with no empty boxes, no noise and no 40 hours; the family's sections in order; days a week priced by the one calculation; the deck view and its print rules; the agreement from the same brief through the Contracts flow; a template learned from a sent proposal, edited, saved and private to its member. In process, a fake AI.
run proposals-brain npx tsx scripts/test-proposals-brain.mts
# The Proposals safety hotfix (scripts/test-propfix.mts): Merlin's AI starting by itself for a member who said yes (once, charged once, a timeout with Retry, plain words when off or failing); the send gate refusing placeholder text, empty sections, "?" values, items to confirm, a learned template's starter text, the template's old client, no price or $0 and a bad signer email at the server and the connector; the start sheet no longer sending a new proposal back to the list; an uploaded template's old client, people, emails, phones, fees and dates as labelled blanks with the fill-time guard; Use, the save confirmation and plain words for an oversize or image-only PDF; a call's fee and term never replaced by Merlin's rate or a default; the AI's OK asked before learning a template. In process, a fake AI and email.
run propfix npx tsx scripts/test-propfix.mts
# Proposals, rebuilt (RN_PROPOSALS3, lib/proposals/p3, scripts/test-proposals3.mts): money worked out by code (due at signing, each period, credits, step-downs, optional rows, the term total with the termination words, the pipeline's value; $8,000 a month for 6 months with a $4,000 add-on off is $48,000, and $18,500 then $14,000 with $9,500 credited and a $4,500 kickoff is $102,000), fees said in words, the switch off (nothing changes) and optin (admins only), intake to an outline with its change log, the Evidence Bank's cases picked with why and swapped or removed, corrections by Merlin's AI and by rules, the page built and checked (an invented figure flagged, an invented quote removed), the ready check gating Share, a link with nothing emailed, previews and the member's own visits never counted, the client's raw responses built from an allow-list, accept once (two tabs, a retry) and immutable, the contract in Contracts and the pipeline at Won with its value, countersigned, deposit paid, started, by hand, declined, expired, an amendment, the client's brand contrast-checked, and a labelled manual outline that can never be shared with blanks. In process, a fake AI and email.
run proposals3 npx tsx scripts/test-proposals3.mts
# Deal desk (lib/close/desk.ts, lib/workflows/desk.ts, deskSteps.ts, app/sign/Client3.tsx, app/post/proposals3/editor/Activity.tsx): beacons on the new Proposals' client page counted only for the client's link and browsers, under the page's own block ids and names, the member's own visits refused and ids the page doesn't have dropped; someone new told apart and never named; the member's Activity panel and the list row's line in words (no scores or percentages); the client's raw responses carrying no activity; each workflow trigger once per proposal at its own threshold (pricing twice, opened three times, someone new, an add-on unticked, not opened in 3 days, the accept form left 24 hours); nudges as drafts in Messages pointed at the event, never sent, none to someone new; nothing after acceptance and no automatic reminder email to a client of the new Proposals; the success stories email after a sales call (ready cases only, unnamed stays unnamed, an empty bank writes nothing, an accepted deal or a client's call stops it); the five Deal desk templates and the builders. In process, on a made-up seed, email to a fake endpoint.
run dealdesk npx tsx scripts/test-dealdesk.mts
# Evidence Bank on the server (lib/evidence, lib/mcp/evidence.ts save_evidence_case): fit tags, drafts from a seat, the client hidden by default, Close only, case studies from the member's agent marked for review, the coverage count moving from 0 to 1 of 10 on a save. In process, on a made-up seed.
run evidence npx tsx scripts/test-evidence.mts
# Evidence Bank as the rest of Merlin uses it (lib/evidenceWire.ts): Proof's pick, the Closest evidence column, one source for the ranking. In process, on a made-up seed.
run evidence-wire npx tsx scripts/test-evidence-wire.mts
# Evidence Bank's page (app/post/evidence): Case studies by client with real name and logo, tiles that edit in place, tag search, the wizard and where it picks up, Build this for me, the coverage count from the saved list, Close only, no export. Pure.
run evidence-page npx tsx scripts/test-evidence-page.mts
# Case share (lib/caseShare, owner 2026-12-17): a ready case study as a one-page case study at /c/<token>, one link a prospect; Pro only (the trial and Ultra; Pro while Evidence Bank is open to it), Free told what it is; the client named by default, the description only when the member hides it; unguessable tokens; opens, seconds, sections, returns and forwards recorded first-party; the bell line and Home's Follow up now; turned off, no longer ready or off Pro reads no longer shared; noindex, no member email, no leak; the copy rules and short cards; no sideways scroll at 390. In process, then its own server and Chromium.
run case-share env CASE_SHARE_PORT="$PORT" npx tsx scripts/test-case-share.mts
# The new Evidence Bank, part 1 (RN_PULSE_CASE, off; owner 2026-12-25): case studies read from the member's own Revenue Nomad profile with their tap (never a reviewer's address, never another person's page, a changed page gives nothing found), the new case study page, a link for each buyer (short addresses, visits over 2 seconds, time per part, Talk to, own visits and machines never counted), leaks, and everything as before with the switch off. In process against a local mock, then its own server off and on and Chromium at 390 and 1280.
run pulse-case env PULSE_CASE_PORT="$PORT" npx tsx scripts/test-pulse-case.mts
# The new Evidence Bank, part 2 (RN_PULSE_WINS): the record of wins, kept per client; by hand and through add_win; private; served at 390 and 1280.
run pulse-wins env PULSE_WINS_PORT="$PORT" npx tsx scripts/test-pulse-wins.mts
# The new Evidence Bank, part 3 (RN_PULSE): one client's week from the calls with them, after a clear yes, and the email to the client by the member's tap alone; Granola, the reader and the mail are local servers with made-up calls; served at 390 and 1280.
run pulse-week env PULSE_WEEK_PORT="$PORT" npx tsx scripts/test-pulse-week.mts
# Starting and stopping a test's own server (scripts/test-test-server.mts, scripts/testServer.mjs): one that never starts fails at once
# with its last lines, one that died is stopped at once, and one that won't go is ended. No build needed.
run test-server env TEST_SERVER_PORT="$PORT" npx tsx scripts/test-test-server.mts
# The two-page case studies (RN_CASES, off; owner 2026-12-28): the 7 questions, what is missing asked and nothing made up, the client hidden until the member's yes and hidden again in links and proposals, Free makes one, what Claude or ChatGPT saves checked, the PDF, the buyer's page; served at 390 and 1440.
run cases env CASES_PORT="$PORT" npx tsx scripts/test-cases.mts
# The public pages (RN_CASE_PAGES, RN_PROOF_LEADS, RN_PROOF_DOMAINS, all off; owner 2026-12-29): nothing public before Publish and nothing after Take it down, a hidden client nowhere, the Proof page, reports and take-downs, the Talk form and its deal, their own address; served at 390 and 1440.
run proof env PROOF_PORT="$PORT" npx tsx scripts/test-proof.mts
# Who read those pages (RN_PROOF_TRACK, off): a real Postgres; Who's looking, the page's numbers, the deal and the company with the message, an admin's reports; served at 390 and 1440.
run proof-seen env PROOF_PORT="$PORT" npx tsx scripts/test-proof-seen.mts
# Case studies in the menu of a member's own website (RN_SITE_CONNECT, off; owner 2026-12-29): the script that adds the link, on made-up menus; Webflow from the yes to the way out, on a made-up Webflow; no other Webflow address asked.
run site npx tsx scripts/test-site.mts
# Who may connect a website, where each key ends, one website at a time, nothing left on the page (lib/site).
run site-safe npx tsx scripts/test-site-safe.mts
# The same screens, served at 390 and 1440, with the builders Merlin can't connect: the steps by hand, a look for both parts, one alert, counts with no names. A real Postgres.
run site-ui env SITE_PORT="$PORT" npx tsx scripts/test-site-ui.mts
# Evidence Bank, the owner's seven decisions (2026-12-17): save_evidence_case saves straight in as a private draft marked Check this, Merlin's seat record wins with a line naming each difference; the Check this card (one-tap blanks, Looks right); the closest ready case as the read's angle, the outreach proof and the connector's closest_proof; Why you and Crystal Ball's order lifted by fitting proof; Matches N companies (only ones the member can see) and Used in N drafts this week; the quote ask; Closest proof on the company page on Pro, the trial and Ultra, never Free. In process, on a made-up seed.
run evidence-plus npx tsx scripts/test-evidence-plus.mts
run yours-bar npx tsx scripts/test-yours-bar.mts
# Documents to sign (lib/documents): a PDF uploaded and kept private on the volume, fields placed for each signer, signing in order (the sender too), the plan gate, the signer's code, consent, hash and fields, typed and drawn signatures, the final PDF with the values stamped in and the audit trail page (read back with pdf-lib and pdf.js), both fingerprints, everyone emailed the PDF, decline, void, expiry, the pipeline, privacy. In process, PDFs made here, email to a fake endpoint.
RN_CONTRACTS_OPEN=on run documents npx tsx scripts/test-documents.mts
# After it goes out (lib/close, app/api/sign/activity): beacon validation and rate limits, readers by a cookie (never an IP), section and option time capped by the time that passed, the follow-up rules, alerts (first open, a new reader, engaged at most once in 6 hours, signed and the pipeline at Won, each channel's switch, Slack only when connected), reminders (day 2, day 7, before the link closes, off per proposal, stopped on sign, decline and withdraw), the renewal and its copy, the Close gate, a document moving to Won, privacy, the plan rows. In process, email and Slack to fakes.
run activity npx tsx scripts/test-activity.mts
# What the client sees and signs (app/sign, lib/proposals/pricing.ts, sections.ts, pdf.ts, lib/seal.ts, app/check): 1, 2 and 3 options and a short one-price proposal rendered with their sections and data-section ids, add-on totals, the pick changing until signed and locked after, the choice in the signed record, the member's view and both emails, the sealed PDF with Unicode names, the seal (a match, an altered byte, an unknown file), /check storing nothing, the seal key without RN_SEAL_KEY, documents sealed too, and the Close gates. In process, PDFs made here, email to a fake endpoint.
run clientview npx tsx scripts/test-clientview.mts
# Getting contracts out with no manual work (lib/documents/detect.ts, smart.ts, lib/proposals/change.ts, numbers.ts, startCall.ts, the connector): signature blocks found on made-up PDFs (two columns, stacked, Client and Consultant under rules, none), who signs in order and where each was found, the note in the member's voice, the plan saved and sent with a title to check, the numbers check, Change it off without the key and through a fake Anthropic API (agree first, only the changed sections, metered, a new version kept, compare and restore), draft_proposal_from_call (never kept, a Granola note id through its resolver), change_proposal and send_document_for_signature asking first, the Close gates and plan rows, and Merlin's AI wording never naming Claude or Anthropic while the Privacy page does. In process, PDFs made here.
RN_CONTRACTS_OPEN=on run contracts npx tsx scripts/test-contracts.mts
# Contracts rebuilt the Dropbox Sign way (RN_CONTRACTS2, lib/documents/contracts2.ts, whoSigns.ts, app/api/contracts, app/post/contracts/Contracts2.tsx, SendFlow.tsx, Prepare.tsx, SendSheet.tsx, DocDetail.tsx, app/sign/DocSign2.tsx): the switch off (the old page and signing page, the route refusing), PDF only (a .docx: Save it as a PDF first), who signs (Just me, Me and others, Just others; client first, you countersign last), Next blocked without a Signature per signer and Place it for me, the one list's statuses and actions (proposals too), Remind once a day, Copy link still asking for the email code, Cancel emailing each signer, Just me signing at once with no email to yourself, Send a copy to getting the completed PDF, the consent unchanged, the send sheet's interface for Proposals. In process, PDFs made here, email to a fake endpoint.
RN_CONTRACTS_OPEN=on run contracts2 npx tsx scripts/test-contracts2.mts
# Proposals and Contracts "Coming soon" for everyone, admins included (owner, 2026-12-15; lib/soon.ts): with both switches off
# (as production runs), an admin and a member both see the Coming soon page from the nav, ?p= and deep links; the APIs and the
# connector's tools refuse in plain words; a signing link already sent still works; Request beta access is kept once, shown,
# and counted for admins; and no plan, the landing page, the emails or the connector page sells either. In process, with the
# real routes and the real connector.
RN_PROPOSALS= RN_CONTRACTS_OPEN= run soon npx tsx scripts/test-soon.mts
# What joins the four Close pieces (scripts/test-close-merge.mts): a Granola call picked and drafted with a fake Granola and a fake AI, nothing Granola-specific with RN_GRANOLA off, the connector's granola_note_id (Close only); the client's page with options as options and each section's own title, a pick and an add-on in the member's activity, the notice on every signing page, a download of the signed PDF told and nothing else once signed; a question and a hand-off as alerts; the three ways the member signs (none, now, countersign) with one Signed alert and the pipeline to Won exactly once, the renewal clock from the fully signed moment; a link with no end date (null, 0 in the token, no warning before it closes, never expired); the reminder switches saved through /api/activity before a send, for a proposal and a document; the connector's pricing, link length and signature mode; the member's saved signature on a contract they sign last; wording, plan rows and legal versions; account closure deleting every new store and the export holding none. In process, PDFs made here.
run close-merge npx tsx scripts/test-close-merge.mts
# The QA fixes on signing, proposals, activity and alerts (scripts/test-qa6.mts): the email code before asking, passing on or declining; the hand-off count; each sign field's type; one email per event and every switch respected; client_signed until the countersignature; the countersignature on the timeline; /check naming every signer; the beacon taking only the proposal's own ids; a deleted proposal's notifications gone; the drawing's own size words; a CJK name never "?" in the PDF; a typed company kept; signed-out 401s; a made-up blank in words; a stale write refused from a tab and the connector; a restored version's options. In process, on a made-up seed.
run qa6 npx tsx scripts/test-qa6.mts
# Saved views: rename, the same view twice, remove and Undo, on the server and through the connector, on a made-up seed.
run views npx tsx scripts/test-views.mts
# Alerts (Stage 7a, lib/inbox.ts, lib/notify/events.ts afterWatch): the alert fields on saved lists, the plan's gates, the bell's inbox and the alert log, a seat ended, a new leader, a fact, funding, Companies you follow, Someone you know changed jobs, the locked naming rule, one-click turn-off, export and purge. In process, on a made-up seed.
run alerts npx tsx scripts/test-alerts.mts
# Agent access (Stage 7a, lib/mcp/agentTools.ts, lib/mcp/log.ts): every connector tool on the page, switches that refuse in plain words, a log with no arguments, the daily spend limit across calls and agents, export and purge, the page. In process, on a made-up seed.
run agent npx tsx scripts/test-agent.mts
# The connector never holds the server (scripts/test-mcp-fast.mts, lib/mcp/searchList.ts, RN_CONN_FAST): the same answers as before, no read tool over 100 ms of the thread at a stretch at 12,000 companies, ten calls side by side, a log that saves no state for reads and is kept at a stop.
run mcp-fast npx tsx scripts/test-mcp-fast.mts
# Assistant growth (lib/mcp/jobs.ts, lib/mcp/routing.ts, lib/agentAsk.ts, plugin/merlin): prep_meeting, find_clients, draft_outreach and weekly_changes on Free, trial and Pro, locked stays locked, the Gmail link only with a visible email, a "Use this when" line on every tool, next moves, Ask Claude and Ask ChatGPT links in the digest, alerts and Slack for agent access only, the plugin files, the page order and the sign-up return. In process, on a made-up seed.
run agentplg npx tsx scripts/test-agent-plg.mts
# The credits meter (lib/creditsMeter.ts, Me.meter): the period (since the plan grant, else the UTC month), what is left, the connector's line after a spend with the top-up and upgrade at 20% or less, the bell once a period at 80% used and at 0, the pages. In process, on a made-up seed.
run meter npx tsx scripts/test-meter.mts
# Settings (Stage 8, app/post/settings): the sections, the old addresses that land on one (?p=integrations, Google's return, ?p=voice), no export or download anywhere, each Connections Remove making its source's own delete, Your setup's counts, Notifications on Alerts and workflows' own switches, the sample note, the words, every section drawn for a made-up member. In process, no seed.
run settings npx tsx scripts/test-settings.mts
# Connections after the owner's beta (scripts/test-conn-cards.mts, 2026-12-04): Clay on the same switch as every source, LinkedIn's current steps and names-and-links-only copy, "I asked for it" kept per member (linkedinRequested, Me.linkedinRequestedAt), a names-only file placed by profile link with the name settling a shared link, Claude and ChatGPT as two cards each with its own status and current steps, Claude Code and Cursor under For developers, cards that update by themselves with a pulsing volt Check the connection, Copy this request with live counts that are the member's own, the contacts file stepping back, one column of big cards. In process, on a made-up seed.
run conn-cards npx tsx scripts/test-conn-cards.mts
# The account area's quality bar (audit 2026-12, scripts/test-account-bar.mts): tier words with Close hidden and features Coming soon, no proposal pack or proposals left while soon, the Pro column for a Close member, Settings Plan, Privacy and Your agents on Free, Agent access locked card, Your seats asking Evidence Bank nothing while soon, the meter, the Overview ledger opening line, phone titles, Plan and billing in the account menu, the compact nav, Merlin never "we". No seed.
run account-bar npx tsx scripts/test-account-bar.mts
run svcicons npx tsx scripts/test-service-icons.mts
# The Stage 7a merge's wiring (lib/notify/knownView.ts, KnownMoves.tsx): Someone you know on Home and Warm paths from the LinkedIn file and CSV only (never Google, no Californian named, a locked company described), and the connector setting an alert's triggers and how often through the app's plan gate. In process, on a made-up seed.
run known npx tsx scripts/test-known.mts
# What a member's Google account may tell anyone (scripts/test-own-names.mts): the member, inside Merlin, and nobody else. You already know each other, and a connection's line of sight from uploaded files only; a pod counts Google only on the member's own yes with the switch on, and lets go at once; Someone you know changed jobs from Google alone in the bell only, in alerts and both kinds of workflow. Each compared with a world without that Google account. Made-up seed, fetch replaced. In process.
run own-names npx tsx scripts/test-own-names.mts
# Someone the member worked with who moved (RN_PEOPLE_MOVES=1), known from Google contacts alone (scripts/test-move-names.mts): every email, Slack post, webhook, workflow, connector answer, pod and bell says "Someone you worked with at ...", never a name or title; in the uploaded file or on the seat company's team page too, as before; lines and posts kept from before are cleared
run move-names npx tsx scripts/test-move-names.mts
# Workflows (Stage 7b, Beta, RN_WORKFLOWS, lib/workflows): a run's estimate equals what it spends, auto-spend by default, the warning once, the cap that stops and asks (yes runs, no doesn't), Merlin's daily caps, the workflow's name on every ledger line, notes as drafts only, never a locked company or a Californian named, the flag off running nothing, the plan gates, reminders, a signed proposal's Evidence Bank draft, export and purge. In process, on a made-up seed.
run workflows npx tsx scripts/test-workflows.mts
# A call ends (lib/calls): a fake Granola MCP server, a fake Fathom API and a fake AI endpoint, in process.
run call-triggers npx tsx scripts/test-call-triggers.mts
# Workflows v2 (RN_WORKFLOWS_V2, lib/workflows/graph.ts, graphRun.ts, v2.ts): off is a 404 and today's engine as before; every recipe converts losslessly and runs with the same results; save refuses a send without a tap and a second trigger; the credit quote, the cap and the daily limit; branches; Ask me and Approve, then send; Retry; test mode; describe-to-build; a wait carried on by a second process. In process, on a made-up seed.
run workflows2 npx tsx scripts/test-workflows2.mts
# My signal engine (RN_SIGNALS, lib/signals, scripts/test-signals.mts): My signals saved and cleaned (the presets, each kind's switch and fresh days), the rules (the fit band, at least N signals, freshness, only where I have a way in, my clients, the pipeline past To reach out, hidden companies, Not now and Not a fit), locked companies described and never named in the list, the API and the workflow's bell and email lines, "A company enters my Act now list" once per entry and again only after it left and a new signal brought it back, the Monday summary, the switch off (a 404, nothing changes) and optin (admins only), plan gating, export and purge. In process, on a made-up seed.
run signals npx tsx scripts/test-signals.mts
# Workflow approval and outbox safety (lib/workflows/graphRun.ts, lib/send): the waiting state written before the member is told, and told once per run and step (a second pass sends no second email or bell line); one outbox note per key whatever its status; an expired approval refused at the tap itself; waiting runs never trimmed by the run history's limits; with sending off, told of a draft only when there is one; with Merlin's AI off, an AI write step never queues its instruction; nothing sent without the tap under retries and concurrent passes. In process.
run wfsafe npx tsx scripts/test-wfsafe.mts
# The new design's Work and Community pages (RN_UI3, app/post/ui3/work): the flag off changes nothing, each page registered, plan gates, Simple workflows on the real engine (the approval, the enforced monthly limit, a test spends and sends nothing), the pipeline money, the copy.
run ui3work npx tsx scripts/test-ui3-work.mts
# Workflows, the wf3 pass (scripts/test-wf3.mts): the Simple-mode audit's defects (a template's gate, Find their email in the note's To, Undo stops the follow-through, a refusal at the tap in plain words), Approve and send from the run (the exact note, one tap, 30 seconds to undo, once, Gmail not connected, sending off), the four new templates on the real engine, the one-minute call look and its pace, the canvas's pan and zoom, a run's timeline. In process, a fake Gmail.
run wf3 npx tsx scripts/test-wf3.mts
# Workflows launch fixes (scripts/test-wffix.mts): an If, Filter or Switch with nothing to check refused at save, publish and run in plain words; conditions in full (every function, All or Any, a Switch with paths and Other); Test runs the version on the screen and says which; Free's workflows that start free (on in a tap, a sample, the live limit said at the second turn-on with a swap); Reconnect to the person only, no automatic follow-up; Coming soon and the call templates hidden; the new outcome templates. In process, on a made-up seed, with RN_ULTRA and RN_PROPOSALS both ways.
run wffix npx tsx scripts/test-wffix.mts
# Undo in Pipeline (scripts/test-pipe-undo.mts, outside audit Dec 30, 2026): every move at every stage, on both Pipelines, taken back with everything it changed (stage, next step, snoozed day, person, Money), what was typed since kept, a newer tap never undone, and what a member's workflow began because of a mark taken back too. In process.
run pipe-undo npx tsx scripts/test-pipe-undo.mts
# Every date a member sees is in their own time zone (scripts/test-own-day.mts): an evening in Los Angeles is never told as the day after, and no line cuts a moment to its UTC day where it says it. In process.
run own-day npx tsx scripts/test-own-day.mts
# A workflow's note that waits for the tap (scripts/test-wf-tap.mts): a real run approved, edited, undone and skipped from Runs and from Messages; a test ends done and never waits. On its own port, a browser.
run wf-tap npx tsx scripts/test-wf-tap.mts
# A deal and a workflow as the member left them (scripts/test-comeback.mts): Undo and the snoozed day after a reload, Rate benchmarks and the route back to the open deal on both Pipelines, days in the member's zone, a follow-up with nobody named, Advanced after Runs, no Credits on a free step. On its own ports, a browser.
run comeback npx tsx scripts/test-comeback.mts
# The invite loop: the inviter told once when a friend joins (app, email, Slack), never the friend's email, and the invitee's onboarding line, on a made-up seed with fetch replaced.
run invites npx tsx scripts/test-invites.mts
# Growing through members (scripts/test-peergrow.mts): the 3-a-week cap and its exemptions, the invite as a favor (7 days, one reminder, closed on day 8), invite the fractionals you know (fractionals only, 50 a day), you already know each other (mutual only, no reason no message), the map's counts; rel18: a locked company's email and phone read Opens with the company alone, the weekly email's one map line (the tile's counts, only when something is new), every growth email's compact pine header, the stop cold pitching story, and Sent with Merlin (its tagged link on proposals, contracts and signed copies, the Close switch, Admin Health's visits and sign-ups). Made-up seed, fetch replaced. In process.
run peergrow npx tsx scripts/test-peergrow.mts
# Finding the fractionals a member knows (scripts/test-network-mining.mts): every title signal and its grade, an address at a fractional firm, Merlin's record by profile link, address and firm domain, the member's own Claude or ChatGPT, Granola as a weak signal; one person across sources and two people with one name kept apart; never a member, California, abroad, opted out or a test account; the 90-day rule (a member's invite, never Merlin's starter or claim emails, a failed send doesn't count); ranking; a heavily connected member (hundreds offered); the sheet (Name or email, no address on the page, the record's held address, Invite on LinkedIn); Home's Your map card (Build your network). Made-up world (scripts/networkWorld.mts), fetch replaced. In process.
run network-mining npx tsx scripts/test-network-mining.mts
# Warm paths, one number in three layers (scripts/test-warmpaths.mts, rel20): the map, Home's tile, the weekly email and Ways in agree; a contact not on Merlin is layer 1; joining and linking moves a company to layer 2 and ranks it higher; layer 3 only from a linked fractional who turned it on, never who; Free sees layer 3 companies described, not named; the invite nudge keeps the daily room and the 3-a-week cap; no write when nothing changed. Made-up seed, fetch replaced. In process.
run warmpaths npx tsx scripts/test-warmpaths.mts
# How a tie reads (scripts/test-tielabel.mts, lib/paths/tieLabel.ts, owner 2026-12-14): Strong (two-way within 90 days), Warm (real contact within 12 months), Established (real history, nothing recent), Dormant (over 2 years), Connected (no real contact), each at its threshold, Through your pod reserved; the one line in month and year ("3 LinkedIn messages, last October 2020"); a six-year-old tie never above one from this year at a company of similar fit, on the list and through the member's own map and people; the strongest warm paths and the people list show the label and the line. Made-up seed, fetch replaced. In process.
run tielabel npx tsx scripts/test-tielabel.mts
# Invites and referrals as a contract (scripts/test-referrals.mts): the join through an invite link and its email through a fake mailer, the joiner linked to the inviter, the inviter's email once, the bonus once (replay, double sign-up and self-invite pay nothing extra), REFERRAL_LIMIT, and credits only, never Pro. In process.
run referrals npx tsx scripts/test-referrals.mts
# Merlin's old address (scripts/test-old-address.mts, lib/oldAddress.ts): a page opened on the host's own address goes to RN_PUBLIC_URL whole, the API stays, no loop and no other host, and a refused request there says where Merlin is. In process.
run old-address npx tsx scripts/test-old-address.mts
# Keepsakes (scripts/test-keepsakes.mts, lib/keepsakes, RN_KEEPSAKES; owner, Dec 2026): each rule on made-up data (founding, quill, giver and
# its tiers, referral crystals, years, first invite, the pod hook, the Reputation Index seal and its published tiers), off changes nothing,
# the tick stores every shelf with its version and rings the bell once a keepsake, the card and your own shelf with the faint ones, the
# toggle, no credits or plan, the admin route, the reputation sync against a local fixture page, and the copy rules. In process.
run keepsakes npx tsx scripts/test-keepsakes.mts
# The Revenue Nomad link (scripts/test-rnlink.mts, lib/rnlink, app/api/rnlink, app/post/rnlink; owner, Dec 18, 2026): a local mock of
# the Operator Lookup API with made-up operators: found, the same email in uppercase, 404, 401, 429 with Retry-After, 503, an anonymous
# engagement, a null reputation; off makes no request; the 7-day cache and Check again once a day; the limiter; Add to Merlin only on the
# member's tap, by the same Add as every seat, never a seat twice; the badge only to its owner; the portal's counts; the logs; the key never
# in the browser's code. In process.
run rnlink npx tsx scripts/test-rnlink.mts
# RN_CASES=1 member by member (scripts/test-reviews-count.mts, lib/cases/who.ts): the number of reviews on a Revenue Nomad profile, the menu,
# the page and the rest only for an admin, or a member Privacy 1.12 holds for whose Evidence Bank is open. In process, on its own clock.
run reviews-count npx tsx scripts/test-reviews-count.mts
# What the owner saw on Dec 31, 2026, on case studies made before the two-page look (scripts/test-cases-look.mts): a quarter is when and never a number,
# a blank in brackets is never sent, nobody else named under the title, labels as a list, Approve it with Undo, the own visit, and the form behind Talk to them.
run cases-look env LOOK_PORT="$PORT" npx tsx scripts/test-cases-look.mts
# The same for the owner first (RN_CASES=owner, RN_CASE_PAGES=owner; scripts/test-cases-owner.mts): the owner and the test members they made alone, past
# Coming soon, nothing before its Privacy day, every other public address not found. In process, then served as a new test member at 1440.
run cases-owner env OWNER_PORT="$PORT" npx tsx scripts/test-cases-owner.mts
# A hidden client on everything somebody reads (scripts/test-hidden-client.mts): one table, each way a name gets into the member's words by each page,
# link, PDF, proposal, bell and Home line they come out on. Every cell is "hidden" or "kept".
run hidden-client npx tsx scripts/test-hidden-client.mts
# The Revenue Nomad profile link pasted in set-up (scripts/test-rnpaste.mts, lib/rnlink/pasted.ts, RN_PROFILE_LINK): the page opened once, whose it is, one row a client, the daily limit, the one-word log, and the review in a real browser at 1440 and 390 (a build), in both set-ups.
run rnpaste env WALK=1 PORT="$PORT" npx tsx scripts/test-rnpaste.mts
# The card Revenue Nomad shows a member on its Overview page (scripts/test-rn-card.mts, lib/card, POST /api/v1/integrations/members/card, RN_CARD): off is
# 404, the keys, 60 a minute and 10,000 a day with Retry-After, the test key's made-up samples, who is a member, Home's picks as each plan names
# them, nothing changed by asking, nobody's name, email, phone or pay in an answer, a company set aside gone at once, lengths, logos. In process.
run rn-card npx tsx scripts/test-rn-card.mts
# Every outside connection against local fakes (scripts/test-connections.mts): Google connect and the contacts import, Gmail send only after the tap and never reading a message, Slack connect, document signing through the mailer, connecting Claude or ChatGPT, and Stripe's signed webhook (bad signatures refused, Pro once, replays change nothing). In process.
run connections npx tsx scripts/test-connections.mts
run robust env ROBUST_PORT="$PORT" npx tsx scripts/test-robust.mts
# While Merlin is away (an update) and past the 300 reads a minute: reads wait and come back by themselves, a save is never sent twice (scripts/test-away.mts).
run away npx tsx scripts/test-away.mts
# One tap, one run: credits, invites, emails, seats, pods and proposals carry an id Merlin keeps with the change, over a restart; an email left over from a stop is ended with the same key (scripts/test-once.mts).
run once npx tsx scripts/test-once.mts
# How long Merlin takes to stop for an update with each kind of connection held open: a spare one, a live line, a proposal being written, a browser, a save still arriving, one that never ends (scripts/test-quick-stop.mts, lib/stopping.ts).
run quick-stop env STOP_PORT="$PORT" npx tsx scripts/test-quick-stop.mts
# The built server stopped and started again in the middle of reading, typing and saving, the connection cut before and after Merlin took a save, killed at any moment of one, and an email left half way (scripts/test-restart-saves.mts).
run restart-saves env RESTART_PORT="$PORT" npx tsx scripts/test-restart-saves.mts
# Unlock company and Unlock email tapped as Merlin restarts, then Home and set-up through a restart, with RN_ONCE off and on: one charge, and the page shows what it paid for (scripts/test-restart-unlocks.mts).
run restart-unlocks env RESTART_PORT="$PORT" npx tsx scripts/test-restart-unlocks.mts
# What a reload gives back in a form and what the browser never holds: typed words only for a member the policy covers, never a pasted call, note or agreement (scripts/test-kept-forms.mts, lib/policy/keeps.ts).
run kept-forms env KEPT_PORT="$PORT" npx tsx scripts/test-kept-forms.mts
# The heap crash under a burst (scripts/test-load-burst.mts): the browser guard (3 retries with backoff, one read in flight per address, a 30 s timeout, held while failing or hidden), logo lookups against a hanging site (short timeout, misses kept, few sockets), then a server capped at 640 MB on a made-up seed: cold reads under 3 s, Home's first byte under 1 s and its download under 1.5 MB, 30 at once of each ways-in read while another member writes (worked out once, under 3 s), table, workflows, activity and logo bursts, memory under 900 MB and no crash.
run burst env BURST_PORT="$PORT" npx tsx scripts/test-load-burst.mts
# Home's day and company records hold no more the more members open them (scripts/test-day-memory.mts): what is kept for each member is facts alone, never their context or an old state. In process, made-up world.
run day-memory npx tsx scripts/test-day-memory.mts
# Batched state writes (lib/stateWrite.ts): partial and failed writev, a changed piece re-encoded, a UTF-8 split boundary, and a durable save read back by a new process. In process, made-up world.
run statewrite npx tsx scripts/test-state-write.mts
# Warm paths hold no more the longer the server runs (scripts/test-warm-memory.mts, lib/nearMemo.ts): 100 saves with the same 20 members reading, the old states still held a handful and the heap level. In process, made-up world.
run warm-memory npx tsx scripts/test-warm-memory.mts
# Crystal Ball days and Google companies kept across writes they never read (scripts/test-crystal-carry.mts, lib/radar/bucket.ts): they read no part named blind, a carried answer is byte-identical to one worked out anew after a follow, a credit, a visit or a sign-in, a profile or company fact works them out again, each member's window, and the seat index equals the scan. In process, made-up world.
run crystalcarry npx tsx scripts/test-crystal-carry.mts
run crystalcarryprod npx tsx scripts/test-crystal-carry-prod.mts
# No whole-table pass worked out at once on a served state (scripts/test-cold-passes.mts, RN_STRICT_PASSES=1): every Crystal Ball reader warms first; a minute's passes survive the next minute's; one pass however many callers. In process, made-up world.
# What the jobs count of a company's size and teams shows as a signal in the next answer, the kept passes notwithstanding: Crystal Ball and Home.
run rises-now npx tsx scripts/test-rises-now.mts
run coldpasses npx tsx scripts/test-cold-passes.mts
# On a cold start no scheduled job and no synchronous reader of a member's Crystal Ball works a whole pass out at once (scripts/test-cold-jobs.mts, RN_STRICT_PASSES=1): an unwarmed read refused, every job of POST /api/table/jobs on a state never warmed (grow's mutual sweep read Crystal Ball through contacts and Google's companies), then contactsReady and the synchronous readers after it. In process, made-up world.
run coldjobs npx tsx scripts/test-cold-jobs.mts
# Every reader of a member's Crystal Ball warms first (scripts/test-cold-readers.mts, RN_STRICT_PASSES=1): Home, the table, Crystal Ball, Companies' records, Warm paths, a company's ways in, Fractionals, peers, pipeline, Home's counts, first win, hiring now, Your network, the connector, Act now, the jobs and one by one grow's mutual sweep, the people a member knows, a pod's share view, the first-pod email, the weekly email and the Crystal Ball run (its emails and Slack), each on a state whose passes are not ready with no last answer on hand; a cold start with real companies never reads an empty ball. In process, made-up world.
run coldreaders npx tsx scripts/test-cold-readers.mts
# On a cold start no scheduled email reads "not ready yet" as "nothing for this member" (scripts/test-cold-emails.mts, RN_STRICT_PASSES=1): each warms first, a look that can't be ready marks nothing, and the next one sends.
run coldemails npx tsx scripts/test-cold-emails.mts
# Crystal Ball's shared passes from before while the newest state's are worked out (scripts/test-stale-passes.mts): under commits nobody waits on a pass; once commits stop every reader equals a fresh answer; a closure, a firm in review, a name taken down, an opt-out, a privacy setting, a company removed or merged never served from before; a member's own acts from the current state on the next read. In process, made-up world.
run stalepasses npx tsx scripts/test-stale-passes.mts
# No stretch of the thread over 200 ms in Crystal Ball's passes in steps on a world shaped like production's table (scripts/test-stretch.mts, scripts/bench-stretch.mts), under a heap cap of 1,024 MB; the slow log names a long stretch by pass and step and counts the collector. In process, made-up world.
run stretch npx tsx scripts/test-stretch.mts
# One table build per member at a time, latest wins (scripts/test-latest-wins.mts, lib/viewQueue.ts shared): ten asks on one state build once, asks across five writes during a build build twice (never side by side), each caller gets its state or newer, other keys run side by side, a failure blocks nothing. In process.
run latestwins npx tsx scripts/test-latest-wins.mts
# Cache headers and logos (scripts/test-static-cache.mts): public/ brand, brands, integrations, fonts and vendor files kept a day and served stale for a week, nothing set on /_next or /api, a busy logo asks again with 429 and any logo failure is the tile, never a 5xx. In process.
run staticcache npx tsx scripts/test-static-cache.mts
# Speed and loading, the owner audit of 2026-12-10 (scripts/test-loading.mts), in Chromium on its own server and a made-up seed: on a full load of Home, Crystal Ball, Find, Companies, Warm Paths and People no address is asked for twice and the whole table once; a reload brings the table back without its body (304) and never another member's; Crystal Ball draws before the whole table; 20 times from a company page to Companies with a tap while it loads, the loader never over 5 s, and a hidden tab's loader ends or offers Try again; no empty state or old count before a list's answer; another range on Crystal Ball keeps the page; one loading look, the sidebar's badge held on a reload, logo tiles with initials; one layout from the first draw (My Network with Your map above its four cards from the start, Home's map tile in its place in bones).
run loading env LOADING_PORT="$PORT" npx tsx scripts/test-loading.mts
# The speed fixes of 2026-12-09 (scripts/test-slow.mts): slow work said in the log by name and number only (lib/slow.ts), a build or a read under way joined across somebody else's change and never across the member's own, names read once.
run slow npx tsx scripts/test-slow.mts
# The nightly portfolio reader never holds the server (scripts/test-nightfreeze.mts, Dec 24, 2026): a first read of 400 companies, the same page again, co-investors, the list of 5,000 firms and the job itself on a table of production's size (24 MB), no change over 200 ms and the same companies and firms kept; the slow line names the job; the worker says its clean-up once. In process.
run nightfreeze npx tsx scripts/test-nightfreeze.mts
# Nor does the daily scan, or the other jobs that save (scripts/test-nightfreeze-scan.mts, Dec 24, 2026): four scans over 18 days on a table of production's size, with 400 career feeds, 1,500 board roles, roles merged, screened out and closed with credits given back; then the leaders' order, a process's first About texts, websites found, accounts deleted, size bands, 300 invites waiting and the weekly email. No change over 200 ms, no hold over 500 ms, the same companies, seats and roles kept. In process; email goes to a made-up server.
run nightfreeze-scan npx tsx scripts/test-nightfreeze-scan.mts
# A save never holds the one thread for long (scripts/test-save.mts): the copy and the JSON of a state of production's size (about 14 MB) made in slices (lib/stateCopy.ts) and equal to the built-ins', the thread never held longer than about 150 ms by a save, 130 changes at once all landing in order with a failed one refused alone, the state file whole valid JSON whenever it is read, and every waiting change saved when the process is told to stop. In process.
run save npx tsx scripts/test-save.mts
# rel19 (scripts/test-paging.mts): Companies paged from the server, 50 rows at a time (every tab, tile, quick filter and a search in the page's own order, none twice or missing, the counts over every company, each company exactly as the full view sends it, n capped at TARGETS_ROWS_MAX, 401 signed out), ?first=1&from=50, the full view's ETag and 304, /api/paths in brotli and gzip with the same JSON and Warm paths' rows trimmed, and the server-error alert (50 answers, more than 2%, a full 5 minutes, once an hour, top 3 paths, no real email) and Health's count.
run paging env PAGING_PORT="$PORT" npx tsx scripts/test-paging.mts
# The backup restore drill (scripts/test-restore-drill.mts, docs/RESTORE-RUNBOOK.md): a state built through the app, its daily snapshot and its off-site copy (SigV4 checked by a fake S3 on 127.0.0.1), restored from a cut-short and a deleted intel.json, from the off-site object (as a backup and as intel.restore.json), and from the admin export, every count exact, no upload over today's copy after a restore; gzipped snapshots (old .json ones still restore, 14 days across both); uploaded files to the bucket once each and back (restoreFiles), a deleted account's copies deleted (the only DELETEs); the admin's storage report and the once-a-day disk warning.
run restore-drill npx tsx scripts/test-restore-drill.mts
# [ux ws3] One nudge at a time (app/post/nudges.ts): which one shows, its words, and two toasts from one action as one sentence.
run nudges npx tsx scripts/test-nudges.mts
# The way around (app/post/navModel.ts, Sidebar.tsx): every page one link away, one item on and the right one, admin-only items for admins, the counts the table's own (place.ts placeRows), Home's search by page name. In process, on a made-up seed.
run nav npx tsx scripts/test-nav.mts
# The new design (RN_UI3, lib/ui3.ts, app/post/ui3): off sends nothing and keeps every place, optin for admins only, on for everyone with the new shell; Saved and Hidden; the seven-trait fit; scoped styles; no em dashes, AI words or percentages in its copy. In process.
run ui3 npx tsx scripts/test-ui3.mts
# The page layout audit (scripts/test-layout.mts, 2026-12-07): three page templates (Home, list, record), one top bar whose breadcrumbs follow the menu, one loading, empty and error state with Try again, six type sizes and 8px spacing, Find and Contracts in the menu, one main button and one credit offer per row, Watch confirms, the Step banner on Home only, one company page, Send for signature waits, Remove this seat guarded; then in Chromium at 1440 and 390 on made-up data: no sideways scroll, templates, type sizes, headings on one line, nothing over an avatar on My Network.
run layout env LAYOUT_PORT="$PORT" npx tsx scripts/test-layout.mts
# Warm paths 2 in a browser (RN_WARM2): every relationship and source state at 390 and 1280, the keep screen, Gmail on and off, and the flag off. Its own servers, 7541 up.
run warm2-pages npx tsx scripts/test-warm2-pages.mts
# A held selection never breaks a page (scripts/test-stale-select.mts, release review 2026-12-11): in Chromium on its own server and a made-up seed, Crystal Ball with a real company opened, then 7 days, Today, rapid switching and browser Back, and the same after a row picked in Table and tuning, with no render exception and the sidebar on screen; a page that breaks shows its error inside the page with the sidebar still working and Try again; Proposals' tab and Contracts' filter kept through another page and Back, from the address.
run stale-select env STALE_PORT="$PORT" npx tsx scripts/test-stale-select.mts
# The owner audit's app shell (scripts/test-shell-audit.mts, 2026-12-03): sidebar clicks draw in place with no table download, nav and bell counts from one source that hold still, the loading frame in the app's own look, one name per page (Companies, Workflows at ?p=workflows), breadcrumbs that drop a parent whole, the sidebar the same on every page, Coming soon under one line. In process.
run shell-audit npx tsx scripts/test-shell-audit.mts
# The Merlin brand, the only look (lib/skin.ts, app/landing/skin, app/post/ui3/skin.css): no switch (nothing reads RN_SKIN, no Me.skin, no live.skin, no brand cookie and the old one taken off, <html> marked in app/layout.tsx), no old palette, Fraunces or Geist left; the landing page with both join forms, Sign in, the beta link's panel (the normal trial, no beta price), pricing by the rules (14-day trial, Pro only while Close is hidden, monthly first), the questions, Works with and the view's own counts; the brand's tokens and fonts, every rule scoped; no em dashes, AI words, LinkedIn or percentages. A made-up seed in process, then against a server.
# The member whose link is pasted (SKIN_TOKEN) is past set-up, which has no sidebar.
SKIN_STATE=""
if [ -n "${SERVE_SEED:-}" ]; then
  SKIN_STATE="$TMP/skin-state.json"
  node -e 'const fs = require("fs"); const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).members[50]; fs.writeFileSync(process.argv[2], JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: m ? { [m.id]: { onboarded: true, fractionals: true, function: "Marketing" } } : {} }))' "$SERVE_SEED" "$SKIN_STATE"
fi
SERVE_STATE="$SKIN_STATE" RN_UI3=on serve skin npx tsx scripts/test-skin.mts
# The owner audit of 2026-12-03, homepage and sign-up (scripts/test-audit-signup.mts): the hero fills the first screen with Works with at its foot and two columns to 900px, chapter 06 is Contracts and the story names no made-up price or count, the plans' differing rows with Coming soon on one line and the trial's 40 a day beside Pro's none, one join label, a solid header button, one title, the code above the link in the emails, Welcome back for a returning email, and the waiting screen signing itself in (the laptop follows the phone only on its Yes) through the route with a fake mail API. In process.
run audit-signup npx tsx scripts/test-audit-signup.mts
# What search and answer engines read on the homepage (scripts/test-search.mts, lib/searchData.ts).
run search-data npx tsx scripts/test-search.mts
# The new design's people and give-to-get (scripts/test-ux4.mts): RN_CLAY off, 1 and optin (admins only; everyone else gets exactly what off answers, nothing sent to Clay); the shared person card's payload by plan and rule (a locked company described never named, name and title one purchase, email and phone 1 credit after the name, Find with Clay never in California, outside the US or at a company Merlin can't place, Message on Merlin or a drafted note, never sent by itself); the "Add · +1 credit" chips only where the server pays (+1, credit after it's checked at a company where the member's own seat waits, none past the cap or the pick-list limit, two a row at most); paid confirmations (a fact another member added pays its first 3 confirmers 1 credit each, then shows Verified <month year>; your own fact refused; one per member each time it is open; 12 months on it opens for one paid re-verification; the cap and the pending rule hold; Confirm · +1 chips only where it pays; the words on the credits page, FAQ, Terms, onboarding and the connector); a fact proven wrong takes back confirmation credits paid in the last 90 days (89 taken, 91 kept), never below 0, with a ledger line and a bell note, once). In process, on a made-up seed.
run ux4 npx tsx scripts/test-ux4.mts
# The company page's Intelligence view against its full record (scripts/test-company-intel.mts): the same people on both (Merlin's records and the member's own contacts there with no record), each person actionable (card, email, phone, public profile, Enrich, Draft a note), past fractionals as a way in ("Talk to <name>, who was their fractional CTO until 2026") by the name rules (a United States seat's public name, never a Californian, a Free member's locked company described and its holders never named, never their own seat or a current fractional in their function), who decides and who the role reports to, the no-path state's art and three steps, and the page's words. In process, on a made-up seed.
run cointel npx tsx scripts/test-company-intel.mts
# Add them for someone the member already sees (scripts/test-add-confirm.mts): the confirm sheet's prefill (name, title, Decides as Decision maker, their own profile link), an email found with the member's Clay never prefilled, never in the request and never in shared state (typed back in, refused), their Google contacts' email prefilled and labeled, the credit total by the day's cap, already on Merlin only the missing facts as fills on that record, and every entry point. In process, on a made-up seed.
run addconfirm npx tsx scripts/test-add-confirm.mts
# The earn buttons (scripts/test-earn-buttons.mts, owner 2026-12-05 "the add credit are ugly"): every button that earns a credit is one button in the app's box, a quiet lime wash with a hairline and a small flat credit coin read from its own words (+1, +3, a hollow pending +1, none when it earns nothing), never filled lime, 44 tall, wrapping on a phone, tone shifts for hover and press, and a ring; the add-confirm sheet's +1 per row and the add form's +1 are the same coin. In process.
run earn-buttons npx tsx scripts/test-earn-buttons.mts
# The people to target and every Open in Gmail (scripts/test-people.mts): the company page's warm paths in (people the member knows, fellow fractionals who held seats there) and direct paths in (who decides, the hiring leader, who the role reports to) in both views; the person view's tenure line (a start date on file, else "Start date not on file") and why they matter; the three contact states with their one action (You have their email; Merlin has their email; Not on Merlin yet: Enrich with Clay, Connect Clay in Settings, never in California, outside the US or with no HQ on file, Clay needs the website; Phone not on file); every Open in Gmail only with an address and always to, su and body, "No email on file for <first name>" otherwise with Copy note; Clay email only. Pure and source checks, made-up people.
run people npx tsx scripts/test-people.mts
# What a member's own import may and may not do (scripts/test-imported.mts): made-up contacts (Testcontact, example.com, 555-01xx) never earn and are never offered to the record, an imported connection never fills who decides, the likely hiring manager or who the role reports to on its own, Hiring now lists each opening once and marks a warm path by Warm Paths' own count, and the warm counts add up through an import and Open all. In process, on a made-up seed.
run imported npx tsx scripts/test-imported.mts
# Owner beta feedback on My Network, Warm Paths and sheets (scripts/test-netw-beta.mts): every sheet centered above phone width, Warm Paths' source line and See all N with a fresh read on return, Every way in's Open free and plan line, who to write to by the member's function (CMO, never CTO, for Marketing), My Network's exact counts, names from a page without stray quotes. Pure and source checks.
run netw-beta npx tsx scripts/test-netw-beta.mts
# Fresh-eyes fixes, truth and consistency (scripts/test-fresh-a.mts): what Google added counted one way and said the same on Home, Settings, Warm Paths and My Network; Google as contacts and calendar, never mail; one line for a locked email; the trial's toast and set-up say emails and phones cost a credit and name no other plan; a named locked company; Merlin's own research as the one source name; See email, headquarters, a 2 of 2 fit, the fix chip, one fit count, the join page's promise. Pure and source checks.
run fresh-a npx tsx scripts/test-fresh-a.mts
# Phase 3b (scripts/test-phase3b.mts): Warm Paths shows past fractionals as ways in before any import (at companies that fit the ideal client, by the name rules: a United States seat's public name, never a Californian, never the member's own seat or a current fractional in their function, a Free member's locked company described and nobody named), with the import invitation kept below; one drafted note per person shared by Warm Paths, the company page and the person card (kept per member per person, private, never exported, purged with the account, never sent by itself); onboarding's Not now at every step (nothing assumed, the answers kept, Finish setting up on Home). In process, on a made-up seed.
run phase3b npx tsx scripts/test-phase3b.mts
# The ideal client that learns and the richer fit (lib/idealClient.ts): learning from the member's own clients as of then, removals remembered, what they chose untouched, own clients never scored, a fact not on file never a miss, B2C matches D2C, an older ideal client loads, Sells to and Customer size, onboarding's picks, the connector.
run icpfit npx tsx scripts/test-icpfit.mts
# Click a column header to sort (scripts/test-sort.mts): text A to Z, numbers and money high to low, dates newest first, a second click reverses, blanks and locks last both ways, stable, never by a hidden value, and every listed table uses the shared header. In process.
run sort npx tsx scripts/test-sort.mts
# The QA fixes (scripts/test-qafix.mts): names that are a greeting or a page's words refused and hidden (and scripts/clean-bad-names.mjs on a copy), odd company names for review, outcomes counted only for stages that happened, no logo a 204, an unlock already done elsewhere a calm notice, Home's Crystal Ball line, ?sig= clamped; then in Chromium as a Pixel 7 on its own server: Back closes the sheet on top and keeps what was typed, its X never pops twice, a long search, logos, a used sign-in link, ?sig=2099-12-31.
run qafix env QAFIX_PORT="$PORT" npx tsx scripts/test-qafix.mts
# The QA fixes, batch B (scripts/test-qafixb.mts): Undo an unlock and the question before a spend, Unlock and send, Hide my name on my seats, the words (who sees a name, the free opens, PRO_STORY, plain words for a 500, the proposal's labelled blanks, Draft it's signer); then in Chromium at 1440 and as an iPhone 13: the top search keeps every letter and Add never opens, the price at rest, Undo, the full table failing then Try again, Fractionals at 1024, 44px targets.
run qafixb env QAFIXB_PORT="$PORT" npx tsx scripts/test-qafixb.mts
run d9-polish env D9_PORT="$PORT" npx tsx scripts/test-d9-polish.mts
# The QA fixes, batch 6U (scripts/test-qa6u.mts): the plan by name everywhere (Free, Pro, Close, Close trial: billing page, thanks, sidebar, renewal and trial emails, the credit history, the month's credits on a yearly plan), Home's trial card, one balance on the table, Unlock and send asks once, where a claimed seat was found, You've messaged, locked sites as dots; then in Chromium: the record modal at 768 with focus back, onboarding's chips by arrow keys, Fractionals at 768, 44px on touch.
run qa6u env QA6U_PORT="$PORT" npx tsx scripts/test-qa6u.mts
# The QA fixes, round 3 (scripts/test-qafix3.mts; the billing ones are in test-billing): the person card above its scrim with its own sections and Open the company for a locked person, facts held for a company the member added never counted as credits to earn (the wall, Home, onboarding, Your seats, the weekly email), a locked company's About locked whole and described by its free facts, one count of fits your ideal client everywhere. In process.
run qafix3 npx tsx scripts/test-qafix3.mts
# 20 members acting at once on their own server: every answer carries the member's numbers and the table version, no server errors, at most one table a minute each.
# Journeys end to end in Chromium (scripts/test-journey.mjs), on a made-up seed and a starting state made for them (Free, Pro,
# Close, Close trial, and Sales, Finance and Marketing personas), with the new design and its work pages on, billing live
# against a fake Stripe, and email, Gmail and Google against the fakes the script serves on PORT+50: a saved view's alert,
# a company unlock, an intro approved and sent once, pipeline to proposal to signature to Won, a workflow from a template,
# the reviewer's routes and personas, every primary page at 337, 779 and 1363 px, the keyboard, and axe-core. Screenshots
# and accessibility snapshots go to JOURNEY_OUT (default: a temporary folder the suite prints).
JSEED="${SERVE_SEED:-$TMP/journey-seed.json}"
[ -n "${SERVE_SEED:-}" ] || node scripts/make-test-seed.mjs "$JSEED" > /dev/null
node scripts/test-journey.mjs --state "$JSEED" "$TMP/journey-state.json" > /dev/null
JMOCK=$((MOCK_BASE))
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" JOURNEY_MOCK="$JMOCK" RN_PUBLIC_URL="http://localhost:$PORT" RN_ID_SECRET=journey-id-secret RN_SCHEDULER=0 \
  RN_UI3=on RN_WORKFLOWS=1 RN_WORKFLOWS_V2=optin RN_PROPOSALS2=1 RN_CONTRACTS2=1 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_journey_made_up STRIPE_WEBHOOK_SECRET=whsec_journey_made_up STRIPE_API_URL="http://127.0.0.1:$JMOCK/stripe" \
  STRIPE_PRICE_MONTH=price_j_m STRIPE_PRICE_YEAR=price_j_y STRIPE_PRICE_CLOSE_MONTH=price_j_cm STRIPE_PRICE_CLOSE_YEAR=price_j_cy STRIPE_PRICE_TOPUP=price_j_top STRIPE_PRICE_AIPACK=price_j_ai \
  RESEND_API_KEY=re_journey_made_up RN_EMAIL_FROM="Merlin <post@example.com>" RN_EMAIL_API_URL="http://127.0.0.1:$JMOCK/fake-email" \
  RN_GOOGLE=1 RN_SEND=1 GOOGLE_CLIENT_ID=journey-client.apps.example GOOGLE_CLIENT_SECRET=journey-secret-made-up RN_GOOGLE_API_TEST="http://127.0.0.1:$JMOCK/google" \
  serve journey node scripts/test-journey.mjs

# Phase 2 quality in Chromium (scripts/test-quality.mts) on the journey's made-up seed and state, and RN_UI3=on: one toast at a
# time from one live region, the deal's note textarea and its counter, Add a deal's inline value error and options, 44px targets on Pipeline
# and Workflows, Companies as a table, no /api/workflows2 while v2 is off, a 429 keeping the shell and trying again, no sideways
# scroll at 375, onboarding's link check, account menu, Not now and the deep link kept.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on serve quality env QUALITY_TOKEN=tok-ci-qa60-cffh0000 QUALITY_NEW=tok-ci-qa02-2l130000 npx tsx scripts/test-quality.mts

# Getting around Pods in Chromium (scripts/test-pods-ui.mts) on the journey's made-up seed and state, with Pods on: where the Pods
# item lands (no pods, one, several) and the section and Board filter it comes back to, the pod rail beside the folded sidebar,
# the switcher, Back through the sections, a direct plan link, Overview counting only what another member opens, Pods in the
# phone's bottom bar, the pod bar and its sheet, and the bar's sizes, type and short cards. It makes its own made-up pods.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_PODS=1 RN_POD_REACH=1 serve pods-ui npx tsx scripts/test-pods-ui.mts

# The top bar's search under stress (scripts/test-search-stress.mts, QA pass 2026-12-05, fixed 2026-12-06), in process and on the journey's
# made-up seed and state with billing on (Free, Pro, Close and the trial as they are): a website and a LinkedIn company link in every form,
# accents, a typo, pages and actions, a state by name, the best match first, typing that spends no lookups, a refused lookup said in the
# box, nothing locked named or sent on Free, the exact lookup's forms, and 20 members loading the table at once.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_search_made_up STRIPE_WEBHOOK_SECRET=whsec_search_made_up \
  STRIPE_PRICE_MONTH=price_s_m STRIPE_PRICE_YEAR=price_s_y STRIPE_PRICE_CLOSE_MONTH=price_s_cm STRIPE_PRICE_CLOSE_YEAR=price_s_cy STRIPE_PRICE_TOPUP=price_s_top STRIPE_PRICE_AIPACK=price_s_ai \
  serve search-stress npx tsx scripts/test-search-stress.mts

# The community screens against the quality bar (scripts/test-community-bar.mts, audit 2026-12-04), in Chromium at 1440 and 390 on the
# journey's made-up seed and state: Esc with nothing open stays on the page and closes Your card, How credits work opens in place
# and shows whole, an empty inbox with no row of zero filters and its purpose said once, Warm Paths saying who is missing with Connect your
# contacts, the invite's honest credit line, and the person invited seeing who invited them on the first visit.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on serve community-bar env COMMUNITY_TOKEN=tok-ci-qa60-cffh0000 npx tsx scripts/test-community-bar.mts
# Community > Fractionals under stress (scripts/test-fractionals-page.mts, owner 2026-12-16): one search box that narrows the list as
# you type and understands a sentence (removable chips, Enter keeps them), no total of everyone on file, never your own card, "Fractional"
# once in a title, one button a row, every filter in All filters alone and in pairs matching its count, a person's card, Connect, Message, Your card, How credits work, Referrals, Invite a fractional (name or email, Already on Merlin,
# their email asked for, a preview, nothing before Send), a slow directory and 250 cards, for Free, Pro and the trial at 1440 and 390.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on serve fractionals-page env SEED_FILE="$JSEED" npx tsx scripts/test-fractionals-page.mts
# Fresh-eyes flow fixes (scripts/test-fresh-b.mts): Draft a note opens the note or says why with the one fix, Warm Paths before an import, the intro ask to a past fractional, the invite sheet's email field, the header HQ and the Full record's ⋯, the journey's first step on Home, the strip's hide button, Join free. In process, then in a browser at 1440 and on an iPhone 13.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on serve fresh-b env FRESH_TRIAL=tok-ci-qa63-cxre0000 FRESH_FREE=tok-ci-qa60-cffh0000 npx tsx scripts/test-fresh-b.mts
# The top search never offers to add a company Merlin already has (scripts/test-search-add.mts, 2026-12-22): a slow look-up by exact name says it is looking and never shows Add; one that fails or never answers still offers it. In Chromium at 1440 and 390.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on serve search-add env FRESH_TRIAL=tok-ci-qa63-cxre0000 npx tsx scripts/test-search-add.mts
# Trust at the moment of decision (scripts/test-trustfix.mts, outside audit 2026-12-04), in process and in Chromium at 1440 and 390 on
# the journey's made-up seed and state: a slow table never shows "0" or "No one matches" (People, Hiring now), the pipeline's summary and
# cards on the member's own day across zones and midnight, People's scope and filters beside the count, How you know them before emails,
# credit labels at the action matching the ledger after it, one credits pill, and Proposals' counts including the earlier-way drafts.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_PROPOSALS2=1 RN_PROPOSALS3=on RN_CONTRACTS2=1 RN_WORKFLOWS=1 RN_SCHEDULER=0 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve trustfix npx tsx scripts/test-trustfix.mts
# The public audit's bar (scripts/test-public-bar.mts) on the same seed: legal pages, /data, /remove, /claim and the
# 404 in the Merlin brand (and the old look with no skin cookie), 44px phone header and footer targets, the hero's join error and the
# picked onboarding chips at 4.5:1, the sign-in dialog's arch, a bad ?k= link's note, and onboarding's Back and Forward.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on serve public-bar env PUBLIC_NEW=tok-ci-qa02-2l130000 npx tsx scripts/test-public-bar.mts
# The quality bar in Chromium (scripts/test-bar.mts, docs/QUALITY-BAR.md "How it's checked"): every public page and every page in the
# signed-in navigation, for Free, Pro, the trial and a member not set up yet, at 1440 and 390, on the journey's made-up seed and state with
# the brand, the new design and billing on. Fails on console, page and hydration errors, failed requests, broken images, internal links
# that 404, sideways scroll, the copy rules (scripts/copyRules.mts), a button outside the one system or off its sizes, a font outside the
# brand's, an empty state with no button, a phone target under 44, words cut off and controls drawn over each other.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_ULTRA=off RN_PROPOSALS=off RN_CLOSE_HIDDEN=1 RN_SOON=proposals,evidence RN_WORKFLOWS=1 RN_PROPOSALS2=1 RN_CONTRACTS2=1 RN_SCHEDULER=0 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve bar npx tsx scripts/test-bar.mts
# Every overlay on one system (scripts/test-overlays.mts; owner's QA, Dec 2026, UX-1, UX-3, UX-16): at 1350 by 896 as the trial member it
# presses one of each kind of button on every page in the navigation, the gear's pages, a company page and the settings sections, and for
# each dialog, drawer, menu, popover and panel that opens checks it is on the shared layer (app/ui/layer.tsx), takes focus, keeps Tab
# inside while it is modal, closes on Escape and hands focus back. Then by name: Find's panels, the Seats Tools panel, the pipeline's
# deal drawer and the proposal editor (Escape closes a menu and never leaves the editor).
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_PROPOSALS2=1 RN_PROPOSALS3=on RN_CONTRACTS2=1 RN_WORKFLOWS=1 RN_WORKFLOWS_V2=on RN_SCHEDULER=0 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve overlays npx tsx scripts/test-overlays.mts
# Pop-ups sit in the middle of the screen (scripts/test-popups.mts; owner, Dec 31, 2026): every dialog in app/ is on its list by kind, and
# each window that opens over the page and dims it is measured at 1440x900, 2000x1125 and 1440x600, with more in it and back, on servers of
# its own with made-up members: Pro, Free, set-up, a buyer's proposal and signing pages. The ones no made-up member can open: their style.
run popups env POPUPS_PORT="$PORT" npx tsx scripts/test-popups.mts
# Short cards (scripts/test-short-cards.mts, CLAUDE.md "Every interaction is easy, simple, foolproof and beautiful"; owner, Dec 6, 2026):
# the main member screens for Free, the trial and Pro, at 390 and 1440, on the same made-up seed and state as the bar. Fails on a card
# with more than one supporting line, a supporting line over 12 words, a sentence twice on one screen, or a "What this page is for" banner.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_ULTRA=off RN_PROPOSALS=off RN_CLOSE_HIDDEN=1 RN_SOON=proposals,evidence RN_WORKFLOWS=1 RN_PROPOSALS2=1 RN_CONTRACTS2=1 RN_SCHEDULER=0 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve short-cards npx tsx scripts/test-short-cards.mts
# The same screens with the first reply plan on Home (RN_FIRST_REPLY): its cards keep the same rules.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_ULTRA=off RN_PROPOSALS=off RN_CLOSE_HIDDEN=1 RN_SOON=proposals,evidence RN_WORKFLOWS=1 RN_PROPOSALS2=1 RN_CONTRACTS2=1 RN_SCHEDULER=0 RN_FIRST_REPLY=1 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve short-cards-plan npx tsx scripts/test-short-cards.mts
# How you get in (scripts/test-wayin.mts; owner, Dec 16, 2026, "UI issue"): one seat title everywhere ("Chief Marketing Officer -
# Fractional" is "Fractional CMO", 27 variants), "Joshua is their Fractional CMO" with "Since May 2026" under it, a cold note never
# counted as a way in and said by name ("Write to Alharith directly"), a named fractional who worked there leading a cold note on the
# card and in lib/wayIn.ts; then in Chromium at 390 and 1440 as the journey's Pro member, the way in answered by made-up routes: no
# node label over another, the legend or past the map, nothing past the card's edges, one left edge, the cold and warm wording.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_SCHEDULER=0 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve wayin npx tsx scripts/test-wayin.mts
# First win (scripts/test-first-win.mts, PMF F1: lib/firstWin.ts, lib/firstWinView.ts, ui3/FirstWin.tsx): each of the five counts
# traced to its company list, the distinct headline (never the sum), zero rows hidden, the ideal client limits, the member's own
# clients left out, every state, the next step's payoff before the ask, Free's three best opened once and a locked company
# described, never named, the reveal running again on a new source, fast, the copy rules; then over HTTP as the journey's made-up
# Free, trial and Pro members (each count against the test server's trace), and in Chromium at 390 and 1440 (FW_SHOTS keeps shots).
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_SCHEDULER=0 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve first-win env FW_SHOTS="${FW_SHOTS:-}" npx tsx scripts/test-first-win.mts
# Click through and edit your own past work (scripts/test-edit.mts; owner, Dec 15, 2026): every company logo and name is one
# tap to its page (app/post/CoLink.tsx), every seat of the member's own opens its editor (Edit seat: title, function, type, status,
# months, hours, rate, why they hired, remove), Key facts under the company header, and a fact a member added that two members
# reported shows its value with Verify. In process, then in Chromium at 390 and 1280 on the journey's made-up seed and state.
SERVE_SEED="$JSEED" SERVE_STATE="$TMP/journey-state.json" RN_UI3=on RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_bar_made_up STRIPE_WEBHOOK_SECRET=whsec_bar_made_up \
  STRIPE_PRICE_MONTH=price_b_m STRIPE_PRICE_YEAR=price_b_y STRIPE_PRICE_CLOSE_MONTH=price_b_cm STRIPE_PRICE_CLOSE_YEAR=price_b_cy STRIPE_PRICE_TOPUP=price_b_top STRIPE_PRICE_AIPACK=price_b_ai \
  serve edit npx tsx scripts/test-edit.mts

# Five personas walk the value loop in Chromium (scripts/test-personas.mjs), at 1440 px and on an iPhone 13, on the journey's made-up
# seed and a state made for them, the new brand and design on, billing live against a fake Stripe, email and Google against the fakes
# it serves on PORT+51: a new CMO joins from the homepage and opens a target (then on Free spends 3 credits and earns 1 back), a trial
# CFO imports a connections file and drafts a note (nothing sent without a tap), a Pro RevOps member back after a week (alert, open
# roles, a pipeline move), a Close member's proposal from a deal up to Send and the Evidence Bank, a contributor's seat, rate and
# confirmation with the benchmark floors. A dead end or an error fails it. Taps and seconds to first value, every finding and a
# score per persona go to PERSONA_OUT/findings.json with the screenshots (default: a folder under the logs).
PSTATE="$TMP/persona-state.json"
node scripts/test-personas.mjs --state "$JSEED" "$PSTATE" > /dev/null
PMOCK=$((MOCK_BASE + 1))
SERVE_SEED="$JSEED" SERVE_STATE="$PSTATE" RN_PUBLIC_URL="http://localhost:$PORT" RN_ID_SECRET=journey-id-secret RN_SCHEDULER=0 \
  RN_UI3=on RN_WORKFLOWS=1 RN_WORKFLOWS_V2=optin RN_PROPOSALS2=1 RN_CONTRACTS2=1 \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_persona_made_up STRIPE_WEBHOOK_SECRET=whsec_persona_made_up STRIPE_API_URL="http://127.0.0.1:$PMOCK/stripe" \
  STRIPE_PRICE_MONTH=price_p_m STRIPE_PRICE_YEAR=price_p_y STRIPE_PRICE_CLOSE_MONTH=price_p_cm STRIPE_PRICE_CLOSE_YEAR=price_p_cy STRIPE_PRICE_TOPUP=price_p_top STRIPE_PRICE_AIPACK=price_p_ai \
  RESEND_API_KEY=re_persona_made_up RN_EMAIL_FROM="Merlin <post@example.com>" RN_EMAIL_API_URL="http://127.0.0.1:$PMOCK/fake-email" \
  RN_GOOGLE=1 RN_SEND=1 GOOGLE_CLIENT_ID=persona-client.apps.example GOOGLE_CLIENT_SECRET=persona-secret-made-up RN_GOOGLE_API_TEST="http://127.0.0.1:$PMOCK/google" \
  serve personas env PERSONA_MOCK="$PMOCK" PERSONA_OUT="${PERSONA_OUT:-$TMP/personas}" node scripts/test-personas.mjs

# Fresh-eyes capture (scripts/fresh-eyes.mjs, docs/fresh-eyes.md), a smoke check only: each goal in scripts/fresh-eyes/goals walks
# the app as a newcomer would, at 1440 px and on an iPhone 13, on the journey's made-up seed and state with the goals' members added,
# and writes every step's screenshot, visible text, buttons and the reason for each press. It fails only when the capture itself breaks
# or a walk writes nothing; a member getting stuck is for the judge (people or agents with docs/fresh-eyes.md), never judged here.
FSTATE="$TMP/fresh-state.json"
cp "$TMP/journey-state.json" "$FSTATE"
node scripts/fresh-eyes.mjs --state "$JSEED" "$FSTATE" > /dev/null
FMOCK=$((MOCK_BASE + 2))
SERVE_SEED="$JSEED" SERVE_STATE="$FSTATE" RN_PUBLIC_URL="http://localhost:$PORT" RN_ID_SECRET=fresh-id-secret RN_SCHEDULER=0 RN_UI3=on \
  RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_fresh_made_up STRIPE_WEBHOOK_SECRET=whsec_fresh_made_up STRIPE_API_URL="http://127.0.0.1:$FMOCK/stripe" \
  STRIPE_PRICE_MONTH=price_f_m STRIPE_PRICE_YEAR=price_f_y STRIPE_PRICE_CLOSE_MONTH=price_f_cm STRIPE_PRICE_CLOSE_YEAR=price_f_cy STRIPE_PRICE_TOPUP=price_f_top STRIPE_PRICE_AIPACK=price_f_ai \
  RESEND_API_KEY=re_fresh_made_up RN_EMAIL_FROM="Merlin <post@example.com>" RN_EMAIL_API_URL="http://127.0.0.1:$FMOCK/fake-email" \
  RN_GOOGLE=1 GOOGLE_CLIENT_ID=fresh.apps.example GOOGLE_CLIENT_SECRET=fresh-made-up RN_GOOGLE_API_TEST="http://127.0.0.1:$FMOCK/google" \
  serve fresh-eyes env FRESH_MOCK="$FMOCK" FRESH_OUT="${FRESH_OUT:-$TMP/fresh-eyes}" node scripts/fresh-eyes.mjs

# Six in-process suites that existed but never ran here (so never in CI): the California rule everywhere a person
# shows (lib/california.ts), Ask Merlin as rules (lib/ask.ts), the company page and private notes, Lookalikes, who
# you know from each source (lib/paths), and the table workbench's one quote, one confirm.
run california npx tsx scripts/test-california.mts
run ask npx tsx scripts/test-ask.mts
# Plain-language company search (scripts/test-smart-search.mts, owner 2026-12-16): 40 sentences to filters (industries from the platform's list with synonyms, an agency the subject and never a Marketing filter, revenue and size in any phrasing, places, ownership, signals), the chips in the member's words, the range as asked through a link and Save as alert, the owner's sentence end to end (only agency rows whose band overlaps $4M to $10M, no-revenue companies left out and counted), confirmed versus possible (a band inside the range is a match, one that only overlaps it is possible, tagged and listed after the matches; $4M to $10M, $4-10m, $4M to $5M, $2B to $3B on a small fixture), and search_companies and find_clients reading the same sentence. In process, made-up companies.
run smart-search npx tsx scripts/test-smart-search.mts
run company-page npx tsx scripts/test-company-page.mts
# The company page on one scroll and the menu of six places (owner, Dec 22, 2026; scripts/test-pages.mts): no tabs and one lime button at every stage and plan, everyone and the way in said once, every old ability reachable, no locked name in anything sent to a Free member, every old address landing in its place, counts equal to lists; in Chromium at 390, 820 and 1280 on a made-up world (scripts/pagesWorld.mts) on a server of its own.
run pages env PAGES_PORT="$PORT" npx tsx scripts/test-pages.mts
run lookalikes npx tsx scripts/test-lookalikes.mts
# Likeness by weight (lib/like.ts, RN_LIKE2) against the older count of traits, on 200 made-up companies whose right answers are known; each rule by itself, the why line, and nothing changed while it is off.
run like2 npx tsx scripts/test-like2.mts
# The owner's data accuracy report (app/api/admin/accuracy, lib/table.ts accuracyReport): admins only, counts only (no name, website or About), each count on a made-up seed, and 40 random company ids, ids only. In process.
run accuracy npx tsx scripts/test-accuracy.mts
# The company page's facts put right where they show (owner, Dec 16, 2026): Key facts and the header open the fix sheet with a pencil, an admin's fix is
# everyone's at once, logos and names open the company (Evidence Bank and others), the widened industry map, the verified website, the lettered tile,
# and the accuracy report's new counts. In process.
run company-facts npx tsx scripts/test-company-facts.mts
run sources npx tsx scripts/test-sources.mts
run workbench npx tsx scripts/test-workbench.mts
# The owner's first-time audit, the app pages (scripts/test-audit-pages.mts): a recruiter posting is never a hiring signal and Companies sorts by fit first; My Network and Companies at a 1,040px laptop; My Network's empty list with no filter on; Warm Paths' one label a path and its loading picker; Rate benchmarks' heading and no Pro badge in the trial; Add from a list and Send for signature once; Workflows' names wrap; Fractionals' two tabs and How credits work. In process.
run audit-pages npx tsx scripts/test-audit-pages.mts
# The screen-by-screen audit of the find area (scripts/test-find-bar.mts): Find examples read in full, notes per plan, a company not opened yet described; People strip per plan; saved views name only live channels; Companies Watching tab, empty states with a button, one grid; Seats opens every seat, no Evidence call while Coming soon; Connect your network. In process.
run find-bar npx tsx scripts/test-find-bar.mts
# Find retired (owner 2026-12-15, scripts/test-find-out.mts): no Find in the nav; old Find routes land on Companies; Companies' Ask Merlin bar sets its filters; Crystal Ball's Lookalikes with a company search; saved lists still save. In process.
run find-out npx tsx scripts/test-find-out.mts
# The shared fixes of the screen-by-screen audit (scripts/test-shared-bar.mts): every member email in the Merlin brand; a signing link that doesn't work says what to do, with a button; a wrong sign-in or signing step is an expected answer, never a failed request; a missing logo answers an image with a 1 by 1 picture; toasts off open panels' controls; Coming soon's breadcrumb and sidebar; Account, Workflows, Hiring now, Find, Crystal Ball and Companies fixes. In process.
run shared-bar npx tsx scripts/test-shared-bar.mts
# The security findings of the owner's QA audit of 2026-12-10 (scripts/test-sec.mts): what /api/table and 34 other reads carry for nobody, Free, the trial and Pro (no admin block, no sign-in token, nothing that names a locked company or a person there); every admin read, request and action refused for a member (403) and for nobody; the Content-Security-Policy, Permissions-Policy and opener headers on every answer and no policy violation on any page in Chromium; the sign-in cookie and the two flags a script may read; emailed links once and for 15 minutes; Sign out in both menus; the permanent link only after a confirm. A server of its own with a made-up seed, fake Stripe and a mail catcher.
# The Referrer-Policy of every address, as a built server sends it, and what a real browser then sends (next.config.ts).
run headers env HEADERS_PORT="$PORT" npx tsx scripts/test-headers.mts
run sec env SEC_PORT="$PORT" npx tsx scripts/test-sec.mts
# The copy and messaging fixes of the 2026-12-06 audit (scripts/test-copyfix.mts): one action set in one order on every company surface, Write your note in place on the pipeline, nothing sold that can't be bought (Close, proposal alerts, Contracts under More), one plan label per card, own Gmail only when connected, the price sentences. In process.
run copyfix npx tsx scripts/test-copyfix.mts
# The production audit's fixes (2026-12-07): test records, case words, titles, deal status, seat counts, quick wins.
run quickwins npx tsx scripts/test-quickwins.mts
# One number everywhere (scripts/test-counts.mts): people you know, warm paths, companies hiring and seats are one count each (lib/counts.ts) on every endpoint, page and the connector; Act now keeps Strong fits or the top 10; every credit rule sentence reads lib/priceWords.ts. In process.
run counts npx tsx scripts/test-counts.mts
# One member, every page, the same numbers, in Chromium (scripts/test-numbers.mts, QA audit DATA-1, DATA-6, FUNC-6): people you know, warm paths, steps done, the trial's end in the member's time zone, credits, Seats, Hiring now's view tabs, and every Companies tab with every quick filter. A made-up world (scripts/numbers-world.mts) and a server of its own.
run numbers env NUMBERS_PORT="$PORT" npx tsx scripts/test-numbers.mts
# Actions that mislead or cannot finish (scripts/test-func.mts, QA audit FUNC-1 to FUNC-5, FUNC-7, FUNC-8, FUNC-10 to FUNC-12, DATA-2, DATA-3, DATA-4, DATA-9): a draft with blanks is never sent, downloaded or called ready; a note's claims map to the record and one function decides the way in; warm, known and cold paths; one fit wording and no "strong" under 5 of 9; no entry-level jobs in Hiring now; the member's function and ideal client lead Find and My Network; the rate chart, the timeline's marks and the small wiring. A made-up world (scripts/func-world.mts), the rules in process and the pages in Chromium on a server of its own.
run func env FUNC_PORT="$PORT" npx tsx scripts/test-func.mts
# Buttons that say one thing and do another (scripts/test-buttons.mts, button audit Dec 21 2026): one source check per fix (People and Companies sheets on a phone, Save as alert, the agent page's in-page links, Connect Granola, Write to on a company, Open and See for the one glossary, Find their email, Day 1's Copy and Get credits, quick filters that say why, Home's free card, busy, rates, invites, fit), then each touched button tapped in Chromium at 390 and 1440 on a made-up world (scripts/buttons-world.mts) on a server of its own.
run buttons env BUTTONS_PORT="$PORT" npx tsx scripts/test-buttons.mts
# Phase 0, trust (scripts/test-honest-states.mts, owner audit 2026-12-15, items 0.4 to 0.6): a failed load never reads as an empty result (search, Home's best move, Google's Read again now, a Gmail send that retries, a save that hangs); Crystal Ball's open roles say when they were last checked; a company or seat nobody confirmed reads Unconfirmed and stays out of the counts; Find, the trial's last days and a Stripe refusal say what the plan really does. In process, on a made-up world.
run honest-states npx tsx scripts/test-honest-states.mts
# A busy server on the page's side (scripts/test-busy-page.mts, speed update 2, 2026-12-24), with a made-up clock and server: "come back in 2 seconds" is no failure and no answer, so a page waits that long and draws, never five minutes; Home and Companies ask again by themselves; rows past the first 200 stay when the list is read again; "Show more" says when it failed; the whole table waits the longer of the two; the words say Merlin is busy.
run busy-page npx tsx scripts/test-busy-page.mts

# The Postgres mirror, phase A (scripts/test-db-mirror.mts, lib/db/README.md): against a real Postgres (RN_TEST_DATABASE_URL; CI's
# postgres service). Backfill, a change that matches, deletes, a burst of 200 writes that coalesce, Postgres down mid-run with
# every request answered and the JSON written, a full resync, flag off or no DATABASE_URL opening no connection, the match
# check spotting hand-made drift, and p95 of POST /api/table with the mirror within 10% of without, and the average too: one server that
# leaves the mirror out and takes it up again, in rounds of 20 saves each way. Servers on PORT and PORT+1.
run db-mirror env MIRROR_PORT="$PORT" npx tsx scripts/test-db-mirror.mts
# A deploy's restart with the mirror on (scripts/test-db-restart.mts, 2026-12-21): writes under load then SIGTERM, every
# answered write in the JSON file and Postgres matching it at the next start; a quiet restart matching; a company whose facts read
# as a fractional firm (a member's Add, the worker's About save) leaving in that commit, credits earned kept, and the next start
# matching with nothing removed on load; Postgres ahead of the file named in the start-up resync by collection and count.
run db-restart env RESTART_PORT="$PORT" npx tsx scripts/test-db-restart.mts
# "Fractionals to invite", once a month (scripts/test-invite-monthly.mts, lib/inviteMonthly.ts): the third Wednesday, who is listed and who is named (never someone known only from Google), once a member a month whenever the process ends, the cap, the button and the invite screen, one tap to stop, off by default, the admin's test and dry run. In process and child processes, a fake mailer on 127.0.0.1.
run invite-monthly npx tsx scripts/test-invite-monthly.mts
# The scheduled emails on the member's own clock (scripts/test-email-cadence.mts, lib/cadence, RN_EMAIL_CADENCE): Crystal Ball Mondays with Home's own picks, the weekly email Sundays, a pod that fits and fractionals to invite once a month; time zones and clock changes, the order under 3 in 7 days, the changeover, never twice, one tap to stop each, off by default, the admin's tests and 4-week count. In process, every email caught.
run email-cadence npx tsx scripts/test-email-cadence.mts
# Who Privacy 1.8 covers (scripts/test-policy-agree.mts, lib/policy/agree.ts): everyone who joins, by every way of joining; never a member from before,
# whose names show only while their own switch is on; pods with both kinds, both ways round; what waits for 1.8, member by member; no notice, no date.
run policy-agree npx tsx scripts/test-policy-agree.mts
# What a member types and has not saved (scripts/test-kept-text.mts, app/ui/keptText.ts): out of the browser in 30 days from its first word, set-up answers and proposal edits at Sign out; and every place in app/ and lib/ that writes to the browser's storage is on a list with what it keeps, so a new one that keeps typed text with no limit, or a longer one, fails. In process, on a made-up clock.
run kept-text npx tsx scripts/test-kept-text.mts
# "Can Merlin's emails name people you know?" (scripts/test-email-names.mts, lib/policy/names.ts, lib/cadence/own.ts): until a member says yes, each
# scheduled email is the very one they would get had they never connected Google; the answer, kept; off at once; gone with Google, asked again.
run email-names npx tsx scripts/test-email-names.mts
# The read models (scripts/test-read-models.mts, lib/views/README.md): members' Crystal Ball answers worked out by the worker and kept in
# Postgres. Over 90 rounds of random changes a fresh answer is the live one byte for byte; a plan ending, an account closed, a company
# taken out or renamed and a file deleted take effect on the very next answer, and Free never gets a locked company's name; a member's
# own change shows at once; a restart, a restored backup, builds out of order, two workers, Postgres and the worker away; shadow; HTTP.
run read-models env VIEWS_PORT="$PORT" npx tsx scripts/test-read-models.mts
# Nothing goes out twice (scripts/test-send-once.mts, lib/send, lib/table.ts sendDigests): the process killed while Gmail or the mailer has the
# request, then a new one on the same folder: a member's note becomes "Did your note to Dana go out?", the weekly email goes to the rest only.
run send-once npx tsx scripts/test-send-once.mts
# The guard on the mirror (scripts/test-db-guard.mts, lib/db/guard.ts): a start on an empty volume, half a file or an older backup
# deletes nothing from Postgres until an admin confirms the count; normal removals pass; a deleted account leaves the kept rows
# too. With the feed off and on, and on built servers. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run db-guard env GUARD_PORT="$PORT" npx tsx scripts/test-db-guard.mts
# The guard's refusal is never lost (scripts/test-db-hold.mts, lib/db/origin.ts): processes killed before Postgres took it, Postgres
# refusing it, away or slow, forced each time: the next start is refused too. An ordinary start goes through, and what it removes
# is kept aside first. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run db-hold npx tsx scripts/test-db-hold.mts
# Rebuilding intel.json from Postgres (scripts/test-db-restore.mts, scripts/restore-from-postgres.mjs, docs/RESTORE-RUNBOOK.md E): a
# production-sized state after 300 random commits comes back byte for byte, Merlin starts on it and the mirror goes on; what the
# script refuses; a loss confirmed by mistake undone; and a copy made without the feed. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run db-restore npx tsx scripts/test-db-restore.mts
# What must happen once, decided in Postgres (scripts/test-db-claims.mts, lib/db/claims.ts, RN_DB_CLAIMS): two processes whose states have not
# caught up with each other, and processes killed half way: Stripe events and credit lines, sign-in and connector codes, jobs, notes and the
# weekly email. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run db-claims npx tsx scripts/test-db-claims.mts
# Money given once with the order of steps forced (scripts/test-db-money.mts, lib/db/claims.ts beginMoney): one process stopped, or killed, at each
# step while the other asks for the same credits; a slow and a cut-off holder; an older file put back.
run db-money npx tsx scripts/test-db-money.mts
# The new admin (scripts/test-admin3.mts, lib/admin3.ts, RN_ADMIN3): off by default, admins only, no member's pipeline, network or
# notes by name before Merlin may record their steps, every old card and tool still reached, 1,000 members never over 50 ms at a time.
run admin3 npx tsx scripts/test-admin3.mts
# The steps members take (scripts/test-steps.mts, lib/steps, RN_EVENTS, Privacy 1.9): the list of what may be stored, who and from
# when, THE GATE (the switch off deletes steps and weekly totals, Postgres away or not), closing, 180 days, never on a signing or
# public page, and no request waits. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run steps npx tsx scripts/test-steps.mts
# What admins read of those steps (scripts/test-admin-steps.mts, lib/steps/read.ts, app/api/admin/people): only people whose steps
# may be shown, out at once with the switch off; visits, the Product page and a problem worked out by hand; mark fixed; admins only;
# Postgres away. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run admin-steps npx tsx scripts/test-admin-steps.mts
# Companies looking at fractionals (scripts/test-visitors.mts, lib/visitors, RN_VISITORS): off by default, the address never kept or said,
# who is never looked up, no name on one source's word, 3 others looked at and 10 others with a place before anyone hears of a company, one
# saved list a day with no member in it, 10 members at most, Wrong company and the owner's say, the scorecard, the screens, Off, closing, 60 days.
# Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run visitors npx tsx scripts/test-visitors.mts
# The new Who's looking page (scripts/test-look2.mts, app/post/ui3/look2, RN_LOOK2): off, nothing new is sent; what shows for what is picked,
# with counts that are the rows'; no name to Free in anything the server sends; a private link's reader to its maker alone; day and month
# ends; then a built server and Chromium at 390 and 1280. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run look2 env LOOK2_PORT="$PORT" npx tsx scripts/test-look2.mts
# Connect on Who's looking (scripts/test-look-connect.mts, lib/rnlink/known.ts, connect.ts, otherEmail.ts, RN_LOOK_CONNECT and RN_LOOK_EMAIL,
# both off): a profile Merlin knows is asked for once; only an email Revenue Nomad has links it, never a pasted link; a test member is linked to
# nothing; a code goes out only for the same profile, with the same words either way; then a built server and Chromium at 1440 and 390.
# Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run look-connect env LOOKC_PORT="$PORT" npx tsx scripts/test-look-connect.mts
# A member's own website (scripts/test-look-site.mts, lib/visitors/live.ts, liveView.ts, siteFor.ts, app/post/ui3/look2/site, RN_LOOK_SITE,
# off): what it is built with, one step on each screen, a test that says so, and its live page; the time of a visit in memory only and gone
# when the day ends, the counts by day and kind of page deleted after 60 days, with the website and with the account; then a built server
# and Chromium at 1440 and 390. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run look-site env LOOKS_PORT="$PORT" npx tsx scripts/test-look-site.mts
# Who's looking on Home (scripts/test-look-home.mts, RN_LOOK_HOME, off): which card shows, the member's own visits left out, one Slack post
# when a visitor to their public pages left, a lead told once by email and Slack, off as before; then a built server and Chromium at 1440
# and 390 for every state. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run look-home env LOOK_HOME_PORT="$PORT" npx tsx scripts/test-look-home.mts
# Commit versions and the change feed (scripts/test-db-feed.mts, lib/db/version.ts, lib/db/feed.ts): versions larger across
# killed processes, a clock set back and a lost volume; a reader that follows the feed alone ends with the state exactly over
# 400 random commits; restarts, outages, another writer, a full resync cut off half way, NOTIFY and pruning; and with the
# feed off, none of it. Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run db-feed npx tsx scripts/test-db-feed.mts
# Reads from Postgres (scripts/test-db-reads.mts, lib/data): off opens no connection; every question equal from memory and from
# Postgres over 250 random commits; no member's rows reach another; a member always reads their own change; Postgres slow, down,
# part way through a resync or wrong; no question scans a large table; and a built server in shadow and served from Postgres.
# Skips without RN_TEST_DATABASE_URL, except in CI, where it fails.
run db-reads env READS_PORT="$PORT" npx tsx scripts/test-db-reads.mts

run load env LOAD_PORT="$PORT" LOAD_MEMBERS=20 LOAD_SECONDS=20 LOAD_BUDGET=1 node scripts/test-load.mjs

# Own keys only (lib/ownKeys.ts): requests, other services' answers and the saved state hold no such key; every door reads that way, ordinary words a member typed stay (kept-words), and
# the suites that stand in for Google, Slack, Stripe, Revenue Nomad and account closing pass whole with such keys added. A change's draft (lib/cow.ts) is a deep copy in all it does.
run cow npx tsx scripts/test-cow.mts
run own-keys npx tsx scripts/test-own-keys.mts
run own-keys-doors npx tsx scripts/test-own-keys-doors.mts
run kept-words npx tsx scripts/test-kept-words.mts

# The tests' random numbers (scripts/dice.mjs, the one generator): no going round within a million, every size even, and no script with its own.
run dice node scripts/test-dice.mjs

# CI's jobs together run every suite above exactly once (scripts/test-ci-shards.mjs, scripts/ci-shards.mjs, .github/workflows/ci.yml): no
# suite dropped or run twice, and the job "test" fails when one is missing, skipped, failed or never reported.
run ci-shards node scripts/test-ci-shards.mjs
# On GitHub nothing is left out quietly (scripts/test-ci-skips.mjs, scripts/ci-skips.mjs): a missing browser or build stops the run, a suite that skips something not listed fails, every suite finds Playwright in npm's global folder and says SKIP when it leaves a part out. In process.
run ci-skips node scripts/test-ci-skips.mjs

[ -n "${LIST_SUITES:-}" ] && exit 0
echo
SECS=$((($(date +%s%N) - T0) / 1000000000))
SUMMARY="$(node scripts/test-summary.mjs "$TMP" "$SECS" 2> /dev/null || echo '{"error":"scripts/test-summary.mjs failed"}')"
if [ -n "${SUMMARY_JSON:-}" ]; then printf '%s\n' "$SUMMARY" > "$SUMMARY_JSON"; fi
if [ "$fails" -eq 0 ]; then
  [ -z "${LOG_DIR:-}" ] && rm -rf "$TMP"
  echo "Every suite passed."
else
  echo "$fails failed. Logs are in $TMP"
fi
echo "SUMMARY_JSON $SUMMARY"
exit "$fails"
