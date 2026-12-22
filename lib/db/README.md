# Postgres (the mirror, the change feed and the first reads)

Merlin's state is one JSON document (`RN_DATA_DIR/intel.json`), held in memory and changed through `mutate()` in
`lib/table.ts`. Phase A copies every committed state to Postgres as rows, **alongside** the file. The JSON file stays
the source of truth. Reads come from memory unless `RN_DB_READS` says otherwise ("Reads" below).

## Switches

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The Postgres to mirror to. On Railway: a reference to `${{Postgres.DATABASE_URL}}` (private network). |
| `RN_DB_MIRROR=1` | Turns the mirror on. Without it, or without `DATABASE_URL`, nothing in `lib/db` loads `pg` or opens a connection. |
| `RN_DB_SSL` | Optional: `off`, `on` (TLS, chain not verified) or `verify`. Default: no TLS on `*.railway.internal` and local hosts, unverified TLS elsewhere (Railway's public proxy has a self-signed certificate). |
| `RN_DB_CHECK_MINUTES` | Minutes between match checks (default 15; 0 for none on a timer). |
| `RN_DB_BACKOFF_MS`, `RN_DB_BACKOFF_MAX_MS` | First retry after a failed write (1 s), doubling up to the cap (60 s). |
| `RN_DB_RESYNC_AFTER_MS` | Failing this long in a row means the next write that gets through is a full resync (5 min). |
| `RN_DB_REPAIR=0` | A mismatch found by the match check is only reported (default: repaired with a full resync). |
| `RN_DB_FEED=1` | Commit versions and the change feed (below). Off: none of it, as phase A. |
| `RN_DB_FEED_KEEP_HOURS` | Hours the feed is kept (72). |
| `RN_DB_READS` | Which questions Postgres answers (below): unset for none, `shadow`, a list, or `all`. Turns the feed on by itself. |
| `RN_DB_SHADOW_SAMPLE` | The share of reads compared with Postgres, 0 to 1 (0.1). |
| `RN_DB_OWN_WAIT_MS`, `RN_DB_READ_TIMEOUT_MS` | How long a read waits for the member's own last change (150), and for Postgres's answer (250), before memory answers. |
| `RN_DB_CLAIMS` | What Postgres decides happens once (below): unset for none, `money`, `codes`, `leases`, `limits`, a list, or `all`. |
| `RN_DB_WRITES` | Which of a member's documents are written to Postgres first ("Writes" below): unset for none, `follows`, `profile`, `pipeline`, `notifications`, a list, or `all`. Needs the mirror; turns the feed on by itself. |
| `RN_LEDGER_APPEND=1` | The credit ledger only ever gets lines added ("The ledger" below). Works without Postgres. |
| `RN_LEDGER_APPEND=fold` | The way back: the lines as they stand are written as a plain list at the start, before an older release runs. |
| `RN_DB_BALANCES=shadow` | Every member's balance worked out by Postgres too and compared, counts only ("The ledger" below). Needs `RN_DB_FEED=1` or anything that turns it on. |
| `RN_DB_BALANCES_MINUTES` | Minutes between those comparisons (10). |
| `RN_DB_READ_POOL` | Connections for reads (4), apart from the mirror's 5. |

The mirror never runs in the worker process (`RN_ROLE=worker`) or during `next build`.

## How it works

- `lib/db/hook.ts`: `lib/table.ts` calls `mirrorNote(state)` after the load and after each commit (`flush`, right after
  `persist()`). On the request path that is one flag check and an assignment.
- `lib/db/mirror.ts`: one loop at a time. It takes the newest state, diffs it against the rows Postgres holds and writes
  the upserts and deletes in one transaction. Commits that land while it works coalesce into the next pass.
  - Diff: a top-level collection whose object is the same as last time is skipped (a committed object never changes in
    place, `lib/cow.ts`). For the others, each row's hash is cached by object, so only new objects are serialized.
  - Failures: logged as a count and a code (never data), retried with backoff against the newest state. Behind past
    `RN_DB_RESYNC_AFTER_MS`: a full resync once Postgres answers.
  - Start: a full sync of the state as loaded from the JSON file (`mirrorLoaded`), then the changes committed since as an
    ordinary diff. A change can commit before the start-up compare runs: on 2026-12-21 the alerts' watch pass, started by
    the first page load after a restart, wrote a new key (`alertWatch`) first, and the compare of that newer state read
    `(kv) (memory 6, Postgres 5)` as if Postgres had lost a row. So the start-up line is about the file alone.
    Empty tables mean a backfill (batches of about 5,000 rows a transaction, progress logged by count).
    Otherwise each collection's count and set hash are compared and only the collections that differ are read back and fixed.
    The line names each collection that differs with both counts, and the done line what it wrote and removed per collection
    (counts only). Rows removed at a start are rows Postgres held and the loaded state does not: on 2026-12-21 that was a
    company a member added whose About reads as a fractional firm, which every load removes (`Fractional firms removed on
    load`, lib/firmRemoval.ts) while the running process kept it, so `companies 1 removed; values 4 removed`. Since then
    such a company leaves in the commit that writes the fact naming it (lib/table.ts firmsWritten, the load's own rule
    and removal), so a start no longer finds one. A collection removed at a start with no `Fractional firms removed on
    load` line is a write that never reached the JSON file.
- Match check: per collection, the row count, an order-independent set hash (XOR of `md5(id || ' ' || hash)`), and
  documents whose content no longer matches the `doc_md5` written with them. It logs `db mirror: match (...)` or
  `db mirror: MISMATCH in N collection(s): ...` (names and counts only). It runs on a timer and from
  `GET/POST /api/admin/db-mirror` (admins only: `{ "op": "check" }` or `{ "op": "resync" }`).
- `/api/health` is untouched and never waits on Postgres.
- Migrations (`lib/db/migrate.ts`): `schema_migrations`, applied once under an advisory lock, every statement idempotent.

## The guard (`lib/db/guard.ts`)

A start makes Postgres match the JSON file, so a lost volume, half a file or an older backup would delete the newer copy.
The mirror refuses such a pass whole, whatever flags are on: nothing is deleted or written, one line says so with counts, `GET
/api/admin/db-mirror` shows `refusing`, and a restart keeps refusing (`mirror_meta.hold`). Requests and the JSON file go on.

A refusal is written to `mirror_meta` before it is said, and tried again until it is. Where the state came from is also kept on
the volume (`intel.origin.json`, `lib/db/origin.ts`), written before a backup takes the file's place and removed once a start has
gone through or an admin has confirmed: a restart is refused too when Postgres was away and never heard of the backup. No such
file means an ordinary state; one that can't be read counts as a backup. What any start does remove or write over goes to
`replaced_rows` in the same transaction, whatever flags are on.

| Refused | When |
| --- | --- |
| The state came from a backup, or began with no file | Postgres holds any row it does not |
| A key collection (companies, seats, people, members, facts, unlocks, ledger, profiles, pipeline, ...) | over 5% and over 10 rows missing, or all of 3 or more |
| Members with a plan | more than 2 gone, deleted accounts aside |
| A key singleton (billing, closures, connections, ...) | gone |
| Everything together | over 2% and over 100 rows missing |
| A running process's commit | half of everything, or a key collection of 100 rows emptied |

The most a start ever removed on purpose was 5 rows of 58,545, so these are far from normal and still catch half a file.
It ends when a start finds a file that has the rows, or an admin sends `{ "op": "confirm", "rows": N }` with the very count
`refusing` names. A confirmed loss goes to `replaced_rows` for 30 days. A row a later commit removes, a fact taken down and
every trace of a deleted account leave `replaced_rows` in the same transaction.

## Rows

Every table has `id text`, `doc jsonb` (the record as JSON), `hash` (sha1 of the record's JSON, the diff key),
`doc_md5` (md5 of `doc::text` at write time, for the tamper check) and `updated_at`. Hot-read columns are
**generated** from `doc`, so writes stay a plain upsert.

Row ids: a record's key; an array element's own `id` when it has one; a string element is `=<value>`; anything else
is `~<content hash>`. A repeated id in one array takes `#2`, `#3`, ... Array order is not stored (readers sort by `at`).
A document jsonb cannot hold as it is (a NUL, or a lone surrogate) is stored as `{"$json": "<text>"}`.

| State key | Table | Row | Indexed (generated) |
| --- | --- | --- | --- |
| `companies` | `companies` | one per member-added company (`id`) | `member_id` (by) |
| `engagements` | `seats` | one per seat (`id`) | `company_id`, `member_id` |
| `contacts` | `people` | one per person (`id`) | `company_id`, `engagement_id` |
| `members` | `members` | one per member (`id`) | `email` (lower case) |
| `values` | `facts` | one per fact (`entityId.field`) | `entity_id`, `member_id`, `domain` (website facts) |
| `unlocks` | `unlocks` | one per fact key, doc = member ids | `entity_id`, GIN on `doc` |
| `verifications` | `verifications` | one per fact key, doc = member ids | `entity_id`, GIN on `doc` |
| `ledger` | `ledger` | one per credit line (content id) | `member_id` |
| `profiles`, `follows`, `pipeline`, `moves` | same name | one per member (id = member id) | primary key |
| `conversations` | `conversations` | one per conversation (`id`) | `member_a`, `member_b` |
| `signals` | `signals` | one per signal (content id) | `member_id` |
| 64 smaller collections (`seen`, `held`, `confirms`, `leaders`, `found`, `proposals`, `documents`, ...; list in `collections.ts`) | `state_rows` | one per record, keyed (`collection`, `id`) | (`collection`, `member_id`), (`collection`, `company_id`) |
| singletons and any key not listed (`flags`, `scan`, `digest`, `billing`, `connector`, `radar`, `funding`, ...) | `state_kv` | one per top-level key | primary key |
| (mirror bookkeeping) | `mirror_meta` | `mirror`: rows and last write | |

A mapped key whose value is not the expected shape is kept whole in `state_kv` (its table holds no rows), so nothing
is ever lost. The member seed (`data/intel-seed.enc`) is a read-only file and is not mirrored.

Candidates to split out of `state_kv` in phase B (large, read on hot paths): `billing` (plans by member), `scan`
(roles), `connector` (saved searches by member).

## The change feed (`RN_DB_FEED=1`, with the mirror on)

Every commit gets a version, and Postgres records what changed at it. Off by default: with it off no version is given, no
file is written and migration 2 (the tables below) never runs. `RN_DB_READS` turns it on by itself.

- **The version** (`lib/db/version.ts`): the time in ms, or the last version plus one when that is larger, given as the
  commit is served (`mirrorNote`). A number is only given out while it is at or under the one kept on the volume
  (`commit-version`, moved ahead in the background), and a start begins above it: strictly larger across restarts, kills
  and a clock set back. A lost volume goes on from the clock, or from Postgres's version when that is larger. Opaque:
  larger is later, nothing more.
- **In Postgres**, in the transaction that writes the rows: `mirror_version` (one row: the version held whole, `syncing`
  while a full resync writes in parts, `horizon` the newest pruned one), `commits` (version, the one before, kind) and
  `changes` (per version and collection: ids written, ids deleted, members whose own records changed, or `whole` when more
  than 2,000 rows or not known), then `NOTIFY merlin_changes` with `{ v, prev, c: [collections] }`.
- **Reading it** (`lib/db/feed.ts`): `currentVersion()`, `versionOf(state)`, `heldVersion()`, `whenHeld(v, ms)`,
  `changesSince(n)`, `onHeld(fn)` in this process, `listenFeed(fn)` in another. `complete: false`: the feed no longer
  reaches back that far (`RN_DB_FEED_KEEP_HOURS`, 72), so take everything as changed. The collection `*` says the same.
- Commits a few ms apart share one Postgres transaction, under the newest one's version: `changesSince` an earlier one
  names them all.
- `members: null` means not known (a singleton such as `scan`): take it as any member. `members` says whose records
  changed, not who can see them: a reader of companies goes by the ids.
- **The exact text** (`lib/db/exact.ts`): each row keeps the record's own JSON (`body`) and its place in its array or record
  (`pos`), and `mirror_meta` the state's keys in order, so `scripts/restore-from-postgres.mjs` rebuilds `intel.json` byte for
  byte (docs/RESTORE-RUNBOOK.md, E). The match check covers both. Rows from before get theirs at the first start.
- `replaced_rows`: what a start's full sync deletes or writes over, as it was, for 30 days. A start on a lost volume (an
  empty state) or an older backup makes Postgres match it; these rows are then the newest copy there is.
- A write by another process, or by a release without the feed, is noticed (`mirror_version` or `mirror_meta` moved):
  a full resync, or `*` in the feed at the next start.

## Reads (`RN_DB_READS`)

`lib/data` is the typed way to ask the state a question. Each question (`lib/data/questions.ts`) has two answers that must
agree: from memory, as the code reads today, and from Postgres, one statement on indexes. `ask(name, args, state)`
(`lib/data/ask.ts`) picks which; `RN_DB_READS` (`lib/data/mode.ts`) decides.

| Question | Asked with | Postgres reads | Asked by |
| --- | --- | --- | --- |
| `credits` | member | `ledger` by member, from the index alone | the unlock quote |
| `follows` | member | `follows` by key | sampled on each table load |
| `profile` | member | `profiles` by key | the connector's set-up check |
| `pipeline` | member | `pipeline` by key | sampled on each table load |
| `notifications` | member | `state_rows` (`inbox`) by key | the bell |
| `conversations` | member | `conversations` by either side | the unread count |
| `unlocks` | member | `unlocks` by GIN | sampled on each table load |
| `company` | member, company | `companies`, `seats`, `people`, `facts`, `unlocks`, `verifications` | sampled when a company's notes load |

- **Scope**: the member who asks is in every WHERE. A company's fact comes without its value unless the query finds they
  added it, unlocked it or their plan opens it, and a plan never opens an email, a phone, who held a seat or their role: a
  caller that forgets a check gets less, never another member's rows. The seed's own seats and facts are not in Postgres:
  the caller names them (`seedSeats`, `seedPeople`) and adds what the seed holds.
- **Shadow** (`RN_DB_READS=shadow`): memory answers. A sample is asked of Postgres after the answer, one at a time, and
  compared at the same version, so a mirror a few ms behind is not a mismatch.
- **Served** (`RN_DB_READS=credits,notifications` or `all`; `shadow,credits` shadows the rest): Postgres answers. A read
  waits for the last commit that changed the member's own records (`lib/data/own.ts`), then for the answer. Late, slow,
  down or part way through a resync: memory answers, counted by reason. Three failures in a row: Postgres is left alone
  for 5 seconds. One mismatch in the sample gives the question back to memory until the next start.
- **Counts**: `reads` in `GET /api/admin/db-mirror`, and a `db reads:` log line every 15 minutes. Never an id or a value.
- **Off**: unset `RN_DB_READS` (and `RN_DB_FEED`) and restart. The tables stay; nothing reads or fills the feed's.
- `scripts/test-db-reads.mts` holds each question to this (equality, isolation, own writes, outages, no scan of a large
  table); `scripts/bench-db-reads.mts` times them.

## Claims (`RN_DB_CLAIMS`, off by default)

The first steps of the write flip (`lib/db/claims.ts`): what must happen once whatever number of processes run is decided
by a unique key or a lease. The state keeps every check it has; these come on top, so turning them off is unsetting the
variable and restarting. They need `DATABASE_URL` only, not the mirror, and have a pool of their own (3).

| Word | What | When Postgres does not answer |
| --- | --- | --- |
| `money` | `money_keys`: each Stripe event, and each plan or top-up credit line, claimed (`begun`) before the write and `done` once it is on the disk. A lease per member while their plan moves between tiers | Stripe hears 503 and sends it again; a plan's month waits for the next visit; a move between plans is asked to try again |
| `codes` | `once_keys`: a sign-in link, code or waiting browser used once, wrong codes counted together. `handoffs`: the connector's requests and codes, Google's, Slack's and Approve and send's states, and what an unlock opened (Undo), so a restart in the middle loses none | the state and this process's memory decide, as with this off: nobody is locked out |
| `limits` | `limits`: rate limits and the scraping guards, each process's counts added together 4 times a second, and before the answer for sign-in, codes, emails and sign-ups (`limitedNow`). `agent_spend`: what a member's agents spent today, taken before the spend. Unlogged tables, keys hashed | never no limit: each process keeps to its share (the limit over the processes seen in the last 2 minutes, half when not known), and what it counted is added once Postgres answers (for the agents' spend, each keeps to its share 10 seconds more, until the others have told theirs). Only one process cut off from Postgres while the others reach it: over by at most that one's share |
| `leases` | `leases`: one process looks for due work, and each job and the billing sweep runs in one, renewed while it runs, free 2 minutes after a process dies. `once_keys`: each note and each weekly email claimed before it goes | the work waits for the next look |

**No process removes or takes over a money claim another live process may still be on, and none forgets one that is done.**

- A claim is renewed while its process works, and settled by what that process's own state holds; if Postgres is away then,
  it is said again until it is heard. A process that stood still past its claim gives nothing.
- A process that dies leaves its claim `begun`. Its own next start takes it up once it has run quiet for 2 minutes: only a
  process that started after the claim was made may, because only the file of the one that died says whether the credits
  are in. One that was running all along waits (Stripe hears 503).
- `done`, and not in this state (an older file put back, or a second process with its own file): nothing is given, and
  Stripe hears 503, never "handled". `claims.behind` counts it. After a restore an admin decides: `GET /api/admin/db-mirror`
  shows `claims.missing`, and `POST { "op": "forget-money", "keys": N }` lets those be given again. Merlin never does it itself.

Keys are hashes or Stripe's and Merlin's own ids; nothing that signs anyone in is kept. `scripts/test-db-money.mts` forces every
order of steps and kills at each.
`scripts/test-db-claims.mts` holds two processes with diverging states, and killed ones, to this.

`scripts/test-db-limits.mts` holds the limits, the spend, the plan moves and Undo to this. Still by one process alone: jobs an admin
starts by hand, and Health's counts of who tripped a limit.

## Writes (`RN_DB_WRITES`, off by default)

Step 4 of the write flip (`lib/db/writes.ts`): a member's follows, profile, pipeline and bell go to Postgres **first**, and
the JSON file is still written with every change.

- **A batch of changes** (`flush` in `lib/table.ts`), in one transaction before it is served: each document it changed is
  updated only where its row still has the version (`rev`) this process read, and the whole change (credits and the rest
  included) goes to `journal` as a patch. Then it is served, the file is written, and only then is the member answered.
- **Another process changed a document meanwhile**: nothing is written, the newer ones are read, and the batch runs again on
  them. 20 times in a row: "Others are changing the same thing right now."
- **A process that ends between the two**: the next start applies the journal to the file, so the change is whole or not
  there, never a document without its credits. Journal rows go about 2 seconds after the file holds them.
- **Postgres silent**: the change goes to the file alone, which notes the documents (`State.writes`), and they go up once
  it answers (tried every 2 to 60 seconds). Changed on both sides meanwhile: Postgres's stands, the other copy goes to
  `replaced_rows`, counted as `asides`.
- **Which side is right at a start**: `doc_truth` and `State.writes`. On since the file was written: Postgres. Any change
  with it off: the file. A file that lost what Postgres holds, or a mirror that is refusing: nothing is deleted, this stays
  off for the run (`mode: refused`) and members go on with the file.
- **Turn on**: set it and restart; the log says `db writes: on`. **Off**: unset it and restart; nothing to copy back.
  **Before putting an older backup back, turn it off first**: with it on, these four stay as Postgres has them.
- The mirror leaves the four alone, still names them in the feed, and the match check still compares them.
- **Current across processes**: a change names its documents on the channel `merlin_docs` as it commits, and every other
  process reads them again and serves them, within milliseconds. A line that dropped, a notice too long to name them all, and
  every 30 seconds in any case: all versions are compared.
- `writes` in `GET /api/admin/db-mirror`: `mode` (`up`, `down`, `refused`) and counts. `scripts/test-db-writes.mts` proves it.

## The ledger (`RN_LEDGER_APPEND=1`, off by default)

Step 5's first half (`lib/ledger.ts`). What used to change, move or take away a credit line (Undo, a fact taken back, a waiting
credit paid, two records merged) adds a line that names it instead. `ledgerOf(state)` reads the lines as they stand with that
applied: the same list as before, so balances, limits, counts and members' credit history do not change. Read lines through
it; `state.ledger` itself is for adding. The plain sum of every line's `delta` is always the balance.

- Lines from before stay as they are. The one exception is an account deleted for good: its lines go.
- Switched off later, a state that holds such lines goes on adding them. **Once on, never run a release from before this one on
  the state**: it reads such lines as lines of their own. Balances start right and then go wrong: a refund can count an undone
  unlock as still paid, and a waiting credit can be paid twice. `RN_LEDGER_APPEND=fold` is the way back, one restart first:
  the steps are in `docs/RESTORE-RUNBOOK.md`, "Going back to an older release".
- Every commit is checked to have only added; the log says `ledger: a committed line was changed` should one not have.
- **Shadow balances** (`RN_DB_BALANCES=shadow`, `lib/db/balances.ts`): all balances summed by Postgres and compared with the
  app's at the same version, every 10 minutes. `balances` in `GET /api/admin/db-mirror`: `cleanRuns`, `mismatches`, `unpaired`.
  Counts only; nothing is served from it, nothing is locked.
- `scripts/test-ledger.mts` holds both to this.

## Phase B: retiring the mirror (design)

Goal: more than one web process. Today each would copy its own memory over Postgres. A lease on the mirror would only choose whose
memory wins; so the mirror is retired one collection at a time, the way `writes.ts` already took four away: each document has a
`rev`, a change is written only over the version it read, every process hears of it, and the mirror leaves the collection alone.
A change that touches several collections is one transaction, moved ones and all, and the whole change goes to `journal`.

**0. One shared version, first.** Every change takes its number from one row in Postgres, in its own transaction, so numbers have no
gaps and follow commit order in every process. `State.rev.n`, the feed, ETags, read models and the stored company lists all carry
that number; the per-process counters and the renumbering at a start go. The cost is that changes queue on that row, for the
length of one write. With Postgres away the number stands still and each process serves live answers, storing none. A restored
backup starts a new line, as now.

| Step | Moves to Postgres first | Needs |
| --- | --- | --- |
| 0 | The version, and a line for each change | nothing |
| 1 | Follows, profiles, pipeline, bell: built, off (`RN_DB_WRITES`) | nothing; before 0 it is fine with one process |
| 2 | Small records one member owns: seen, visits, moves, voice, drafts, templates, alert choices, notes, usage | 0 |
| 3 | Money, as one: ledger, unlocks, confirms, verifications, billing, referrals | 0, `RN_LEDGER_APPEND`, `RN_DB_CLAIMS` |
| 4 | Company records, as one: companies, seats, people, facts, names, merges, leaders, claims, scan | 0, 3 (a fact and its credit are one change) |
| 5 | Accounts: members, tokens, sign-ins, closures, hidden names, forgets | 0, and 2 to 4 (a deletion reaches them all) |
| 6 | Messages, peers, pods, connections, network, paths | 0 |
| 7 | Proposals, documents, signatures, evidence, workflows, sent links, integrations, radar, digest | 0 |
| 8 | What is left (flags, job runs, counters). The mirror is deleted; the file becomes a nightly export | all of them |

- **Ships without another:** 0 and 1 any time; 2, 6 and 7 in any order after 0. 3, then 4, then 5, in that order. Each has its own
  word in `RN_DB_WRITES`, off by default. Singletons that hold a record by member (billing, radar, network, ...) become a row each
  in the step that moves them.
- **Before each is on:** a week of shadow, the change made both ways and compared, with no difference; and its suite with two
  processes, one killed in the middle.
- **Rolled back, 1 to 7:** take the word away and restart. The file is still written before the member is answered, so nothing is
  lost: `doc_truth` turns the collection over to the file and the mirror copies it again. With several web processes running, go
  back to one first. 3 also keeps the ledger's rule (`RN_LEDGER_APPEND=fold` before an older release); take 4 back before 3.
- **Rolled back, 0:** its flag off and a restart: a new line, stored answers are built again. Not while 2 to 7 are on.
- **Rolled back, 8:** the one step without a switch. The file is made from Postgres (`scripts/restore-from-postgres.mjs`) and put
  in place. So it comes last, after a month with 1 to 7 on.
- **A second web process** needs 0 to 7, uploads off the volume, and one owner for each scheduled job. Until then, one.

What it gives on the way: from 3 on, credits are safe on their own row locks; after 4 the lists can be read from Postgres and
memory stops growing with the data; from 1 on, a lost volume loses less and less.

Redis: not a source of truth. It fits as (a) the cache of per-member built tables and Crystal Ball answers, keyed by
the state version so a commit invalidates them, shared by the web process and the worker; (b) rate limits and the
sign-in/session lookups now kept in memory per process, so more than one web instance can run; (c) a pub/sub channel
that tells other instances a commit landed. It comes in once reads leave the single in-memory state.
