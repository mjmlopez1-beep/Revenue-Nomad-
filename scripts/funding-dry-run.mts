/**
 * A dry run of the funding runs (lib/funding) against live SEC: keeps nothing, and prints no
 * company or person: counts only.
 *
 *   npx tsx scripts/funding-dry-run.mts [days]      the daily run over the last few filing days (default 5)
 *   npx tsx scripts/funding-dry-run.mts history     the history backfill: 3 years of SEC's quarterly
 *                                                   Form D data sets, then the days since the last one
 *
 * It reads the seed the server reads. It needs www.sec.gov (and efts.sec.gov as a fallback)
 * reachable from where it runs; behind a proxy, run it with NODE_USE_ENV_PROXY=1.
 */
const { runBackfill, runFunding } = await import("../lib/funding/run");
const { FUNDING_KEEP_MS, companiesRaisedWithin } = await import("../lib/funding/types");
delete process.env.RN_SCAN_TEST;

if (process.argv[2] === "history") {
  const r = await runBackfill({ dryRun: true });
  if (!r.ran) {
    console.log("Nothing ran.");
    process.exit(1);
  }
  const now = Date.now();
  console.log(`Quarters of the last 3 years SEC lists: ${r.wanted.length}; read: ${Object.keys(r.quarters).length}${r.error ? `; stopped: ${r.error}` : ""}`);
  const un: Record<string, number> = {};
  const rules: Record<string, number> = {};
  for (const q of Object.values(r.quarters)) {
    for (const [k, n] of Object.entries(q.unmatched)) un[k] = (un[k] ?? 0) + (n ?? 0);
    for (const [k, n] of Object.entries(q.rules)) rules[k] = (rules[k] ?? 0) + (n ?? 0);
  }
  console.log(`Filings: ${Object.values(r.quarters).reduce((n, q) => n + q.filings, 0)}; offerings: ${Object.values(r.quarters).reduce((n, q) => n + q.offerings, 0)}`);
  for (const [k, n] of Object.entries(un).sort((a, b) => b[1] - a[1])) console.log(`  unmatched, ${k}: ${n}`);
  for (const [k, n] of Object.entries(rules)) console.log(`  matched by ${k}: ${n}`);
  if (r.gap) console.log(`Days since the last quarter: ${r.gap.days.length} with filings, ${r.gap.filings} filings, ${r.gap.matched} matched`);
  console.log(`Raises: ${r.raises.length}; companies with a raise in 12 months: ${companiesRaisedWithin(r.raises, now, 365 * 86_400_000)}, in 3 years: ${companiesRaisedWithin(r.raises, now, FUNDING_KEEP_MS)}`);
  process.exit(0);
}

const days = Math.max(1, Math.min(30, Number(process.argv[2]) || 5));
const r = await runFunding({ dryRun: true, lookback: days });
const c = r.counts;
if (!c) {
  console.log("Nothing ran.");
  process.exit(1);
}
console.log(`Filing days read: ${c.days.length} of ${days}`);
console.log(`Form D filings listed: ${c.filings}`);
console.log(`Documents fetched and read: ${c.read}`);
console.log(`Matched to a company on Merlin: ${c.matched} (about ${(c.matched / Math.max(1, days)).toFixed(2)} a calendar day); amendments of raises on file: ${c.updated ?? 0}`);
for (const [k, n] of Object.entries(c.unmatched).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))) console.log(`  unmatched, ${k}: ${n}`);
console.log(`Requests failed: ${c.failed}${c.error ? `; stopped: ${c.error}` : ""}`);
