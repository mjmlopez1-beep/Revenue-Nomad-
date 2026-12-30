/**
 * Daily coverage, read-only (lib/radar/coverage.ts dailyCoverage): how many high-intent opportunities Merlin would show
 * members today, by function, the share with at least 2, the shortfall, and the missing signals ranked by members
 * unblocked per unit of cost (lib/radar/matrix.ts rankGaps, docs/signal-matrix.md). Prints counts only: never a member,
 * a company, a person, an id or an email. Writes nothing: it loads the seed and the state as the app does and reads them.
 *
 *   npx tsx scripts/audit-signal-coverage.mts [--now 2026-12-18T14:00:00Z] [--no-funding] [--json]
 *
 * On production, run it where the app's data is, with the app's own settings (RN_DATA_DIR, and RN_INTEL_SEED with its
 * key, as the server has them). --no-funding leaves the SEC filings out, as the radar does without RN_FUNDING=1.
 * --json prints the same counts as one JSON object.
 */
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const has = (k: string) => process.argv.includes(k);

// Nothing here reaches the network or the jobs: a read of what is on disk.
globalThis.fetch = (async () => new Response("no network in the coverage audit", { status: 599 })) as typeof fetch;
process.env.RN_SCHEDULER = "0";
process.env.RN_LOGO_LOOKUP = "off";
// --json prints one JSON object and nothing else there: a start's own lines (lib/table.ts namesPass) go to stderr.
const say = console.log;
if (has("--json")) console.log = console.error;

async function main() {
  const t = await import("../lib/table");
  const { dailyCoverage } = await import("../lib/radar/coverage");
  const { rankGaps, matrixByFunction } = await import("../lib/radar/matrix");
  const nowMs = Date.parse(arg("--now") ?? "") || Date.now();
  // Whatever reads the clock by itself reads the same day as --now.
  if (arg("--now")) Date.now = () => nowMs;
  const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
  const cov = dailyCoverage(seed, s, nowMs, { funding: !has("--no-funding") });
  const ranks = rankGaps(cov.functions.map((f) => ({ fn: f.fn, members: f.members, short: f.short, shortfall: f.shortfall })));
  // Counts only: the per-member rows (internal ids) never leave this function.
  const fns = cov.functions.map(({ fn, members, ready, covered, share, short, shortfall, withFallback, supplyCovered, high, building, warming, byKind, notReady }) => ({
    fn, members, ready, covered, share: Math.round(share * 1000) / 1000, short, shortfall, withFallback, supplyCovered, high, building, warming, byKind, notReady,
  }));
  const { members: _m, ...rest } = cov;
  void _m;
  if (has("--json")) {
    say(JSON.stringify({ ...rest, functions: fns, gaps: ranks.map((r) => ({ id: r.id, unblocked: Math.round(r.unblocked * 100) / 100, cost: Math.round(r.cost * 100) / 100, score: Math.round(r.score * 1000) / 1000 })) }));
    return;
  }
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const kinds = (o: Record<string, number | undefined>) => Object.entries(o).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  console.log(`Daily coverage for ${cov.day} (goal: ${cov.goal} high-intent a member a day; signals read over the last ${cov.windowDays} days)`);
  console.log(`Signals: ${cov.signals.events} events (${kinds(cov.signals.byKind)}), ${cov.signals.standing} standing states`);
  console.log("");
  console.log(["Function".padEnd(18), "Members", "Ready", "Covered", "Share", "Short", "Missing", "+Fallback", "Supply", "High", "Building", "Warming", "  High by kind"].join(" "));
  const row = (f: (typeof fns)[number] | typeof rest.total, name: string) =>
    console.log(
      [
        name.padEnd(18),
        String(f.members).padStart(7),
        String(f.ready).padStart(5),
        String(f.covered).padStart(7),
        pct(f.share).padStart(5),
        String(f.short).padStart(5),
        String(f.shortfall).padStart(7),
        String(f.withFallback).padStart(9),
        String(f.supplyCovered).padStart(6),
        String(f.high).padStart(4),
        String(f.building).padStart(8),
        String(f.warming).padStart(7),
        `  ${kinds(f.byKind)}`,
      ].join(" "),
    );
  for (const f of fns) row(f, f.fn);
  row(rest.total, "All");
  const nr = rest.total.notReady;
  console.log(`Not ready (nothing can reach them): no function ${nr["no-function"] ?? 0}, Other ${nr.other ?? 0}, no ideal client ${nr["no-icp"] ?? 0}`);
  console.log("");
  console.log("Signal matrix by function: have / partial / missing");
  for (const x of matrixByFunction()) console.log(`  ${x.fn.padEnd(18)} ${x.counts.have} / ${x.counts.partial} / ${x.counts.missing}`);
  console.log("");
  console.log("Missing signals ranked by members unblocked per unit of cost (build days + requests a day / 500):");
  ranks.forEach((r, i) => console.log(`  ${String(i + 1).padStart(2)}. ${r.id.padEnd(20)} unblocked ${r.unblocked.toFixed(2).padStart(6)}  cost ${r.cost.toFixed(2).padStart(5)}  score ${r.score.toFixed(3)}`));
}

main().catch((e) => {
  console.error("coverage audit failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
