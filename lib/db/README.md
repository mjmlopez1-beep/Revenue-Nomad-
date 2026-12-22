# Postgres (phase A: the mirror)

Merlin's state is one JSON document (`RN_DATA_DIR/intel.json`), held in memory and changed through `mutate()` in
`lib/table.ts`. Phase A copies every committed state to Postgres as rows, **alongside** the file. The JSON file stays
the source of truth. Nothing reads from Postgres yet.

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
- A write by another process, or by a release without the feed, is noticed (`mirror_version` or `mirror_meta` moved):
  a full resync, or `*` in the feed at the next start.

## Phase B (sketch)

Reads move to Postgres one screen at a time, each behind its own flag, with the JSON file still written and the mirror
still checked:

1. Shadow reads: the screen's read runs against both, answers from memory, and compares (counts, ids and a hash of the
   answer); mismatches are counted per screen in the admin endpoint. A screen moves only after a week with none.
2. Order: the member's own small reads first (credits balance from `ledger.member_id`, follows, pipeline, profile),
   then company records (`facts.entity_id`, `seats.company_id`, `people.company_id`, unlocks by GIN), then the table
   build's shared part last (it reads nearly everything; it moves to precomputed per-member rows, not live queries).
3. Writes flip last: Postgres becomes the source of truth inside the same transaction as the change, the JSON file
   becomes the backup export, and `mutate()` turns into per-row transactions.

Redis: not a source of truth. It fits as (a) the cache of per-member built tables and Crystal Ball answers, keyed by
the state version so a commit invalidates them, shared by the web process and the worker; (b) rate limits and the
sign-in/session lookups now kept in memory per process, so more than one web instance can run; (c) a pub/sub channel
that tells other instances a commit landed. It comes in once reads leave the single in-memory state.
