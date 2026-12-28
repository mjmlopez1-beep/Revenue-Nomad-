# Background worker

The crawl and enrichment jobs (About, leadership pages, website finder, own sites, funding) can run in a second
process so the web process only answers requests. Off by default: without `RN_WORKER=1` the container runs
`node server.js` exactly as before.

## Shape

One Railway service, one container, two processes. The state lives on one volume, and a Railway volume attaches to
one service only, so the worker shares the web container instead of running as its own service.

- `start.mjs` (from `scripts/start.mjs`) starts the web process on `PORT` and the worker on `127.0.0.1:RN_WORKER_PORT`.
  Both run the same `server.js`. The worker gets `RN_ROLE=worker`.
- The worker restarts by itself after a crash (1 s, then up to 60 s apart). If the web process exits, everything stops
  and Railway restarts the container.
- The web process keeps the scan, Crystal Ball (radar), emails and other light timers.

## The state has one writer

The web process is the only process that writes `intel.json`.

- The worker reads `intel.json` read-only and reloads it when the file changes (checked every
  `RN_WORKER_RELOAD_MS`, 15 s by default).
- Every write the worker needs is a named call to `/api/internal/worker` on the web process, signed with
  `RN_WORKER_SECRET`. That key is random at each start and never leaves the container.
- The web process answers only once the change is on disk.
- Each call is first written to `worker-outbox/` on the volume and removed once the web process has answered.
  - Calls go again with backoff while the web process is down (for up to `RN_WORKER_RETRY_MS`, 10 minutes by default).
  - Calls still in the outbox are sent at the worker's next start.
  - A repeated call id is applied once.

## Runs, tiers and spend

- Every run is recorded in `jobRuns`: start, end, items done and failed, pages fetched, paid calls and their price.
  Admins read it at `GET /api/admin/data-ops`.
- `RN_TIERS=1` turns on the refresh tiers for the leadership and About jobs (`lib/worker/tiers.ts`):
  1. Followed, in a pipeline, or on a pod board: daily.
  2. Strong ideal-client matches of active members: 5 to 7 days.
  3. Known fractional buyers: 14 days.
  4. Open role or member activity: 45 days.
  5. Everything else: 90 days.
- `RN_SITE_FACTS` (off by default, set it once: both processes read it) keeps what a page or a posting already says
  (`lib/facts/`). `1` turns all of it on. A list turns parts on, each alone or together (`RN_SITE_FACTS=place,size`):

  | Part     | What it does |
  | -------- | ------------ |
  | `place`  | Where a company is, from its own site or posting. It never hides or shows a person unless `people` is on too. |
  | `size`   | How many people work there, the year it was founded, the money it says it raised, a label its own words don't back. |
  | `pay`    | A posting's pay, hours and whom the role reports to. |
  | `people` | The wider reading of team pages: more leaders, never an adviser, a speaker or a customer. Every company goes through once more. |

  With `place`, `size` or `pay` on, the leadership job reads up to 150 open postings first (`lib/facts/postings.ts`, ten minutes at
  most). A value a member typed, confirmed, reported or wrote a fix for is never changed by a read. A headquarters in Merlin's
  records gives way only to a page that says it of the company by name, or in its own footer or contact block, and comes back
  when the pages stop saying so or say two places. Off, every page and answer is as before; what was read meanwhile stays on file.

  After each daily scan the companies it brought in are read first (`lib/about/afterScan.ts`): up to 50 of the day's 150 postings,
  50 website lookups on top of the night's 250, then the About reads with the companies hiring now in front, inside the same 500.
  Only free fetches; each step still needs its own switch (`RN_SITE_FACTS`, `RN_WEBSITES`, `RN_ABOUT`).
- `RN_PAID_READER=1` (off by default, on top of the `people` part, with `FIRECRAWL_API_KEY`) buys a page of a company's own site that came
  back empty because it is drawn by script, 1 credit each (never one the site turned Merlin away from): at most 200 a night and 3 a company, only while the month's budget has room
  (`lib/facts/paid.ts`).
- Spend brakes (`lib/worker/spend.ts`) are measured against `RN_SPEND_BUDGET_USD` (75 by default). The fixed monthly
  infrastructure cost (`RN_SPEND_BASE_USD`) counts toward it.

  | Share of budget | What happens                       |
  | --------------- | ---------------------------------- |
  | 70%             | Flagged in the logs                |
  | 85%             | Low-priority paid calls stop       |
  | 95%             | Discretionary paid calls stop      |
  | 100%            | Every paid enrichment call stops   |

## Turning it on (Railway)

1. Set `RN_WORKER=1` on the service. Leave the start command empty so the Dockerfile's command runs.
2. Give the service at least 5 GB of memory. The web process may hold 40% of it, from 2 to 8 GB, unless
   `--max-old-space-size` in `NODE_OPTIONS` says more than 1024. The worker may hold 2 GB (`RN_WORKER_NODE_OPTIONS`). The first
   line in the log says both: `start: web on port 8080 (may hold 8192 MB), worker on 127.0.0.1:3101 (2048 MB)`.
   `scripts/start.mjs` also adds `--max-semi-space-size=64` to the web process's `NODE_OPTIONS`, keeping what is there.
   `RN_NODE_TUNE=off` adds nothing and caps the worker at 768 MB as before.
3. Optional: `RN_TIERS=1`, `RN_SPEND_BUDGET_USD`, `RN_SPEND_BASE_USD`, `RN_FIRECRAWL_USD_PER_CREDIT`.

To turn it off, remove `RN_WORKER` and redeploy. Calls left in `worker-outbox/` are sent the next time the worker
runs.

With the read models on (`RN_VIEWS`, `lib/views/README.md`) the worker also works out members' Crystal Ball answers. It
then holds the whole table in memory (1.6 GB at 24,000 companies): give the service the memory for it.

Both starts keep their compiled code in `kept/code` in the data folder, 30 MB at most (`RN_CODE_CACHE=off`: none). With less than
120 MB free on the volume everything in `kept/` is removed (`lib/keptDir.ts`).

Tests: `scripts/test-worker.mts`.
