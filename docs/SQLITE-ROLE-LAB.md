# Hiring Now read experiment

Run `node --import tsx scripts/bench-sqlite-roles.mts` with Node 24 and installed project dependencies. The experiment uses a fresh synthetic fixture and a disposable SQLite database. It requires no service credentials. No application route imports the lab.

## What is compared

- Phase 13 builds the first screen with the existing shared indexes and JSON-backed state.
- SQLite reads an ordered range of 50 role and company IDs plus one lookahead. A secondary index locates a cursor by seat ID.
- The memory control slices an array of the same IDs. Both accelerated paths retain the same first-screen metadata in memory and rebuild visible company records with the current member's permissions. No member tokens or company records go into SQLite.

Each account has one prepared query for all functions, newest first. The experiment rotates three bursts of 25 requests per method. The timer includes queueing, service work and JSON serialization. It excludes HTTP, billing, background downloads and browser rendering. Pagination compares both paths against the full ranked response. The script checks the query plan, payloads, locks, cursor boundaries, invalidation, fallback and delta writes.

## Limits on interpretation

This is an upper bound on the benefit of reusing prepared results. The application clock is frozen for consistent comparisons, then advanced to test expiry. Wall-clock timings use the performance clock. Warm bursts assume a hit for every member. This does not establish a hit rate in real use.

The existing system still generates the ranks and metadata. Publishing writes only changed positions, but recalculating those positions still requires rebuilding the ordering. The in-memory array is retained for the control and delta comparison. Process memory includes all methods together. The synchronous driver has no production concurrency or recovery guarantees from this test.

A single state version change deliberately invalidates all entries, including after a different member follows a company. Test the cost of refreshing metadata independently of ordering and invalidating only affected accounts before considering a migration. Permission, billing and privacy changes must always take effect immediately.
