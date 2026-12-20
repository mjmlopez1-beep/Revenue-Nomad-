# Background worker

Set `RN_WORKER=1` to run About, leadership pages, website finder, own sites, funding and investor
portfolio reads in a second process. The web process handles interactive requests, writes, the scan,
Crystal Ball and light timers. The worker is off by default. Investor reads still require `RN_INVESTORS=1`.

Run `PERF_WORKER=1 PERF_HIRING=scope node --import tsx scripts/test-perf-load.mts` after building
to measure the total resident memory of both processes under synthetic traffic. The worker runs in
the same container, so include its memory in the service budget. The fixture uses synthetic records
and leaves live portfolio reads disabled.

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
2. Give the service at least 2 GB of memory: the web heap is 1 GB and the worker's is 768 MB
   (`RN_WORKER_NODE_OPTIONS`).
3. Optional: `RN_TIERS=1`, `RN_SPEND_BUDGET_USD`, `RN_SPEND_BASE_USD`, `RN_FIRECRAWL_USD_PER_CREDIT`.

To turn it off, remove `RN_WORKER` and redeploy. Calls left in `worker-outbox/` are sent the next time the worker
runs.

Tests: `scripts/test-worker.mts`.
