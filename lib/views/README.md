# Read models

Heavy per-member answers are worked out in the background worker, kept in Postgres, and served as finished rows by the
web process. Off by default.

## Switches

| Variable | Meaning |
| --- | --- |
| `RN_VIEWS=shadow` | Build, store and compare. Members still get the live answer. Counts only, in the log and at `GET /api/admin/views`. |
| `RN_VIEWS=1` | Serve the stored answers. |
| unset | Off: no connection, no module loaded, no version written into the state. |

It needs `DATABASE_URL` (the same Postgres as the mirror) and the worker (`RN_WORKER=1`), which does the building. The
mirror itself (`RN_DB_MIRROR`) is not needed. `RN_DB_FEED=1` makes the commit numbers the change feed's own. Tunables,
each with a production default, are in `lib/views/env.ts`.

## Turning it on

1. `RN_WORKER=1` is on already. Set `RN_WORKER_NODE_OPTIONS=--max-old-space-size=2048`: the builder reads the whole table.
2. `RN_VIEWS=shadow`. Watch `views web:` lines for a day: `shadow.mismatch` must stay at 0.
3. `RN_VIEWS=1`.

To turn it off, remove `RN_VIEWS`. The first change after that takes the version out of the state, and nothing is counted
or written any more. The tables can stay: turned on again, the state starts a new line, and no answer from before is used.

## What is stored

| Kind | Holds | Read by |
| --- | --- | --- |
| `crystal.range` | a member's Crystal Ball days, every day kept, with open roles and "Why not" candidates | Crystal Ball, Home's list, Today's moves, Warm paths, a company's way in, the free open's check, workflows, the connector |
| `crystal.latest` | the last 7 days, as Home and Today read them | Home, Today |
| `watch` | the shared signal pass for one window, asked for by the alerts' watch and deleted once read | alerts, workflows |

**A stored answer is an input, never the page.** It holds internal company ids, signal kinds, dates, scores and lines
that name nobody. No plan, unlock, name or opt-out is in it. The web process applies those on every request, from the
state as it is now, with the same code that handles rows it worked out itself (`lib/radar` `radarView`). So an answer
cannot carry a permission, and cannot outlive one.

The full table view (`buildView`) is **not** stored, on purpose. Its rows are already gated: names, facts and people are
cut to one member's plan and unlocks. A stored copy would be a permission kept outside the state.

## When an answer is served (`kinds.ts` `judgeCrystal`)

Judged on every request against the committed state.

- **Fresh**: nothing it reads changed since its version, and it is under 15 minutes old. Served.
- **Stale**: only the shared table, the clock or a delivery moved. Served, and a rebuild is queued.
- **Not used**, the live path answers:
  - an account closed or reopened, a removal request, a block, or a company merged since
  - the member changed something themselves that it reads (their own change always shows at once)
  - a company in it has another name or website now
  - it is older than 25 minutes (the worker stopped)
  - it comes from another history (a restored backup), another build, or other switches

Laid over whatever is served: companies no longer on file and the member's own companies come out.

## The version (`version.ts`)

`State.rev` travels inside the state. It holds a line, a number per commit, the last commit that changed each top-level
part, and members' own recent changes. Any process that reads the state gets the same version and can tell what changed
since version N, with nothing kept in memory. A restart keeps it. A restored backup, or a file another build wrote
without counting, starts a new line, and no answer from an older line is ever used.

## The builder (`builder.ts`)

- Runs in the worker only. Every 5 seconds it judges the stored answers of members seen in the last 14 days and queues
  the ones that no longer hold. Members on the site now come first.
- One queue row per answer, however often it is asked for. Workers claim rows under a lease with `SKIP LOCKED`, so two
  workers never build the same one, and a dead worker's rows go to another when the lease ends.
- The whole-table passes run once for a version and are shared by every member built on it.
- A write never replaces a newer version with an older one. A failed build is tried again after 1 s, doubling to 5 minutes.
- Answers of a member who is gone or whose account is closed are deleted within a minute.

## When something is down

A read waits at most 400 ms for Postgres. One failure sends every request down the live path for 15 seconds. With no
worker, answers age out in 25 minutes and the live path takes over. Nothing here can fail a request.

## The log

One line a minute from each process: `views web: crystal.range.hit 120, crystal.range.stale 4, age p50 ...` and
`views worker: built 50, passes p50 ..., build.crystal p50 ..., queue.length ...`. In shadow: `shadow.match`,
`watch.shadow.match` for the watch's signals, `shadow.clock` (the same signals; only a score or an age in words moved between the two moments) and `shadow.mismatch`,
which should stay at 0.

Checks: `scripts/test-read-models.mts`. Timings: `scripts/bench-read-models.mts`.
